// -----------------------------------------------------------------------------
// The integration service: builds the accounts from the configuration, syncs
// them, publishes the devices, states and scene events, and reports the
// connection status. index.js only wires the SDK handlers to it, so the tests
// drive the whole integration through the SDK's fake Gladys.
// -----------------------------------------------------------------------------

import { createHash, randomUUID } from 'node:crypto';
import { createLogger } from '@gladysassistant/integration-sdk';
import { Account } from './accounts.js';
import { hasCorosAccount, hasSuuntoApp, normalizeConfig } from './config.js';
import { buildDiscoveredDevices, findAccountByDevice } from './devices/index.js';
import { BRAND_NAMES, buildWatchStates, watchIds } from './devices/watch.js';
import { AuthError } from './http.js';
import { MESSAGES, translate, pick } from './messages.js';
import { CorosClient } from './providers/coros.js';
import { SuuntoClient } from './providers/suunto.js';
import { refreshWidgets } from './widgets.js';

const defaultLogger = createLogger({ name: 'service' });

// Scene trigger keys, as declared in the manifest `scene_triggers`. Keys are
// forever: scenes store them.
export const NEW_WORKOUT_TRIGGER = 'new_workout';
export const ACCOUNT_DISCONNECTED_TRIGGER = 'account_disconnected';
export const SCENE_TRIGGER_KEYS = [NEW_WORKOUT_TRIGGER, ACCOUNT_DISCONNECTED_TRIGGER];

// Key of the `oauth2` field of the manifest config_schema.
export const SUUNTO_OAUTH_FIELD = 'suunto_account';

// An authorization started with "Connect" must come back within this delay.
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;
// Re-send unchanged values twice a day, so a stable value stays recently dated.
const STATE_HEARTBEAT_MS = 12 * 60 * 60 * 1000;

const fingerprint = (...values) =>
  createHash('sha256').update(JSON.stringify(values)).digest('hex');

/** Data of the `new_workout` scene event: flat, keys declared in the manifest. */
export function newWorkoutEventData(deviceId, provider, workout) {
  return {
    device: deviceId,
    provider,
    sport: workout.sport,
    name: workout.name,
    distance_km: workout.distanceKm,
    duration_minutes: workout.durationMinutes,
    calories: workout.calories,
    avg_heart_rate: workout.avgHeartRate,
    start_time: workout.start,
  };
}

/**
 * @param {object} options
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} options.gladys
 * @param {{ load(): Promise<object>, save(state: object): Promise<void> }} options.storage
 * @param {typeof fetch} [options.fetch]
 * @param {() => number} [options.now]
 * @param {object} [options.logger]
 */
export function createService({ gladys, storage, fetch, now = Date.now, logger = defaultLogger }) {
  let config = normalizeConfig();
  let state = { accounts: {} };
  // provider -> { fingerprint, account }
  const accounts = new Map();
  // OAuth2 anti-CSRF states: state -> expiry.
  const oauthStates = new Map();
  let lastConnectionStatus = null;

  const save = () => storage.save(state);
  const accountState = (provider) => (state.accounts[provider] ??= {});

  function suuntoTokens() {
    return {
      accessToken: config.suunto_access_token,
      refreshToken: config.suunto_refresh_token,
      expiresAt: config.suunto_token_expires_at,
    };
  }

  function configureSuunto() {
    if (!hasSuuntoApp(config)) {
      accounts.delete('suunto');
      return;
    }
    const print = fingerprint(
      config.suunto_client_id,
      config.suunto_client_secret,
      config.suunto_subscription_key,
    );
    const current = accounts.get('suunto');
    if (current?.fingerprint === print) {
      // The running client holds the freshest tokens (it wrote them itself);
      // only adopt the stored ones when it has none.
      if (!current.account.client.linked && config.suunto_refresh_token) {
        current.account.client.tokens = suuntoTokens();
      }
      return;
    }
    const client = new SuuntoClient({
      clientId: config.suunto_client_id,
      clientSecret: config.suunto_client_secret,
      subscriptionKey: config.suunto_subscription_key,
      tokens: suuntoTokens(),
      // Stored as config keys outside the config_schema: never shown in the
      // UI, never sent through the browser.
      onTokens: (tokens) =>
        gladys.setConfig({
          suunto_access_token: tokens.accessToken,
          suunto_refresh_token: tokens.refreshToken,
          suunto_token_expires_at: tokens.expiresAt,
        }),
      fetch,
      now,
    });
    accounts.set('suunto', {
      fingerprint: print,
      account: new Account({ client, state: accountState('suunto'), save, now }),
    });
  }

  function configureCoros() {
    if (!hasCorosAccount(config)) {
      accounts.delete('coros');
      return;
    }
    const print = fingerprint(config.coros_email, config.coros_password, config.coros_region);
    if (accounts.get('coros')?.fingerprint === print) {
      return;
    }
    const stored = accountState('coros');
    // A stored session belongs to one e-mail and region: never reuse it for
    // another account.
    const sessionFor = fingerprint(config.coros_email, config.coros_region);
    const client = new CorosClient({
      email: config.coros_email,
      password: config.coros_password,
      region: config.coros_region,
      session: stored.sessionFor === sessionFor ? stored.session : {},
      onSession: async (session) => {
        stored.session = session;
        stored.sessionFor = sessionFor;
        await save();
      },
      fetch,
      now,
    });
    accounts.set('coros', {
      fingerprint: print,
      account: new Account({ client, state: stored, save, now }),
    });
  }

  const service = {
    get gladys() {
      return gladys;
    },

    get config() {
      return config;
    },

    /** The configured accounts (a Suunto one may not be linked yet). */
    get accounts() {
      return [...accounts.values()].map((entry) => entry.account);
    },

    account(provider) {
      return accounts.get(provider)?.account;
    },

    accountByDevice(externalId) {
      return findAccountByDevice(gladys, service.accounts, externalId);
    },

    deviceIdOf(account) {
      return watchIds(gladys, account)?.device ?? null;
    },

    /** Load the persisted state. Call once, before the first configure(). */
    async init() {
      const loaded = await storage.load();
      state = { ...loaded, accounts: loaded.accounts ?? {} };
    },

    /** Apply a (new) configuration: accounts are rebuilt only when their credentials change. */
    configure(rawConfig) {
      config = normalizeConfig(rawConfig);
      configureSuunto();
      configureCoros();
    },

    devices() {
      return buildDiscoveredDevices(gladys, service.accounts);
    },

    async publishDevices() {
      await gladys.publishDiscoveredDevices(service.devices());
    },

    /** Sync one account if due (or forced), and publish what changed. */
    async syncAccount(account, { force = false } = {}) {
      // One sync at a time per account (a poll during the startup sync...).
      if (account.pending || !account.client.linked || !account.isDue(config, { force })) {
        await account.pending;
        return { skipped: true, newWorkouts: [] };
      }
      account.pending = account.sync(config);
      let result;
      try {
        result = await account.pending;
      } finally {
        account.pending = null;
      }
      if (result.identityChanged) {
        await service.publishDevices();
      }
      if (result.error) {
        logger.warn(`${BRAND_NAMES[account.provider]} sync failed: ${result.error.message}`);
      } else {
        // A refused publication (rate limit...) must not swallow the events:
        // the workouts are already marked as seen. publishChangedStates sends
        // the refused values again at the next sync.
        await gladys
          .publishChangedStates(buildWatchStates(gladys, account), {
            heartbeat: STATE_HEARTBEAT_MS,
          })
          .catch((err) => logger.error('State publication failed', err));
      }
      await publishEvents(account, result);
      await service.updateConnectionStatus();
      refreshWidgets(gladys);
      return { skipped: false, ...result };
    },

    /** Sync every account (startup, configuration change, manual sync). */
    async syncAll({ force = false } = {}) {
      const results = [];
      for (const account of service.accounts) {
        results.push(await service.syncAccount(account, { force }));
      }
      await service.updateConnectionStatus();
      return results;
    },

    /** onPoll: Gladys polls each device once a minute; read the cloud when due. */
    async poll(device) {
      const account = service.accountByDevice(device.external_id);
      if (!account) {
        return false;
      }
      const { skipped } = await service.syncAccount(account);
      return !skipped;
    },

    /** Application-level status of the Configuration screen. Sent on change only. */
    async updateConnectionStatus() {
      const list = service.accounts;
      let status;
      if (list.length === 0) {
        status = { connected: false, message: MESSAGES.notConfigured };
      } else {
        const problems = list.flatMap((account) => {
          const brand = BRAND_NAMES[account.provider];
          if (!account.client.linked) {
            return [MESSAGES.suuntoNotLinked];
          }
          if (account.snapshot.connected === false) {
            return [
              account.snapshot.error?.auth
                ? MESSAGES.authFailed(brand)
                : MESSAGES.unreachable(brand),
            ];
          }
          return [];
        });
        if (problems.length > 0) {
          status = {
            connected: false,
            message: translate((language) =>
              problems.map((message) => pick(message, language)).join(' '),
            ),
          };
        } else if (list.some((account) => account.snapshot.connected)) {
          status = { connected: true };
        } else {
          return; // Nothing tried yet.
        }
      }
      const key = JSON.stringify(status);
      if (key === lastConnectionStatus) {
        return;
      }
      lastConnectionStatus = key;
      await gladys.setConnectionStatus(status.connected, status.message);
    },

    // --- Suunto OAuth2 (the `oauth2` field of the config_schema) ------------

    async oauthAuthorizeUrl(key, redirectUri) {
      const account = service.account('suunto');
      if (key !== SUUNTO_OAUTH_FIELD || !account) {
        throw new Error(MESSAGES.saveSuuntoAppFirst.en);
      }
      const oauthState = randomUUID();
      oauthStates.set(oauthState, now() + OAUTH_STATE_TTL_MS);
      // Shown by the "Test the connection" button: the URI the user must
      // register in the Suunto API Zone application.
      state.suuntoRedirectUri = redirectUri;
      await save();
      logger.info(`Suunto authorization started (redirect URI: ${redirectUri})`);
      return account.client.authorizeUrl(redirectUri, oauthState);
    },

    async oauthCallback(key, { code, state: returnedState, redirectUri }) {
      const expiry = oauthStates.get(returnedState);
      oauthStates.delete(returnedState);
      if (key !== SUUNTO_OAUTH_FIELD || !expiry || expiry < now()) {
        throw new Error('Unknown or expired authorization, click "Connect" again');
      }
      const account = service.account('suunto');
      if (!account) {
        throw new Error(MESSAGES.saveSuuntoAppFirst.en);
      }
      await account.client.exchangeCode(code, redirectUri);
      // A fresh authorization: read the account now, whatever the schedule.
      account.lastWorkoutsRead = 0;
      account.lastDailyRead = 0;
      await service.syncAccount(account);
    },

    // --- Manual operations ---------------------------------------------------

    /** "Test the connection" button: sync now and describe each account. */
    async testConnection() {
      const list = service.accounts;
      if (list.length === 0) {
        return MESSAGES.notConfigured;
      }
      await service.syncAll({ force: true });
      const lines = list.map((account) => {
        const brand = BRAND_NAMES[account.provider];
        if (!account.client.linked) {
          return state.suuntoRedirectUri
            ? translate(
                (language) =>
                  `${pick(MESSAGES.suuntoNotLinked, language)} ${pick(MESSAGES.redirectUri(state.suuntoRedirectUri), language)}`,
              )
            : MESSAGES.suuntoNotLinked;
        }
        if (account.snapshot.connected) {
          return MESSAGES.accountOk(
            brand,
            account.identity.name,
            account.snapshot.workouts.length,
            account.lastWorkout,
          );
        }
        const message = account.snapshot.error?.message ?? 'unknown error';
        return translate(() => `${brand}: ${message}`);
      });
      return translate((language) => lines.map((line) => pick(line, language)).join(' | '));
    },
  };

  async function publishEvents(account, result) {
    const deviceId = service.deviceIdOf(account);
    try {
      // A workout fires once, the first time it is seen: a scene syncing on
      // `new_workout` reads nothing new the second time, so it cannot loop.
      if (deviceId) {
        for (const workout of result.newWorkouts) {
          await gladys.publishSceneEvent(
            NEW_WORKOUT_TRIGGER,
            newWorkoutEventData(deviceId, account.provider, workout),
          );
        }
      }
      if (result.authLost) {
        await gladys.publishSceneEvent(ACCOUNT_DISCONNECTED_TRIGGER, {
          provider: account.provider,
          device: deviceId,
          reason: result.error instanceof AuthError ? result.error.message : null,
        });
      }
    } catch (err) {
      logger.error('Scene event publication failed', err);
    }
  }

  return service;
}

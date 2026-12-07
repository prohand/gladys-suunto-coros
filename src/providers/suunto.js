// -----------------------------------------------------------------------------
// Suunto: the official Suunto Cloud API (https://apizone.suunto.com).
//
// The user creates an application in the Suunto API Zone (client id, client
// secret, redirect URI) and subscribes to the Developer API (subscription key).
// Gladys relays the OAuth2 authorization-code flow (manifest field of type
// `oauth2`); the tokens are stored in the integration config with setConfig.
//
//   authorize  https://cloudapi-oauth.suunto.com/oauth/authorize
//   token      https://cloudapi-oauth.suunto.com/oauth/token   (HTTP Basic client auth)
//   data       https://cloudapi.suunto.com   Authorization: Bearer <access token>
//                                            Ocp-Apim-Subscription-Key: <key>
//
// The access token is a JWT whose `user` claim is the Suunto username: the
// stable id of the account, used for the device external_id.
// -----------------------------------------------------------------------------

import { AuthError, CloudError, requestJson } from '../http.js';
import { suuntoSport } from '../sports.js';

export const SUUNTO_OAUTH_URL = 'https://cloudapi-oauth.suunto.com/oauth';
export const SUUNTO_API_URL = 'https://cloudapi.suunto.com';

const SERVICE = 'Suunto';
// Refresh the access token this long before it expires.
const TOKEN_MARGIN_MS = 5 * 60 * 1000;
// The 24/7 activity stream reports energy in joules.
const JOULES_PER_KCAL = 4186.8;
const HOUR_MS = 60 * 60 * 1000;

/** Decode the payload of a JWT (no signature check: we only read our own token). */
export function decodeJwtPayload(token) {
  try {
    const [, payload] = token.split('.');
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return {};
  }
}

const positive = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};
const round = (value, digits = 0) =>
  value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits;

/** Normalize one workout of `GET /v2/workouts` into the shared shape. */
export function normalizeSuuntoWorkout(raw) {
  const hr = raw.hrdata ?? {};
  const startMs = Number(raw.startTime);
  return {
    id: String(raw.workoutKey ?? raw.key ?? startMs),
    sport: suuntoSport(Number(raw.activityId)),
    name: typeof raw.workoutName === 'string' && raw.workoutName ? raw.workoutName : null,
    start: Number.isFinite(startMs) ? new Date(startMs).toISOString() : null,
    durationMinutes: round(positive(raw.totalTime) === null ? 0 : raw.totalTime / 60),
    distanceKm: round(positive(raw.totalDistance) === null ? 0 : raw.totalDistance / 1000, 2),
    calories: round(positive(raw.energyConsumption) ?? 0),
    avgHeartRate: round(positive(hr.avg) ?? positive(hr.workoutAvgHR)),
    maxHeartRate: round(positive(hr.hrmax) ?? positive(hr.workoutMaxHR)),
  };
}

// Latest record (by `timestamp`) of a 24/7 samples list matching `keep`.
function latestSample(records, keep = () => true) {
  return (Array.isArray(records) ? records : [])
    .filter((record) => record?.entryData && keep(record.entryData))
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
}

// Today's value of one series of `GET /247/daily-activity-statistics`.
function latestDailyValue(stats, name) {
  const series = (Array.isArray(stats) ? stats : []).find(
    (entry) => String(entry?.Name).toLowerCase() === name,
  );
  const samples = (series?.Sources ?? []).flatMap((source) => source?.Samples ?? []);
  samples.sort((a, b) => String(b.TimeISO8601).localeCompare(String(a.TimeISO8601)));
  const value = Number(samples[0]?.Value);
  return Number.isFinite(value) ? value : null;
}

// Local date-time without zone, the format the daily statistics endpoint takes.
const isoLocal = (date) => date.toISOString().slice(0, 19);

export class SuuntoClient {
  /**
   * @param {object} options
   * @param {string} options.clientId
   * @param {string} options.clientSecret
   * @param {string} options.subscriptionKey
   * @param {{ accessToken?: string, refreshToken?: string, expiresAt?: number }} [options.tokens]
   * @param {(tokens: object) => Promise<void>} [options.onTokens] persist new tokens
   * @param {typeof fetch} [options.fetch]
   * @param {() => number} [options.now]
   */
  constructor({ clientId, clientSecret, subscriptionKey, tokens = {}, onTokens, fetch, now }) {
    this.provider = 'suunto';
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.subscriptionKey = subscriptionKey;
    this.tokens = {
      accessToken: tokens.accessToken || '',
      refreshToken: tokens.refreshToken || '',
      expiresAt: tokens.expiresAt || 0,
    };
    this.onTokens = onTokens ?? (async () => {});
    this.fetch = fetch ?? globalThis.fetch;
    this.now = now ?? Date.now;
  }

  /** True once the user went through "Connect" (a refresh token exists). */
  get linked() {
    return Boolean(this.tokens.refreshToken || this.tokens.accessToken);
  }

  authorizeUrl(redirectUri, state) {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: redirectUri,
      state,
    });
    return `${SUUNTO_OAUTH_URL}/authorize?${params}`;
  }

  async exchangeCode(code, redirectUri) {
    await this.#tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
  }

  /** The account identity: the `user` claim of the access token. */
  async getIdentity() {
    await this.#ensureToken();
    const claims = decodeJwtPayload(this.tokens.accessToken);
    const username = claims.user || claims.sub;
    if (!username) {
      throw new CloudError('Suunto token carries no user name');
    }
    return { platformId: String(username), name: String(username) };
  }

  /** Workouts started since `sinceMs`, newest first. */
  async getWorkouts(sinceMs) {
    const body = await this.#get('/v2/workouts', { since: sinceMs, limit: 100 });
    if (body?.error) {
      throw new CloudError(`Suunto workouts error: ${JSON.stringify(body.error)}`);
    }
    const payload = Array.isArray(body?.payload) ? body.payload : [];
    return payload
      .map(normalizeSuuntoWorkout)
      .filter((workout) => workout.start)
      .sort((a, b) => b.start.localeCompare(a.start));
  }

  /** Today's steps and active calories, last night's sleep and the body resources. */
  async getDaily() {
    const now = this.now();
    const since = new Date(now - 24 * HOUR_MS);
    const [stats, sleep, recovery] = await Promise.all([
      this.#get('/247/daily-activity-statistics', {
        startdate: isoLocal(since),
        enddate: isoLocal(new Date(now)),
      }),
      this.#get('/247samples/sleep', { from: now - 36 * HOUR_MS, to: now }),
      this.#get('/247samples/recovery', { from: now - 24 * HOUR_MS, to: now }),
    ]);
    const night = latestSample(sleep, (entry) => !entry.IsNap);
    const balance = latestSample(recovery, (entry) => entry.Balance !== undefined);
    const energy = latestDailyValue(stats, 'energyconsumption');
    const steps = latestDailyValue(stats, 'stepcount');
    const duration = positive(night?.entryData.Duration);
    const quality = Number(night?.entryData.SleepQualityScore);
    const resources = Number(balance?.entryData.Balance);
    return {
      steps: steps === null ? null : Math.round(steps),
      calories: energy === null ? null : Math.round(energy / JOULES_PER_KCAL),
      sleepHours: duration === null ? null : round(duration / 3600, 1),
      sleepQuality: Number.isFinite(quality) ? Math.round(quality) : null,
      resources: Number.isFinite(resources) ? Math.round(resources * 100) : null,
    };
  }

  async #get(pathname, query) {
    await this.#ensureToken();
    const url = `${SUUNTO_API_URL}${pathname}?${new URLSearchParams(query)}`;
    const send = () =>
      requestJson(
        this.fetch,
        url,
        {
          headers: {
            Authorization: `Bearer ${this.tokens.accessToken}`,
            'Ocp-Apim-Subscription-Key': this.subscriptionKey,
            Accept: 'application/json',
          },
        },
        { service: SERVICE },
      );
    try {
      return await send();
    } catch (err) {
      // An access token revoked before its expiry: refresh once and retry.
      if (err instanceof AuthError && err.status === 401 && this.tokens.refreshToken) {
        await this.#refresh();
        return send();
      }
      throw err;
    }
  }

  async #ensureToken() {
    if (!this.linked) {
      throw new AuthError('Suunto account not connected yet: click "Connect" in Gladys');
    }
    if (!this.tokens.accessToken || this.now() > this.tokens.expiresAt - TOKEN_MARGIN_MS) {
      await this.#refresh();
    }
  }

  async #refresh() {
    if (!this.tokens.refreshToken) {
      throw new AuthError('Suunto session expired: click "Connect" in Gladys again');
    }
    await this.#tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: this.tokens.refreshToken,
    });
  }

  async #tokenRequest(form) {
    const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    let body;
    try {
      body = await requestJson(
        this.fetch,
        `${SUUNTO_OAUTH_URL}/token`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basic}`,
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: new URLSearchParams(form).toString(),
        },
        { service: SERVICE },
      );
    } catch (err) {
      // A refused grant (revoked, expired refresh token) answers 400.
      if (err instanceof CloudError && err.status === 400) {
        throw new AuthError('Suunto refused the authorization: click "Connect" again', {
          status: 400,
        });
      }
      throw err;
    }
    if (!body?.access_token) {
      throw new AuthError('Suunto token answer carries no access token');
    }
    this.tokens = {
      accessToken: body.access_token,
      // Suunto may or may not rotate the refresh token: keep the old one otherwise.
      refreshToken: body.refresh_token || this.tokens.refreshToken,
      expiresAt: this.now() + (Number(body.expires_in) || 3600) * 1000,
    };
    await this.onTokens({ ...this.tokens });
  }
}

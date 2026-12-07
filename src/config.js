// -----------------------------------------------------------------------------
// Integration configuration.
//
// The values come from the `config_schema` of `gladys-assistant-integration.json`
// (filled in by the user), plus a few keys the integration stores itself with
// `gladys.setConfig` OUTSIDE the schema: the Suunto OAuth2 tokens. Such keys are
// never shown in the UI and never sent through the browser.
//
// This module only provides the defaults and normalizes the received object,
// so the rest of the code never deals with `undefined` or numeric strings.
// -----------------------------------------------------------------------------

// COROS runs one Training Hub server per region, and a token issued by one is
// refused by the others: the user picks the region of their account.
export const COROS_REGIONS = ['eu', 'us', 'cn'];

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  suunto_client_id: '',
  suunto_client_secret: '',
  suunto_subscription_key: '',
  coros_email: '',
  coros_password: '',
  coros_region: 'eu',
  // Seconds between two reads of an account. Gladys polls at most once a
  // minute: slower intervals are applied by skipping polls (see the account
  // scheduler in src/accounts.js), and Suunto has its own floor on top.
  poll_frequency: 3600,
};

const MIN_POLL_FREQUENCY = 900;
const MAX_POLL_FREQUENCY = 86400;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const pollFrequency = Number(raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency);
  const region = text(raw.coros_region);
  return {
    ...DEFAULT_CONFIG,
    suunto_client_id: text(raw.suunto_client_id),
    suunto_client_secret: text(raw.suunto_client_secret),
    suunto_subscription_key: text(raw.suunto_subscription_key),
    coros_email: text(raw.coros_email),
    // A password is kept as typed: spaces can be part of it.
    coros_password: typeof raw.coros_password === 'string' ? raw.coros_password : '',
    coros_region: COROS_REGIONS.includes(region) ? region : DEFAULT_CONFIG.coros_region,
    poll_frequency: Number.isFinite(pollFrequency)
      ? Math.min(MAX_POLL_FREQUENCY, Math.max(MIN_POLL_FREQUENCY, pollFrequency))
      : DEFAULT_CONFIG.poll_frequency,
    // Suunto OAuth2 tokens, written by the integration itself (setConfig).
    suunto_access_token: text(raw.suunto_access_token),
    suunto_refresh_token: text(raw.suunto_refresh_token),
    suunto_token_expires_at: Number(raw.suunto_token_expires_at) || 0,
  };
}

/** True when the Suunto API credentials are filled in (OAuth2 may still be missing). */
export function hasSuuntoApp(config) {
  return Boolean(
    config.suunto_client_id && config.suunto_client_secret && config.suunto_subscription_key,
  );
}

/** True when the COROS credentials are filled in. */
export function hasCorosAccount(config) {
  return Boolean(config.coros_email && config.coros_password);
}

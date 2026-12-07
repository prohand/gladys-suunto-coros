import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, hasCorosAccount, hasSuuntoApp, normalizeConfig } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  const config = normalizeConfig();
  for (const [key, value] of Object.entries(DEFAULT_CONFIG)) {
    assert.equal(config[key], value, key);
  }
  assert.equal(config.suunto_refresh_token, '');
  assert.equal(config.suunto_token_expires_at, 0);
});

test('normalizeConfig trims the identifiers but keeps the password as typed', () => {
  const config = normalizeConfig({
    suunto_client_id: '  my-app ',
    coros_email: ' me@example.com ',
    coros_password: ' spaced pass ',
  });
  assert.equal(config.suunto_client_id, 'my-app');
  assert.equal(config.coros_email, 'me@example.com');
  assert.equal(config.coros_password, ' spaced pass ');
});

test('normalizeConfig coerces and bounds the refresh interval', () => {
  assert.equal(normalizeConfig({ poll_frequency: '7200' }).poll_frequency, 7200);
  assert.equal(normalizeConfig({ poll_frequency: 60 }).poll_frequency, 900);
  assert.equal(normalizeConfig({ poll_frequency: 10 ** 7 }).poll_frequency, 86400);
  assert.equal(normalizeConfig({ poll_frequency: 'soon' }).poll_frequency, 3600);
});

test('an unknown COROS region falls back to Europe', () => {
  assert.equal(normalizeConfig({ coros_region: 'us' }).coros_region, 'us');
  assert.equal(normalizeConfig({ coros_region: 'mars' }).coros_region, 'eu');
});

test('a brand is configured only when all its credentials are filled in', () => {
  assert.equal(
    hasSuuntoApp(normalizeConfig({ suunto_client_id: 'a', suunto_client_secret: 'b' })),
    false,
  );
  assert.equal(
    hasSuuntoApp(
      normalizeConfig({
        suunto_client_id: 'a',
        suunto_client_secret: 'b',
        suunto_subscription_key: 'c',
      }),
    ),
    true,
  );
  assert.equal(hasCorosAccount(normalizeConfig({ coros_email: 'a' })), false);
  assert.equal(hasCorosAccount(normalizeConfig({ coros_email: 'a', coros_password: 'b' })), true);
});

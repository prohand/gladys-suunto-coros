// -----------------------------------------------------------------------------
// The whole integration, driven through the SDK's fake Gladys and the fake
// cloud: discovery, states, schedule, scene events, OAuth2, connection status.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  ACCOUNT_DISCONNECTED_TRIGGER,
  NEW_WORKOUT_TRIGGER,
  SUUNTO_OAUTH_FIELD,
  createService,
} from '../src/service.js';
import { MESSAGES } from '../src/messages.js';
import { createMemoryStorage } from '../src/storage.js';
import {
  COROS_CONFIG,
  DAY,
  HOUR,
  NOW,
  SUUNTO_CONFIG,
  corosActivity,
  createClock,
  createFakeCloud,
  suuntoWorkout,
} from './fixtures.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const REDIRECT_URI = 'https://gladys.local/dashboard/integration/oauth';

async function setup({ config = {}, storage = createMemoryStorage(), cloud, clock } = {}) {
  const gladys = createFakeGladys({ config });
  const fakeCloud = cloud ?? createFakeCloud();
  const fakeClock = clock ?? createClock();
  const service = createService({
    gladys,
    storage,
    fetch: fakeCloud.fetch,
    now: fakeClock.fn,
  });
  await service.init();
  service.configure(config);
  return { gladys, service, cloud: fakeCloud, clock: fakeClock, storage };
}

async function linkSuunto(env) {
  const url = new URL(await env.service.oauthAuthorizeUrl(SUUNTO_OAUTH_FIELD, REDIRECT_URI));
  await env.service.oauthCallback(SUUNTO_OAUTH_FIELD, {
    code: 'the-code',
    state: url.searchParams.get('state'),
    redirectUri: REDIRECT_URI,
  });
}

const corosDevice = (env) => ({
  external_id: env.service.deviceIdOf(env.service.account('coros')),
});

test('without any account, the status asks to fill in the configuration', async () => {
  const { gladys, service } = await setup();
  await service.syncAll();
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.notConfigured,
  });
  assert.deepEqual(service.devices(), []);
});

test('a COROS account becomes a device, accepted by Gladys, with its states', async () => {
  const env = await setup({ config: COROS_CONFIG });
  await env.service.syncAll();
  const [device] = env.gladys.fake.discoveredDevices;
  assert.equal(device.name, 'COROS (Trail fox)');
  // The external_id comes from the account id COROS gives, never a label.
  assert.equal(device.external_id, env.gladys.externalIds('coros', '987654').device);
  const id = (key) => `${device.external_id}:${key}`;
  assert.equal(env.gladys.fake.lastState(id('last_workout_distance')), 12);
  assert.equal(env.gladys.fake.lastState(id('last_workout_duration')), 60);
  assert.equal(env.gladys.fake.lastState(id('week_workouts')), 1, 'the 10-day-old ride is out');
  assert.equal(env.gladys.fake.lastState(id('hrv_last_night')), 56);
  const sport = env.gladys.fake.states.find(
    (s) => s.device_feature_external_id === id('last_workout_sport'),
  );
  assert.equal(sport.text, 'Running');
  assert.deepEqual(env.gladys.fake.connectionStatus, { connected: true });
});

test('the first sync learns the existing workouts without firing new_workout', async () => {
  const env = await setup({ config: COROS_CONFIG });
  await env.service.syncAll();
  assert.equal(env.gladys.fake.sceneEvents.length, 0);
});

test('a new workout fires new_workout once, with the declared data', async () => {
  const env = await setup({ config: COROS_CONFIG });
  await env.service.syncAll();
  env.cloud.coros.activities.unshift(
    corosActivity({ id: 'c-2', sportType: 204, startMs: NOW + HOUR, km: 31.5, minutes: 110 }),
  );
  env.clock.advance(HOUR);
  assert.equal(await env.service.poll(corosDevice(env)), true);
  env.clock.advance(HOUR);
  await env.service.poll(corosDevice(env));

  const events = env.gladys.fake.sceneEvents;
  assert.equal(events.length, 1, 'seen once, announced once');
  const [{ key, data }] = events;
  assert.equal(key, NEW_WORKOUT_TRIGGER);
  assert.equal(data.device, corosDevice(env).external_id);
  assert.equal(data.provider, 'coros');
  assert.equal(data.sport, 'mountain_biking');
  assert.equal(data.distance_km, 31.5);
  assert.equal(data.duration_minutes, 110);

  // The core keeps only the keys of the trigger's fields and variables.
  const trigger = manifest.scene_triggers.find((entry) => entry.key === NEW_WORKOUT_TRIGGER);
  const declared = [...trigger.fields, ...trigger.variables].map((entry) => entry.key);
  for (const [name, value] of Object.entries(data)) {
    assert.ok(declared.includes(name), `data.${name} is not declared, the core would drop it`);
    assert.ok(value === null || typeof value !== 'object', `data.${name} must be a primitive`);
  }
  const sports = trigger.fields.find((field) => field.key === 'sport').options;
  assert.ok(sports.some((option) => option.value === data.sport));
});

test('a workout synced late from an old trip is recorded silently', async () => {
  const env = await setup({ config: COROS_CONFIG });
  await env.service.syncAll();
  env.cloud.coros.activities.push(corosActivity({ id: 'c-late', startMs: NOW - 20 * DAY }));
  env.clock.advance(HOUR);
  await env.service.poll(corosDevice(env));
  assert.equal(env.gladys.fake.sceneEvents.length, 0);
});

test('the account is read at the refresh interval, not at every Gladys poll', async () => {
  const env = await setup({ config: { ...COROS_CONFIG, poll_frequency: 1800 } });
  await env.service.syncAll();
  const reads = () => env.cloud.callsTo('/activity/query').length;
  env.clock.advance(20 * 60 * 1000);
  assert.equal(await env.service.poll(corosDevice(env)), false);
  assert.equal(reads(), 1);
  env.clock.advance(10 * 60 * 1000);
  assert.equal(await env.service.poll(corosDevice(env)), true);
  assert.equal(reads(), 2);
  assert.equal(await env.service.poll({ external_id: 'ext:test-integration:unknown' }), false);
});

test('a restart neither repeats the events nor waits for the cloud to publish the device', async () => {
  const storage = createMemoryStorage();
  const first = await setup({ config: COROS_CONFIG, storage });
  await first.service.syncAll();

  const cloud = createFakeCloud();
  cloud.coros.validToken = 'unreachable-for-now';
  cloud.coros.passwordMd5 = 'cloud down';
  const second = await setup({ config: COROS_CONFIG, storage, cloud });
  // Published from the stored identity, before any request.
  assert.equal(second.service.devices().length, 1);
  assert.equal(second.service.devices()[0].external_id, first.service.devices()[0].external_id);

  const third = await setup({ config: COROS_CONFIG, storage });
  await third.service.syncAll();
  assert.equal(third.gladys.fake.sceneEvents.length, 0, 'the known workouts are not new');
  assert.equal(third.cloud.coros.logins, 0, 'the stored COROS session is reused');
});

test('a stored COROS session is never reused for another e-mail', async () => {
  const storage = createMemoryStorage();
  await (await setup({ config: COROS_CONFIG, storage })).service.syncAll();
  const env = await setup({
    config: { ...COROS_CONFIG, coros_email: 'other@example.com' },
    storage,
  });
  await env.service.syncAll();
  const call = env.cloud.calls[0];
  assert.match(call.url, /\/account\/login$/, 'signs in first instead of sending the old token');
});

test('account_disconnected fires once when the sign-in starts failing', async () => {
  const env = await setup({ config: COROS_CONFIG });
  await env.service.syncAll();
  // The user changed their password on the COROS side, and the session ended.
  env.cloud.coros.passwordMd5 = 'changed';
  env.cloud.coros.validToken = 'coros-token-2';
  env.clock.advance(2 * HOUR);
  await env.service.poll(corosDevice(env));
  env.clock.advance(2 * HOUR);
  await env.service.poll(corosDevice(env));

  const events = env.gladys.fake.sceneEvents.filter((e) => e.key === ACCOUNT_DISCONNECTED_TRIGGER);
  assert.equal(events.length, 1, 'one event per transition');
  assert.equal(events[0].data.provider, 'coros');
  assert.equal(events[0].data.device, corosDevice(env).external_id);
  assert.equal(env.cloud.coros.logins, 2, 'the refused password is not sent again');
  assert.deepEqual(env.gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.authFailed('COROS'),
  });
});

test('an outage is not a disconnection: no event, an "unreachable" status', async () => {
  const env = await setup({ config: COROS_CONFIG });
  await env.service.syncAll();
  env.cloud.fetch = async () => {
    throw new Error('ECONNRESET');
  };
  env.service.account('coros').client.fetch = env.cloud.fetch;
  env.clock.advance(2 * HOUR);
  await env.service.poll(corosDevice(env));
  assert.equal(env.gladys.fake.sceneEvents.length, 0);
  assert.deepEqual(env.gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.unreachable('COROS'),
  });
});

test('Suunto: before "Connect", no device and a status that says what to do', async () => {
  const env = await setup({ config: SUUNTO_CONFIG });
  await env.service.syncAll();
  assert.deepEqual(env.service.devices(), []);
  assert.deepEqual(env.gladys.fake.connectionStatus, {
    connected: false,
    message: MESSAGES.suuntoNotLinked,
  });
  assert.equal(env.cloud.calls.length, 0);
});

test('Suunto OAuth2: the callback stores the tokens off-schema and publishes the device', async () => {
  const env = await setup({ config: SUUNTO_CONFIG });
  await linkSuunto(env);
  assert.equal(env.gladys.fake.config.suunto_refresh_token, 'refresh-1');
  assert.ok(env.gladys.fake.config.suunto_access_token);
  const [device] = env.gladys.fake.discoveredDevices;
  assert.equal(device.name, 'Suunto (runner42)');
  const id = (key) => `${device.external_id}:${key}`;
  assert.equal(env.gladys.fake.lastState(id('steps_today')), 8421);
  assert.equal(env.gladys.fake.lastState(id('sleep_duration')), 7.5);
  assert.equal(env.gladys.fake.lastState(id('resources')), 64);
  assert.equal(env.gladys.fake.lastState(id('week_distance')), 40);
  assert.deepEqual(env.gladys.fake.connectionStatus, { connected: true });
});

test('Suunto OAuth2: an unknown state is refused', async () => {
  const env = await setup({ config: SUUNTO_CONFIG });
  await env.service.oauthAuthorizeUrl(SUUNTO_OAUTH_FIELD, REDIRECT_URI);
  await assert.rejects(
    env.service.oauthCallback(SUUNTO_OAUTH_FIELD, {
      code: 'c',
      state: 'forged',
      redirectUri: REDIRECT_URI,
    }),
    /expired authorization/,
  );
  assert.equal(env.cloud.callsTo('/oauth/token').length, 0);
});

test('Suunto OAuth2: "Connect" before saving the application is explained', async () => {
  const env = await setup();
  await assert.rejects(
    env.service.oauthAuthorizeUrl(SUUNTO_OAUTH_FIELD, REDIRECT_URI),
    new RegExp(MESSAGES.saveSuuntoAppFirst.en),
  );
});

test('Suunto quota: workouts every 2 hours at most, daily data every 6 hours', async () => {
  const env = await setup({ config: { ...SUUNTO_CONFIG, poll_frequency: 900 } });
  await linkSuunto(env);
  const device = { external_id: env.service.deviceIdOf(env.service.account('suunto')) };
  const workoutReads = () => env.cloud.callsTo('/v2/workouts').length;
  const dailyReads = () => env.cloud.callsTo('/247samples/sleep').length;
  assert.equal(workoutReads(), 1);

  env.clock.advance(HOUR);
  assert.equal(await env.service.poll(device), false, '15 min asked, 2 h enforced');
  for (let hours = 1; hours < 6; hours += 1) {
    env.clock.advance(HOUR);
    await env.service.poll(device);
  }
  assert.equal(workoutReads(), 4, 'at 0, 2, 4 and 6 hours');
  assert.equal(dailyReads(), 2, 'at 0 and 6 hours');
});

test('Suunto: daily data outside the subscription keeps the workouts flowing', async () => {
  const cloud = createFakeCloud();
  cloud.suunto.dailyStatus = 403;
  const env = await setup({ config: SUUNTO_CONFIG, cloud });
  await linkSuunto(env);
  const account = env.service.account('suunto');
  assert.equal(account.snapshot.connected, true);
  assert.equal(account.lastWorkout.id, 'w-last');
  assert.match(account.snapshot.dailyError, /403/);
  assert.deepEqual(env.gladys.fake.connectionStatus, { connected: true });
});

test('the configuration echo of the stored tokens keeps the running client', async () => {
  const env = await setup({ config: SUUNTO_CONFIG });
  await linkSuunto(env);
  const client = env.service.account('suunto').client;
  env.service.configure({ ...env.gladys.fake.config });
  assert.equal(env.service.account('suunto').client, client);
  env.service.configure({ ...env.gladys.fake.config, suunto_client_id: 'another-app' });
  assert.notEqual(env.service.account('suunto').client, client);
});

test('both brands at once: two devices', async () => {
  const env = await setup({ config: { ...SUUNTO_CONFIG, ...COROS_CONFIG } });
  await linkSuunto(env);
  await env.service.syncAll();
  assert.deepEqual(env.gladys.fake.discoveredDevices.map((device) => device.name).sort(), [
    'COROS (Trail fox)',
    'Suunto (runner42)',
  ]);
});

test('"Test the connection" describes each account, and the Suunto redirect URI', async () => {
  const env = await setup({ config: { ...SUUNTO_CONFIG, ...COROS_CONFIG } });
  await env.service.oauthAuthorizeUrl(SUUNTO_OAUTH_FIELD, REDIRECT_URI);
  const message = await env.service.testConnection();
  for (const language of ['en', 'fr', 'de', 'es']) {
    assert.ok(message[language].includes(REDIRECT_URI), `${language}: redirect URI`);
    assert.ok(message[language].includes('COROS (Trail fox)'), `${language}: COROS account`);
  }
  assert.match(message.en, /2 workouts in 30 days\. Last: Running 12 km, 60 min/);
  assert.match(message.fr, /2 séances sur 30 jours\. Dernière : Course à pied 12 km/);

  const empty = await setup();
  assert.deepEqual(await empty.service.testConnection(), MESSAGES.notConfigured);
});

test('a refused Suunto refresh token fires account_disconnected', async () => {
  const env = await setup({ config: SUUNTO_CONFIG });
  await linkSuunto(env);
  const account = env.service.account('suunto');
  account.client.tokens.expiresAt = 0;
  env.cloud.suunto.refreshRefused = true;
  env.cloud.suunto.workouts.push(suuntoWorkout({ key: 'w-new', startMs: NOW }));
  env.clock.advance(3 * HOUR);
  await env.service.poll({ external_id: env.service.deviceIdOf(account) });
  const [event] = env.gladys.fake.sceneEvents;
  assert.equal(event.key, ACCOUNT_DISCONNECTED_TRIGGER);
  assert.equal(event.data.provider, 'suunto');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { buildDiscoveredDevices, findAccountByDevice } from '../src/devices/index.js';
import { FEATURES, buildWatchStates, featuresOf } from '../src/devices/watch.js';

const gladys = createFakeGladys();

// Minimal accounts, shaped like src/accounts.js exposes them.
function fakeAccount(provider, identity, snapshot = {}) {
  return {
    provider,
    identity,
    lastWorkout: snapshot.workouts?.[0] ?? null,
    week: { count: 2, distanceKm: 40, durationHours: 2.1 },
    snapshot: { workouts: [], daily: {}, lastSync: null, ...snapshot },
  };
}

const suunto = fakeAccount('suunto', { platformId: 'runner42', name: 'runner42' });
const coros = fakeAccount('coros', { platformId: '987654', name: 'Trail fox' });
const pending = fakeAccount('suunto', null);

test('one device per account whose identity is known', () => {
  const devices = buildDiscoveredDevices(gladys, [suunto, coros, pending]);
  assert.deepEqual(
    devices.map((device) => device.name),
    ['Suunto (runner42)', 'COROS (Trail fox)'],
  );
});

test('the external_id comes from the account id of the cloud', () => {
  const [device] = buildDiscoveredDevices(gladys, [coros]);
  assert.equal(device.external_id, gladys.externalIds('coros', '987654').device);
  assert.equal(findAccountByDevice(gladys, [suunto, coros], device.external_id), coros);
  assert.equal(
    findAccountByDevice(gladys, [suunto, coros], 'ext:test-integration:nope'),
    undefined,
  );
});

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks it like the host API: external_id prefix, known
  // category/type/unit, poll_frequency, and the NOT NULL feature columns.
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, [suunto, coros]));
  assert.equal(fresh.fake.discoveredDevices.length, 2);
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const device of buildDiscoveredDevices(gladys, [suunto, coros])) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(feature.read_only, true, `${where}: read_only`);
      assert.equal(feature.has_feedback, false, `${where}: has_feedback`);
    }
  }
});

test('the devices are polled once a minute (the scheduler skips the extra polls)', () => {
  for (const device of buildDiscoveredDevices(gladys, [suunto, coros])) {
    assert.equal(device.poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
    assert.equal(device.should_poll, true);
  }
});

test('feature keys are unique, and each brand gets its own extras', () => {
  const keys = FEATURES.map((feature) => feature.key);
  assert.equal(new Set(keys).size, keys.length);
  const suuntoKeys = featuresOf('suunto').map((feature) => feature.key);
  const corosKeys = featuresOf('coros').map((feature) => feature.key);
  assert.ok(suuntoKeys.includes('steps_today') && !corosKeys.includes('steps_today'));
  assert.ok(corosKeys.includes('hrv_last_night') && !suuntoKeys.includes('hrv_last_night'));
});

test('states: numbers, a text for the sport, nothing for an unknown value', async () => {
  const account = fakeAccount(
    'coros',
    { platformId: '987654', name: 'Trail fox' },
    {
      lastSync: '2026-12-07T10:00:00.000Z',
      daily: { hrvLastNight: 56, hrvAverage: null },
      workouts: [
        {
          id: 'c-1',
          sport: 'running',
          start: '2026-12-05T10:00:00.000Z',
          distanceKm: 12,
          durationMinutes: 60,
          calories: 650,
          avgHeartRate: null,
        },
      ],
    },
  );
  const states = buildWatchStates(gladys, account);
  const byKey = Object.fromEntries(
    states.map((state) => [state.device_feature_external_id.split(':').at(-1), state]),
  );
  assert.deepEqual(byKey.last_workout_sport, {
    device_feature_external_id: byKey.last_workout_sport.device_feature_external_id,
    text: 'Running',
  });
  assert.equal(byKey.last_workout_distance.state, 12);
  assert.equal(byKey.hrv_last_night.state, 56);
  assert.equal(byKey.hrv_average, undefined, 'no value, no state');
  assert.equal(byKey.last_workout_heart_rate, undefined);
  assert.equal(byKey.week_workouts.state, 2);
  // Gladys accepts them.
  await gladys.publishStates(states);
  assert.deepEqual(buildWatchStates(gladys, pending), []);
});

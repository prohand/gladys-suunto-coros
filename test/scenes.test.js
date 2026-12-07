import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { createService } from '../src/service.js';
import { createMemoryStorage } from '../src/storage.js';
import {
  COROS_CONFIG,
  HOUR,
  NOW,
  corosActivity,
  createClock,
  createFakeCloud,
} from './fixtures.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declaredOutputs = (key) =>
  manifest.scene_actions.find((entry) => entry.key === key).outputs.map((output) => output.key);

async function setup() {
  const gladys = createFakeGladys({ config: COROS_CONFIG });
  const cloud = createFakeCloud();
  const clock = createClock();
  const service = createService({
    gladys,
    storage: createMemoryStorage(),
    fetch: cloud.fetch,
    now: clock.fn,
  });
  await service.init();
  service.configure(COROS_CONFIG);
  return { gladys, cloud, clock, service };
}

function assertDeclared(key, outputs) {
  for (const [name, value] of Object.entries(outputs)) {
    assert.ok(declaredOutputs(key).includes(name), `output "${name}" is not declared`);
    assert.ok(value === null || typeof value !== 'object', `output "${name}" must be a scalar`);
  }
}

test('sync_now reads the account now and reports the new workouts', async () => {
  const env = await setup();
  await env.service.syncAll();
  env.cloud.coros.activities.unshift(corosActivity({ id: 'c-9', startMs: NOW + HOUR, km: 50 }));
  env.clock.advance(5 * 60 * 1000); // way before the refresh interval
  const outputs = await SCENE_ACTIONS.sync_now(env.service, { fields: {} });
  assert.deepEqual(outputs, {
    new_workouts: 1,
    last_workout_sport: 'cycling',
    last_workout_distance_km: 50,
  });
  assertDeclared('sync_now', outputs);
  assert.equal(env.gladys.fake.sceneEvents.length, 1, 'the new workout is announced too');
});

test('sync_now on one device, and on an unknown one', async () => {
  const env = await setup();
  await env.service.syncAll();
  env.clock.advance(5 * 60 * 1000);
  const device = env.service.deviceIdOf(env.service.account('coros'));
  const outputs = await SCENE_ACTIONS.sync_now(env.service, { fields: { device } });
  assert.equal(outputs.new_workouts, 0);
  await assert.rejects(
    SCENE_ACTIONS.sync_now(env.service, { fields: { device: 'ext:test-integration:x' } }),
    /Unknown device/,
  );
});

test('get_last_workout returns the last workout and the 7-day totals', async () => {
  const env = await setup();
  await env.service.syncAll();
  const device = env.service.deviceIdOf(env.service.account('coros'));
  const outputs = await SCENE_ACTIONS.get_last_workout(env.service, { fields: { device } });
  assert.deepEqual(outputs, {
    found: true,
    sport: 'running',
    name: 'Morning ride',
    distance_km: 12,
    duration_minutes: 60,
    calories: 900,
    avg_heart_rate: 132,
    start_time: new Date(NOW - 2 * 24 * HOUR).toISOString(),
    week_workouts: 1,
    week_distance_km: 12,
  });
  assertDeclared('get_last_workout', outputs);
});

test('get_last_workout reads the cloud once if nothing was read yet', async () => {
  const env = await setup();
  // A device known from a previous run, the account not read since the start.
  await env.service.syncAll();
  const device = env.service.deviceIdOf(env.service.account('coros'));
  env.service.account('coros').snapshot.lastSync = null;
  env.clock.advance(HOUR);
  await SCENE_ACTIONS.get_last_workout(env.service, { fields: { device } });
  assert.equal(env.cloud.callsTo('/activity/query').length, 2);
});

test('get_last_workout without any workout says so through `found`', async () => {
  const env = await setup();
  env.cloud.coros.activities = [];
  await env.service.syncAll();
  const device = env.service.deviceIdOf(env.service.account('coros'));
  const outputs = await SCENE_ACTIONS.get_last_workout(env.service, { fields: { device } });
  assert.equal(outputs.found, false);
  assert.equal(outputs.week_workouts, 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { MESSAGES } from '../src/messages.js';
import { createService } from '../src/service.js';
import { createMemoryStorage } from '../src/storage.js';
import { TRAINING_SUMMARY_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import {
  COROS_CONFIG,
  HOUR,
  NOW,
  SUUNTO_CONFIG,
  corosActivity,
  createClock,
  createFakeCloud,
} from './fixtures.js';

const widget = WIDGETS[TRAINING_SUMMARY_WIDGET];

async function setup(config) {
  const gladys = createFakeGladys({ config });
  const cloud = createFakeCloud();
  const clock = createClock();
  const service = createService({
    gladys,
    storage: createMemoryStorage(),
    fetch: cloud.fetch,
    now: clock.fn,
  });
  await service.init();
  service.configure(config);
  return { gladys, cloud, clock, service };
}

const getContent = (service, settings = {}, language = 'en') =>
  widget.get(service, { settings, language, units: 'metric' });

test('the content of a synced account is rendered exactly as sent', async () => {
  const env = await setup(COROS_CONFIG);
  await env.service.syncAll();
  for (const language of ['en', 'fr', 'de', 'es']) {
    // [] = nothing the core would drop, truncate or trim to the content budget.
    assert.deepEqual(validateWidgetContent(await getContent(env.service, {}, language)), []);
  }
});

test('the tiles are live, bound to features the device publishes', async () => {
  const env = await setup(COROS_CONFIG);
  await env.service.syncAll();
  const featureIds = new Set(
    env.service.devices().flatMap((device) => device.features.map((f) => f.external_id)),
  );
  const tiles = (await getContent(env.service)).components.filter((c) => c.type === 'value');
  assert.equal(tiles.length, 4);
  for (const tile of tiles) {
    assert.ok(featureIds.has(tile.device_feature), `unknown feature ${tile.device_feature}`);
  }
});

test('the last workouts are listed, in the user language', async () => {
  const env = await setup(COROS_CONFIG);
  await env.service.syncAll();
  const content = await getContent(env.service, {}, 'fr');
  const list = content.components.find((c) => c.type === 'card-list');
  assert.equal(list.items.length, 2);
  assert.equal(list.items[0].title, 'Course à pied · 12 km');
  assert.equal(list.items[0].subtitle, 'Morning ride — 60 min · 900 kcal · 132 bpm');
});

test('the chosen device is shown, with its brand tiles', async () => {
  const env = await setup({ ...SUUNTO_CONFIG, ...COROS_CONFIG });
  await env.service.syncAll();
  const device = env.service.deviceIdOf(env.service.account('coros'));
  const content = await getContent(env.service, { device });
  assert.equal(content.components[0].text, 'COROS · Trail fox');
});

test('empty states: nothing configured, Suunto not connected, no workout', async () => {
  const none = await setup({});
  const empty = await getContent(none.service);
  assert.deepEqual(validateWidgetContent(empty), []);
  assert.deepEqual(empty.components[0].text, MESSAGES.notConfigured);

  const suunto = await setup(SUUNTO_CONFIG);
  const notLinked = await getContent(suunto.service);
  assert.deepEqual(validateWidgetContent(notLinked), []);
  assert.deepEqual(notLinked.components[1].text, MESSAGES.suuntoNotLinked);

  const idle = await setup(COROS_CONFIG);
  idle.cloud.coros.activities = [];
  await idle.service.syncAll();
  const noWorkout = await getContent(idle.service);
  assert.deepEqual(validateWidgetContent(noWorkout), []);
  assert.ok(!noWorkout.components.some((c) => c.type === 'card-list'));
});

test('the sync button syncs the account and answers a short toast', async () => {
  const env = await setup(COROS_CONFIG);
  await env.service.syncAll();
  const button = (await getContent(env.service)).components.find((c) => c.type === 'button');

  // Right after a sync: the manual floor applies.
  const upToDate = await widget.action(env.service, {
    actionKey: button.action.key,
    params: button.action.params,
  });
  assert.deepEqual(upToDate, MESSAGES.upToDate);

  env.cloud.coros.activities.unshift(corosActivity({ id: 'c-7', startMs: NOW + HOUR }));
  env.clock.advance(2 * 60 * 1000);
  const toast = await widget.action(env.service, {
    actionKey: button.action.key,
    params: button.action.params,
  });
  assert.deepEqual(toast, MESSAGES.synced(1));
  for (const text of Object.values(toast)) {
    assert.ok(text.length <= 200, 'toasts are capped at 200 characters');
  }
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const env = await setup(COROS_CONFIG);
  await assert.rejects(
    widget.action(env.service, { actionKey: 'unknown', params: {} }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget, and a sync does it too', async () => {
  const fresh = createFakeGladys();
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, Object.keys(WIDGETS));

  const env = await setup(COROS_CONFIG);
  await env.service.syncAll();
  assert.ok(env.gladys.fake.widgetRefreshes.includes(TRAINING_SUMMARY_WIDGET));
});

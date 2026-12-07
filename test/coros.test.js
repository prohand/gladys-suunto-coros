import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthError } from '../src/http.js';
import {
  CorosClient,
  corosDay,
  normalizeCorosActivity,
  parseCorosHrv,
} from '../src/providers/coros.js';
import { COROS_CONFIG, DAY, NOW, corosActivity, createClock, createFakeCloud } from './fixtures.js';

function makeClient(cloud, { password = COROS_CONFIG.coros_password, session } = {}) {
  const sessions = [];
  const client = new CorosClient({
    email: COROS_CONFIG.coros_email,
    password,
    region: 'eu',
    session,
    onSession: async (next) => sessions.push(next),
    fetch: cloud.fetch,
    now: createClock().fn,
  });
  return { client, sessions };
}

test('the login sends the MD5 of the password, never the password itself', async () => {
  const cloud = createFakeCloud();
  const { client, sessions } = makeClient(cloud);
  assert.deepEqual(await client.getIdentity(), { platformId: '987654', name: 'Trail fox' });
  const body = JSON.parse(cloud.callsTo('/account/login')[0].init.body);
  assert.equal(body.account, COROS_CONFIG.coros_email);
  assert.equal(body.accountType, 2);
  assert.equal(body.pwd, cloud.coros.passwordMd5);
  assert.ok(!cloud.calls.some((call) => String(call.init.body).includes('p4ss word')));
  assert.deepEqual(sessions, [
    { accessToken: 'coros-token-1', userId: '987654', nickname: 'Trail fox' },
  ]);
});

test('a stored session is reused without signing in again', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud, {
    session: { accessToken: 'coros-token-1', userId: '987654' },
  });
  await client.getWorkouts(NOW - 30 * DAY);
  assert.equal(cloud.coros.logins, 0);
  const call = cloud.callsTo('/activity/query')[0];
  assert.equal(call.init.headers.accessToken, 'coros-token-1');
  assert.equal(call.init.headers.yfheader, JSON.stringify({ userId: '987654' }));
});

test('an ended session (signed in elsewhere) signs in again once', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud, { session: { accessToken: 'stale', userId: '987654' } });
  const workouts = await client.getWorkouts(NOW - 30 * DAY);
  assert.equal(cloud.coros.logins, 1);
  assert.equal(workouts.length, 2);
});

test('a refused password is never sent again by the same client', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud, { password: 'wrong' });
  await assert.rejects(client.getWorkouts(NOW - DAY), AuthError);
  await assert.rejects(client.getWorkouts(NOW - DAY), AuthError);
  assert.equal(cloud.coros.logins, 1, 'one attempt only: the account is not locked out');
});

test('activities are read over the window, newest first', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud);
  const workouts = await client.getWorkouts(NOW - 30 * DAY);
  assert.deepEqual(
    workouts.map((workout) => workout.id),
    ['c-1', 'c-0'],
  );
  const query = new URL(cloud.callsTo('/activity/query')[0].url).searchParams;
  assert.equal(query.get('startDay'), corosDay(new Date(NOW - 30 * DAY)));
  assert.equal(query.get('endDay'), '20261207');
  assert.equal(query.get('pageNumber'), '1');
});

test('an activity is normalized into the shared shape', () => {
  assert.deepEqual(
    normalizeCorosActivity(
      corosActivity({
        id: 'x',
        sportType: 102,
        startMs: NOW,
        minutes: 125,
        km: 25.456,
        kcal: 1500,
      }),
    ),
    {
      id: 'x',
      sport: 'trail_running',
      name: 'Morning ride',
      start: new Date(NOW).toISOString(),
      durationMinutes: 125,
      distanceKm: 25.46,
      calories: 1500,
      avgHeartRate: 132,
      maxHeartRate: 160,
    },
  );
  assert.equal(normalizeCorosActivity({ labelId: 'y', sportType: 12345 }).sport, 'other');
});

test('overnight HRV: last night and the average of the listed nights', async () => {
  const { client } = makeClient(createFakeCloud());
  assert.deepEqual(await client.getDaily(), { hrvLastNight: 56, hrvAverage: 52 });
  // A watch that does not record HRV answers an empty list: no value.
  assert.deepEqual(
    parseCorosHrv({ data: { summaryInfo: { sleepHrvData: { sleepHrvList: [] } } } }),
    {
      hrvLastNight: null,
      hrvAverage: null,
    },
  );
});

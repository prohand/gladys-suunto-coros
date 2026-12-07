import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthError } from '../src/http.js';
import { SuuntoClient, decodeJwtPayload, normalizeSuuntoWorkout } from '../src/providers/suunto.js';
import { DAY, NOW, createClock, createFakeCloud, fakeJwt, suuntoWorkout } from './fixtures.js';

function makeClient(cloud, clock, tokens = {}) {
  const saved = [];
  const client = new SuuntoClient({
    clientId: 'gladys-app',
    clientSecret: 'client-secret',
    subscriptionKey: 'sub-key',
    tokens,
    onTokens: async (next) => saved.push(next),
    fetch: cloud.fetch,
    now: clock.fn,
  });
  return { client, saved };
}

test('the authorize URL carries the client id, the redirect URI and the state', () => {
  const { client } = makeClient(createFakeCloud(), createClock());
  const url = new URL(client.authorizeUrl('https://gladys.local/callback', 'abc'));
  assert.equal(url.origin + url.pathname, 'https://cloudapi-oauth.suunto.com/oauth/authorize');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), 'gladys-app');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://gladys.local/callback');
  assert.equal(url.searchParams.get('state'), 'abc');
});

test('the code exchange authenticates the client with HTTP Basic and stores the tokens', async () => {
  const cloud = createFakeCloud();
  const { client, saved } = makeClient(cloud, createClock());
  assert.equal(client.linked, false);
  await client.exchangeCode('the-code', 'https://gladys.local/callback');
  const [call] = cloud.callsTo('/oauth/token');
  const form = new URLSearchParams(call.init.body);
  assert.equal(form.get('grant_type'), 'authorization_code');
  assert.equal(form.get('code'), 'the-code');
  assert.equal(form.get('redirect_uri'), 'https://gladys.local/callback');
  assert.equal(saved.length, 1);
  assert.equal(saved[0].refreshToken, 'refresh-1');
  assert.equal(saved[0].expiresAt, NOW + 86400 * 1000);
  assert.equal(client.linked, true);
});

test('the account identity is the user claim of the access token', async () => {
  const { client } = makeClient(createFakeCloud(), createClock());
  await client.exchangeCode('code', 'https://gladys.local/callback');
  assert.deepEqual(await client.getIdentity(), { platformId: 'runner42', name: 'runner42' });
  assert.deepEqual(decodeJwtPayload(fakeJwt({ user: 'x' })), { user: 'x' });
  assert.deepEqual(decodeJwtPayload('not a token'), {});
});

test('an expired access token is refreshed before the request', async () => {
  const cloud = createFakeCloud();
  const clock = createClock();
  const { client, saved } = makeClient(cloud, clock, {
    accessToken: fakeJwt({ user: 'runner42' }),
    refreshToken: 'refresh-0',
    expiresAt: NOW - 1000,
  });
  await client.getWorkouts(NOW - 30 * DAY);
  const refresh = new URLSearchParams(cloud.callsTo('/oauth/token')[0].init.body);
  assert.equal(refresh.get('grant_type'), 'refresh_token');
  assert.equal(refresh.get('refresh_token'), 'refresh-0');
  assert.equal(saved.length, 1, 'the new tokens are persisted');
});

test('a refused refresh token is an AuthError: the user must connect again', async () => {
  const cloud = createFakeCloud();
  cloud.suunto.refreshRefused = true;
  const { client } = makeClient(cloud, createClock(), {
    refreshToken: 'revoked',
    expiresAt: 0,
  });
  await assert.rejects(client.getWorkouts(NOW - DAY), AuthError);
});

test('a client never connected refuses to read, without any request', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud, createClock());
  await assert.rejects(client.getWorkouts(NOW - DAY), AuthError);
  assert.equal(cloud.calls.length, 0);
});

test('workouts are read with the subscription key and sorted newest first', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud, createClock());
  await client.exchangeCode('code', 'https://gladys.local/callback');
  const workouts = await client.getWorkouts(NOW - 30 * DAY);
  assert.deepEqual(
    workouts.map((workout) => workout.id),
    ['w-last', 'w-old'],
  );
  const call = cloud.callsTo('/v2/workouts')[0];
  assert.equal(call.init.headers['Ocp-Apim-Subscription-Key'], 'sub-key');
  assert.match(call.init.headers.Authorization, /^Bearer /);
  assert.equal(new URL(call.url).searchParams.get('since'), String(NOW - 30 * DAY));
});

test('a workout is normalized into the shared shape', () => {
  const workout = normalizeSuuntoWorkout(
    suuntoWorkout({ key: 'k', activityId: 22, startMs: NOW, minutes: 95, km: 21.0975, kcal: 1400 }),
  );
  assert.deepEqual(workout, {
    id: 'k',
    sport: 'trail_running',
    name: null,
    start: new Date(NOW).toISOString(),
    durationMinutes: 95,
    distanceKm: 21.1,
    calories: 1400,
    avgHeartRate: 145,
    maxHeartRate: 172,
  });
  // A workout without heart rate (strap off) reports 0 bpm: no value.
  const noHr = normalizeSuuntoWorkout({ ...suuntoWorkout({ key: 'n', startMs: NOW }), hrdata: {} });
  assert.equal(noHr.avgHeartRate, null);
  assert.equal(normalizeSuuntoWorkout({ workoutKey: 'u', activityId: 999 }).sport, 'other');
});

test('the daily data: steps, active calories, last night (not the nap) and resources', async () => {
  const { client } = makeClient(createFakeCloud(), createClock());
  await client.exchangeCode('code', 'https://gladys.local/callback');
  assert.deepEqual(await client.getDaily(), {
    steps: 8421,
    calories: 512,
    sleepHours: 7.5,
    sleepQuality: 81,
    resources: 64,
  });
});

test('a revoked access token is refreshed once and the request retried', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud, createClock(), {
    accessToken: fakeJwt({ user: 'runner42' }),
    refreshToken: 'refresh-0',
    expiresAt: NOW + DAY,
  });
  let first = true;
  const realFetch = cloud.fetch;
  client.fetch = async (url, init) => {
    if (first && url.includes('/v2/workouts')) {
      first = false;
      return { ok: false, status: 401, text: async () => '' };
    }
    return realFetch(url, init);
  };
  const workouts = await client.getWorkouts(NOW - 30 * DAY);
  assert.equal(workouts.length, 2);
  assert.equal(cloud.callsTo('/oauth/token').length, 1);
});

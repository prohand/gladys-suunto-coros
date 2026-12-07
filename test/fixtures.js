// -----------------------------------------------------------------------------
// Test fixtures: a fake Suunto + COROS cloud behind an injected `fetch`, so the
// tests never touch the network. Each handler answers like the real service
// (paths, envelopes, codes); the tests tweak `cloud.suunto` / `cloud.coros`
// to simulate new workouts, expired sessions or outages.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';

export const NOW = Date.parse('2026-12-07T10:00:00Z');
export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

export const SUUNTO_CONFIG = {
  suunto_client_id: 'gladys-app',
  suunto_client_secret: 'client-secret',
  suunto_subscription_key: 'sub-key',
};

export const COROS_CONFIG = {
  coros_email: 'runner@example.com',
  coros_password: 'p4ss word',
  coros_region: 'eu',
};

/** A JWT-shaped token carrying the claims (unsigned: the client only decodes it). */
export function fakeJwt(claims) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none' })}.${part(claims)}.sig`;
}

export function suuntoWorkout({ key, activityId = 1, startMs, minutes = 50, km = 10, kcal = 600 }) {
  return {
    workoutKey: key,
    activityId,
    startTime: startMs,
    totalTime: minutes * 60,
    totalDistance: km * 1000,
    energyConsumption: kcal,
    hrdata: { avg: 145, hrmax: 172 },
  };
}

export function corosActivity({ id, sportType = 200, startMs, minutes = 90, km = 40, kcal = 900 }) {
  return {
    labelId: id,
    sportType,
    name: 'Morning ride',
    startTime: Math.round(startMs / 1000),
    totalTime: minutes * 60,
    distance: km * 1000,
    calorie: kcal * 1000,
    avgHr: 132,
    maxHr: 160,
  };
}

const json = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
});

/**
 * Fake cloud. `cloud.fetch` is the injected fetch; `cloud.calls` records every
 * request ({ url, init }).
 */
export function createFakeCloud() {
  const cloud = {
    calls: [],
    suunto: {
      username: 'runner42',
      tokenCounter: 0,
      refreshRefused: false,
      workoutsStatus: 200,
      dailyStatus: 200,
      workouts: [
        suuntoWorkout({ key: 'w-old', activityId: 2, startMs: NOW - 3 * DAY, km: 30, minutes: 75 }),
        suuntoWorkout({ key: 'w-last', activityId: 1, startMs: NOW - DAY }),
      ],
      stats: [
        { Name: 'StepCount', Sources: [{ Samples: [{ TimeISO8601: '2026-12-07', Value: 8421 }] }] },
        {
          Name: 'EnergyConsumption',
          Sources: [{ Samples: [{ TimeISO8601: '2026-12-07', Value: 4186.8 * 512 }] }],
        },
      ],
      sleep: [
        {
          timestamp: '2026-12-06T22:30:00Z',
          entryData: { Duration: 7.5 * 3600, SleepQualityScore: 81 },
        },
        { timestamp: '2026-12-07T13:00:00Z', entryData: { Duration: 1200, IsNap: true } },
      ],
      recovery: [
        { timestamp: '2026-12-07T08:00:00Z', entryData: { Balance: 0.42 } },
        { timestamp: '2026-12-07T09:30:00Z', entryData: { Balance: 0.64 } },
      ],
    },
    coros: {
      userId: '987654',
      nickname: 'Trail fox',
      passwordMd5: createHash('md5').update(COROS_CONFIG.coros_password).digest('hex'),
      validToken: 'coros-token-1',
      logins: 0,
      activities: [
        corosActivity({ id: 'c-1', sportType: 100, startMs: NOW - 2 * DAY, km: 12, minutes: 60 }),
        corosActivity({ id: 'c-0', startMs: NOW - 10 * DAY }),
      ],
      hrv: [{ avgSleepHrv: 48 }, { avgSleepHrv: 52 }, { avgSleepHrv: 56 }],
    },
  };

  cloud.fetch = async (url, init = {}) => {
    cloud.calls.push({ url, init });
    const { hostname, pathname, searchParams } = new URL(url);
    const headers = init.headers ?? {};

    if (hostname === 'cloudapi-oauth.suunto.com' && pathname === '/oauth/token') {
      const expected = Buffer.from('gladys-app:client-secret').toString('base64');
      if (headers.Authorization !== `Basic ${expected}`) {
        return json(401, { error: 'invalid_client' });
      }
      const form = new URLSearchParams(init.body);
      if (form.get('grant_type') === 'refresh_token' && cloud.suunto.refreshRefused) {
        return json(400, { error: 'invalid_grant' });
      }
      cloud.suunto.tokenCounter += 1;
      return json(200, {
        access_token: fakeJwt({ user: cloud.suunto.username, n: cloud.suunto.tokenCounter }),
        refresh_token: `refresh-${cloud.suunto.tokenCounter}`,
        expires_in: 86400,
        token_type: 'bearer',
      });
    }

    if (hostname === 'cloudapi.suunto.com') {
      if (headers['Ocp-Apim-Subscription-Key'] !== 'sub-key' || !headers.Authorization) {
        return json(401, {});
      }
      if (pathname === '/v2/workouts') {
        if (cloud.suunto.workoutsStatus !== 200) {
          return json(cloud.suunto.workoutsStatus, {});
        }
        const since = Number(searchParams.get('since'));
        return json(200, {
          error: null,
          payload: cloud.suunto.workouts.filter((workout) => workout.startTime >= since),
        });
      }
      if (cloud.suunto.dailyStatus !== 200) {
        return json(cloud.suunto.dailyStatus, {});
      }
      if (pathname === '/247/daily-activity-statistics') {
        return json(200, cloud.suunto.stats);
      }
      if (pathname === '/247samples/sleep') {
        return json(200, cloud.suunto.sleep);
      }
      if (pathname === '/247samples/recovery') {
        return json(200, cloud.suunto.recovery);
      }
    }

    if (hostname === 'teameuapi.coros.com') {
      if (pathname === '/account/login') {
        const body = JSON.parse(init.body);
        cloud.coros.logins += 1;
        if (body.account !== COROS_CONFIG.coros_email || body.pwd !== cloud.coros.passwordMd5) {
          return json(200, { result: '1030', message: 'Incorrect password' });
        }
        return json(200, {
          result: '0000',
          data: {
            accessToken: cloud.coros.validToken,
            userId: cloud.coros.userId,
            nickname: cloud.coros.nickname,
          },
        });
      }
      if (headers.accessToken !== cloud.coros.validToken) {
        return json(200, { result: '1019', message: 'Access token is invalid' });
      }
      if (pathname === '/activity/query') {
        return json(200, { result: '0000', data: { dataList: cloud.coros.activities } });
      }
      if (pathname === '/dashboard/query') {
        return json(200, {
          result: '0000',
          data: { summaryInfo: { sleepHrvData: { sleepHrvList: cloud.coros.hrv } } },
        });
      }
    }

    return json(404, { message: `no fake route for ${url}` });
  };

  cloud.callsTo = (fragment) => cloud.calls.filter((call) => call.url.includes(fragment));
  return cloud;
}

/** A controllable clock. */
export function createClock(start = NOW) {
  const clock = { now: start };
  clock.fn = () => clock.now;
  clock.advance = (ms) => {
    clock.now += ms;
  };
  return clock;
}

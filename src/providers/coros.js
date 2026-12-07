// -----------------------------------------------------------------------------
// COROS: the Training Hub web API (the one behind https://training.coros.com).
//
// COROS has no public API for individuals: like the Home Assistant community
// integrations, this client signs in with the account e-mail and password
// (the password travels MD5-hashed, as the Training Hub website sends it).
//
//   login       POST {region}/account/login  { account, accountType: 2, pwd: md5(pwd) }
//   activities  GET  {region}/activity/query?startDay=YYYYMMDD&endDay=YYYYMMDD&pageNumber&size
//   dashboard   GET  {region}/dashboard/query   (overnight HRV)
//
// Every answer carries `result`: "0000" is a success, anything else on a data
// request means the session ended (COROS keeps ONE session per account: signing
// in to the Training Hub website ends ours, and ours ends the website's). The
// client then signs in again once.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { AuthError, CloudError, requestJson } from '../http.js';
import { corosSport } from '../sports.js';

export const COROS_BASE_URLS = {
  eu: 'https://teameuapi.coros.com',
  us: 'https://teamapi.coros.com',
  cn: 'https://teamcnapi.coros.com',
};

const SERVICE = 'COROS';
const SUCCESS = '0000';
// The servers refuse requests without a browser User-Agent, with the same
// error as an expired token.
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const PAGE_SIZE = 100;
const MAX_PAGES = 5;

const md5 = (value) => createHash('md5').update(value).digest('hex');

const positive = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

// YYYYMMDD of a date, in UTC like the rest of the integration.
export const corosDay = (date) => date.toISOString().slice(0, 10).replaceAll('-', '');

/** Normalize one activity of `/activity/query` into the shared shape. */
export function normalizeCorosActivity(raw) {
  const startSeconds = Number(raw.startTime);
  const duration = positive(raw.totalTime) ?? positive(raw.workoutTime) ?? 0;
  const distance = positive(raw.distance) ?? 0;
  const calories = positive(raw.calorie);
  const avgHr = positive(raw.avgHr);
  const maxHr = positive(raw.maxHr);
  return {
    id: String(raw.labelId ?? startSeconds),
    sport: corosSport(Number(raw.sportType)),
    name: typeof raw.name === 'string' && raw.name ? raw.name : null,
    start: Number.isFinite(startSeconds) ? new Date(startSeconds * 1000).toISOString() : null,
    durationMinutes: Math.round(duration / 60),
    distanceKm: Math.round(distance / 10) / 100,
    // Training Hub reports small calories (cal): / 1000 for kcal.
    calories: calories === null ? 0 : Math.round(calories / 1000),
    avgHeartRate: avgHr === null ? null : Math.round(avgHr),
    maxHeartRate: maxHr === null ? null : Math.round(maxHr),
  };
}

/** Overnight HRV from `/dashboard/query`: last night and the average of the listed nights. */
export function parseCorosHrv(body) {
  const nights = body?.data?.summaryInfo?.sleepHrvData?.sleepHrvList ?? [];
  const readings = (Array.isArray(nights) ? nights : [])
    .map((night) => positive(night?.avgSleepHrv))
    .filter((value) => value !== null);
  if (readings.length === 0) {
    return { hrvLastNight: null, hrvAverage: null };
  }
  return {
    hrvLastNight: Math.round(readings.at(-1)),
    hrvAverage: Math.round(readings.reduce((sum, value) => sum + value, 0) / readings.length),
  };
}

export class CorosClient {
  /**
   * @param {object} options
   * @param {string} options.email
   * @param {string} options.password
   * @param {'eu'|'us'|'cn'} options.region
   * @param {{ accessToken?: string, userId?: string }} [options.session] persisted session
   * @param {(session: object) => Promise<void>} [options.onSession] persist a new session
   * @param {typeof fetch} [options.fetch]
   * @param {() => number} [options.now]
   */
  constructor({ email, password, region, session = {}, onSession, fetch, now }) {
    this.provider = 'coros';
    this.email = email;
    this.password = password;
    this.baseUrl = COROS_BASE_URLS[region] ?? COROS_BASE_URLS.eu;
    this.session = { accessToken: session.accessToken || '', userId: session.userId || '' };
    this.nickname = session.nickname || '';
    this.onSession = onSession ?? (async () => {});
    this.fetch = fetch ?? globalThis.fetch;
    this.now = now ?? Date.now;
    // Set once COROS refused the password: never sent again until the user
    // changes the configuration (a new client), so the account is not locked
    // out by repeated failed logins.
    this.loginRefused = false;
  }

  get linked() {
    return true;
  }

  async getIdentity() {
    await this.#ensureSession();
    return { platformId: String(this.session.userId), name: this.nickname || this.email };
  }

  /** Activities started since `sinceMs`, newest first. */
  async getWorkouts(sinceMs) {
    const query = {
      startDay: corosDay(new Date(sinceMs)),
      endDay: corosDay(new Date(this.now())),
      size: PAGE_SIZE,
    };
    const items = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const body = await this.#get('/activity/query', { ...query, pageNumber: page });
      const list = body?.data?.dataList;
      const pageItems = Array.isArray(list) ? list : [];
      items.push(...pageItems);
      if (pageItems.length < PAGE_SIZE) {
        break;
      }
    }
    return items
      .map(normalizeCorosActivity)
      .filter((workout) => workout.start && Date.parse(workout.start) >= sinceMs)
      .sort((a, b) => b.start.localeCompare(a.start));
  }

  async getDaily() {
    return parseCorosHrv(await this.#get('/dashboard/query'));
  }

  async #get(pathname, query) {
    await this.#ensureSession();
    const url = `${this.baseUrl}${pathname}${query ? `?${new URLSearchParams(query)}` : ''}`;
    const send = async () => {
      const body = await requestJson(
        this.fetch,
        url,
        {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/json',
            accessToken: this.session.accessToken,
            yfheader: JSON.stringify({ userId: this.session.userId }),
          },
        },
        { service: SERVICE },
      );
      return body?.result === SUCCESS ? body : null;
    };
    const body = await send();
    if (body) {
      return body;
    }
    // The session ended (signed in elsewhere, expired): sign in again, once.
    await this.#login();
    const retried = await send();
    if (!retried) {
      throw new CloudError('COROS refused the request after signing in again');
    }
    return retried;
  }

  async #ensureSession() {
    if (!this.session.accessToken || !this.session.userId) {
      await this.#login();
    }
  }

  async #login() {
    if (this.loginRefused) {
      throw new AuthError('COROS refused the e-mail or password: check the configuration');
    }
    const body = await requestJson(
      this.fetch,
      `${this.baseUrl}/account/login`,
      {
        method: 'POST',
        headers: {
          'User-Agent': USER_AGENT,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ account: this.email, accountType: 2, pwd: md5(this.password) }),
      },
      { service: SERVICE },
    );
    if (body?.result !== SUCCESS) {
      this.loginRefused = true;
      throw new AuthError(
        `COROS refused the e-mail or password (${body?.message || body?.result || 'no answer'})`,
      );
    }
    const { accessToken, userId, nickname } = body.data ?? {};
    if (!accessToken || !userId) {
      throw new CloudError('COROS login answer carries no session');
    }
    this.session = { accessToken: String(accessToken), userId: String(userId) };
    this.nickname = typeof nickname === 'string' ? nickname : '';
    await this.onSession({ ...this.session, nickname: this.nickname });
  }
}

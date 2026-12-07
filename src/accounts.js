// -----------------------------------------------------------------------------
// One sports account (Suunto or COROS): its schedule, its latest snapshot and
// the detection of new workouts.
//
// The account reads two kinds of data from its cloud client:
//   - the workouts of the last 30 days (last workout, 7-day totals, new ones);
//   - the daily data (Suunto: steps, calories, sleep, resources; COROS: HRV).
//
// Schedule: at the user's refresh interval (`poll_frequency`), with floors per
// brand. Suunto's Developer API allows about 200 calls a week, so its workouts
// are read at most every 2 hours and its daily data (3 calls) every 6 hours:
// roughly 84 + 84 calls a week. A manual sync (scene action, widget button,
// configuration button) skips the schedule but still respects a short floor.
// -----------------------------------------------------------------------------

import { AuthError } from './http.js';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 3600 s interval does not slip to 3660 s.
const POLL_TOLERANCE_MS = 30 * 1000;

export const WORKOUTS_WINDOW_MS = 30 * DAY_MS;
// Only a workout that started this recently fires `new_workout`: one synced
// late from an old trip is recorded silently.
export const NEW_WORKOUT_MAX_AGE_MS = 7 * DAY_MS;
// At most this many `new_workout` events per sync (a watch synced after a
// long trip could otherwise send dozens).
export const MAX_EVENTS_PER_SYNC = 5;
// Workout ids remembered to recognise the new ones.
const SEEN_LIMIT = 300;

export const SCHEDULES = {
  suunto: {
    workoutsFloorMs: 2 * HOUR_MS,
    dailyFloorMs: 6 * HOUR_MS,
    manualFloorMs: 10 * MINUTE_MS,
  },
  coros: { workoutsFloorMs: 0, dailyFloorMs: 0, manualFloorMs: MINUTE_MS },
};

/** Totals of the workouts that started during the last 7 days. */
export function weekTotals(workouts, now) {
  const recent = workouts.filter((workout) => now - Date.parse(workout.start) <= 7 * DAY_MS);
  const sum = (key) => recent.reduce((total, workout) => total + (workout[key] || 0), 0);
  return {
    count: recent.length,
    distanceKm: Math.round(sum('distanceKm') * 10) / 10,
    durationHours: Math.round((sum('durationMinutes') / 60) * 10) / 10,
  };
}

export class Account {
  /**
   * @param {object} options
   * @param {SuuntoClient|CorosClient} options.client
   * @param {object} options.state  persisted state of this account (mutated in place)
   * @param {() => Promise<void>} options.save  persist the state
   * @param {() => number} [options.now]
   */
  constructor({ client, state, save, now }) {
    this.provider = client.provider;
    this.client = client;
    this.state = state;
    this.save = save;
    this.now = now ?? Date.now;
    this.schedule = SCHEDULES[this.provider];
    this.snapshot = {
      workouts: [],
      daily: {},
      dailyError: null,
      lastSync: null,
      // null = never tried, true = last sync worked, false = last sync failed.
      connected: null,
      error: null,
    };
    this.lastWorkoutsRead = 0;
    this.lastDailyRead = 0;
    // The sync in progress, if any (see service.syncAccount).
    this.pending = null;
  }

  /** The account identity ({ platformId, name }), once known. */
  get identity() {
    return this.state.identity ?? null;
  }

  get lastWorkout() {
    return this.snapshot.workouts[0] ?? null;
  }

  get week() {
    return weekTotals(this.snapshot.workouts, this.now());
  }

  /** Whether the scheduled read is due (`force`: a manual sync). */
  isDue(config, { force = false } = {}) {
    if (!this.lastWorkoutsRead) {
      return true;
    }
    const elapsed = this.now() - this.lastWorkoutsRead;
    if (force) {
      return elapsed >= this.schedule.manualFloorMs;
    }
    const interval = Math.max(config.poll_frequency * 1000, this.schedule.workoutsFloorMs);
    return elapsed >= interval - POLL_TOLERANCE_MS;
  }

  #dailyDue(config) {
    if (!this.lastDailyRead) {
      return true;
    }
    const interval = Math.max(config.poll_frequency * 1000, this.schedule.dailyFloorMs);
    return this.now() - this.lastDailyRead >= interval - POLL_TOLERANCE_MS;
  }

  /**
   * Read the cloud and update the snapshot.
   *
   * Resolves `{ newWorkouts, identityChanged, authLost, error }`:
   *   - `newWorkouts`: the workouts to announce (oldest first);
   *   - `identityChanged`: the account identity appeared or changed, the
   *     devices must be published again;
   *   - `authLost`: the credentials have just stopped working (a transition,
   *     reported once until a sync works again);
   *   - `error`: the failure, if any (the snapshot keeps the last good data).
   */
  async sync(config) {
    const result = { newWorkouts: [], identityChanged: false, authLost: false, error: null };
    const now = this.now();
    // Counted before the read: a failing account is not retried every minute.
    this.lastWorkoutsRead = now;
    try {
      const identity = await this.client.getIdentity();
      if (
        identity.platformId !== this.identity?.platformId ||
        identity.name !== this.identity?.name
      ) {
        // Another account behind the same brand: its workouts are not ours.
        if (this.identity && identity.platformId !== this.identity.platformId) {
          this.state.seen = [];
          this.state.seeded = false;
        }
        this.state.identity = identity;
        result.identityChanged = true;
      }

      const workouts = await this.client.getWorkouts(now - WORKOUTS_WINDOW_MS);
      if (this.#dailyDue(config)) {
        this.lastDailyRead = now;
        try {
          this.snapshot.daily = await this.client.getDaily();
          this.snapshot.dailyError = null;
        } catch (err) {
          // The workouts just worked with the same credentials: a refusal here
          // means the daily data is not part of the API subscription, not a
          // lost session. Keep the workouts, report the daily data missing.
          this.snapshot.dailyError = err.message;
        }
      }
      result.newWorkouts = this.#detectNewWorkouts(workouts, now);
      this.snapshot.workouts = workouts;
      this.snapshot.lastSync = new Date(now).toISOString();
      this.snapshot.connected = true;
      this.snapshot.error = null;
      this.state.lastStatus = 'ok';
    } catch (err) {
      const auth = err instanceof AuthError;
      result.error = err;
      result.authLost = auth && this.state.lastStatus !== 'auth_error';
      this.snapshot.connected = false;
      this.snapshot.error = { auth, message: err.message };
      if (auth) {
        this.state.lastStatus = 'auth_error';
      }
    }
    await this.save();
    return result;
  }

  // The first sync only learns the existing workouts: announcing 30 days of
  // history as "new" would start every scene at once.
  #detectNewWorkouts(workouts, now) {
    const seen = new Set(this.state.seen ?? []);
    const fresh = workouts.filter((workout) => !seen.has(workout.id));
    const announce = this.state.seeded
      ? fresh
          .filter((workout) => now - Date.parse(workout.start) <= NEW_WORKOUT_MAX_AGE_MS)
          .sort((a, b) => a.start.localeCompare(b.start))
          .slice(-MAX_EVENTS_PER_SYNC)
      : [];
    this.state.seen = [...fresh.map((workout) => workout.id), ...(this.state.seen ?? [])].slice(
      0,
      SEEN_LIMIT,
    );
    this.state.seeded = true;
    return announce;
  }
}

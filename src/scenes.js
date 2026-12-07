// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), registered by index.js with
// `gladys.onSceneAction(key, ...)`.
//
//   - sync_now          read the cloud now (one account or all), report what came;
//   - get_last_workout  the last workout and the 7-day totals of an account, as
//                       outputs for the next actions ("send a message: 10 km!").
//
// `fields` arrive resolved by the core (a `"source": "devices"` field is the
// chosen device external_id). Outputs are scalars, declared in the manifest.
// The scene TRIGGERS (`new_workout`, `account_disconnected`) are fired by the
// service when it syncs (src/service.js).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

function targetAccounts(service, deviceId) {
  if (!deviceId) {
    return service.accounts;
  }
  const account = service.accountByDevice(deviceId);
  if (!account) {
    throw new Error(`Unknown device ${deviceId}`);
  }
  return [account];
}

export const SCENE_ACTIONS = {
  async sync_now(service, { fields }) {
    logger.info(`Scene action sync_now <- ${fields.device ?? 'all accounts'}`);
    const accounts = targetAccounts(service, fields.device);
    let newWorkouts = 0;
    for (const account of accounts) {
      const result = await service.syncAccount(account, { force: true });
      newWorkouts += result.newWorkouts.length;
    }
    // The most recent workout among the synced accounts.
    const last = accounts
      .map((account) => account.lastWorkout)
      .filter(Boolean)
      .sort((a, b) => b.start.localeCompare(a.start))[0];
    return {
      new_workouts: newWorkouts,
      last_workout_sport: last?.sport ?? null,
      last_workout_distance_km: last?.distanceKm ?? null,
    };
  },

  async get_last_workout(service, { fields }) {
    logger.info(`Scene action get_last_workout <- ${fields.device}`);
    const [account] = targetAccounts(service, fields.device);
    if (!account.snapshot.lastSync) {
      // Never read since the start: read it once (respects the Suunto quota).
      await service.syncAccount(account, { force: true });
    }
    const last = account.lastWorkout;
    const week = account.week;
    return {
      found: Boolean(last),
      sport: last?.sport ?? null,
      name: last?.name ?? null,
      distance_km: last?.distanceKm ?? null,
      duration_minutes: last?.durationMinutes ?? null,
      calories: last?.calories ?? null,
      avg_heart_rate: last?.avgHeartRate ?? null,
      start_time: last?.start ?? null,
      week_workouts: week.count,
      week_distance_km: week.distanceKm,
    };
  },
};

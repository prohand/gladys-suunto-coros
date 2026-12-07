// -----------------------------------------------------------------------------
// Device type: SPORTS WATCH ACCOUNT
//
// One Gladys device per connected account (a Suunto account, a COROS account):
// the cloud knows the account, not the individual watch, and a user changing
// watches keeps the same history. The external_id is built from the account id
// the cloud gives (Suunto user name, COROS user id), never from a label.
//
// Every feature is a read-only sensor refreshed by polling. Feature keys are
// forever: add new ones, never rename or reuse one.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { sportLabel } from '../sports.js';

export const DEVICE_TYPES = { suunto: 'suunto', coros: 'coros' };

export const BRAND_NAMES = { suunto: 'Suunto', coros: 'COROS' };

const BOTH = ['suunto', 'coros'];

const integer = (name, max, unit) => ({
  name,
  category: CATEGORIES.COUNTER_SENSOR,
  type: TYPES.SENSOR.INTEGER,
  unit,
  min: 0,
  max,
});

// `value(account)` reads the feature value from the account snapshot: a number,
// `{ text }` for a text feature, or null when the cloud has no value (nothing
// is published then, Gladys keeps the last one).
export const FEATURES = [
  {
    key: 'last_workout_sport',
    providers: BOTH,
    name: 'Last workout sport',
    category: CATEGORIES.TEXT,
    type: TYPES.TEXT.TEXT,
    min: 0,
    max: 0,
    keep_history: false,
    // A device state has no language: the English label (the scene trigger
    // `new_workout` carries the language-neutral sport key).
    value: (account) =>
      account.lastWorkout ? { text: sportLabel(account.lastWorkout.sport, 'en') } : null,
  },
  {
    key: 'last_workout_distance',
    providers: BOTH,
    name: 'Last workout distance',
    category: CATEGORIES.DISTANCE_SENSOR,
    type: TYPES.SENSOR.DECIMAL,
    unit: UNITS.KM,
    min: 0,
    max: 1000,
    value: (account) => account.lastWorkout?.distanceKm ?? null,
  },
  {
    key: 'last_workout_duration',
    providers: BOTH,
    name: 'Last workout duration',
    category: CATEGORIES.DURATION,
    type: TYPES.DURATION.INTEGER,
    unit: UNITS.MINUTES,
    min: 0,
    max: 2880,
    value: (account) => account.lastWorkout?.durationMinutes ?? null,
  },
  {
    key: 'last_workout_calories',
    providers: BOTH,
    ...integer('Last workout calories (kcal)', 20000),
    value: (account) => account.lastWorkout?.calories ?? null,
  },
  {
    key: 'last_workout_heart_rate',
    providers: BOTH,
    ...integer('Last workout average heart rate (bpm)', 250),
    value: (account) => account.lastWorkout?.avgHeartRate ?? null,
  },
  {
    key: 'week_workouts',
    providers: BOTH,
    ...integer('Workouts (7 days)', 100),
    value: (account) => (account.snapshot.lastSync ? account.week.count : null),
  },
  {
    key: 'week_distance',
    providers: BOTH,
    name: 'Distance (7 days)',
    category: CATEGORIES.DISTANCE_SENSOR,
    type: TYPES.SENSOR.DECIMAL,
    unit: UNITS.KM,
    min: 0,
    max: 10000,
    value: (account) => (account.snapshot.lastSync ? account.week.distanceKm : null),
  },
  {
    key: 'week_duration',
    providers: BOTH,
    name: 'Training time (7 days)',
    category: CATEGORIES.DURATION,
    type: TYPES.DURATION.DECIMAL,
    unit: UNITS.HOURS,
    min: 0,
    max: 168,
    value: (account) => (account.snapshot.lastSync ? account.week.durationHours : null),
  },
  {
    key: 'steps_today',
    providers: ['suunto'],
    ...integer('Steps today', 200000),
    value: (account) => account.snapshot.daily.steps ?? null,
  },
  {
    key: 'calories_today',
    providers: ['suunto'],
    ...integer('Active calories today (kcal)', 20000),
    value: (account) => account.snapshot.daily.calories ?? null,
  },
  {
    key: 'sleep_duration',
    providers: ['suunto'],
    name: 'Sleep last night',
    category: CATEGORIES.DURATION,
    type: TYPES.DURATION.DECIMAL,
    unit: UNITS.HOURS,
    min: 0,
    max: 24,
    value: (account) => account.snapshot.daily.sleepHours ?? null,
  },
  {
    key: 'sleep_quality',
    providers: ['suunto'],
    ...integer('Sleep quality', 100, UNITS.PERCENT),
    value: (account) => account.snapshot.daily.sleepQuality ?? null,
  },
  {
    key: 'resources',
    providers: ['suunto'],
    ...integer('Body resources', 100, UNITS.PERCENT),
    value: (account) => account.snapshot.daily.resources ?? null,
  },
  {
    key: 'hrv_last_night',
    providers: ['coros'],
    ...integer('Overnight HRV', 300, UNITS.MILLISECONDS),
    value: (account) => account.snapshot.daily.hrvLastNight ?? null,
  },
  {
    key: 'hrv_average',
    providers: ['coros'],
    ...integer('Overnight HRV (7-night average)', 300, UNITS.MILLISECONDS),
    value: (account) => account.snapshot.daily.hrvAverage ?? null,
  },
];

export const featuresOf = (provider) => FEATURES.filter((f) => f.providers.includes(provider));

/** External ids of an account's device, or null before its identity is known. */
export function watchIds(gladys, account) {
  if (!account.identity) {
    return null;
  }
  return gladys.externalIds(DEVICE_TYPES[account.provider], account.identity.platformId);
}

/** Discovery payload of an account's device. */
export function buildWatchDevice(gladys, account) {
  const ids = watchIds(gladys, account);
  return {
    name: `${BRAND_NAMES[account.provider]} (${account.identity.name})`,
    external_id: ids.device,
    // Gladys polls at most once a minute; the account scheduler skips the
    // polls in between (src/accounts.js), so the user's interval and the
    // Suunto quota apply without re-creating the device. A recent core sets
    // should_poll by itself, the older ones need it explicit.
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    features: featuresOf(account.provider).map((feature) => ({
      name: feature.name,
      external_id: ids.feature(feature.key),
      category: feature.category,
      type: feature.type,
      ...(feature.unit ? { unit: feature.unit } : {}),
      min: feature.min,
      max: feature.max,
      read_only: true,
      has_feedback: false,
      keep_history: feature.keep_history ?? true,
    })),
  };
}

/** States to publish for an account, from its snapshot. */
export function buildWatchStates(gladys, account) {
  const ids = watchIds(gladys, account);
  if (!ids) {
    return [];
  }
  return featuresOf(account.provider).flatMap((feature) => {
    const value = feature.value(account);
    if (value === null || value === undefined) {
      return [];
    }
    const id = ids.feature(feature.key);
    return typeof value === 'object'
      ? [{ device_feature_external_id: id, text: value.text }]
      : [{ device_feature_external_id: id, state: value }];
  });
}

// -----------------------------------------------------------------------------
// Dashboard widget `training_summary` (manifest `widgets`).
//
// Shows one account: its live tiles (7-day totals, daily data), the last
// workouts, the connection state and a "Sync now" button. The tiles are bound
// to device features, so they follow the published states in real time; the
// computed parts (workout list, status) are nudged with requestWidgetRefresh
// after each sync (see src/service.js).
//
// index.js registers `get` with `gladys.onWidgetGet` and `action` with
// `gladys.onWidgetAction`; both receive the service.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { MESSAGES, pick } from './messages.js';
import { sportLabel } from './sports.js';
import { BRAND_NAMES, watchIds } from './devices/watch.js';

const logger = createLogger({ name: 'widgets' });

export const TRAINING_SUMMARY_WIDGET = 'training_summary';
const SYNC_ACTION = 'sync';
const LIST_LENGTH = 5;

// Tiles per brand, in display order: [feature key, label, icon]. Four tiles:
// with the heading, the workout list, the status and the button, the content
// stays within the 8-component budget of a widget.
const WEEK_DISTANCE = [
  'week_distance',
  { en: 'Distance 7 d', fr: 'Distance 7 j', de: 'Distanz 7 T', es: 'Distancia 7 d' },
  'map',
];
const WEEK_WORKOUTS = [
  'week_workouts',
  { en: 'Workouts 7 d', fr: 'Séances 7 j', de: 'Einheiten 7 T', es: 'Sesiones 7 d' },
  'activity',
];
const TILES = {
  suunto: [
    WEEK_DISTANCE,
    WEEK_WORKOUTS,
    [
      'steps_today',
      { en: 'Steps today', fr: 'Pas du jour', de: 'Schritte heute', es: 'Pasos hoy' },
      'trending-up',
    ],
    ['sleep_duration', { en: 'Sleep', fr: 'Sommeil', de: 'Schlaf', es: 'Sueño' }, 'moon'],
  ],
  coros: [
    WEEK_DISTANCE,
    WEEK_WORKOUTS,
    [
      'week_duration',
      { en: 'Training 7 d', fr: 'Entraînement 7 j', de: 'Training 7 T', es: 'Entreno 7 d' },
      'clock',
    ],
    [
      'hrv_last_night',
      { en: 'Overnight HRV', fr: 'VFC nocturne', de: 'HRV nachts', es: 'VFC nocturna' },
      'heart',
    ],
  ],
};

const CONNECTION_LABEL = { en: 'Connection', fr: 'Connexion', de: 'Verbindung', es: 'Conexión' };
const LAST_SYNC_LABEL = {
  en: 'Last sync',
  fr: 'Dernière synchro',
  de: 'Letzte Synchronisierung',
  es: 'Última sincronización',
};
const STATUS = {
  connected: {
    value: { en: 'Connected', fr: 'Connecté', de: 'Verbunden', es: 'Conectado' },
    color: WIDGET_COLORS.SUCCESS,
  },
  auth: {
    value: {
      en: 'Sign-in refused',
      fr: 'Connexion refusée',
      de: 'Anmeldung abgelehnt',
      es: 'Acceso rechazado',
    },
    color: WIDGET_COLORS.DANGER,
  },
  unreachable: {
    value: { en: 'Unreachable', fr: 'Injoignable', de: 'Nicht erreichbar', es: 'Inaccesible' },
    color: WIDGET_COLORS.WARNING,
  },
  pending: {
    value: { en: 'Waiting', fr: 'En attente', de: 'Wartend', es: 'En espera' },
    color: WIDGET_COLORS.NEUTRAL,
  },
};
const NEVER = { en: 'Never', fr: 'Jamais', de: 'Nie', es: 'Nunca' };
const SYNC_LABEL = {
  en: 'Sync now',
  fr: 'Synchroniser',
  de: 'Jetzt synchronisieren',
  es: 'Sincronizar',
};
const NO_WORKOUT = {
  en: 'No workout in the last 30 days.',
  fr: 'Aucune séance sur les 30 derniers jours.',
  de: 'Keine Einheit in den letzten 30 Tagen.',
  es: 'Ninguna sesión en los últimos 30 días.',
};

function connectionStatus(account) {
  if (account.snapshot.connected) {
    return STATUS.connected;
  }
  if (account.snapshot.connected === false) {
    return account.snapshot.error?.auth ? STATUS.auth : STATUS.unreachable;
  }
  return STATUS.pending;
}

function workoutItem(workout, language) {
  const title = [sportLabel(workout.sport, language)];
  if (workout.distanceKm > 0) {
    title.push(`${workout.distanceKm} km`);
  }
  const details = [`${workout.durationMinutes} min`];
  if (workout.calories > 0) {
    details.push(`${workout.calories} kcal`);
  }
  if (workout.avgHeartRate) {
    details.push(`${workout.avgHeartRate} bpm`);
  }
  return {
    title: title.join(' · '),
    subtitle: workout.name ? `${workout.name} — ${details.join(' · ')}` : details.join(' · '),
    date: workout.start,
  };
}

// The account the widget instance shows: the chosen device, else the first one.
function chosenAccount(service, settings) {
  if (settings?.device) {
    return service.accountByDevice(settings.device) ?? null;
  }
  return service.accounts.find((account) => account.identity) ?? service.accounts[0] ?? null;
}

export const WIDGETS = {
  [TRAINING_SUMMARY_WIDGET]: {
    async get(service, { settings, language }) {
      logger.debug(`onWidgetGet <- ${TRAINING_SUMMARY_WIDGET}`);
      const account = chosenAccount(service, settings);
      if (!account) {
        return { ttl_seconds: 300, components: [{ type: 'text', text: MESSAGES.notConfigured }] };
      }
      const brand = BRAND_NAMES[account.provider];
      const ids = watchIds(service.gladys, account);
      if (!ids) {
        // Suunto before "Connect", or an account never reached yet.
        const text = account.client.linked
          ? (account.snapshot.error?.message ?? pick(STATUS.pending.value, language))
          : MESSAGES.suuntoNotLinked;
        return {
          ttl_seconds: 300,
          components: [
            { type: 'text', variant: 'heading', text: brand },
            { type: 'text', text },
          ],
        };
      }
      const workouts = account.snapshot.workouts.slice(0, LIST_LENGTH);
      return {
        // The tiles are live; the list and status are nudged after each sync.
        ttl_seconds: 900,
        components: [
          { type: 'text', variant: 'heading', text: `${brand} · ${account.identity.name}` },
          ...TILES[account.provider].map(([key, label, icon]) => ({
            type: 'value',
            label,
            icon,
            device_feature: ids.feature(key),
          })),
          workouts.length > 0
            ? {
                type: 'card-list',
                display: 'list',
                items: workouts.map((workout) => workoutItem(workout, language)),
              }
            : { type: 'text', variant: 'caption', text: NO_WORKOUT },
          {
            type: 'status',
            items: [
              { label: CONNECTION_LABEL, icon: 'wifi', ...connectionStatus(account) },
              {
                label: LAST_SYNC_LABEL,
                icon: 'refresh-cw',
                value: account.snapshot.lastSync
                  ? `${account.snapshot.lastSync.slice(0, 16).replace('T', ' ')} UTC`
                  : NEVER,
                color: WIDGET_COLORS.NEUTRAL,
              },
            ],
          },
          {
            type: 'button',
            label: SYNC_LABEL,
            icon: 'refresh-cw',
            style: 'secondary',
            action: { key: SYNC_ACTION, params: { device: ids.device } },
          },
        ],
      };
    },

    // `params` are the ones declared in the content above, never user input.
    async action(service, { actionKey, params }) {
      logger.info(`onWidgetAction <- ${TRAINING_SUMMARY_WIDGET}.${actionKey}`);
      if (actionKey !== SYNC_ACTION) {
        throw new Error(`Unknown widget action: ${actionKey}`);
      }
      const account = service.accountByDevice(params.device);
      if (!account) {
        throw new Error(`Unknown device ${params.device}`);
      }
      const result = await service.syncAccount(account, { force: true });
      if (result.skipped) {
        return MESSAGES.upToDate;
      }
      if (result.error) {
        throw new Error(result.error.message);
      }
      return MESSAGES.synced(result.newWorkouts.length);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget now (after a sync, a
 * configuration change, a reconnection). Rate-limited core-side, dropped
 * silently while disconnected.
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}

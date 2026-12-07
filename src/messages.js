// -----------------------------------------------------------------------------
// User-facing texts shown by the code (connection status, action results,
// widget), in the four languages of the manifest. Gladys picks the user's
// language from a multi-language object, with English as the fallback.
// -----------------------------------------------------------------------------

import { sportLabel } from './sports.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

/** Build a multi-language object from a function of the language. */
export const translate = (build) =>
  Object.fromEntries(LANGUAGES.map((language) => [language, build(language)]));

/** Pick the text of one language in a multi-language object (English fallback). */
export const pick = (texts, language) => texts[language] ?? texts.en;

export const MESSAGES = {
  notConfigured: {
    en: 'Fill in a Suunto application or a COROS account, then save.',
    fr: 'Renseignez une application Suunto ou un compte COROS, puis enregistrez.',
    de: 'Geben Sie eine Suunto-Anwendung oder ein COROS-Konto ein und speichern Sie.',
    es: 'Indique una aplicación Suunto o una cuenta COROS y guarde.',
  },
  suuntoNotLinked: {
    en: 'Suunto: click "Connect" to authorize Gladys.',
    fr: 'Suunto : cliquez sur « Connecter » pour autoriser Gladys.',
    de: 'Suunto: Klicken Sie auf „Verbinden“, um Gladys zu autorisieren.',
    es: 'Suunto: pulse «Conectar» para autorizar a Gladys.',
  },
  saveSuuntoAppFirst: {
    en: 'Fill in and save the Suunto client id, client secret and subscription key first.',
    fr: "Renseignez et enregistrez d'abord l'identifiant client, le secret client et la clé d'abonnement Suunto.",
    de: 'Geben Sie zuerst Client-ID, Client-Secret und Abonnementschlüssel von Suunto ein und speichern Sie.',
    es: 'Indique y guarde primero el ID de cliente, el secreto de cliente y la clave de suscripción de Suunto.',
  },
  authFailed: (brand) => ({
    en: `${brand}: sign-in refused, check the configuration.`,
    fr: `${brand} : connexion refusée, vérifiez la configuration.`,
    de: `${brand}: Anmeldung abgelehnt, prüfen Sie die Konfiguration.`,
    es: `${brand}: inicio de sesión rechazado, revise la configuración.`,
  }),
  unreachable: (brand) => ({
    en: `${brand}: service unreachable, retrying later.`,
    fr: `${brand} : service injoignable, nouvel essai plus tard.`,
    de: `${brand}: Dienst nicht erreichbar, neuer Versuch später.`,
    es: `${brand}: servicio inaccesible, se reintentará más tarde.`,
  }),
  redirectUri: (uri) => ({
    en: `Redirect URI to register in the Suunto API Zone: ${uri}`,
    fr: `URI de redirection à déclarer dans la Suunto API Zone : ${uri}`,
    de: `In der Suunto API Zone einzutragende Weiterleitungs-URI: ${uri}`,
    es: `URI de redirección que debe registrar en la Suunto API Zone: ${uri}`,
  }),
  accountOk: (brand, name, count, last) =>
    translate((language) => {
      const lastText = last ? ` ${pick(LAST, language)} ${describeWorkout(last, language)}.` : '';
      return `${brand} (${name}): ${pick(CONNECTED, language)}, ${count} ${pick(WORKOUTS_30_DAYS, language)}.${lastText}`;
    }),
  upToDate: {
    en: 'Already up to date.',
    fr: 'Déjà à jour.',
    de: 'Bereits aktuell.',
    es: 'Ya está actualizado.',
  },
  synced: (count) =>
    translate((language) => {
      if (count === 0) {
        return pick(NO_NEW_WORKOUT, language);
      }
      return `${count} ${pick(NEW_WORKOUTS, language)}`;
    }),
};

const CONNECTED = { en: 'connected', fr: 'connecté', de: 'verbunden', es: 'conectado' };
const WORKOUTS_30_DAYS = {
  en: 'workouts in 30 days',
  fr: 'séances sur 30 jours',
  de: 'Einheiten in 30 Tagen',
  es: 'sesiones en 30 días',
};
const LAST = { en: 'Last:', fr: 'Dernière :', de: 'Letzte:', es: 'Última:' };
const NO_NEW_WORKOUT = {
  en: 'Synchronized, no new workout.',
  fr: 'Synchronisé, aucune nouvelle séance.',
  de: 'Synchronisiert, keine neue Einheit.',
  es: 'Sincronizado, ninguna sesión nueva.',
};
const NEW_WORKOUTS = {
  en: 'new workout(s) found.',
  fr: 'nouvelle(s) séance(s) trouvée(s).',
  de: 'neue Einheit(en) gefunden.',
  es: 'sesión(es) nueva(s) encontrada(s).',
};

/** "Running 10.2 km, 52 min (2026-12-06)" in the user's language. */
export function describeWorkout(workout, language = 'en') {
  const parts = [sportLabel(workout.sport, language)];
  if (workout.distanceKm > 0) {
    parts.push(`${workout.distanceKm} km`);
  }
  const head = parts.join(' ');
  return `${head}, ${workout.durationMinutes} min (${workout.start.slice(0, 10)})`;
}

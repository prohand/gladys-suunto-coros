// -----------------------------------------------------------------------------
// Sports: one shared vocabulary for both brands.
//
// Suunto and COROS number their sports differently; both are mapped onto the
// keys below, which are what the user filters on in the `new_workout` scene
// trigger. Keys are forever (scenes store them): add new ones, never rename.
// Unknown codes fall back to `other`.
// -----------------------------------------------------------------------------

export const SPORT_LABELS = {
  running: { en: 'Running', fr: 'Course à pied', de: 'Laufen', es: 'Carrera' },
  trail_running: { en: 'Trail running', fr: 'Trail', de: 'Traillauf', es: 'Trail running' },
  walking: { en: 'Walking', fr: 'Marche', de: 'Gehen', es: 'Caminata' },
  hiking: { en: 'Hiking', fr: 'Randonnée', de: 'Wandern', es: 'Senderismo' },
  cycling: { en: 'Cycling', fr: 'Vélo', de: 'Radfahren', es: 'Ciclismo' },
  mountain_biking: {
    en: 'Mountain biking',
    fr: 'VTT',
    de: 'Mountainbiken',
    es: 'Bicicleta de montaña',
  },
  indoor_cycling: {
    en: 'Indoor cycling',
    fr: "Vélo d'intérieur",
    de: 'Indoor-Radfahren',
    es: 'Ciclismo indoor',
  },
  swimming: { en: 'Swimming', fr: 'Natation', de: 'Schwimmen', es: 'Natación' },
  skiing: { en: 'Skiing', fr: 'Ski', de: 'Skifahren', es: 'Esquí' },
  strength: {
    en: 'Strength training',
    fr: 'Musculation',
    de: 'Krafttraining',
    es: 'Entrenamiento de fuerza',
  },
  yoga: { en: 'Yoga', fr: 'Yoga', de: 'Yoga', es: 'Yoga' },
  rowing: { en: 'Rowing', fr: 'Aviron', de: 'Rudern', es: 'Remo' },
  paddling: { en: 'Paddling', fr: 'Pagaie', de: 'Paddeln', es: 'Remo en kayak' },
  other: { en: 'Other sport', fr: 'Autre sport', de: 'Andere Sportart', es: 'Otro deporte' },
};

export const SPORTS = Object.keys(SPORT_LABELS);

// Suunto `activityId` (the Suunto app's sport list).
const SUUNTO_SPORTS = {
  0: 'walking',
  1: 'running',
  2: 'cycling',
  3: 'skiing',
  10: 'mountain_biking',
  11: 'hiking',
  13: 'skiing',
  14: 'paddling',
  15: 'rowing',
  21: 'swimming',
  22: 'trail_running',
  23: 'strength',
  24: 'walking',
  31: 'skiing',
  51: 'yoga',
  52: 'indoor_cycling',
  53: 'running',
  54: 'strength',
  56: 'skiing',
  57: 'rowing',
  59: 'running',
  61: 'paddling',
  63: 'strength',
  70: 'hiking',
  72: 'paddling',
  73: 'strength',
  82: 'paddling',
  85: 'swimming',
  99: 'cycling',
  103: 'running',
  104: 'strength',
  105: 'cycling',
  106: 'mountain_biking',
  107: 'skiing',
  115: 'trail_running',
  117: 'skiing',
  118: 'skiing',
  120: 'yoga',
};

// COROS `sportType` (Training Hub).
const COROS_SPORTS = {
  100: 'running',
  101: 'running',
  102: 'trail_running',
  103: 'running',
  104: 'hiking',
  200: 'cycling',
  201: 'indoor_cycling',
  203: 'cycling',
  204: 'mountain_biking',
  9807: 'cycling',
  300: 'swimming',
  301: 'swimming',
  402: 'strength',
  403: 'yoga',
  900: 'walking',
};

export const suuntoSport = (activityId) => SUUNTO_SPORTS[activityId] ?? 'other';
export const corosSport = (sportType) => COROS_SPORTS[sportType] ?? 'other';

/** Label of a sport in the user's language (English fallback). */
export function sportLabel(sport, language = 'en') {
  const labels = SPORT_LABELS[sport] ?? SPORT_LABELS.other;
  return labels[language] ?? labels.en;
}

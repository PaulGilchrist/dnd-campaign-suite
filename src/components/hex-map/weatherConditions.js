// @maintained-by-ai
// Roadmap Item 10 (sensory cues) + owner ruling 2026-12-10 (weather sound
// button): the hex weather condition tables. OVERLAY_CONFIG is the EYE lane
// (which conditions paint a visual overlay; clear/unknown paint nothing);
// WEATHER_SOUND_KEYS is the EAR lane (which looping bed each condition
// plays). The two lanes are no longer bound by the old "audio hears what
// the eye sees" law: the owner ruling gives CLEAR skies a birds/animals bed
// (the eye sees no overlay, but the ear hears the world). Unknown/missing
// conditions stay silent in both lanes. (react-refresh wants component
// files to export components only — these tables live here.)

export const OVERLAY_CONFIG = {
  clear: null,
  cloudy: { className: 'weather-cloudy', particles: 'cloud' },
  rain: { className: 'weather-rain', particles: 'rain' },
  storm: { className: 'weather-storm', particles: 'rain' },
  fog: { className: 'weather-fog', particles: 'fog' },
  mist: { className: 'weather-mist', particles: 'fog' },
  snow: { className: 'weather-snow', particles: 'snow' },
  wind: { className: 'weather-wind', particles: 'wind' },
  // Phase 1 weather pass: extreme gains its own streak particles (blizzard/
  // sandstorm language) — previously particles:null left it a fog-like wash.
  extreme: { className: 'weather-extreme', particles: 'extreme' },
};

/** Shared "does this condition paint an overlay" law — the visual lane. */
export function hasWeatherOverlay(condition) {
  return !!OVERLAY_CONFIG[condition];
}

// Condition → audioCues bed key. Every condition in WEATHER_EFFECTS
// (weatherService.js) has exactly one bed; cloudy/fog/mist share the soft
// wind bed. Returns null for unknown/missing conditions (silent, honest).
export const WEATHER_SOUND_KEYS = {
  clear: 'weather-birds',
  cloudy: 'weather-soft',
  fog: 'weather-soft',
  mist: 'weather-soft',
  rain: 'weather-rain',
  storm: 'weather-storm',
  snow: 'weather-snow',
  wind: 'weather-wind',
  extreme: 'weather-extreme',
};

/** Shared "which bed does this condition play" law — the audio lane. */
export function weatherSoundKey(condition) {
  return WEATHER_SOUND_KEYS[condition] || null;
}

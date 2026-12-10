// Weather-sound listening pref (owner ruling 2026-12-10) — the hex map's
// per-client weather-ambience toggle. Per-client UI setting law (theme /
// sfx-enabled / narration-mode idiom): localStorage, NEVER the runtime
// store — sound is per-seat, other tabs are deliberately untouched.
// DEFAULT ON: the beds played automatically before the toolbar button
// existed, so the toggle preserves that behavior until a visitor mutes it.
// The gate chain stays ADDITIVE: this pref AND the global sfx-enabled pref
// AND the Sound Owner law AND the browser unlock must all agree before a
// bed sounds (the latter three live in audioCues.js; this pref is checked
// by WeatherAmbience before it ever calls startLoop).

const WEATHER_SOUND_KEY = 'weather-sound-enabled';

export function isWeatherSoundEnabled() {
    try { return localStorage.getItem(WEATHER_SOUND_KEY) !== '0'; } catch { return true; }
}

export function setWeatherSoundEnabled(on) {
    try { localStorage.setItem(WEATHER_SOUND_KEY, on ? '1' : '0'); } catch { /* storage full/blocked — the session pref still flips */ }
}
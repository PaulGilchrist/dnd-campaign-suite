// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:18:00
// Weather-sound listening pref — the per-client localStorage lane behind
// the hex map toolbar toggle (owner ruling 2026-12-10). Pins: DEFAULT ON
// (the beds auto-played before the button existed, so the toggle preserves
// that behavior until a visitor mutes), and honest '0'/'1' persistence
// through the weather-sound-enabled key. Theme/sfx-enabled idiom — never
// the runtime store.
import { describe, it, expect, beforeEach } from 'vitest';
import { isWeatherSoundEnabled, setWeatherSoundEnabled } from './weatherSoundPrefs.js';

beforeEach(() => {
    localStorage.clear();
});

describe('weather-sound pref', () => {
    it('defaults ON through an absent key', () => {
        expect(isWeatherSoundEnabled()).toBe(true);
    });

    it('persists the mute through the weather-sound-enabled key', () => {
        setWeatherSoundEnabled(false);
        expect(localStorage.getItem('weather-sound-enabled')).toBe('0');
        expect(isWeatherSoundEnabled()).toBe(false);
        setWeatherSoundEnabled(true);
        expect(localStorage.getItem('weather-sound-enabled')).toBe('1');
        expect(isWeatherSoundEnabled()).toBe(true);
    });
});
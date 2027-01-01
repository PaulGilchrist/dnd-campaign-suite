// Picker-lane pins (owner decision 2027-01-01, GM weather picker): the
// shape law weatherRowFor must reproduce the ROLL's weather object
// byte-for-byte (condition + its authoritative WEATHER_EFFECTS row — the
// same expression generateWeather's private constructor applies), the
// loud-refusal face for unknown conditions (no-fallback law — never
// fabricate a row), and the weatherPickOptions census (the picker's option
// set IS the conditions table, table order, labels/icons verbatim).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { WEATHER_EFFECTS, generateWeather } from '../../services/campaign/weatherService.js';
import { weatherRowFor, weatherPickOptions } from './weatherConditions.js';

const CONDITIONS = Object.keys(WEATHER_EFFECTS);

afterEach(() => {
    vi.restoreAllMocks();
});

describe('weatherRowFor — the picker write shape law', () => {
    it('reproduces the roll object for EVERY condition the roll can produce', () => {
        // Force each biome-table slot (every WEATHER_TABLES row is 8 deep)
        // so generateWeather yields every condition; the rolled object IS
        // the parity reference the picker's write must match.
        const randomSpy = vi.spyOn(Math, 'random');
        const rolled = new Map();
        for (const terrain of ['plains', 'desert', 'mountains', 'swamp', 'beach']) {
            for (let slot = 0; slot < 8; slot++) {
                randomSpy.mockReturnValue((slot + 0.5) / 8);
                const row = generateWeather(terrain);
                rolled.set(row.condition, row);
            }
        }
        // The five biomes above roll all nine conditions (the union of the
        // temperate/arid/cold/wet/coastal tables) — the census is non-vacuous.
        expect(CONDITIONS.slice().sort()).toEqual([...rolled.keys()].sort());
        for (const condition of CONDITIONS) {
            expect(weatherRowFor(condition), condition).toEqual(rolled.get(condition));
        }
    });

    it('refuses an unknown condition loudly — never fabricates a row', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(weatherRowFor('hail')).toBeNull();
        expect(weatherRowFor(undefined)).toBeNull();
        expect(weatherRowFor(null)).toBeNull();
        expect(weatherRowFor('')).toBeNull();
        // Every refusal is loud (the no-fallback law: validate-first, refuse
        // honestly — the caller writes nothing on a null row).
        expect(errorSpy).toHaveBeenCalledTimes(4);
    });
});

describe('weatherPickOptions — the picker option set', () => {
    it('is the authoritative conditions table, in table order, labels/icons verbatim', () => {
        const options = weatherPickOptions();
        // The census: option set == conditions table (order included — the
        // table's insertion order IS the picker's dropdown order).
        expect(options.map((option) => option.condition)).toEqual(CONDITIONS);
        // Every option carries its row verbatim — no fabricated label/icon.
        for (const option of options) {
            expect(option).toEqual({ condition: option.condition, ...WEATHER_EFFECTS[option.condition] });
        }
    });
});
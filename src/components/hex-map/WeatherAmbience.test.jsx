// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:17:00
// Weather ambience lifecycle (roadmap Item 10 + owner ruling 2026-12-10 —
// per-condition beds + the toolbar mute toggle). startLoop/stopLoop are the
// only seams mocked (audioCues itself is covered in services/ui/audioCues.test).
// Pins: weatherSoundKey maps every condition to a real audioCues bed (clear now
// sounds — the old overlay-only law is superseded) and stays honest-null for
// unknown/missing; each condition starts ITS bed while enabled; the enabled
// gate mutes the whole lane; a change to a DIFFERENT bed swaps beds (stop old +
// start new); a same-bed swap never restarts (fog→mist share the soft wind
// bed); weather clearing / mute / unmount all stop the bed, and unmount never
// stops a never-started one. No clock involved anywhere.
//
// The visual lane is owned by WeatherOverlay.test.jsx (OVERLAY_CONFIG render
// faces). hasWeatherOverlay is a dead export with no production consumer —
// its tests were removed here; do not resurrect them pending source cleanup.
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WeatherAmbience from './WeatherAmbience.jsx';
import { weatherSoundKey } from './weatherConditions.js';
import { startLoop, stopLoop, CUE_URLS } from '../../services/ui/audioCues.js';

vi.mock('../../services/ui/audioCues.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, startLoop: vi.fn(), stopLoop: vi.fn() };
});

beforeEach(() => {
    startLoop.mockClear();
    stopLoop.mockClear();
});

describe('weatherSoundKey (audio lane)', () => {
    it('maps every condition to its real audioCues bed — clear now sounds (owner ruling 2026-12-10); unknown stays silent', () => {
        const expected = {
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
        for (const [condition, bed] of Object.entries(expected)) {
            expect(weatherSoundKey(condition), condition).toBe(bed);
            expect(CUE_URLS[bed], bed).toBeTruthy();
        }
        expect(weatherSoundKey(undefined)).toBeNull();
        expect(weatherSoundKey('tornado-deprecated')).toBeNull();
    });
});

describe('WeatherAmbience lifecycle', () => {
    it.each([
        { condition: 'rain', bed: 'weather-rain' },
        { condition: 'clear', bed: 'weather-birds' },
    ])('starts the $condition bed while enabled', ({ condition, bed }) => {
        const { unmount } = render(<WeatherAmbience weather={{ condition }} enabled />);
        expect(startLoop).toHaveBeenCalledTimes(1);
        expect(startLoop).toHaveBeenCalledWith(bed);
        unmount();
    });

    it('silent lanes never start: muted pref or missing weather', () => {
        render(<WeatherAmbience weather={{ condition: 'storm' }} enabled={false} />);
        render(<WeatherAmbience weather={null} enabled />);
        expect(startLoop).not.toHaveBeenCalled();
        expect(stopLoop).not.toHaveBeenCalled();
    });

    it('condition change to a DIFFERENT bed swaps beds (stop old, start new — storm→clear hears the birds)', () => {
        const view = render(<WeatherAmbience weather={{ condition: 'storm' }} enabled />);
        view.rerender(<WeatherAmbience weather={{ condition: 'clear' }} enabled />);
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith('weather-storm');
        expect(startLoop).toHaveBeenCalledTimes(2);
        expect(startLoop).toHaveBeenLastCalledWith('weather-birds');
    });

    it('same-bed swaps never restart (fog→mist share the soft wind bed)', () => {
        const view = render(<WeatherAmbience weather={{ condition: 'fog' }} enabled />);
        view.rerender(<WeatherAmbience weather={{ condition: 'mist' }} enabled />);
        expect(startLoop).toHaveBeenCalledTimes(1);
        expect(startLoop).toHaveBeenCalledWith('weather-soft');
        expect(stopLoop).not.toHaveBeenCalled();
    });

    it('mute mid-bed stops it; unmute restarts the current bed', () => {
        const view = render(<WeatherAmbience weather={{ condition: 'wind' }} enabled />);
        view.rerender(<WeatherAmbience weather={{ condition: 'wind' }} enabled={false} />);
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith('weather-wind');
        view.rerender(<WeatherAmbience weather={{ condition: 'wind' }} enabled />);
        expect(startLoop).toHaveBeenCalledTimes(2);
        expect(startLoop).toHaveBeenLastCalledWith('weather-wind');
    });

    it('unmount stops a started bed but never a never-started one', () => {
        const bed = render(<WeatherAmbience weather={{ condition: 'wind' }} enabled />);
        bed.unmount();
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith('weather-wind');

        const silent = render(<WeatherAmbience weather={null} enabled />);
        silent.unmount();
        expect(stopLoop).toHaveBeenCalledTimes(1);
    });
});
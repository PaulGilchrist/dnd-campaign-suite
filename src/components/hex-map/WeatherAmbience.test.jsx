// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Weather ambience lifecycle (roadmap Item 10 + owner ruling 2026-12-10 —
// per-condition beds + the toolbar mute toggle). startLoop/stopLoop are the
// only seams mocked. Pins: each condition starts ITS bed (clear now sounds —
// the old overlay-only law is superseded), the enabled gate mutes/unmutes the
// whole lane, a condition change to a DIFFERENT bed swaps beds (stop old +
// start new), a same-bed swap never restarts (fog→mist share the soft wind
// bed), and weather clearing / mute / unmount all stop the bed. No clock
// involved anywhere.
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WeatherAmbience from './WeatherAmbience.jsx';
import WeatherOverlay from './WeatherOverlay.jsx';
import { hasWeatherOverlay, weatherSoundKey, WEATHER_SOUND_KEYS } from './weatherConditions.js';
import { startLoop, stopLoop, CUE_URLS } from '../../services/ui/audioCues.js';

vi.mock('../../services/ui/audioCues.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, startLoop: vi.fn(), stopLoop: vi.fn() };
});

beforeEach(() => {
    startLoop.mockClear();
    stopLoop.mockClear();
});

describe('hasWeatherOverlay (visual lane — unchanged by the sound ruling)', () => {
    it('clear and unknown/missing conditions paint nothing', () => {
        expect(hasWeatherOverlay('clear')).toBe(false);
        expect(hasWeatherOverlay(undefined)).toBe(false);
        expect(hasWeatherOverlay('tornado-deprecated')).toBe(false);
    });

    it('every overlay-bearing condition is visible', () => {
        for (const condition of ['cloudy', 'rain', 'storm', 'fog', 'mist', 'snow', 'wind', 'extreme']) {
            expect(hasWeatherOverlay(condition), condition).toBe(true);
        }
    });

    it("the law IS the overlay's own render face (cross-check)", () => {
        for (const condition of ['cloudy', 'rain', 'storm', 'fog', 'mist', 'snow', 'wind', 'extreme']) {
            const { container } = render(<WeatherOverlay weather={{ condition }} />);
            expect(container.querySelector('.weather-overlay'), condition).not.toBeNull();
        }
        for (const condition of ['clear', 'tornado-deprecated']) {
            const { container } = render(<WeatherOverlay weather={{ condition }} />);
            expect(container.querySelector('.weather-overlay')).toBeNull();
        }
    });
});

describe('weatherSoundKey (audio lane)', () => {
    it('maps every condition to its bed — clear now sounds (owner ruling 2026-12-10)', () => {
        expect(weatherSoundKey('clear')).toBe('weather-birds');
        expect(weatherSoundKey('cloudy')).toBe('weather-soft');
        expect(weatherSoundKey('fog')).toBe('weather-soft');
        expect(weatherSoundKey('mist')).toBe('weather-soft');
        expect(weatherSoundKey('rain')).toBe('weather-rain');
        expect(weatherSoundKey('storm')).toBe('weather-storm');
        expect(weatherSoundKey('snow')).toBe('weather-snow');
        expect(weatherSoundKey('wind')).toBe('weather-wind');
        expect(weatherSoundKey('extreme')).toBe('weather-extreme');
    });

    it('unknown/missing conditions are silent (honest null)', () => {
        expect(weatherSoundKey(undefined)).toBeNull();
        expect(weatherSoundKey('tornado-deprecated')).toBeNull();
    });

    it('every mapped bed key is a real audioCues cue (cross-lane census)', () => {
        for (const key of Object.values(WEATHER_SOUND_KEYS)) {
            expect(CUE_URLS[key], key).toBeTruthy();
        }
    });
});

describe('WeatherAmbience lifecycle', () => {
    it("starts the condition's bed while enabled", () => {
        const { unmount } = render(<WeatherAmbience weather={{ condition: 'rain', label: 'Rain' }} enabled />);
        expect(startLoop).toHaveBeenCalledTimes(1);
        expect(startLoop).toHaveBeenCalledWith('weather-rain');
        unmount();
    });

    it('clear weather sounds the birds bed — the ear now hears what the old overlay law muted', () => {
        render(<WeatherAmbience weather={{ condition: 'clear' }} enabled />);
        expect(startLoop).toHaveBeenCalledTimes(1);
        expect(startLoop).toHaveBeenCalledWith('weather-birds');
    });

    it('muted (enabled=false): nothing ever starts, weather or not', () => {
        render(<WeatherAmbience weather={{ condition: 'storm' }} enabled={false} />);
        render(<WeatherAmbience weather={null} enabled={false} />);
        expect(startLoop).not.toHaveBeenCalled();
        expect(stopLoop).not.toHaveBeenCalled();
    });

    it('no weather: nothing ever starts', () => {
        render(<WeatherAmbience weather={null} enabled />);
        expect(startLoop).not.toHaveBeenCalled();
        expect(stopLoop).not.toHaveBeenCalled();
    });

    it('condition change to a different bed swaps beds (stop old, start new)', () => {
        const view = render(<WeatherAmbience weather={{ condition: 'rain' }} enabled />);
        view.rerender(<WeatherAmbience weather={{ condition: 'storm' }} enabled />);
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith('weather-rain');
        expect(startLoop).toHaveBeenCalledTimes(2);
        expect(startLoop).toHaveBeenLastCalledWith('weather-storm');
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

    it('weather clearing swaps the storm bed out for the birds bed', () => {
        const view = render(<WeatherAmbience weather={{ condition: 'storm' }} enabled />);
        view.rerender(<WeatherAmbience weather={{ condition: 'clear' }} enabled />);
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith('weather-storm');
        expect(startLoop).toHaveBeenCalledTimes(2);
        expect(startLoop).toHaveBeenLastCalledWith('weather-birds');
    });

    it('unmount (navigation away / campaign leave) stops it', () => {
        const view = render(<WeatherAmbience weather={{ condition: 'wind' }} enabled />);
        view.unmount();
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith('weather-wind');
    });

    it('unmount while silent does not stop a never-started bed', () => {
        const view = render(<WeatherAmbience weather={null} enabled />);
        view.unmount();
        expect(stopLoop).not.toHaveBeenCalled();
    });
});
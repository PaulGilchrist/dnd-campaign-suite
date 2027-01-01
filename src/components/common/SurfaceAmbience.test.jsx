// @maintained-by-ai
// Surface ambience lifecycle (owner ruling 2027-01-01 — the audible-ambience
// carry, ruled dispatchable). startLoop/stopLoop are the only seams mocked
// (audioCues itself is covered in services/ui/audioCues.test, whose surface-
// bed block pins that the three keys ride the same loop/gate/pending-want
// laws as the weather beds). Pins:
//   - the surface→bed table census (every surface maps to a REAL audioCues
//     bed; the three keys are pairwise distinct — the structural floor of
//     "exactly ONE surface bed at a time", the Map dispatcher mounting one
//     board at a time being the runtime half);
//   - the FLOOR mixing law with the weather beds: on hex, an ACTIVE weather
//     bed (weather-sound ON + a condition that resolves to a bed key)
//     suppresses the overland bed — no double-bed stacking; every other
//     state (no weather, unknown condition, weather-sound muted) leaves the
//     floor audible; indoor/settlement carry no weather lane and never yield;
//   - the host lifecycle: each surface's mount starts its bed, unmount stops
//     it (and never stops a never-started one), a live yield flip stops and
//     restarts the bed the way a weather change swaps beds, and a same-want
//     re-render makes ZERO calls (the same-bed-swap law the census recipe
//     pins for weather beds).
// Host placement laws (board-root mount, outside the 2D↔3D swap; one host
// per board) are the Map/SettlementMap/HexMap render law — the bed follows
// whatever React does to the mounted board, which is the honest surface
// truth. No clock involved anywhere.
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SurfaceAmbience from './SurfaceAmbience.jsx';
import { SURFACE_BED_KEYS, surfaceBedKey, surfaceBedWant } from '../../services/ui/surfaceAmbience.js';
import { startLoop, stopLoop, CUE_URLS } from '../../services/ui/audioCues.js';

vi.mock('../../services/ui/audioCues.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, startLoop: vi.fn(), stopLoop: vi.fn() };
});

beforeEach(() => {
    startLoop.mockClear();
    stopLoop.mockClear();
});

describe('surface bed table (audio lane)', () => {
    it('maps every surface to its real audioCues bed, pairwise distinct; unknown surfaces stay silent', () => {
        const expected = {
            indoor: 'surface-dungeon',
            settlement: 'surface-tavern',
            hex: 'surface-overland',
        };
        expect(SURFACE_BED_KEYS).toEqual(expected);
        for (const [surface, bed] of Object.entries(expected)) {
            expect(surfaceBedKey(surface), surface).toBe(bed);
            expect(CUE_URLS[bed], bed).toBeTruthy();
        }
        // Distinct keys: two surfaces can never share one pooled element —
        // the structural half of the one-bed-at-a-time law.
        const beds = Object.values(SURFACE_BED_KEYS);
        expect(new Set(beds).size).toBe(beds.length);
        expect(surfaceBedKey(undefined)).toBeNull();
        expect(surfaceBedKey('dungeon-campaign')).toBeNull();
    });
});

describe('surfaceBedWant — the FLOOR mixing law with the weather beds', () => {
    it('indoor and settlement never yield (no weather lane on those surfaces)', () => {
        expect(surfaceBedWant({ surface: 'indoor' })).toBe('surface-dungeon');
        expect(surfaceBedWant({ surface: 'settlement' })).toBe('surface-tavern');
        // Even fed weather props, the non-hex surfaces ignore them.
        expect(surfaceBedWant({
            surface: 'indoor', weather: { condition: 'storm' }, weatherSoundEnabled: true,
        })).toBe('surface-dungeon');
    });

    it('hex floor plays whenever NO weather bed is active', () => {
        // No weather yet (pre-travel / a keyless doc)…
        expect(surfaceBedWant({ surface: 'hex', weather: null, weatherSoundEnabled: true })).toBe('surface-overland');
        // …an unknown condition (weatherSoundKey honest-null)…
        expect(surfaceBedWant({
            surface: 'hex', weather: { condition: 'tornado-deprecated' }, weatherSoundEnabled: true,
        })).toBe('surface-overland');
        // …or the weather-sound pref muted (no weather bed is active).
        expect(surfaceBedWant({
            surface: 'hex', weather: { condition: 'fog' }, weatherSoundEnabled: false,
        })).toBe('surface-overland');
    });

    it('hex floor YIELDS to an active weather bed (weather-sound ON + a keyed condition)', () => {
        expect(surfaceBedWant({
            surface: 'hex', weather: { condition: 'fog' }, weatherSoundEnabled: true,
        })).toBeNull();
        expect(surfaceBedWant({
            surface: 'hex', weather: { condition: 'storm' }, weatherSoundEnabled: true,
        })).toBeNull();
    });

    it('unknown surfaces want nothing', () => {
        expect(surfaceBedWant({ surface: undefined })).toBeNull();
    });
});

describe('SurfaceAmbience lifecycle', () => {
    it.each([
        { surface: 'indoor', bed: 'surface-dungeon' },
        { surface: 'settlement', bed: 'surface-tavern' },
        { surface: 'hex', bed: 'surface-overland' },
    ])('mounting the $surface board starts its bed; unmount stops it', ({ surface, bed }) => {
        const { unmount } = render(<SurfaceAmbience surface={surface} />);
        expect(startLoop).toHaveBeenCalledTimes(1);
        expect(startLoop).toHaveBeenCalledWith(bed);
        unmount();
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith(bed);
    });

    it('a same-want re-render makes ZERO calls (the same-bed-swap law)', () => {
        const view = render(<SurfaceAmbience surface="indoor" />);
        view.rerender(<SurfaceAmbience surface="indoor" />);
        expect(startLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).not.toHaveBeenCalled();
    });

    it('unmount never stops a never-started bed', () => {
        const silent = render(<SurfaceAmbience surface="hex" weather={{ condition: 'rain' }} weatherSoundEnabled />);
        expect(startLoop).not.toHaveBeenCalled();
        silent.unmount();
        expect(stopLoop).not.toHaveBeenCalled();
    });

    it('the hex yield flips LIVE: weather arriving retires the floor, weather leaving restores it', () => {
        // Floor first (no weather rolled yet)…
        const view = render(<SurfaceAmbience surface="hex" weather={null} weatherSoundEnabled />);
        expect(startLoop).toHaveBeenCalledTimes(1);
        expect(startLoop).toHaveBeenCalledWith('surface-overland');
        // …weather lands (a keyed condition + the pref ON): the weather bed
        // takes precedence — the floor stops, nothing new starts here.
        view.rerender(<SurfaceAmbience surface="hex" weather={{ condition: 'fog' }} weatherSoundEnabled />);
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith('surface-overland');
        expect(startLoop).toHaveBeenCalledTimes(1);
        // …the weather-sound pref mutes: no weather bed is active, the floor
        // returns (the re-entry restart law).
        view.rerender(<SurfaceAmbience surface="hex" weather={{ condition: 'fog' }} weatherSoundEnabled={false} />);
        expect(startLoop).toHaveBeenCalledTimes(2);
        expect(startLoop).toHaveBeenLastCalledWith('surface-overland');
    });

    it('each host manages ONLY its own bed key (independence under co-mount)', () => {
        // A structural anomaly (the dispatcher mounts one board at a time),
        // but it pins the law that matters: no host ever starts or stops a
        // DIFFERENT surface's bed.
        const indoor = render(<SurfaceAmbience surface="indoor" />);
        render(<SurfaceAmbience surface="settlement" />);
        expect(startLoop).toHaveBeenCalledTimes(2);
        expect(startLoop).toHaveBeenNthCalledWith(1, 'surface-dungeon');
        expect(startLoop).toHaveBeenNthCalledWith(2, 'surface-tavern');
        indoor.unmount();
        expect(stopLoop).toHaveBeenCalledTimes(1);
        expect(stopLoop).toHaveBeenCalledWith('surface-dungeon');
        expect(stopLoop).not.toHaveBeenCalledWith('surface-tavern');
    });
});

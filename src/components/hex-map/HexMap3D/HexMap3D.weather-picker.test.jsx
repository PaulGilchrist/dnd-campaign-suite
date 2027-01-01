// GM weather picker — 3D toolbar mount pins (owner decision 2027-01-01):
// the diorama toolbar mounts the SAME picker component the 2D sidebar owns
// (the Travel-toggle precedent — one control, both toolbar lanes), so a pick
// made in the 3D view displays in the 2D view too (the map doc's weather
// field is the single source). What ONLY this file pins is the 3D mount
// contract: the isLocalhost GM gate + the handler self-gate, and the pick
// dispatch reaching the host handler. hex3dScene.js is mocked (the scene
// class lane is owned by ./hex3dScene*.test.js); three.js is never loaded.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import HexMap3D from './HexMap3D.jsx';
import { WEATHER_EFFECTS } from '../../../services/campaign/weatherService.js';

vi.mock('../../../hooks/ui/useHeldKeys.js', () => ({
    default: () => {},
}));

vi.mock('./hex3dScene.js', () => ({
    Hex3DScene: class {
        init() { return Promise.resolve(); }
        buildMap() { return Promise.resolve(true); }
        setToggles() {}
        updateParty() {}
        setWeather() {}
        setHexOutline() {}
        setRuler() {}
        setStepCosts() {}
        setPickHandlers() {}
        stepCamera() {}
        topDown() {}
        dispose() {}
    },
}));

const hex3dProps = (overrides = {}) => ({
    displayName: 'North Reach',
    hexCols: 10,
    hexRows: 10,
    terrain: {},
    rivers: [],
    roads: [],
    pois: [],
    partyPosition: null,
    weather: null,
    isLocalhost: true,
    onExit: vi.fn(),
    ...overrides,
});

describe('HexMap3D weather picker mount', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('GM arm: renders the picker with the full conditions table and dispatches the pick', () => {
        const onPickWeather = vi.fn();
        render(<HexMap3D {...hex3dProps({ onPickWeather, weather: { condition: 'wind', label: 'High Wind', icon: 'wind' } })} />);
        const select = screen.getByTestId('hex-weather-picker');
        // The condition options are the full table (the disabled "Not set"
        // placeholder at the head is chrome, not a condition).
        expect([...select.options].slice(1).map((option) => option.value)).toEqual(Object.keys(WEATHER_EFFECTS));
        expect(select).toHaveValue('wind');
        fireEvent.change(select, { target: { value: 'extreme' } });
        expect(onPickWeather).toHaveBeenCalledTimes(1);
        expect(onPickWeather).toHaveBeenCalledWith('extreme');
    });

    it('visitor arm: no picker (the read-only weather faces stay the only face)', () => {
        render(<HexMap3D {...hex3dProps({ isLocalhost: false, onPickWeather: vi.fn() })} />);
        expect(screen.queryByTestId('hex-weather-picker')).toBeNull();
    });

    it('GM without the handler: no picker (the self-gate both mounts share)', () => {
        render(<HexMap3D {...hex3dProps()} />);
        expect(screen.queryByTestId('hex-weather-picker')).toBeNull();
    });
});
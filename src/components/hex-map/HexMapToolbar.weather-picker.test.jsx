// GM weather picker — toolbar mount pins (owner decision 2027-01-01). What
// ONLY this file pins is the toolbar's mount contract: the picker rides the
// editor-tools GM gate (the R13 split — a visitor gets the read-only weather
// faces, never the control), the handler self-gate (a host that supplies no
// onPickWeather renders no control), the option census rides the REAL table
// through the REAL mount, and the select adds NO button to the toolbar's
// button-title census (HexMapToolbar.test.jsx's byte-order contract stands
// untouched — the picker is a label+select control, the MapToolbar
// Floor/Walls idiom, not a new chrome family).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HexMapToolbar from './HexMapToolbar.jsx';
import { WEATHER_EFFECTS } from '../../services/campaign/weatherService.js';
import { TOOL_NONE, hexColsForSquare } from '../../config/outdoorConfig';

const CONDITIONS = Object.keys(WEATHER_EFFECTS);

describe('HexMapToolbar weather picker mount', () => {
    let props;
    let container;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        props = {
            onBack: vi.fn(),
            mapName: 'Test Map',
            tool: TOOL_NONE,
            setTool: vi.fn(),
            selectedTerrain: 'grassland',
            setSelectedTerrain: vi.fn(),
            terrainTypes: [{ id: 'grassland', name: 'Grassland', fill: '#4a7c3f' }],
            zoomIn: vi.fn(),
            zoomOut: vi.fn(),
            resetView: vi.fn(),
            centerOnParty: vi.fn(),
            zoom: 1.0,
            poiPanelOpen: false,
            setPoiPanelOpen: vi.fn(),
            encounterPanelOpen: false,
            setEncounterPanelOpen: vi.fn(),
            gridSize: 30,
            hexCols: hexColsForSquare(30),
            campaignName: 'test-campaign',
            resizeMapName: 'test-map',
            worldAtlasLocked: false,
            onResized: vi.fn(),
            marchingOrderOpen: false,
            setMarchingOrderOpen: vi.fn(),
            marchingOrder: [],
            isLocalhost: true,
        };
    });

    afterEach(() => {
        container.remove();
    });

    const renderToolbar = (overrideProps = {}) =>
        render(<HexMapToolbar {...props} {...overrideProps} />, { container });

    const titleBytes = () =>
        [...container.querySelectorAll('button[title]')].map((b) => b.getAttribute('title'));

    it('GM arm: renders the picker with the full conditions table and dispatches the pick', () => {
        const onPickWeather = vi.fn();
        renderToolbar({ onPickWeather, weather: { condition: 'rain', label: 'Rain', icon: 'cloud-rain' } });
        const select = screen.getByTestId('hex-weather-picker');
        // The condition options are the full table (the disabled "Not set"
        // placeholder at the head is chrome, not a condition).
        expect([...select.options].slice(1).map((option) => option.value)).toEqual(CONDITIONS);
        // The select mirrors the doc's current weather.
        expect(select).toHaveValue('rain');
        fireEvent.change(select, { target: { value: 'storm' } });
        expect(onPickWeather).toHaveBeenCalledTimes(1);
        expect(onPickWeather).toHaveBeenCalledWith('storm');
    });

    it('visitor arm: no picker at all (the read-only weather faces stay the only face)', () => {
        const visitorProps = { ...props };
        delete visitorProps.isLocalhost;
        render(<HexMapToolbar {...visitorProps} onPickWeather={vi.fn()} weather={null} />, { container });
        expect(screen.queryByTestId('hex-weather-picker')).toBeNull();
    });

    it('GM without the handler: no picker (the self-gate — hosts that wire nothing render nothing)', () => {
        renderToolbar({ weather: null });
        expect(screen.queryByTestId('hex-weather-picker')).toBeNull();
    });

    it('the picker adds NO button — the toolbar button-title census stands unchanged', () => {
        renderToolbar({ weather: null });
        const withoutPicker = titleBytes();
        renderToolbar({ onPickWeather: vi.fn(), weather: null });
        const withPicker = titleBytes();
        expect(withPicker).toEqual(withoutPicker);
        // And the picker itself is a label+select control, not a button.
        expect(container.querySelector('.hex-weather-picker select')).toBeTruthy();
        expect(container.querySelectorAll('.hex-weather-picker button')).toHaveLength(0);
    });
});
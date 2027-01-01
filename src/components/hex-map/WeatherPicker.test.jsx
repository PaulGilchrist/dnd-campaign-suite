// WeatherPicker component pins (owner decision 2027-01-01, GM weather
// picker): the option-set census (the rendered <option>s ARE the
// authoritative WEATHER_EFFECTS table — every condition, table order, the
// row's own label on each option, nothing fabricated), the value face
// (the select mirrors the doc's current weather; a keyless doc reads blank,
// never a fabricated selection), the pick dispatch (one onPick(condition)
// per change — the host writes the row through setWeather), and the
// self-gate (a host that supplies no pick handler renders no control — the
// host-supplied-handler idiom's observable face, ONE gate site for both
// toolbar mounts).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import WeatherPicker from './WeatherPicker.jsx';
import { WEATHER_EFFECTS } from '../../services/campaign/weatherService.js';

const CONDITIONS = Object.keys(WEATHER_EFFECTS);

const renderPicker = (overrides = {}) =>
    render(<WeatherPicker weather={null} onPick={vi.fn()} {...overrides} />);

describe('WeatherPicker', () => {
    it('offers EVERY condition from the authoritative table, in table order, with the row labels', () => {
        renderPicker();
        const options = [...screen.getByTestId('hex-weather-picker').options];
        // The unset face first (the Floor/Walls placeholder idiom): "Not set",
        // disabled — never a presumed condition, never pickable.
        expect(options[0].value).toBe('');
        expect(options[0].disabled).toBe(true);
        expect(options[0].textContent).toBe('Not set');
        // The census: the condition options == conditions table, table order.
        const conditions = options.slice(1);
        expect(conditions.map((option) => option.value)).toEqual(CONDITIONS);
        // The faces are the table's own labels — nothing fabricated.
        for (const option of conditions) {
            expect(option.textContent).toBe(WEATHER_EFFECTS[option.value].label);
        }
    });

    it('mirrors the current weather; a keyless doc reads blank, never a fabricated selection', () => {
        const { rerender } = renderPicker({ weather: { condition: 'cloudy', label: 'Cloudy', icon: 'cloud' } });
        expect(screen.getByTestId('hex-weather-picker')).toHaveValue('cloudy');

        rerender(<WeatherPicker weather={null} onPick={vi.fn()} />);
        // No weather set → the disabled "Not set" placeholder face (the DOM
        // value reads the placeholder; the picker CHOOSES, never presumes).
        expect(screen.getByTestId('hex-weather-picker')).toHaveValue('');
    });

    it('dispatches one onPick(condition) per change — the host owns the write', () => {
        const onPick = vi.fn();
        renderPicker({ onPick });
        fireEvent.change(screen.getByTestId('hex-weather-picker'), { target: { value: 'extreme' } });
        expect(onPick).toHaveBeenCalledTimes(1);
        expect(onPick).toHaveBeenCalledWith('extreme');
    });

    it('renders nothing without a pick handler (the self-gate both toolbar mounts share)', () => {
        render(<WeatherPicker weather={null} onPick={undefined} />);
        expect(screen.queryByTestId('hex-weather-picker')).toBeNull();
        expect(screen.queryByText('Conditions')).toBeNull();
    });

    it('exposes an accessible name and a title (the toolbar control a11y tier)', () => {
        renderPicker();
        const select = screen.getByTestId('hex-weather-picker');
        expect(select).toHaveAttribute('aria-label', 'Weather condition');
        expect(select.getAttribute('title')).toBeTruthy();
    });
});
import { weatherPickOptions } from './weatherConditions.js';

// GM weather picker (owner decision 2027-01-01): the choose-vs-roll face on
// the EXISTING setWeather write lane — the travel panel's re-roll die (R13)
// stays the ROLL face; this control is the CHOOSE face. Both mount the SAME
// component (the Travel-toggle precedent: one control, both toolbar lanes),
// so a pick made in EITHER the 2D or 3D hex map displays in both — the map
// doc's `weather` field is the single source, last-writer-wins shared table.
//
// The option set IS the authoritative conditions table (weatherPickOptions —
// WEATHER_EFFECTS via weatherConditions.js): every condition, table order,
// the row's own label on each option — nothing fabricated. A selection calls
// onPick(condition); the host (HexMap handlePickWeather) writes the row the
// roll would produce through setWeather — no new write path, no new doc
// field. GM-gated by the HOST (isLocalhost, the R13 split): visitors keep the
// read-only weather faces (TravelPanel readout, 2D overlay, 3D treatment,
// audio beds) and never see this control. No travel arming required.
// The handler gate lives HERE (one gate site for BOTH toolbar mounts — the
// host-supplied-handler idiom's observable face): a host that supplies no
// pick handler renders no control, exactly like the toolbar's other
// host-gated buttons.
function WeatherPicker({ weather, onPick }) {
    if (!onPick) return null;
    const options = weatherPickOptions();
    return (
        <label className="hex-weather-picker no-print">
            {/* "Conditions", not "Weather" — the toolbar lanes already speak
                "Weather" (the 3D visibility checkbox, the 2D sound toggle);
                the picker's face is the CONDITION table's name, and the
                select's face shows the live condition. */}
            <span className="hex-weather-picker-label">Conditions</span>
            <select
                value={weather?.condition || ''}
                onChange={(e) => onPick(e.target.value)}
                aria-label="Weather condition"
                title="Set the weather — writes the same field the travel panel's re-roll writes"
                data-testid="hex-weather-picker"
            >
                {/* The unset face (the indoor MapToolbar Floor/Walls
                    "Theme default" placeholder idiom): a keyless doc reads
                    "Not set" — never a presumed condition. Disabled (a pick
                    can never write "" back); the nine condition options are
                    the authoritative table, nothing else. */}
                <option value="" disabled>Not set</option>
                {options.map((option) => (
                    <option key={option.condition} value={option.condition}>
                        {option.label}
                    </option>
                ))}
            </select>
        </label>
    );
}

export default WeatherPicker;
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import WeatherOverlay from './WeatherOverlay.jsx';

// Owns the overlay's render contract only: how a weather prop maps to rendered
// bytes. Forwarding/reroll lives in HexMap.additional.test.jsx (#792), the
// extreme_weather travel guard in HexMap.extreme-weather.test.jsx, and weather
// math in services/campaign/weatherService.test.js — none re-tested here.
//
// Oracle: OVERLAY_CONFIG in weatherConditions.js plus each effect component's
// authored literals. Particle counts (rain 300, storm 480, snow 220, wind 100,
// fog 12, cloud 5, extreme streaks 160) and storm's 5 lightning flashes are
// copied verbatim as the spec (counts re-specced by the Phase 1 weather pass,
// 2026-12-09); per-particle positions/opacities are Math.random per render and
// are deliberately NOT pinned. CSS animation delays are benign presentation.
// pointer-events: none is authored in HexMap.css (not visible to jsdom).

// Present conditions: exact root className, particle variant + exact count,
// lightning count. Decorative containers (particles, lightning) must be
// aria-hidden; nothing else may be.
const PRESENT_CONTRACT = [
  { condition: 'cloudy', rootClass: 'weather-overlay weather-cloudy', particleClass: 'cloud-shadow', particleCount: 5, lightningCount: 0 },
  { condition: 'rain', rootClass: 'weather-overlay weather-rain', particleClass: 'rain-drop', particleCount: 300, lightningCount: 0 },
  { condition: 'storm', rootClass: 'weather-overlay weather-storm', particleClass: 'rain-drop', particleCount: 480, lightningCount: 5 },
  { condition: 'fog', rootClass: 'weather-overlay weather-fog', particleClass: 'fog-patch', particleCount: 12, lightningCount: 0 },
  { condition: 'mist', rootClass: 'weather-overlay weather-mist', particleClass: 'fog-patch', particleCount: 12, lightningCount: 0 },
  { condition: 'snow', rootClass: 'weather-overlay weather-snow', particleClass: 'snow-flake', particleCount: 220, lightningCount: 0 },
  { condition: 'wind', rootClass: 'weather-overlay weather-wind', particleClass: 'wind-line', particleCount: 100, lightningCount: 0 },
  { condition: 'extreme', rootClass: 'weather-overlay weather-extreme', particleClass: 'extreme-streak', particleCount: 160, lightningCount: 0 },
];

describe('WeatherOverlay', () => {
  it.each(PRESENT_CONTRACT)(
    'renders $condition as $rootClass with $particleCount $particleClass particle(s) and $lightningCount lightning',
    ({ condition, rootClass, particleClass, particleCount, lightningCount }) => {
      const { container } = render(<WeatherOverlay weather={{ condition }} />);
      const overlay = container.querySelector('.weather-overlay');
      expect(overlay).not.toBeNull();
      expect(overlay.className).toBe(rootClass);

      const particles = overlay.querySelector('.weather-particles');
      expect(particles).toBeInTheDocument();
      expect(particles.querySelectorAll(`.${particleClass}`)).toHaveLength(particleCount);
      // No cross-variant particles leaked into this condition.
      for (const other of PRESENT_CONTRACT) {
        if (other.particleClass !== particleClass) {
          expect(particles.querySelectorAll(`.${other.particleClass}`)).toHaveLength(0);
        }
      }

      const lightning = overlay.querySelector('.lightning-flashes');
      expect(overlay.querySelectorAll('.lightning-flash')).toHaveLength(lightningCount);
      if (lightningCount) {
        expect(lightning).toBeInTheDocument();
      } else {
        expect(lightning).toBeNull();
      }

      // Only the decorative layers are hidden from assistive tech: the particle
      // container (always present) plus the lightning container (storm only).
      expect(overlay.querySelectorAll('[aria-hidden="true"]')).toHaveLength(
        1 + (lightning ? 1 : 0)
      );
    }
  );

  it.each([
    { weather: null, label: 'absent weather (null)' },
    { weather: { condition: 'clear' }, label: 'clear (config maps to null overlay)' },
    { weather: { condition: 'blizzard' }, label: 'unrecognized condition' },
  ])('renders nothing for $label', ({ weather }) => {
    const { container } = render(<WeatherOverlay weather={weather} />);
    expect(container.innerHTML).toBe('');
  });
});

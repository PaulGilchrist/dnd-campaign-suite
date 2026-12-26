// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Journey-so-far trail layer (map-campaign-weave §4): breadcrumb dots for the
// persistent visitedHexes record, the journey-trail testid the discoverability
// contract names, and the empty-record silence (a fresh board renders nothing).
// Loader lanes (seeding/append/reset/adoption) live in
// hooks/useMapLoader.journey-trail.test.js — do not duplicate them here.
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import JourneyTrailLayer from './JourneyTrailLayer.jsx';

const renderLayer = (trail) => render(
    <svg width="600" height="600">
        <JourneyTrailLayer trail={trail} />
    </svg>,
);

describe('JourneyTrailLayer', () => {
    it('renders one breadcrumb dot per visited hex, each at its own position, under the journey-trail testid', () => {
        const { container } = renderLayer({
            visitedHexes: [{ col: 1, row: 1 }, { col: 2, row: 1 }, { col: 3, row: 2 }],
            visitedPois: [],
        });

        const layer = container.querySelector('[data-testid="journey-trail"]');
        expect(layer).not.toBeNull();
        // Chrome, never a hit target (SVG attribute: kebab-case in the DOM).
        expect(layer.getAttribute('pointer-events')).toBe('none');

        const dots = [...layer.querySelectorAll('circle.journey-trail-dot')];
        expect(dots).toHaveLength(3);
        // Every hex lands on its own pixel — distinct hexes never collapse
        // onto one breadcrumb (guards the hexToPixel wiring, not its math).
        const positions = new Set(dots.map((d) => `${d.getAttribute('cx')},${d.getAttribute('cy')}`));
        expect(positions.size).toBe(3);
    });

    it.each([
        ['an absent trail', null],
        ['an empty visitedHexes list', { visitedHexes: [], visitedPois: [] }],
        ['a visitedPois-only record (the hexes carry the trail visual)', { visitedHexes: [], visitedPois: ['poi-1'] }],
    ])('renders nothing for %s (the fresh board stays clean)', (_label, trail) => {
        const { container } = renderLayer(trail);
        expect(container.querySelector('[data-testid="journey-trail"]')).toBeNull();
    });
});

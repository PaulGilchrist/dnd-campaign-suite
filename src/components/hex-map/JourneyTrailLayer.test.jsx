// @maintained-by-ai
// Journey-so-far trail layer (map-campaign-weave §4): breadcrumb dots for the
// persistent visitedHexes record, the journey-trail testid the discoverability
// contract names, and the empty-record silence (a fresh board renders nothing).
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import JourneyTrailLayer from './JourneyTrailLayer.jsx';

const renderLayer = (trail) => render(
    <svg width="600" height="600">
        <JourneyTrailLayer trail={trail} />
    </svg>,
);

describe('JourneyTrailLayer', () => {
    it('renders one breadcrumb dot per visited hex under the journey-trail testid', () => {
        const { container } = renderLayer({
            visitedHexes: [{ col: 1, row: 1 }, { col: 2, row: 1 }, { col: 3, row: 2 }],
            visitedPois: [],
        });

        const layer = container.querySelector('[data-testid="journey-trail"]');
        expect(layer).not.toBeNull();
        expect(layer.querySelectorAll('circle.journey-trail-dot')).toHaveLength(3);
        // Chrome, never a hit target (SVG attribute: kebab-case in the DOM).
        expect(layer.getAttribute('pointer-events')).toBe('none');
    });

    it('renders nothing for an empty or absent trail (the fresh board stays clean)', () => {
        const { container } = renderLayer({ visitedHexes: [], visitedPois: [] });
        expect(container.querySelector('[data-testid="journey-trail"]')).toBeNull();

        const second = renderLayer(null);
        expect(second.container.querySelector('[data-testid="journey-trail"]')).toBeNull();
    });

    it('a visitedPois-only record still renders no dots (the hexes carry the trail visual)', () => {
        const { container } = renderLayer({ visitedHexes: [], visitedPois: ['poi-1'] });
        expect(container.querySelector('[data-testid="journey-trail"]')).toBeNull();
    });
});
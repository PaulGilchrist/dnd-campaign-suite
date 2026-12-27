// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:39:00
// Lane: POILayer sprite presence + the overview tier wrapper (map-visual-polish
// Phase 3). Regression oracle: the tier wrapper's un-scaled branch once
// rendered the contact shadow WITHOUT the icon (every POI invisible at zoom
// >= 1), which no sibling suite pinned — this file does.
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import POILayer from './POILayer.jsx';

const POI = (type, id) => ({ id, type, label: id, col: 4, row: 4, visible: true });

const renderLayer = (pois, zoom) => render(
    <svg width="600" height="600">
        <POILayer pois={pois} zoom={zoom} isLocalhost />
    </svg>
);

describe('POILayer sprite presence', () => {
    it('at the overview threshold: shadow + sprite render together, un-wrapped', () => {
        // zoom 1 == POI_OVERVIEW_ZOOM boundary — the tierScale === 1 branch.
        // Regression oracle: this branch once rendered the contact shadow
        // WITHOUT the icon (every POI invisible at zoom >= 1).
        const { container } = renderLayer([POI('camp', 'p1')], 1);
        expect(container.querySelector('ellipse[fill="url(#poi-contact-shadow)"]')).not.toBeNull();
        const sprite = container.querySelector('image.poi-sprite');
        expect(sprite).not.toBeNull();
        expect(sprite.getAttribute('href')).toBe('/images/pois/camp.png');
        expect(container.querySelector('g[transform*="scale"]')).toBeNull();
    });

    it('below the threshold, the tier scale group wraps the TIERED type only', () => {
        const { container } = renderLayer([POI('city', 'p1'), POI('tower', 'p2')], 0.5);
        const wrapper = container.querySelector('g[transform*="scale"]');
        expect(wrapper).not.toBeNull();
        // The wrapper carries exactly one sprite — the city's, not the
        // un-tiered tower's — and both POIs still render their sprites.
        const wrapped = wrapper.querySelectorAll('image.poi-sprite');
        expect(wrapped).toHaveLength(1);
        expect(wrapped[0].getAttribute('href')).toBe('/images/pois/city.png');
        expect(container.querySelectorAll('image.poi-sprite')).toHaveLength(2);
    });

    it('falls back to the inline symbol for types without sprite art', () => {
        const { container } = renderLayer([POI('void-gate', 'p1')], 2);
        expect(container.querySelector('image.poi-sprite')).toBeNull();
        expect(container.querySelector('use[href="#poi-void-gate"]')).not.toBeNull();
    });
});

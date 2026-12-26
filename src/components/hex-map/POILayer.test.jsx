// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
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
    it('renders the sprite icon at/above the overview threshold (no wrapper)', () => {
        const { container } = renderLayer([POI('tower', 'p1')], 2);
        const sprite = container.querySelector('image.poi-sprite');
        expect(sprite).not.toBeNull();
        expect(sprite.getAttribute('href')).toBe('/images/pois/tower.png');
        expect(container.querySelector('g[transform*="scale"]')).toBeNull();
    });

    it('renders shadow + icon together at/above the threshold for un-tiered types', () => {
        const { container } = renderLayer([POI('camp', 'p1')], 1);
        expect(container.querySelector('ellipse[fill="url(#poi-contact-shadow)"]')).not.toBeNull();
        expect(container.querySelector('image.poi-sprite')).not.toBeNull();
    });

    it('wraps shadow + icon in the tier scale group below the threshold', () => {
        const { container } = renderLayer([POI('city', 'p1'), POI('tower', 'p2')], 0.5);
        const wrapper = container.querySelector('g[transform*="scale"]');
        expect(wrapper).not.toBeNull();
        // The wrapper carries the city (1.6×) but not the un-tiered tower.
        expect(wrapper.querySelectorAll('image.poi-sprite')).toHaveLength(1);
        expect(container.querySelectorAll('image.poi-sprite')).toHaveLength(2);
    });

    it('falls back to the inline symbol for types without sprite art', () => {
        const { container } = renderLayer([POI('void-gate', 'p1')], 2);
        expect(container.querySelector('image.poi-sprite')).toBeNull();
        expect(container.querySelector('use[href="#poi-void-gate"]')).not.toBeNull();
    });
});

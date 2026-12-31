// P2-04 lane: the settlement ground's subtle texture hint — the mottle pattern
// (base rect + hand-authored patch shapes) under the unchanged grid pattern.
// jsdom renders SVG fine; the pins are DOM-shape pins (pattern ids, shape
// counts, base fill), not pixels.
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import SettlementGridLayer from './SettlementGridLayer.jsx';
import { SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';

describe('SettlementGridLayer', () => {
    it('paints the ground from the mottle pattern and keeps the grid pattern above it', () => {
        const { container } = render(
            <svg><SettlementGridLayer gridSize={10} /></svg>,
        );
        const ground = container.querySelector('[data-testid="settlement-ground"]');
        const grid = container.querySelector('[data-testid="settlement-grid"]');
        expect(ground).toBeTruthy();
        expect(grid).toBeTruthy();
        expect(ground.getAttribute('fill')).toBe('url(#settlement-ground-pattern)');
        expect(grid.getAttribute('fill')).toBe('url(#settlement-grid-pattern)');
        // Board-sized rects (one rect per layer, the §3.1 law).
        const size = 10 * SETTLEMENT_CELL_SIZE;
        expect(ground).toHaveAttribute('width', String(size));
        expect(ground).toHaveAttribute('height', String(size));
    });

    it('the mottle pattern carries the base rect + every hand-authored shape inset from the tile', () => {
        const { container } = render(
            <svg><SettlementGridLayer gridSize={4} /></svg>,
        );
        const pattern = container.querySelector('#settlement-ground-pattern');
        expect(pattern).toBeTruthy();
        const shapes = pattern.querySelectorAll('ellipse, circle');
        expect(shapes.length).toBeGreaterThan(10);
        const tile = Number(pattern.getAttribute('width'));
        expect(tile).toBe(SETTLEMENT_CELL_SIZE * 8);
        shapes.forEach((s) => {
            const cx = Number(s.getAttribute('cx'));
            const extent = s.tagName === 'ellipse'
                ? Math.max(Number(s.getAttribute('rx')), Number(s.getAttribute('ry')))
                : Number(s.getAttribute('r'));
            // Inset law: no shape may touch (or cross) a tile edge — that is
            // what keeps the 8-cell repeat seam-free.
            expect(cx - extent, 'shape must stay inset from the tile').toBeGreaterThanOrEqual(0);
            expect(cx + extent, 'shape must stay inset from the tile').toBeLessThanOrEqual(tile);
        });
    });
});

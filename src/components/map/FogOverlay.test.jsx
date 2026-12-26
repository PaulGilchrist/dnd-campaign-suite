// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import FogOverlay from './FogOverlay.jsx';

// FogOverlay unit lane: props → fog rects, exact bytes.
// Owns: cell count, verbatim geometry from an authored fixture (incl. the
// data-cell="gx,gy" stamps), role class string per role, empty/null fog
// honesty, props-driven re-render, and per-lane fog decoration (GM sharp
// cells vs the visitor veil pattern + soften filter).
// Not owned (owner cited):
//   - fog visibility/expansion math ......... useFogOfWar service
//   - hiding placed items under fog ......... PlacedItems-fog.test.jsx
//   - mounted SVG + role wiring ............. Map.test.jsx ("Map - fog of war role rendering")
//   - fill/opacity/pointer-events bytes ..... Map.css (.fog-cell rules)

// Fog CELLS only: the player lane's <defs> carries a pattern base rect that
// is veil material, not a fog cell (it carries no data-cell).
const rectFacts = (container) => Array.from(container.querySelectorAll('rect[data-cell]')).map((rect) => ({
    cell: rect.getAttribute('data-cell'),
    x: Number(rect.getAttribute('x')),
    y: Number(rect.getAttribute('y')),
    width: Number(rect.getAttribute('width')),
    height: Number(rect.getAttribute('height')),
    cls: rect.getAttribute('class'),
}));

describe('FogOverlay', () => {
    it.each([
        { name: 'undefined fog', props: {} },
        { name: 'null fog', props: { fog: null } },
        { name: 'empty fog set', props: { fog: new Set() } },
    ])('renders nothing for $name', ({ props }) => {
        const { container } = render(<FogOverlay {...props} isLocalhost />);
        expect(container.innerHTML).toBe('');
    });

    it.each([
        { isLocalhost: true, cellClass: 'fog-cell' },
        { isLocalhost: false, cellClass: 'fog-cell-player' },
    ])('renders one exact rect per fog cell for class "$cellClass"', ({ isLocalhost, cellClass }) => {
        // Authored fixture: CELL_SIZE = 40 px per grid cell. '3,7' covers
        // multi-digit coordinates (x=120, y=280); data-cell rides verbatim.
        const fog = new Set(['0,0', '1,0', '2,1', '3,7']);
        const { container } = render(<FogOverlay fog={fog} isLocalhost={isLocalhost} />);

        expect(rectFacts(container)).toEqual([
            { cell: '0,0', x: 0, y: 0, width: 40, height: 40, cls: `no-print ${cellClass}` },
            { cell: '1,0', x: 40, y: 0, width: 40, height: 40, cls: `no-print ${cellClass}` },
            { cell: '2,1', x: 80, y: 40, width: 40, height: 40, cls: `no-print ${cellClass}` },
            { cell: '3,7', x: 120, y: 280, width: 40, height: 40, cls: `no-print ${cellClass}` },
        ]);
    });

    it('re-renders to the new fog exactly when fog changes (no stale cells)', () => {
        const { container, rerender } = render(
            <FogOverlay fog={new Set(['0,0'])} isLocalhost={false} />
        );
        expect(rectFacts(container).map((r) => r.cell)).toEqual(['0,0']);

        rerender(<FogOverlay fog={new Set(['1,0', '2,1'])} isLocalhost={false} />);
        expect(rectFacts(container).map((r) => r.cell)).toEqual(['1,0', '2,1']);
    });

    it.each([
        { name: 'GM lane keeps sharp cells: no defs, no filter wrapper', isLocalhost: true, decorated: false },
        { name: 'visitor lane wraps the cells in the soften filter and defines the veil pattern', isLocalhost: false, decorated: true },
    ])('$name', ({ isLocalhost, decorated }) => {
        const { container } = render(<FogOverlay fog={new Set(['0,0', '1,0'])} isLocalhost={isLocalhost} />);

        if (!decorated) {
            expect(container.querySelector('defs')).toBeNull();
            expect(container.querySelector('g[filter]')).toBeNull();
            expect(rectFacts(container)).toHaveLength(2);
            return;
        }
        // Map.css paints .fog-cell-player with url(#fog-veil), so the pattern
        // id is a cross-file contract; the cell group's filter must resolve to
        // a filter defined in the same SVG (no dangling reference).
        expect(container.querySelector('pattern#fog-veil')).not.toBeNull();
        const filter = container.querySelector('filter');
        expect(filter).not.toBeNull();
        const group = container.querySelector(`g[filter="url(#${filter.getAttribute('id')})"]`);
        expect(group).not.toBeNull();
        expect(group.querySelectorAll('rect[data-cell]')).toHaveLength(2);
    });
});

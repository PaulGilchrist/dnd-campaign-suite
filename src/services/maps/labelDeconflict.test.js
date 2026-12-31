// P2-01 lane: the token-label collision rules (stack/offset/hide). Pure
// geometry — no DOM, no runtime store. Pins: natural slot, neighbour stacking,
// hide-after-max-steps, selected-priority placement, and far-apart tokens
// staying natural (the deconflict pass must never move what does not collide).
import { describe, it, expect } from 'vitest';
import {
    deconflictTokenLabels,
    LABEL_BASE_DY,
    LABEL_STACK_STEP,
    MAX_LABEL_STACKS,
} from './labelDeconflict.js';

const token = (id, cx, cy, name = 'Long_Name_Here', priority = 0) => ({
    id, cx, cy, radius: 20, name, priority,
});

describe('deconflictTokenLabels', () => {
    it('a lone token keeps the natural slot under its disc', () => {
        const layout = deconflictTokenLabels([token('a', 100, 100)]);
        expect(layout.get('a')).toEqual({ dy: LABEL_BASE_DY, hidden: false });
    });

    it('far-apart tokens all stay natural (no needless stacking)', () => {
        const layout = deconflictTokenLabels([
            token('a', 0, 0),
            token('b', 800, 0),
            token('c', 0, 800),
        ]);
        for (const id of ['a', 'b', 'c']) {
            expect(layout.get(id).hidden).toBe(false);
            expect(layout.get(id).dy).toBe(LABEL_BASE_DY);
        }
    });

    it('an adjacent neighbour stacks one step down instead of overlapping', () => {
        // Cells are 40px; a 15-char name (~126px) always spans its neighbour.
        const layout = deconflictTokenLabels([
            token('a', 0, 0),
            token('b', 40, 0),
        ]);
        expect(layout.get('a')).toEqual({ dy: LABEL_BASE_DY, hidden: false });
        expect(layout.get('b')).toEqual({ dy: LABEL_BASE_DY + LABEL_STACK_STEP, hidden: false });
    });

    it('a third colliding neighbour takes the last stack step (still visible)', () => {
        const layout = deconflictTokenLabels([
            token('a', 0, 0),
            token('b', 40, 0),
            token('c', 80, 0),
        ]);
        expect(layout.get('a')).toEqual({ dy: LABEL_BASE_DY, hidden: false });
        expect(layout.get('b').hidden).toBe(false);
        expect(layout.get('b').dy).toBe(LABEL_BASE_DY + LABEL_STACK_STEP);
        expect(MAX_LABEL_STACKS).toBe(2);
        expect(layout.get('c')).toEqual({
            dy: LABEL_BASE_DY + LABEL_STACK_STEP * MAX_LABEL_STACKS, hidden: false,
        });
    });

    it('a fourth colliding token hides (every slot taken)', () => {
        // Near-same-cell cluster: every x-range overlaps, so the fourth token
        // finds no free band among the three already placed.
        const layout = deconflictTokenLabels([
            token('a', 0, 0),
            token('b', 10, 0),
            token('c', 20, 0),
            token('d', 30, 0),
        ]);
        expect(layout.get('d').hidden).toBe(true);
    });

    it('selected priority wins the natural slot even last in array order', () => {
        const layout = deconflictTokenLabels([
            token('a', 0, 0),
            token('b', 40, 0),
            token('sel', 0, 0, 'Selected', 1),
        ]);
        // 'sel' shares a cell with 'a' (same cx/cy): priorities place it first,
        // so IT keeps the natural slot and 'a' stacks.
        expect(layout.get('sel')).toEqual({ dy: LABEL_BASE_DY, hidden: false });
        expect(layout.get('a').hidden).toBe(false);
        expect(layout.get('a').dy).not.toBe(LABEL_BASE_DY);
    });

    it('same-cell buried tokens stack instead of painting one label over another', () => {
        // The stack fan offsets a buried token ~10px; labels must not overlap.
        const layout = deconflictTokenLabels([
            token('top', 100, 100),
            token('buried', 100, 110),
        ]);
        expect(layout.get('top')).toEqual({ dy: LABEL_BASE_DY, hidden: false });
        expect(layout.get('buried').hidden).toBe(false);
        expect(layout.get('buried').dy).not.toBe(LABEL_BASE_DY);
    });

    it('short names in far cells stay natural (width estimate respects length)', () => {
        const layout = deconflictTokenLabels([
            token('a', 0, 0, 'Bo'),
            token('b', 40, 0, 'Bo'),
        ]);
        // 2 chars ≈ 17px wide vs a 40px cell: no horizontal overlap.
        expect(layout.get('a').dy).toBe(LABEL_BASE_DY);
        expect(layout.get('b').dy).toBe(LABEL_BASE_DY);
    });
});

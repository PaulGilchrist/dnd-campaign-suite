// ─── Lane: sized selection highlights (owner request 2026-12-31) ────────────
// SelectedItemHighlights draws a creature row's highlight as its AVATAR BOX —
// span × span cells anchored at the token's cell (the box the 2D disc and the
// 3D footprint paint). Span 1 stays the historic 40×40; props keep the
// wide/narrow logic byte-unchanged. Owned here: the highlight rect geometry.
// Owned elsewhere: the bounds math (selectionBounds.test.js).
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { SelectedItemHighlights } from './MapSelectionLayers.jsx';
import { CELL_SIZE } from '../../config/mapConfig';

const BESTIARY = [
    { index: 'rat', name: 'Rat', size: 'Tiny' },
    { index: 'ogre', name: 'Ogre', size: 'Large' },
    { index: 'tarrasque', name: 'Tarrasque', size: 'Gargantuan' },
];

const item = (id, type, gridX, gridY, name) => ({ id, type, name, gridX, gridY });
const num = (el, attr) => Number(el.getAttribute(attr));

const renderSel = (items, monsters = BESTIARY) => {
    const { container } = render(
        <svg>
            <SelectedItemHighlights selectedItems={new Set(items.map(i => i.id))} placedItems={items} monsters={monsters} />
        </svg>
    );
    return container.querySelector('rect.selection-item-highlight');
};

describe('SelectedItemHighlights — sized creature footprints', () => {
    it('a Large token highlights its 2-cell avatar box at the anchor cell', () => {
        const rect = renderSel([item('o1', 'monster', 3, 4, 'Ogre')]);
        expect(num(rect, 'x')).toBe(3 * CELL_SIZE);
        expect(num(rect, 'y')).toBe(4 * CELL_SIZE);
        expect(num(rect, 'width')).toBe(CELL_SIZE * 2);
        expect(num(rect, 'height')).toBe(CELL_SIZE * 2);
    });

    it('Tiny highlights half a cell and Gargantuan four', () => {
        const tiny = renderSel([item('t', 'npc', 2, 2, 'Rat')]);
        expect(num(tiny, 'width')).toBe(CELL_SIZE / 2);
        expect(num(tiny, 'height')).toBe(CELL_SIZE / 2);
        const garg = renderSel([item('g', 'npc', 2, 2, 'Tarrasque')]);
        expect(num(garg, 'width')).toBe(CELL_SIZE * 4);
        expect(num(garg, 'height')).toBe(CELL_SIZE * 4);
    });

    it('an unknown size keeps the historic 1-cell highlight (bestiary-less included)', () => {
        const unknown = renderSel([item('u', 'npc', 2, 2, 'Bob')]);
        expect(num(unknown, 'width')).toBe(CELL_SIZE);
        const bestiaryLess = renderSel([item('o', 'monster', 2, 2, 'Ogre')], []);
        expect(num(bestiaryLess, 'width')).toBe(CELL_SIZE);
    });

    it('props keep the wide/narrow logic byte-unchanged', () => {
        const table = renderSel([item('tb', 'table', 2, 2)]);
        expect(num(table, 'width')).toBe(CELL_SIZE * 2);
        expect(num(table, 'height')).toBe(CELL_SIZE);
        const barrel = renderSel([item('b', 'barrel', 2, 2)]);
        expect(num(barrel, 'width')).toBe(CELL_SIZE);
        expect(num(barrel, 'height')).toBe(CELL_SIZE);
    });
});
// ─── Lane: selection bounds + sized creature footprints (owner request 2026-12-31) ──
// getSelectionBounds grows with a creature token's avatar box: a span-s row
// extends the bounds right/down by ceil(s) - 1 cells from its anchor (the same
// footprint box the disc and 3D body paint). Tiny/1-cell answer 0 (bounds
// byte-identical); props and walls keep their historic anchor-cell behavior.
import { describe, it, expect } from 'vitest';
import { getSelectionBounds } from './selectionBounds.js';

const BESTIARY = [
    { index: 'rat', name: 'Rat', size: 'Tiny' },
    { index: 'ogre', name: 'Ogre', size: 'Large' },
    { index: 'fire-giant', name: 'Fire Giant', size: 'Huge' },
    { index: 'tarrasque', name: 'Tarrasque', size: 'Gargantuan' },
];

const walls = (...keys) => new Set(keys);
const selected = (...ids) => new Set(ids);
const item = (id, type, gridX, gridY, name) => ({ id, type, name, gridX, gridY });

describe('getSelectionBounds — size-aware creature footprints', () => {
    it('a Large token extends the bounds one cell right and down from its anchor', () => {
        const bounds = getSelectionBounds(
            walls(), selected('o1'),
            [item('o1', 'monster', 4, 5, 'Ogre')], BESTIARY);
        expect(bounds).toEqual({ mnX: 4, mxX: 5, mnY: 5, mxY: 6 });
    });

    it('Huge extends two cells and Gargantuan three; Tiny and unknown sizes extend none', () => {
        const huge = getSelectionBounds(walls(), selected('h'), [item('h', 'npc', 0, 0, 'Fire Giant')], BESTIARY);
        expect(huge).toEqual({ mnX: 0, mxX: 2, mnY: 0, mxY: 2 });
        const garg = getSelectionBounds(walls(), selected('g'), [item('g', 'npc', 1, 1, 'Tarrasque')], BESTIARY);
        expect(garg).toEqual({ mnX: 1, mxX: 4, mnY: 1, mxY: 4 });
        const tiny = getSelectionBounds(walls(), selected('t'), [item('t', 'monster', 3, 3, 'Rat')], BESTIARY);
        expect(tiny).toEqual({ mnX: 3, mxX: 3, mnY: 3, mxY: 3 });
        const unknown = getSelectionBounds(walls(), selected('u'), [item('u', 'npc', 2, 2, 'Bob')], BESTIARY);
        expect(unknown).toEqual({ mnX: 2, mxX: 2, mnY: 2, mxY: 2 });
    });

    it('a bestiary-less call keeps every creature on the 1-cell default', () => {
        const bounds = getSelectionBounds(walls(), selected('o1'), [item('o1', 'monster', 4, 5, 'Ogre')]);
        expect(bounds).toEqual({ mnX: 4, mxX: 4, mnY: 5, mxY: 5 });
    });

    it('props keep their historic anchor-cell bounds (the wide-prop lane is separate)', () => {
        const bounds = getSelectionBounds(walls(), selected('b1'), [item('b1', 'table', 2, 2)], BESTIARY);
        expect(bounds).toEqual({ mnX: 2, mxX: 2, mnY: 2, mxY: 2 });
    });

    it('walls and mixed selections combine with the creature extension as before', () => {
        const bounds = getSelectionBounds(
            walls('0,0', '1,0'), selected('o1', 'b1'),
            [item('o1', 'monster', 4, 5, 'Ogre'), item('b1', 'barrel', 6, 6)], BESTIARY);
        expect(bounds).toEqual({ mnX: 0, mxX: 6, mnY: 0, mxY: 6 });
    });

    it('an empty selection is null (unchanged)', () => {
        expect(getSelectionBounds(walls(), selected(), [], BESTIARY)).toBeNull();
    });
});
import { describe, it, expect } from 'vitest';
import {
    SIZE_CELL_SPANS,
    UNKNOWN_SIZE_SPAN_CELLS,
    TOKEN_DISC_RADIUS,
    resolveMonsterSize,
    spanFromSizeString,
    tokenSpanCells,
    tokenAnchorOffsetPx,
} from './tokenSize.js';
import { CELL_SIZE } from '../../config/mapConfig';

// The owner's ladder (request 2026-12-31), pinned verbatim.
const BESTIARY = [
    { index: 'rat', name: 'Rat', size: 'Tiny' },
    { index: 'goblin', name: 'Goblin', size: 'Small' },
    { index: 'bandit', name: 'Bandit', size: 'Medium or Small' },
    { index: 'ogre', name: 'Ogre', size: 'Large' },
    { index: 'fire-giant', name: 'Fire Giant', size: 'Huge' },
    { index: 'tarrasque', name: 'Tarrasque', size: 'Gargantuan' },
    { index: 'gas-spore', name: 'Gas Spore', size: 'large' }, // the live data's lowercase row
];

describe('SIZE_CELL_SPANS', () => {
    it('is the owner ladder: Tiny 0.5, Small/Medium 1, Large 2, Huge 3, Gargantuan 4', () => {
        expect(SIZE_CELL_SPANS).toEqual({
            tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4,
        });
    });
});

describe('resolveMonsterSize', () => {
    it('matches a bestiary name exactly (case-insensitive)', () => {
        expect(resolveMonsterSize('Ogre', BESTIARY)).toBe('Large');
        expect(resolveMonsterSize('oGRE', BESTIARY)).toBe('Large');
    });

    it('strips the trailing duplicate-number suffix deploy stamps', () => {
        expect(resolveMonsterSize('Goblin 2', BESTIARY)).toBe('Small');
        expect(resolveMonsterSize('Fire Giant 13', BESTIARY)).toBe('Huge');
    });

    it('returns null for a name the bestiary does not know (custom NPC)', () => {
        expect(resolveMonsterSize('Bob the Stablehand', BESTIARY)).toBeNull();
        expect(resolveMonsterSize('NPC', BESTIARY)).toBeNull();
    });

    it('returns null on junk asks (no-fallback: never throws, never fabricates)', () => {
        expect(resolveMonsterSize('', BESTIARY)).toBeNull();
        expect(resolveMonsterSize(null, BESTIARY)).toBeNull();
        expect(resolveMonsterSize('Goblin', null)).toBeNull();
        expect(resolveMonsterSize('Goblin', 'not-an-array')).toBeNull();
    });
});

describe('spanFromSizeString', () => {
    it('maps every ladder rung', () => {
        expect(spanFromSizeString('Tiny')).toBe(0.5);
        expect(spanFromSizeString('Small')).toBe(1);
        expect(spanFromSizeString('Medium')).toBe(1);
        expect(spanFromSizeString('Large')).toBe(2);
        expect(spanFromSizeString('Huge')).toBe(3);
        expect(spanFromSizeString('Gargantuan')).toBe(4);
    });

    it('normalises case (the live data carries a lowercase "large" row)', () => {
        expect(spanFromSizeString('large')).toBe(2);
        expect(spanFromSizeString('GARGANTUAN')).toBe(4);
    });

    it('parses a multi-size template string to its largest listed span', () => {
        expect(spanFromSizeString('Medium or Small')).toBe(1);
        expect(spanFromSizeString('Large or Huge')).toBe(3);
    });

    it('an unrecognised string is the unknown case → 1 cell', () => {
        expect(spanFromSizeString('Colossal')).toBe(UNKNOWN_SIZE_SPAN_CELLS);
        expect(spanFromSizeString(null)).toBe(UNKNOWN_SIZE_SPAN_CELLS);
        expect(spanFromSizeString(42)).toBe(UNKNOWN_SIZE_SPAN_CELLS);
    });
});

describe('tokenSpanCells', () => {
    const token = (type, name) => ({ id: 't', type, name, gridX: 1, gridY: 1 });

    it('resolves each creature size through the bestiary', () => {
        expect(tokenSpanCells(token('monster', 'Rat'), BESTIARY)).toBe(0.5);
        expect(tokenSpanCells(token('monster', 'Goblin 4'), BESTIARY)).toBe(1);
        expect(tokenSpanCells(token('npc', 'Ogre'), BESTIARY)).toBe(2);
        expect(tokenSpanCells(token('npc', 'Fire Giant'), BESTIARY)).toBe(3);
        expect(tokenSpanCells(token('monster', 'Tarrasque'), BESTIARY)).toBe(4);
    });

    it('a bestiary miss or a bestiary-less render is the documented 1-cell default', () => {
        expect(tokenSpanCells(token('npc', 'Bob'), BESTIARY)).toBe(UNKNOWN_SIZE_SPAN_CELLS);
        expect(tokenSpanCells(token('monster', 'Goblin'), [])).toBe(UNKNOWN_SIZE_SPAN_CELLS);
        expect(tokenSpanCells(token('npc', 'Goblin'), undefined)).toBe(UNKNOWN_SIZE_SPAN_CELLS);
    });

    it('non-creature rows never carry a creature size', () => {
        expect(tokenSpanCells(token('barrel', 'Rat'), BESTIARY)).toBe(UNKNOWN_SIZE_SPAN_CELLS);
        expect(tokenSpanCells(null, BESTIARY)).toBe(UNKNOWN_SIZE_SPAN_CELLS);
    });
});

describe('tokenAnchorOffsetPx', () => {
    it('span 1 is the byte-identical zero (every 1-cell token keeps its centre)', () => {
        expect(tokenAnchorOffsetPx(1)).toBe(0);
    });

    it('a span-s footprint box anchors at the cell and extends right/down', () => {
        expect(tokenAnchorOffsetPx(2)).toBe(CELL_SIZE / 2);
        expect(tokenAnchorOffsetPx(3)).toBe(CELL_SIZE);
        expect(tokenAnchorOffsetPx(4)).toBe(CELL_SIZE * 1.5);
    });

    it('Tiny centres in the anchor cell\'s top-left quadrant half', () => {
        expect(tokenAnchorOffsetPx(0.5)).toBe(-CELL_SIZE / 4);
    });
});

describe('TOKEN_DISC_RADIUS', () => {
    it('is the shared 1-cell disc radius the surfaces already paint', () => {
        expect(TOKEN_DISC_RADIUS).toBe(20);
        expect(TOKEN_DISC_RADIUS * 2).toBe(CELL_SIZE);
    });
});
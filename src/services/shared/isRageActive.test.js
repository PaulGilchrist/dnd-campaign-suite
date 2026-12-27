// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:23:37
// W15(a) extraction contract (test-maintain-gated.md SESSION 25 Wave 15): the
// fleet's "is the player raging?" gate is ONE shared isRageActive(buffs) — the
// EXACT name-match on the BASE Rage feature. These pins lock the contract the
// ruling governs: name-match STAYS, no tag gate (#423's disproved shape), no
// widening (substring/prefix/case tolerance). The consuming lanes keep their
// own behavioral pins (relentlessRage's name-match pin is canon).
import { describe, it, expect } from 'vitest';
import { isRageActive } from './isRageActive.js';

describe('isRageActive — W15(a) name-match contract', () => {
    it('is true for any row named exactly "Rage" — tag optional, list position irrelevant', () => {
        expect(isRageActive([{ name: 'Rage', effect: 'stance' }])).toBe(true);
        expect(isRageActive([{ name: 'Rage' }])).toBe(true);
        expect(isRageActive([{ name: 'Bless' }, { name: 'Rage' }])).toBe(true);
    });

    it('is false for anything that is not an exact "Rage" name — including #423\'s bare stance tag', () => {
        expect(isRageActive([{ effect: 'stance' }])).toBe(false);
        expect(isRageActive([{ name: 'Haste' }])).toBe(false);
        expect(isRageActive([])).toBe(false);
    });

    it('is an EXACT match — no substring, prefix, or case tolerance', () => {
        expect(isRageActive([{ name: 'Relentless Rage' }])).toBe(false);
        expect(isRageActive([{ name: 'Rage of the Wilds' }])).toBe(false);
        expect(isRageActive([{ name: 'rage' }])).toBe(false);
    });
});

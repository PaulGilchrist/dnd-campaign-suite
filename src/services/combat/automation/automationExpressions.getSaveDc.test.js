// automationExpressions.getSaveDc.test.js — focused lane for the getSaveDc
// spell-save-DC resolver (gated.md item 2 / ledger #479 — the
// spell/concentration DC formula family). NEW focused file (never-processed —
// no maintenance marker per the 2026-12-27 marker law).
//
// The book DEFINES the spell save DC: 8 + proficiency bonus + the
// spellcasting-ability modifier. The retired `(proficiency || 0)` tail
// FABRICATED a DC-0-PB term on a corrupt/absent proficiency (PB is derived
// from level, +2..+6 — never 0, never absent). Class A: validate-first +
// loud console.error + honest null (this lane's absence idiom — the
// info-builder cluster contract renders null as "honest absence, NEVER a
// fabricated DC"), never a fabricated number.
//
// The sibling automationExpressions.test.js getSaveDc pins are FENCED
// (stamped 2026-12-27 22:24:51) — their flip is DEFERRED per the session
// edit fence; this file is the green regression net for the landed contract
// until the fence lifts.
import { describe, it, expect, vi } from 'vitest'
import { getSaveDc } from './automationExpressions.js'

// Known fixture: WIS +4, CHA -1 (abilityLookup normalizes full/short names).
const STATS = {
    name: 'TestCaster',
    abilities: [
        { name: 'Wisdom', bonus: 4 },
        { name: 'Charisma', bonus: -1 },
    ],
}

describe('getSaveDc — book-true spell save DC (8 + PB + ability mod)', () => {
    it('computes the exact book-true DC for a known fixture', () => {
        // 8 + WIS 4 + PB 3 = 15 — exact numeric DC, strongest form.
        expect(getSaveDc(STATS, 'Wisdom', 3)).toBe(15)
        // Short-name normalization (abilityLookup) — same byte.
        expect(getSaveDc(STATS, 'WIS', 3)).toBe(15)
        // Negative modifier rides faithfully: 8 + CHA (-1) + PB 2 = 9.
        expect(getSaveDc(STATS, 'Charisma', 2)).toBe(9)
    })

    it.each([
        ['omitted', undefined],
        ['zero (corrupt — PB is +2..+6, never 0)', 0],
        ['negative', -2],
        ['fractional', 2.5],
        ['non-numeric', 'three'],
        ['null', null],
    ])('refuses a fabricated DC on %s proficiency — loud + null, never a fabricated number (Class A, ledger #479)', (_label, prof) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
            expect(getSaveDc(STATS, 'Wisdom', prof)).toBeNull()
            expect(errSpy).toHaveBeenCalled()
        } finally {
            errSpy.mockRestore()
        }
    })
})

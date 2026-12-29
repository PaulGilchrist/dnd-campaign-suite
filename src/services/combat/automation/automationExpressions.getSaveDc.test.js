// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:07:24
// automationExpressions.getSaveDc.test.js — focused lane for the ONE
// getSaveDc behavior the sibling automationExpressions.test.js does NOT
// cover: short-name ability normalization ('WIS' → Wisdom) through the
// abilityLookup path.
//
// The sibling (maintained 2026-12-28, fence lifted) owns the core pins:
// the exact book-true formula 8 + PB + ability mod (positive, negative
// modifier, unknown-ability → mod 0) and the corrupt-proficiency refusal
// matrix (loud console.error + honest null, exact error args) — Class A
// no-fallback law, ledger #479. The book DEFINES the spell save DC as
// 8 + proficiency bonus + the spellcasting-ability modifier; PB is
// derived from level (+2..+6 — never 0, never absent), so a corrupt
// proficiency is refused, never fabricated. Do NOT re-pin those here.
import { describe, it, expect } from 'vitest'
import { getSaveDc } from './automationExpressions.js'

// Known fixture: WIS +4, CHA -1 (abilityLookup normalizes full/short names).
const STATS = {
    name: 'TestCaster',
    abilities: [
        { name: 'Wisdom', bonus: 4 },
        { name: 'Charisma', bonus: -1 },
    ],
}

describe('getSaveDc — short-name ability normalization (unique to this lane)', () => {
    it('resolves a short ability name to the same exact book DC as the full name — 8 + WIS 4 + PB 3 = 15', () => {
        // Full-name control: exact numeric book DC, strongest form.
        expect(getSaveDc(STATS, 'Wisdom', 3)).toBe(15)
        // Short-name normalization (abilityLookup ABILITY_MAP wis → Wisdom)
        // rides the SAME modifier — the exact value pins the formula through
        // the normalization path, not just call-equality between the two.
        expect(getSaveDc(STATS, 'WIS', 3)).toBe(15)
    })
})

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Behavioral coverage for buildVictoryLines (victory-banner copy off a
// `lastCombatResult` stamp): the byte-exact victory face, every foes-line
// face (singular / "All N" / omitted at 0, fled-leg agreement), the wipe
// branch incl. defeat honesty (a wipe never claims anyone "drove off",
// ZA 2026-11-23), round-count agreement on both faces, and the heroes-line
// gate. Byte-exact copy pinning lives HERE by convention — the DOM lanes
// (Initiative.tv.test.jsx, VictoryBanner.*) delegate line copy to this file.

import { describe, it, expect } from 'vitest'
import { buildVictoryLines } from './victoryLines.js'

const stamp = (overrides) => ({
    stamp: 1,
    rounds: 1,
    foes: 1,
    defeated: 1,
    survivors: 13,
    partySize: 13,
    wipe: false,
    ...overrides,
})

describe('buildVictoryLines', () => {
    it('victory (non-wipe) banner: exact lines, order and copy, byte-for-byte', () => {
        expect(buildVictoryLines(stamp({ wipe: false, foes: 4, defeated: 1 })))
            .toEqual([
                'The party survived 1 round!',
                '1 foe defeated · 3 drove off',
                '13 of 13 heroes standing',
            ])
    })

    it('foes line: singular at 1 (never "All"), "All N" plural otherwise, omitted at 0 — and the fled leg agrees with the defeated count', () => {
        // Singular kill: no "All" prefix ("All 1 foes" would be a bug).
        const lone = buildVictoryLines(stamp({ foes: 1, defeated: 1 }))
        expect(lone).toContain('1 foe defeated')
        expect(lone.some(l => l.includes('All'))).toBe(false)
        // Plural, all defeated.
        expect(buildVictoryLines(stamp({ foes: 2, defeated: 2 }))).toContain('All 2 foes defeated')
        // No foes: no foes line at all.
        const noFoes = buildVictoryLines(stamp({ foes: 0, defeated: 0 }))
        expect(noFoes.some(l => l.includes('foe'))).toBe(false)
        // Fled leg: standing = foes - defeated; "drove off" never pluralizes.
        expect(buildVictoryLines(stamp({ foes: 2, defeated: 1 })))
            .toContain('1 foe defeated · 1 drove off')
        expect(buildVictoryLines(stamp({ foes: 5, defeated: 3 })))
            .toContain('3 foes defeated · 2 drove off')
        // Missing defeated defaults to 0.
        expect(buildVictoryLines({ ...stamp({ foes: 2 }), defeated: undefined }))
            .toContain('0 foes defeated · 2 drove off')
    })

    it('wipe with surviving foes: "still standing" face — a wipe never claims anyone "drove off"', () => {
        const tpk = buildVictoryLines(stamp({
            wipe: true, rounds: 4, foes: 3, defeated: 1, survivors: 0, partySize: 5,
        }))
        expect(tpk.some(l => l.includes('drove off'))).toBe(false)
        expect(tpk).toContain('1 foe defeated · 2 foes still standing')
        // Singular surviving foe agrees via the same count helper.
        expect(buildVictoryLines(stamp({ wipe: true, foes: 2, defeated: 1, survivors: 0, partySize: 3 })))
            .toContain('1 foe defeated · 1 foe still standing')
    })

    it('wipe with no surviving foes: the mutual kill keeps the plain defeated line (no "still standing", no "drove off")', () => {
        const mutual = buildVictoryLines(stamp({ wipe: true, foes: 2, defeated: 2, survivors: 0, partySize: 4 }))
        expect(mutual.some(l => l.includes('drove off'))).toBe(false)
        expect(mutual.some(l => l.includes('still standing'))).toBe(false)
        expect(mutual).toContain('All 2 foes defeated')
    })

    it('round-count line: singular/plural on both faces, missing rounds defaults to 1, wipe replaces "survived" with "fell"', () => {
        expect(buildVictoryLines(stamp({ rounds: 1 }))).toContain('The party survived 1 round!')
        expect(buildVictoryLines(stamp({ rounds: 2 }))).toContain('The party survived 2 rounds!')
        expect(buildVictoryLines({ ...stamp(), rounds: undefined })).toContain('The party survived 1 round!')
        const fell = buildVictoryLines(stamp({ wipe: true, rounds: 1 }))
        expect(fell).toContain('The party fell after 1 round.')
        expect(fell.some(l => l.includes('survived'))).toBe(false)
        expect(buildVictoryLines(stamp({ wipe: true, rounds: 4 }))).toContain('The party fell after 4 rounds.')
    })

    it('heroes line: "X of Y heroes standing", omitted entirely when partySize is 0', () => {
        expect(buildVictoryLines(stamp({ survivors: 1, partySize: 2 }))).toContain('1 of 2 heroes standing')
        const fallen = buildVictoryLines(stamp({ survivors: 0, partySize: 0 }))
        expect(fallen.some(l => l.includes('heroes'))).toBe(false)
    })
})
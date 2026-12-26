// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Lane G3 (owner rulings D5 + D7, 2026-11-29) — CENSUS + REAL-TABLE DRAIN
 * MATRIX for the six parked sites + the D7 marker-flip bundle, driving the
 * REAL expirationQueue consumers (entryDrainsAtSweepSeam /
 * processExpirationList, fix#41/#43 house pattern —
 * concentrationBackstopDrainMatrix.test.js twin).
 *
 * Each row proves the two halves of the owner duration law (AGENTS.md
 * 'Duration policy', universal elapsed-time ladder):
 *   1. DERIVATION — the site's pinned {rounds, until} is exactly what the
 *      canonical law route computes: the disk-authored string through
 *      clauseDurationClock where a minute/hour clause exists, else
 *      sweepClassForRounds straight off the emitted finite count (the §343
 *      constrict backstop). Nothing is hand-classified. The roster IS the
 *      census record: a row whose disk quote and rounds disagree with the
 *      canonical route fails here.
 *   2. SEAM BEHAVIOR — every roster rung is 'combat': it DRAINS at newCombat,
 *      shortRest AND longRest (never survives a new initiative roll), and
 *      matures at appliedRound+rounds (the whichever-first partner).
 * Primary-ender census (fix#32 backstop doctrine where coexisting enders
 * exist): Constrict = release lanes (Grappled gate / grappler-dead in
 * constrictGrappleService.js); Aura of Life + Calm Emotions = CONCENTRATION
 * break; Sacred Weapon = toggle-off (cancels the clock); Clairvoyant =
 * save-success/dismiss cancel; Telepathic Speech = toggle-off (the clock is
 * now the deterministic entry ender); Wrath of the Sea = CLA-334 count
 * maturity; monster Enlarge = attack/cast/enlarge RAW ender. The markers
 * only prune stale entries across encounters.
 *
 * 2026-12-13 IMPROVE-AND-TRIM pass — 19 → 2 tests, no weakening. Every
 * removed assertion had a stronger home (verified line-by-line):
 *   • the 8× per-site SEAM/maturity describe.each legs → expirationQueue.test.js
 *     (SWEEP_CLASS_SEAMS class×seam matrix end-to-end + class-agnostic count
 *     maturity for every class) and the G2 twin's drain matrix (real-queue
 *     shapes 10/100 with the same seams + maturity + silence legs);
 *   • the Telepathic-Speech level loop (1–20 ⇒ 10–200 rounds ⇒ 'combat') →
 *     expirationQueue.test.js pins the ladder boundaries verbatim (10 ⇒
 *     'combat', 599 ⇒ 'combat'); the level×10 mapping itself is the D5
 *     emitter's, pinned in its own handler lane;
 *   • the D7 control test (rounds:2 class-1 UNMARKED drains at NO seam; 600
 *     'rest' SURVIVES newCombat; 14400 'longRest' drains at longRest only) →
 *     the G2 twin facet-doctrine test (sub-minute Blade Ward control +
 *     unmarked-row no-seam legs) + expirationQueue.test.js ladder and seam
 *     matrix ('rest' survives newCombat, 'longRest' long-rest-only);
 *   • the standalone Constrict parser-refusal test → folded into the census
 *     row ('until released' is the same no-clause refusal shape as
 *     'until dismissed'/'concentration' pinned in zoneDurationClock.test.js).
 * The parser strings themselves are pinned canonically in
 * zoneDurationClock.test.js ('10_minutes' underscore form ⇒ {100,'combat'},
 * '1_minute' in the G2 roster + conditionHandler lane) — identical quotes are
 * identical inputs, so the census below drives each DISTINCT shape once.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));
vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
    getCurrentCombatRound: vi.fn(() => 1),
    getActiveCreatureName: vi.fn(() => null),
}));

import { entryDrainsAtSweepSeam, processExpirationList } from './expirationQueue.js';
import { clauseDurationClock } from './zoneDurationClock.js';
import { sweepClassForRounds } from './durationLadder.js';

const CAMPAIGN = 'test-campaign';
const OWNER = 'G3Caster';

/**
 * site | authored quote (disk/code) | parses | rounds
 * Disk quotes verified 2026-11-29:
 *  - Aura of Life     public/data/2024/spells.json "Concentration, up to 10 minutes"
 *  - Calm Emotions    public/data/2024/spells.json "Concentration, up to 1 minute"
 *  - Sacred Weapon    public/data/2024/classes.json automation.duration "10_minutes"
 *  - Wrath of the Sea public/data/2024/classes.json automation.duration "10_minutes"
 *  - Clairvoyant      component-stamped duration: '1_minute' (10-round clock)
 *  - Telepathic Speech 2024/classes.json:10982 (Sorcerer) / :12524 (Warlock)
 *    "minutes equal to the caster's level" — no numeric clause, count comes
 *    from playerStats.level, class from sweepClassForRounds(level*10)
 *  - Constrict        te duration 'until_released' (indeterminate contract);
 *    the rounds:100 clock is the §343 backstop, class derived off the count
 *  - Duergar Enlarge  public/data/monsters.json automation rounds:10; the
 *    D7 gate widen keeps sub-minute/hour/day self-buff controls byte-identical
 *    (those controls' legs live in the G2 twin + expirationQueue.test.js)
 */
const SITES = [
    { site: 'Constrict Grapple backstop (Apep, MA-1842)', authored: 'until released', parses: false, rounds: 100 },
    { site: 'Aura of Life (concentration backstop)', authored: 'Concentration, up to 10 minutes', parses: true, rounds: 100 },
    { site: 'Telepathic Speech (level 20 leg)', authored: 'sorcerer_level_minutes', parses: false, rounds: 200 },
    { site: 'Clairvoyant Combatant (hand-built merged-write entry)', authored: '1_minute', parses: true, rounds: 10 },
    { site: 'Sacred Weapon (Channel Divinity)', authored: '10_minutes', parses: true, rounds: 100 },
    { site: 'Calm Emotions (concentration backstop)', authored: 'Concentration, up to 1 minute', parses: true, rounds: 10 },
    { site: 'Wrath of the Sea (CLA-334 clock)', authored: '10_minutes', parses: true, rounds: 100 },
    { site: 'Duergar Enlarge self-buff (D7 gate widen)', authored: 'rounds:10', parses: false, rounds: 10 },
];

function pinnedRow(rounds) {
    return {
        target: OWNER,
        effects: [{ type: 'remove_active_buff', buffName: 'G3Backstop' }],
        appliedRound: 7,
        expiryRounds: rounds,
        expireOnCreatureName: null,
        until: sweepClassForRounds(rounds),
    };
}

// The census stays whole; each DISTINCT queue shape runs the drain matrix
// exactly once (seam behavior branches only on the derived class; maturity
// arithmetic is count-agnostic — both pinned class-wide in
// expirationQueue.test.js).
const DISTINCT_ROUNDS = [...new Set(SITES.map((r) => r.rounds))].sort((a, b) => a - b);

describe('Lane G3 parked sites + D7 bundle — census derivation + real drain matrix', () => {
    it('CENSUS derivation: every parked site\'s disk quote lands on its pinned {rounds, until} through the canonical law route — the parser where a minute/hour clause exists, sweepClassForRounds off the emitted count otherwise; nothing hand-classified', () => {
        for (const r of SITES) {
            if (r.parses) {
                expect(clauseDurationClock(r.authored), `${r.authored} (${r.site})`).toEqual({
                    rounds: r.rounds,
                    until: sweepClassForRounds(r.rounds),
                });
            } else {
                // No numeric minute/hour clause (indeterminate te / level-
                // minutes / disk-authored numeric rounds): the parser must
                // REFUSE to fabricate, and the class derives straight off
                // the emitted finite count via the canonical leaf.
                expect(clauseDurationClock(r.authored), `${r.authored} (${r.site})`).toBeUndefined();
                expect(sweepClassForRounds(r.rounds), `${r.site} ⇒ ${r.rounds} rounds`).toBe('combat');
            }
        }
    });

    it('DRAIN matrix (real queue): every distinct roster shape is a \'combat\' rung — drains AT newCombat, shortRest AND longRest (never survives newCombat); matures exactly at appliedRound+rounds, silently', () => {
        for (const rounds of DISTINCT_ROUNDS) {
            const row = pinnedRow(rounds);
            const label = `${rounds} rounds`;
            expect(row.until, label).toBe('combat');
            expect(entryDrainsAtSweepSeam(row, 'newCombat'), label).toBe(true);
            expect(entryDrainsAtSweepSeam(row, 'shortRest'), label).toBe(true);
            expect(entryDrainsAtSweepSeam(row, 'longRest'), label).toBe(true);
            // Maturity: silent + retained one tick early, expired exactly
            // once at the seam.
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            expect(processExpirationList([row], row.appliedRound + row.expiryRounds - 1, OWNER, CAMPAIGN, 'Nobody'), label)
                .toEqual({ processed: [row], expiredCount: 0, changed: false });
            expect(processExpirationList([row], row.appliedRound + row.expiryRounds, OWNER, CAMPAIGN, 'Nobody'), label)
                .toEqual({ processed: [], expiredCount: 1, changed: true });
            expect(spy, label).not.toHaveBeenCalled();
            spy.mockRestore();
        }
    });
});
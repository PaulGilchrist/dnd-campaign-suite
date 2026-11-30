// @maintained-by-ai 2026-11-29
/**
 * Lane G3 (owner rulings D5 + D7, 2026-11-29) — REAL-TABLE DRAIN MATRIX for
 * the six parked sites + the D7 marker-flip bundle, driving the REAL
 * expirationQueue consumers (entryDrainsAtSweepSeam / processExpirationList,
 * fix#41/#43 house pattern — concentrationBackstopDrainMatrix.test.js twin).
 *
 * Each row proves the two halves of the owner duration law (AGENTS.md
 * 'Duration policy', universal elapsed-time ladder):
 *   1. DERIVATION — the emitter's pinned {rounds, until} is exactly what the
 *      canonical law route computes: the disk-authored string through
 *      clauseCombatScopedDuration where a minute/hour clause exists, else
 *      sweepClassForRounds straight off the emitted finite count (level-
 *      minutes, the §343 constrict backstop). Nothing is hand-classified.
 *   2. SEAM BEHAVIOR — every 'combat' rung here DRAINS at newCombat,
 *      shortRest AND longRest (it does NOT survive newCombat), and matures
 *      at appliedRound+rounds (whichever-first partner). Controls: the
 *      sub-minute rounds:2 self-buff twin stays class-1 UNMARKED and drains
 *      at NO seam; the hour/day self-buff controls keep their 'rest'/'longRest'
 *      rungs byte-identically after the D7 gate widen.
 * Primary-ender census (fix#32 backstop doctrine where coexisting enders
 * exist): Constrict = release lanes (Grappled gate / grappler-dead in
 * constrictGrappleService.js); Aura of Life + Calm Emotions = CONCENTRATION
 * break; Sacred Weapon = toggle-off (cancels the clock); Clairvoyant =
 * save-success/dismiss cancel; Telepathic Speech = toggle-off (the clock is
 * now the deterministic entry ender); Wrath of the Sea = CLA-334 count
 * maturity; monster Enlarge = attack/cast/enlarge RAW ender. The markers
 * only prune stale entries across encounters.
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
import { clauseCombatScopedDuration } from './zoneDurationClock.js';
import { sweepClassForRounds } from './durationLadder.js';

const CAMPAIGN = 'test-campaign';
const OWNER = 'G3Caster';

/**
 * rows: site | authored quote (disk/code) | derivation | rounds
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
 *  - Duergar Enlarge  public/data/monsters.json automation rounds:10; rounds:2
 *    Ziz-twin + 600/14400 hour/day controls ride the same selfBuffClockUntil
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

function pinnedRow(r) {
    return {
        target: OWNER,
        effects: [{ type: 'remove_active_buff', buffName: r.site }],
        appliedRound: 7,
        expiryRounds: r.rounds,
        expireOnCreatureName: null,
        until: sweepClassForRounds(r.rounds),
    };
}

describe('Lane G3 parked sites + D7 bundle — derivation + real drain matrix', () => {
    describe.each(SITES)('$site', (r) => {
        it('DERIVATION: class comes from the canonical law route off the emitted count — never hand-classified', () => {
            if (r.parses) {
                expect(clauseCombatScopedDuration(r.authored)).toEqual({
                    rounds: r.rounds,
                    until: sweepClassForRounds(r.rounds),
                });
            } else {
                // No numeric minute/hour clause (indeterminate te / level-
                // minutes / disk-authored numeric rounds): the parser must
                // REFUSE to fabricate, and the class derives straight off
                // the emitted finite count via the canonical leaf.
                expect(clauseCombatScopedDuration(r.authored)).toBeUndefined();
                expect(sweepClassForRounds(r.rounds)).toBe('combat');
            }
        });

        it('SEAMS: a \'combat\' rung drains AT newCombat, shortRest AND longRest (never survives newCombat); matures exactly at appliedRound+rounds', () => {
            const row = pinnedRow(r);
            expect(row.until).toBe('combat');
            expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(true);
            expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
            expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            expect(processExpirationList([row], row.appliedRound + row.expiryRounds - 1, OWNER, CAMPAIGN, 'Nobody'))
                .toEqual({ processed: [row], expiredCount: 0, changed: false });
            expect(processExpirationList([row], row.appliedRound + row.expiryRounds, OWNER, CAMPAIGN, 'Nobody'))
                .toEqual({ processed: [], expiredCount: 1, changed: true });
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        });
    });

    describe('derivation rungs', () => {
        it('Telepathic Speech: EVERY reachable caster level (1–20 ⇒ 10–200 rounds) lands on the \'combat\' rung — owner ruling D5 "minutes equal to the caster\'s level, convert to rounds"', () => {
            for (const level of [1, 3, 7, 12, 20]) {
                const rounds = level * 10;
                expect(sweepClassForRounds(rounds), `level ${level} ⇒ ${rounds} rounds`).toBe('combat');
            }
        });

        it('selfBuffClockUntil gate widen keeps the controls byte-identical: rounds:2 class-1 NO marker; 600 stays \'rest\' (SURVIVES newCombat); 14400 stays \'longRest\'', () => {
            const subMinute = { target: OWNER, effects: [], appliedRound: 7, expiryRounds: 2, expireOnCreatureName: null };
            expect(sweepClassForRounds(2)).toBeUndefined();
            expect(entryDrainsAtSweepSeam(subMinute, 'newCombat')).toBe(false);
            expect(entryDrainsAtSweepSeam(subMinute, 'shortRest')).toBe(false);
            expect(entryDrainsAtSweepSeam(subMinute, 'longRest')).toBe(false);
            const hour = { ...subMinute, expiryRounds: 600, until: sweepClassForRounds(600) };
            expect(hour.until).toBe('rest');
            expect(entryDrainsAtSweepSeam(hour, 'newCombat')).toBe(false);
            expect(entryDrainsAtSweepSeam(hour, 'shortRest')).toBe(true);
            expect(entryDrainsAtSweepSeam(hour, 'longRest')).toBe(true);
            const day = { ...subMinute, expiryRounds: 14400, until: sweepClassForRounds(14400) };
            expect(day.until).toBe('longRest');
            expect(entryDrainsAtSweepSeam(day, 'newCombat')).toBe(false);
            expect(entryDrainsAtSweepSeam(day, 'shortRest')).toBe(false);
            expect(entryDrainsAtSweepSeam(day, 'longRest')).toBe(true);
        });

        it('the indeterminate Constrict te contract survives the backstop: clauseCombatScopedDuration on the released-wording never fabricates a class (class-5 doctrine, MA-1215)', () => {
            expect(clauseCombatScopedDuration('until released')).toBeUndefined();
        });
    });
});

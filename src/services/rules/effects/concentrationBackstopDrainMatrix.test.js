/**
 * Lane G2 (owner ruling D1=B 2026-11-29, executed 2026-11-29) — the per-family
 * REAL-TABLE DRAIN MATRIX for all 32 concentration families converted to
 * fix#32-Hex BACKSTOP clocks (Lane E dossier Table 1A, 42 sites).
 *
 * Every family's handler/modal test pins its own EXACT raw addExpiration args
 * (the emitter contract). This file drives the REAL expirationQueue consumer
 * (entryDrainsAtSweepSeam / processExpirationList / sweepCombatScopedExpirations,
 * fix#41/#43 house pattern) over each converted family's PINNED clock shape and
 * proves the two halves of the owner duration law (AGENTS.md 'Duration policy',
 * universal elapsed-time ladder):
 *   1. DERIVATION — the pinned {rounds, until} is exactly what the canonical
 *      law parser clauseDurationClock computes from the disk-authored
 *      duration string quoted for that family (rows verified against
 *      public/data/spells.json + public/data/2024/spells.json 2026-11-29).
 *      Nothing here is hand-classified: the class comes from sweepClassForRounds.
 *   2. SEAM BEHAVIOR — a 'combat' rung drains at newCombat, shortRest AND
 *      longRest; a 'rest' rung SURVIVES newCombat (hour-scale clocks are never
 *      initiative-drained) and drains at shortRest + longRest; every entry
 *      matures at appliedRound + rounds (count maturity is the whichever-first
 *      partner of the sweeps). CONCENTRATION remains the primary ender at every
 *      site (clearPendingExpirations, concentrationService.js:289, untouched) —
 *      these clocks are BACKSTOP ONLY.
 * Facet rows: Blade Ward 5e (class-1 rounds:2 ender, drains at NO seam),
 * Blade Ward 2024 ({10,'combat'}), Forcecage both rungs ({600,'rest'}),
 * Dominate slot legs (Person/Beast {10,'combat'} vs Monster {600,'rest'}),
 * and the Imprisonment class-5 NO-ENTRY doctrine (no row exists to drain — the
 * GM badge-✕ release is the only ender).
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
const OWNER = 'BackstopCaster';

/**
 * family | authored (disk quote) | rounds | until
 * 5e rows public/data/spells.json; 2024 rows public/data/2024/spells.json.
 * Both ruleset texts land on the SAME rung for every family here (the parser
 * only reads the minute/hour clause), so one authored string per family pins
 * the rung and the round-trip pins the derivation.
 */
const FAMILIES = [
    // ——— combat rung: authored < 1 hour (≥ 1 minute) ———
    { family: 'Silence (handler + modal, 5 sites)', authored: 'Up to 10 minutes', rounds: 100 },
    { family: 'Shield of Faith', authored: 'Up to 10 minutes', rounds: 100 },
    { family: 'Maze', authored: 'Up to 10 minutes', rounds: 100 },
    { family: 'Hypnotic Pattern (handler + modal)', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Haste ×3 lanes (shared buffBackstopClock emitter)', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: "Tasha's Hideous Laughter (handler + modal)", authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Compulsion (handler + service)', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Hold Monster/Person', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Dominate Person/Beast (slot leg A)', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Banishment', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Confusion', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Crown of Madness (2024 row)', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Compelled Duel', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Fear', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Faerie Fire', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Flesh to Stone (restrained leg; staged-petrify legs stay class 5)', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Globe of Invulnerability', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Resilient Sphere', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Sleet Storm (prone leg; zone leg untouched)', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Slow', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Stinking Cloud (poisoned leg; zone leg untouched)', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Resistance', authored: 'Up to 1 minute', rounds: 10 },
    { family: 'Heroism', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Mantle of Majesty (code-stamped 1_minute)', authored: '1_minute', rounds: 10 },
    { family: 'Ray of Enfeeblement (debuff leg; anchored next-attack leg untouched)', authored: 'Up to 1 minute', rounds: 10 },
    { family: "Otto's Irresistible Dance (2024 fail leg; save-success anchor leg untouched)", authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Greater Invisibility (shared invisibilityShared lane)', authored: 'Concentration, up to 1 minute', rounds: 10 },
    { family: 'Blade Ward 2024 (concentration + backstop)', authored: 'Concentration, up to 1 minute', rounds: 10 },
    // ——— rest rung: authored ≥ 1 hour, < 24 h ———
    { family: 'Suggestion', authored: 'Up to 8 hours', rounds: 4800 },
    { family: 'Dominate Monster (slot leg B)', authored: 'Up to 1 hour', rounds: 600 },
    { family: 'Antimagic Field', authored: 'Up to 1 hour', rounds: 600 },
    { family: 'Invisibility', authored: 'Up to 1 hour', rounds: 600 },
    { family: 'Stoneskin', authored: 'Concentration, up to 1 hour', rounds: 600 },
    { family: 'Protection from Energy', authored: 'Concentration, up to 1 hour', rounds: 600 },
    { family: 'Pass without Trace', authored: 'Up to 1 hour', rounds: 600 },
    { family: 'Forcecage 5e (clock = ender) & 2024 (clock = backstop)', authored: 'Concentration, up to 1 hour', rounds: 600 },
    // GX1=A (lane GY 2026-11-30): Foresight arms its {4800,'rest'} clock at
    // grant (foresightService.js, Aid-lane shape: literal 4800 + derived
    // class). Concentration is FALSE on both disk rows, so this clock is an
    // ENDER (with the rest-row filters and the manual badge-×), not a
    // concentration backstop — it rides the roster because the rung/seam law
    // it depends on is exactly this table's law.
    { family: 'Foresight (GX1=A ender clock — concentration FALSE both rulesets)', authored: '8 hours', rounds: 4800 },
];

function pinnedRow(f) {
    return {
        target: OWNER,
        effects: [{ type: 'remove_active_buff', buffName: f.family }],
        appliedRound: 7,
        expiryRounds: f.rounds,
        expireOnCreatureName: null,
        until: sweepClassForRounds(f.rounds),
    };
}

describe('Lane G2 concentration-family backstop clocks — derivation + real drain matrix', () => {
    it('the whole 37-row roster is covered (42 sites / 32 families + per-ruleset facet rows + GX1=A Foresight ender clock)', () => {
        expect(FAMILIES).toHaveLength(37);
    });

    describe.each(FAMILIES)('$family', (f) => {
        it('DERIVATION round-trip: the canonical parser on the quoted disk text yields the pinned {rounds, until} — class never hand-classified', () => {
            expect(clauseDurationClock(f.authored)).toEqual({
                rounds: f.rounds,
                until: sweepClassForRounds(f.rounds),
            });
        });

        it('drain matrix (real queue): class seams + maturity exactly at appliedRound+rounds + silent through the prior tick', () => {
            const row = pinnedRow(f);
            const combat = f.rounds < 600;
            expect(row.until).toBe(combat ? 'combat' : 'rest');
            // 'combat' drains at ALL three seams; 'rest' NEVER at a new
            // initiative roll (survives-other-seams leg), drains at both rests.
            expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(combat);
            expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
            expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
            // Maturity (class-agnostic): silent + retained one tick early,
            // drains exactly once at the seam.
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            expect(processExpirationList([row], row.appliedRound + row.expiryRounds - 1, OWNER, CAMPAIGN, 'Nobody'))
                .toEqual({ processed: [row], expiredCount: 0, changed: false });
            expect(processExpirationList([row], row.appliedRound + row.expiryRounds, OWNER, CAMPAIGN, 'Nobody'))
                .toEqual({ processed: [], expiredCount: 1, changed: true });
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        });
    });

    describe('facet doctrines', () => {
        it('Blade Ward 5e (disk "1 round", concentration FALSE): class-1 rounds:2 ender clock drains at NO sweep seam; maturity at +2 is the determinate clearer', () => {
            expect(sweepClassForRounds(2)).toBeUndefined();
            const row = { target: OWNER, effects: [], appliedRound: 7, expiryRounds: 2, expireOnCreatureName: null };
            expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
            expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(false);
            expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(false);
            expect(processExpirationList([row], 8, OWNER, CAMPAIGN, 'Nobody'))
                .toEqual({ processed: [row], expiredCount: 0, changed: false });
            expect(processExpirationList([row], 9, OWNER, CAMPAIGN, 'Nobody'))
                .toEqual({ processed: [], expiredCount: 1, changed: true });
            // Authored '1 round' carries NO minute/hour clause: the law parser
            // refuses to fabricate a ≥1-minute conversion for it (sub-minute row).
            expect(clauseDurationClock('1 round')).toBeUndefined();
        });

        it('Imprisonment class 5 (both disk rows "Until dispelled"): NO queue entry exists by construction — an unmarked row drains at NO seam, and the parser refuses to fabricate a class for indefinite text', () => {
            expect(clauseDurationClock('Until dispelled')).toBeUndefined();
            const neverRow = { target: OWNER, effects: [], appliedRound: 7, expiryRounds: Infinity, expireOnCreatureName: null };
            expect(entryDrainsAtSweepSeam(neverRow, 'newCombat')).toBe(false);
            expect(entryDrainsAtSweepSeam(neverRow, 'shortRest')).toBe(false);
            expect(entryDrainsAtSweepSeam(neverRow, 'longRest')).toBe(false);
        });
    });
});

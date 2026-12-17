// @maintained-by-ai 2026-12-10
/**
 * Lane G2 (owner ruling D1=B 2026-11-29, executed 2026-11-29) — the per-family
 * REAL-TABLE DRAIN MATRIX for all 32 concentration families converted to
 * fix#32-Hex BACKSTOP clocks (Lane E dossier Table 1A, 42 sites).
 *
 * The FAMILIES roster below is the lane's CENSUS RECORD: every converted
 * family with its disk-quoted duration (verified against
 * public/data/spells.json + public/data/2024/spells.json 2026-11-29). Both
 * ruleset texts land on the SAME rung for every family (the parser only reads
 * the minute/hour clause), so one authored string per family pins the rung.
 *
 * 2026-12-10 maintenance pass — per-family describe.each (77 tests) re-ran
 * the same PURE parser on repeated disk strings and the same queue shape on
 * repeated round counts. Consolidated to the minimum without weakening:
 *   • DERIVATION drives the canonical parser on every DISTINCT (authored,
 *     rounds) pair in the roster — identical quotes are the identical input.
 *   • The drain matrix drives the REAL expirationQueue consumer
 *     (entryDrainsAtSweepSeam / processExpirationList, fix#41/#43 house
 *     pattern) on every DISTINCT round shape in the roster — seam behavior
 *     branches only on the derived class (combat vs rest) and the maturity
 *     arithmetic is count-agnostic.
 * The two halves of the owner duration law (AGENTS.md 'Duration policy',
 * universal elapsed-time ladder) still get proved:
 *   1. DERIVATION — the pinned {rounds, until} is exactly what the canonical
 *      law parser clauseDurationClock computes from the disk-authored
 *      duration string quoted for that family. Nothing is hand-classified:
 *      the class comes from sweepClassForRounds.
 *   2. SEAM BEHAVIOR — a 'combat' rung drains at newCombat, shortRest AND
 *      longRest; a 'rest' rung SURVIVES newCombat (hour-scale clocks are
 *      never initiative-drained) and drains at shortRest + longRest; every
 *      entry matures at appliedRound + rounds (count maturity is the
 *      whichever-first partner of the sweeps). CONCENTRATION remains the
 *      primary ender at every site (clearPendingExpirations,
 *      concentrationService.js:289, untouched) — these clocks are BACKSTOP
 *      ONLY.
 * Sibling coverage (NOT duplicated here): sweepClassForRounds ladder
 * boundaries + entryDrainsAtSweepSeam class×seam matrix + processExpirationList
 * maturity truth table → expirationQueue.test.js; bare-form clauseDurationClock
 * parsing + indefinite refusal → zoneDurationClock.test.js. Sub-minute class-1
 * no-seam controls are pinned HERE (the Lane G2 facet-doctrine test below) —
 * the trimmed parkedSitesG3DrainMatrix.test.js defers its D7 control to this lane.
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

function pinnedRow(rounds) {
    return {
        target: OWNER,
        effects: [{ type: 'remove_active_buff', buffName: 'Backstop' }],
        appliedRound: 7,
        expiryRounds: rounds,
        expireOnCreatureName: null,
        until: sweepClassForRounds(rounds),
    };
}

// The census stays whole; the tests run each DISTINCT parser input and each
// DISTINCT queue shape exactly once. A roster row whose authored quote and
// rounds disagree with the parser survives dedup (keyed by both) and fails.
const DERIVATION_CASES = [...new Map(FAMILIES.map((f) => [`${f.authored}|${f.rounds}`, f])).values()];
const DISTINCT_ROUNDS = [...new Set(FAMILIES.map((f) => f.rounds))].sort((a, b) => a - b);

describe('Lane G2 concentration-family backstop clocks — derivation + real drain matrix', () => {
    it('DERIVATION round-trip: the canonical parser on every distinct disk quote yields the pinned {rounds, until} — class never hand-classified', () => {
        for (const f of DERIVATION_CASES) {
            expect(clauseDurationClock(f.authored), `${f.authored} (${f.family})`).toEqual({
                rounds: f.rounds,
                until: sweepClassForRounds(f.rounds),
            });
        }
    });

    it('drain matrix (real queue): every distinct pinned shape — class seams + maturity exactly at appliedRound+rounds + silent through the prior tick', () => {
        for (const rounds of DISTINCT_ROUNDS) {
            const row = pinnedRow(rounds);
            const combat = rounds < 600;
            const label = `${rounds} rounds`;
            expect(row.until, label).toBe(combat ? 'combat' : 'rest');
            // 'combat' drains at ALL three seams; 'rest' NEVER at a new
            // initiative roll (survives-other-seams leg), drains at both rests.
            expect(entryDrainsAtSweepSeam(row, 'newCombat'), label).toBe(combat);
            expect(entryDrainsAtSweepSeam(row, 'shortRest'), label).toBe(true);
            expect(entryDrainsAtSweepSeam(row, 'longRest'), label).toBe(true);
            // Maturity (class-agnostic): silent + retained one tick early,
            // drains exactly once at the seam.
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            expect(processExpirationList([row], row.appliedRound + row.expiryRounds - 1, OWNER, CAMPAIGN, 'Nobody'), label)
                .toEqual({ processed: [row], expiredCount: 0, changed: false });
            expect(processExpirationList([row], row.appliedRound + row.expiryRounds, OWNER, CAMPAIGN, 'Nobody'), label)
                .toEqual({ processed: [], expiredCount: 1, changed: true });
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        }
    });

    it('facet doctrines: sub-minute Blade Ward 5e ("1 round") and class-5 Imprisonment ("Until dispelled") get NO fabricated clock, and their unmarked rows drain at NO sweep seam', () => {
        // Blade Ward 5e (disk "1 round", concentration FALSE): class-1
        // rounds:2 ender clock. The authored text carries NO minute/hour
        // clause — the law parser refuses to fabricate a ≥1-minute conversion
        // for a sub-minute row, and the ladder gives it no marker.
        expect(clauseDurationClock('1 round')).toBeUndefined();
        expect(sweepClassForRounds(2)).toBeUndefined();
        const bladeWard = { target: OWNER, effects: [], appliedRound: 7, expiryRounds: 2, expireOnCreatureName: null };
        expect(entryDrainsAtSweepSeam(bladeWard, 'newCombat')).toBe(false);
        expect(entryDrainsAtSweepSeam(bladeWard, 'shortRest')).toBe(false);
        expect(entryDrainsAtSweepSeam(bladeWard, 'longRest')).toBe(false);
        // Imprisonment class 5 (both disk rows "Until dispelled"): NO queue
        // entry exists by construction — the parser never fabricates a class
        // for indefinite text, and an unmarked row drains at no seam (the GM
        // badge-✕ release is the only ender).
        expect(clauseDurationClock('Until dispelled')).toBeUndefined();
        const neverRow = { target: OWNER, effects: [], appliedRound: 7, expiryRounds: Infinity, expireOnCreatureName: null };
        expect(entryDrainsAtSweepSeam(neverRow, 'newCombat')).toBe(false);
        expect(entryDrainsAtSweepSeam(neverRow, 'shortRest')).toBe(false);
        expect(entryDrainsAtSweepSeam(neverRow, 'longRest')).toBe(false);
    });
});
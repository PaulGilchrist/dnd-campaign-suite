// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Lane G2 (owner ruling D1=B 2026-11-29, executed 2026-11-29) — CENSUS
 * RECORD for the 32 concentration families converted to fix#32-Hex BACKSTOP
 * clocks (Lane E dossier Table 1A, 42 sites): every converted family with
 * its authored duration. Both ruleset texts land on the SAME rung for every
 * family (the parser only reads the minute/hour clause), so one authored
 * string per family pins the rung.
 *
 * 2026-12-25 IMPROVE-AND-TRIM pass — 3 → 1 test, no weakening. The roster
 * below IS this file's unique contribution: the census made executable —
 * every DISTINCT (authored quote, rounds) pair must land, through the
 * canonical law parser (clauseDurationClock), on exactly the pinned
 * {rounds, rung}. STRENGTHENED this pass: the rung is HAND-DERIVED from the
 * ladder law (AGENTS.md: ≥1 min <1 h ⇒ 'combat'; ≥1 h <24 h ⇒ 'rest')
 * instead of recomputed through the implementation's own
 * sweepClassForRounds — the previous expectation re-used the function under
 * test, making the `until` leg tautological. Quotes spot-verified against
 * public/data/spells.json + public/data/2024/spells.json 2026-12-25: the
 * roster quotes the automation/emit-side duration bytes where those differ
 * from spell prose (e.g. Stoneskin automation 'Concentration, up to 1 hour'
 * vs prose 'Up to 1 hour') — same numeric clause, same rung.
 *
 * Removed legs and their stronger homes (verified line-by-line):
 *   • drain matrix (entryDrainsAtSweepSeam class×seam verdicts on roster
 *     queue shapes + processExpirationList maturity/silence) →
 *     expirationQueue.test.js: SWEEP_CLASS_SEAMS verbatim + end-to-end seam
 *     matrix (every class × every seam through sweepCombatScopedExpirations —
 *     'rest' SURVIVES newCombat, 'longRest' long-rest-only, unmarked
 *     survives all), class-agnostic count maturity + console silence for
 *     every class, and the ladder boundary table verbatim (10/100/599 ⇒
 *     combat, 600/4800 ⇒ rest, 14400 ⇒ longRest).
 *   • facet doctrines (sub-minute '1 round' parser refusal, 'Until
 *     dispelled' refusal, unmarked/Infinity rows drain at NO seam) →
 *     zoneDurationClock.test.js (sub-minute '2 rounds' + indefinite
 *     'until dismissed'/'concentration' parser refusals) +
 *     expirationQueue.test.js (class-1 verdicts drain at no seam;
 *     indeterminate shapes survive EVERY seam and the round tick with zero
 *     writes — the GM manual action is their only ender).
 * The roster's rounds→rung tie (the drain matrix's only unique leg) is now
 * carried by the hand-derived rung in the derivation assertion below.
 * NOTE: parkedSitesG3DrainMatrix.test.js's header still delegates its D7
 * controls / seam-maturity legs to "the G2 twin" — that comment reference
 * is now stale (the coverage lives in the two siblings named above); the
 * twin file itself is untouched by this pass (scoping rule).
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

import { clauseDurationClock } from './zoneDurationClock.js';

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

// The census stays whole; the test runs each DISTINCT parser input exactly
// once (identical quotes are identical inputs). A roster row whose authored
// quote and rounds disagree with the parser survives dedup (keyed by both)
// and fails.
const DERIVATION_CASES = [...new Map(FAMILIES.map((f) => [`${f.authored}|${f.rounds}`, f])).values()];

describe('Lane G2 concentration-family backstop clocks — census derivation', () => {
    it('CENSUS derivation: the canonical parser on every distinct disk quote yields exactly the pinned {rounds, rung} — the rung is hand-derived from the ladder law, never recomputed through the implementation', () => {
        for (const f of DERIVATION_CASES) {
            // Hand-derived rung, NOT sweepClassForRounds(f.rounds): the
            // parser computes `until` internally with that very function,
            // so re-using it here would make the `until` leg tautological.
            // The ladder law (AGENTS.md 'Duration policy'): ≥1 min <1 h ⇒
            // 'combat'; ≥1 h <24 h ⇒ 'rest'. The roster carries no ≥24 h row
            // (no concentration family is day-scale), so these two rungs are
            // the whole domain; the verbatim boundary table (incl. 14400 ⇒
            // 'longRest') is pinned in expirationQueue.test.js.
            const expectedRung = f.rounds < 600 ? 'combat' : 'rest';
            expect(clauseDurationClock(f.authored), `${f.authored} (${f.family})`).toEqual({
                rounds: f.rounds,
                until: expectedRung,
            });
        }
    });
});

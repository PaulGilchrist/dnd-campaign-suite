// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// ── regenerate QUARTET lane #1947 .apply — applyRegenerateEffect application ─────
// Seam map lives in regenerateHandler.active.test.js header (#1946). Lanes:
//   #1946 .active — load guard only (zero behavioral pins).
//   #1947 .apply  (this) — expression resolution, HP source resolution (runtime vs
//                          combatSummary), max-HP clamp, applyHealingToTarget
//                          delegation, logs, regenerate stamp, regenerateActive pin.
//   #1948 .sp096  — PC 1/1-placeholder fix locks incl. applyResult consumption
//                          (mock returns {actualHeal,newHp} there; this lane keeps
//                          the undefined-applyResult fallback path — no overlap).
//   #1949 .test   — RETIRED 2026-12-22 (S45 dead-registry-arm removal).
//
// Export liveness: applyRegenerateEffect — LIVE; sole production consumer is
// regenerateService.js confirmRegenerate (modal lane target-selection confirm).
// isRegenerateActive was DELETED 2026-12-14 (dead export, #1946 census); every
// live 'regenerateActive' reader (turnStartEffects, restRules, useInitiative-
// Effects, clearExpirationEffects) reads the runtime key directly, so this
// file's flag-write pin is the subject's only forward-contract pin for the key.
//
// diceRoller is un-mocked: every numeric-mock test returns a number from
// evaluateAutoExpression (rollExpression never reached), and the roll-junk pin
// exercises the REAL rollExpression honest-null path (#945 — 'banana' parses to
// null, no dice randomness).
//
// Trims applied this pass (26 -> 14 its), no coverage lost — every mutant face
// below still reddens:
//   • no-rung + falsy-rung refusals -> one table (same !expression guard, two
//     corrupt shapes; both exact-message pins kept, incl. the adjacent-rung and
//     constant-substitution mutants).
//   • 'use heal_at_slot_level expression' + 'resolved slot expression as
//     formula' -> one test (same 6d8+20 override run pins both the resolver
//     call and the log formula).
//   • max-HP cap + 3x HP-source its -> one deficit/clamp table (runtime-stored,
//     null, '' and clamp legs; exact applyHealingToTarget args per row).
//   • 4x targetEffects badge its -> one exact-output table (clean / foreign /
//     stale-swap / non-array stores; filter predicate's both operands pinned).
//   • 3x log-row its -> one all-rows pin (each type exactly once, total 3).
//   • 3x unresolvable-maxHp refusal its -> one table (null combatSummary /
//     corrupt monster row / corrupt player row; identical message + full result
//     equality per row — the healer-frame tail-retirement census faces).
//   • dead vi.mock of damageUtils.js DELETED (getCombatContext import retired
//     from the source 2026-12-22, S45).
//   • at-max test strengthened: the honest 'Already at full HP' popup leg is
//     now asserted (was type-only).
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

import { applyRegenerateEffect } from './regenerateHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';
const casterName = 'Cleric1';

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin', type: 'monster', maxHp: 7, currentHp: 3 },
        { name: 'Orc', type: 'monster', maxHp: 15, currentHp: 10 },
        { name: casterName, type: 'player', maxHp: 50, currentHp: 25 },
    ],
};

function makeAction(overrides = {}) {
    return {
        name: 'Regenerate',
        automation: overrides.automation || {},
        // Disk-faithful shape (S132/fixpass#1219 migration): both editions' rows
        // carry heal_at_slot_level {'7': '4d8 + 15'} at level 7 — the retired
        // no-ladder constant face now refuses (pinned in 'healing expression
        // resolution'). Overrides replace the ladder wholesale.
        spell: { name: 'Regenerate', range: 'Touch', level: 7, heal_at_slot_level: { '7': '4d8 + 15' }, ...overrides.spell },
    };
}

function makeCaster() {
    return { name: casterName, level: 7, proficiency: 4, abilities: [{ name: 'Wisdom', bonus: 3 }], hitPoints: 50 };
}

function applyEffect(targetName, actionOverrides = {}, runtimeOverrides = {}) {
    getCombatSummary.mockReturnValue(baseCombatSummary);
    getRuntimeValue.mockImplementation((scope, key) => {
        if (key === 'targetEffects') return runtimeOverrides.targetEffects ?? [];
        if (key === 'currentHitPoints') return runtimeOverrides.currentHitPoints ?? null;
        return null;
    });
    return applyRegenerateEffect(makeAction(actionOverrides), makeCaster(), campaignName, null, targetName);
}

// Handler-composed popupText for the standard scenario: roll 10, Goblin 3/7
// runtime-HP-missing -> clamped heal 4. Reused across popup + log full-string pins.
const heal10Text = 'Regained 4 HP (rolled 4d8 + 15 = 10)';
const EXPECTED_POPUP_TEXT = `Regenerate on Goblin: ${heal10Text}. Target gains 1 HP per turn and is restored to full HP when the effect ends.`;

describe('applyRegenerateEffect', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        evaluateAutoExpression.mockReturnValue(18);
    });

    describe('input validation', () => {
        it('should return null for any falsy targetName (guard runs before any roll or write)', async () => {
            for (const targetName of [null, undefined, '']) {
                const result = await applyRegenerateEffect(makeAction(), { name: casterName }, campaignName, null, targetName);
                expect(result).toBeNull();
            }
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('Class A #1072: a ladder-authored row with NO level refuses — null, loud console.error, zero rolls/writes', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            // Built inline: makeAction's spell merge always carries level 7; the
            // corrupt face is a row that authors a heal ladder but NO level — the
            // retired `|| 7` tail used to fabricate the base rung into the lookup.
            const result = await applyRegenerateEffect(
                { name: 'Regenerate', automation: {}, spell: { name: 'Regenerate', heal_at_slot_level: { '7': '4d8 + 15' } } },
                { name: casterName }, campaignName, null, 'Goblin',
            );
            expect(result).toBeNull();
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy.mock.calls[0][0]).toContain('regenerate');
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });
    });

    describe('healing expression resolution', () => {
        it('resolves the slot-level ladder rung and uses it as the heal expression and the log formula', async () => {
            await applyEffect('Goblin', { spell: { level: 7, heal_at_slot_level: { '7': '6d8 + 20' } } });
            expect(evaluateAutoExpression).toHaveBeenCalledWith('6d8 + 20', expect.any(Object));
            const hpEntry = addEntry.mock.calls.map(([, entry]) => entry).find(entry => entry && entry.type === 'hp_change');
            expect(hpEntry.formula).toBe('6d8 + 20');
        });

        // Class A (S132/fixpass#1219): the retired `if (!healAtSlotLevel) return
        // '4d8 + 15'` constant FABRICATED the book-true base expression onto a
        // ladderless corrupt row and healed + logged it. The resolver refuses:
        // loud console.error + null + ZERO writes. Mutant: restore the constant
        // → rolls + heals + logs → every not-call assertion reddens.
        it('Class A #1219: a ladderless row refuses — null, loud console.error, zero writes (no fabricated constant)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await applyEffect('Goblin', { spell: { name: 'Regenerate', heal_at_slot_level: undefined } }, { currentHitPoints: 5 });
                expect(result).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe('[regenerate] resolveInitialHealExpression: refusing — the spell row authors no heal_at_slot_level ladder, so no rung exists for the cast slot (a fabricated heal expression is forbidden); corrupt spell row {"name":"Regenerate","range":"Touch","level":7} (developer/data issue — console-only per family law). No heal, no stamp, no log row.');
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                expect(getCombatSummary).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        // Class A (S132/fixpass#1219), two corrupt shapes of the SAME !expression
        // guard: a slot whose rung key does not exist (the retired highest-key
        // adjacent-rung read fabricated '3d8 + 10' onto it) and a rung whose
        // value is corrupt-falsy (the retired `|| '4d8 + 15'` tail fabricated the
        // constant through it). Both refuse: loud console.error naming the slot +
        // the authored keys + ZERO writes.
        it('Class A #1219: a slot with no usable rung refuses — null, loud console.error, zero writes (missing-key and falsy-value legs)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const cases = [
                { ladder: { '5': '3d8 + 10' }, keys: '5', rowJson: '{"name":"Regenerate","range":"Touch","level":7,"heal_at_slot_level":{"5":"3d8 + 10"}}' },
                { ladder: { '7': '' }, keys: '7', rowJson: '{"name":"Regenerate","range":"Touch","level":7,"heal_at_slot_level":{"7":""}}' },
            ];
            try {
                for (const { ladder, keys, rowJson } of cases) {
                    errorSpy.mockClear();
                    const result = await applyEffect('Goblin', { spell: { level: 7, heal_at_slot_level: ladder } }, { currentHitPoints: 5 });
                    expect(result).toBeNull();
                    expect(errorSpy).toHaveBeenCalledTimes(1);
                    expect(errorSpy.mock.calls[0][0]).toBe(`[regenerate] resolveInitialHealExpression: refusing — heal_at_slot_level[7] carries no usable rung (authored keys: ${keys}; a fabricated adjacent rung or constant is forbidden); corrupt spell row ${rowJson} (developer/data issue — console-only per family law). No heal, no stamp, no log row.`);
                    expect(evaluateAutoExpression).not.toHaveBeenCalled();
                    expect(getCombatSummary).not.toHaveBeenCalled();
                    expect(applyHealingToTarget).not.toHaveBeenCalled();
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                    expect(addEntry).not.toHaveBeenCalled();
                }
            } finally {
                errorSpy.mockRestore();
            }
        });

        // Class A (S63/fixpass#1155): the retired `return 33` tail FABRICATED the
        // AVERAGE of the book's 4d8+15 onto a non-positive evaluation and healed/
        // logged it (no edition states a fixed value). The guard refuses: loud
        // console.error + null + ZERO writes; '33' appears nowhere.
        it('Class A #1155: a non-positive evaluated heal refuses — null, loud console.error, zero writes (0 and negative legs)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                evaluateAutoExpression.mockReturnValue(0);
                const result = await applyEffect('Goblin', {}, { currentHitPoints: 5 });
                expect(result).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe('[regenerate] resolveRegenerateHealAmount: heal expression "4d8 + 15" did not resolve to a finite positive heal amount (got 0) — refusing to fabricate one; corrupt spell expression face (developer/data issue — console-only per family law). No heal, no stamp, no log row.');
                expect(getCombatSummary).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();

                evaluateAutoExpression.mockReturnValue(-5);
                const result2 = await applyEffect('Goblin', {}, { currentHitPoints: 5 });
                expect(result2).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(2);
                expect(errorSpy.mock.calls[1][0]).toContain('(got -5)');
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        // S63 leg B (previously unpinned — the retired tail fabricated 33 here
        // too): production-faithful topology — the corrupt LADDER VALUE itself is
        // the junk string; resolveInitialHealExpression forwards it, the mocked
        // evaluateAutoExpression echoes it (its real behavior for a non-
        // arithmetic string), and the REAL rollExpression honest-nulls (#945);
        // diceRoller stays un-mocked.
        it('Class A #1155: an unrollable dice string refuses — null, loud console.error, zero writes (roll-junk leg)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                evaluateAutoExpression.mockImplementation(expr => expr);
                const result = await applyEffect('Goblin', { spell: { level: 7, heal_at_slot_level: { '7': 'banana' } } }, { currentHitPoints: 5 });
                expect(result).toBeNull();
                expect(errorSpy).toHaveBeenCalledTimes(1);
                expect(errorSpy.mock.calls[0][0]).toBe('[regenerate] resolveRegenerateHealAmount: heal expression "banana" did not resolve to a finite positive heal amount (got null) — refusing to fabricate one; corrupt spell expression face (developer/data issue — console-only per family law). No heal, no stamp, no log row.');
                expect(getCombatSummary).not.toHaveBeenCalled();
                expect(applyHealingToTarget).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });
    });

    describe('HP source resolution and max-HP clamp', () => {
        // One deficit/clamp table for the whole HP-resolution surface: runtime
        // currentHitPoints wins when stored; null and '' stores fall back to
        // creature.currentHp (3/7 → deficit 4); the clamp leg proves a roll over
        // the deficit heals only the missing HP.
        it('heals the rolled amount clamped to the current deficit, sourced from runtime or the creature row', async () => {
            const cases = [
                { roll: 50, stored: 2, heal: 5 },    // runtime currentHitPoints wins; clamp not reached
                { roll: 50, stored: null, heal: 4 }, // null store -> creature.currentHp
                { roll: 50, stored: '', heal: 4 },   // empty-string store is not a usable store either
                { roll: 25, stored: 6, heal: 1 },    // clamp: roll exceeds the deficit
            ];
            for (const { roll, stored, heal } of cases) {
                vi.clearAllMocks();
                evaluateAutoExpression.mockReturnValue(roll);
                await applyEffect('Goblin', {}, { currentHitPoints: stored });
                expect(applyHealingToTarget).toHaveBeenCalledWith(baseCombatSummary, 'Goblin', heal, campaignName);
            }
        });

        it('skips the heal path and returns the honest zero-heal popup when already at max HP', async () => {
            evaluateAutoExpression.mockReturnValue(25);
            const result = await applyEffect('Goblin', {}, { currentHitPoints: 7 });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Already at full HP');
        });
    });

    describe('regenerateActive flag', () => {
        // ONLY flag-write pin in the subject (isRegenerateActive predicate was
        // removed as dead in #1946). Exact one-write table — the runtime key's
        // forward contract for turnStartEffects/restRules/clearExpiration readers.
        it('should write regenerateActive=true to the target exactly once', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin');
            const flagWrites = setRuntimeValue.mock.calls.filter(([, key]) => key === 'regenerateActive');
            expect(flagWrites).toEqual([['Goblin', 'regenerateActive', true, campaignName]]);
        });
    });

    describe('targetEffects badge registration', () => {
        // Exact-output table over the four store shapes: clean, foreign row
        // preserved in order, stale regenerate on THIS target replaced while
        // another target's regenerate survives (both operands of the filter
        // predicate), and the non-array recovery leg.
        it('writes the exact filtered+appended registry for every store shape', async () => {
            const goblinStamp = { target: 'Goblin', effect: 'regenerate', source: casterName };
            const cases = [
                { existing: [], expected: [goblinStamp] },
                { existing: [{ target: 'Goblin', effect: 'faerie_fire', source: 'Wizard' }], expected: [{ target: 'Goblin', effect: 'faerie_fire', source: 'Wizard' }, goblinStamp] },
                { existing: [
                    { target: 'Goblin', effect: 'regenerate', source: 'OldCleric' },
                    { target: 'Orc', effect: 'regenerate', source: 'OtherCleric' },
                ], expected: [{ target: 'Orc', effect: 'regenerate', source: 'OtherCleric' }, goblinStamp] },
                { existing: 'not-an-array', expected: [goblinStamp] },
            ];
            for (const { existing, expected } of cases) {
                vi.clearAllMocks();
                evaluateAutoExpression.mockReturnValue(10);
                await applyEffect('Goblin', {}, { targetEffects: existing });
                expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expected, campaignName);
            }
        });
    });

    describe('logging', () => {
        // Standard scenario (roll 10, Goblin 3/7, runtime HP missing -> heal 4):
        // exactly three log rows, each pinned in full.
        it('logs exactly one hp_change, ability_use, and spell_effect row for the standard scenario', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            await applyEffect('Goblin');
            expect(addEntry).toHaveBeenCalledTimes(3);
            const rows = addEntry.mock.calls.map(([campaign, entry]) => ({ campaign, entry }));
            expect(rows.every(({ campaign }) => campaign === campaignName)).toBe(true);

            const hpRows = rows.filter(({ entry }) => entry.type === 'hp_change');
            expect(hpRows).toHaveLength(1);
            expect(hpRows[0].entry).toMatchObject({
                type: 'hp_change',
                targetName: 'Goblin',
                delta: 4,
                currentHp: 7,
                maxHp: 7,
                isHealing: true,
                sourceName: casterName,
                note: 'Regenerate',
                formula: '4d8 + 15',
                rollTotal: 10,
            });
            // Numeric-eval lane produces no individual dice (rolls surfaced in #1948 notation lane).
            expect(hpRows[0].entry.rolls).toBeUndefined();

            const abilityRows = rows.filter(({ entry }) => entry.type === 'ability_use');
            expect(abilityRows).toHaveLength(1);
            expect(abilityRows[0].entry).toMatchObject({
                characterName: casterName,
                abilityName: 'Regenerate',
                targetName: 'Goblin',
                description: EXPECTED_POPUP_TEXT,
            });

            const spellRows = rows.filter(({ entry }) => entry.type === 'spell_effect');
            expect(spellRows).toHaveLength(1);
            expect(spellRows[0].entry).toMatchObject({
                characterName: casterName,
                spellName: 'Regenerate',
                targetName: 'Goblin',
                effects: ['Initial heal: 4 HP (rolled 4d8 + 15 = 10), Ongoing: 1 HP/turn'],
            });
        });
    });

    describe('return value', () => {
        it('should return automation_info popup with the handler-composed description', async () => {
            evaluateAutoExpression.mockReturnValue(10);
            const result = await applyEffect('Goblin');
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Regenerate');
            expect(result.payload.description).toBe(EXPECTED_POPUP_TEXT);
        });
    });

    // fixpass census (healer-frame tail retirement — the #378/#397 idiom applied
    // to this lane): the resolver's `|| playerStats.hitPoints || 0` (monster
    // leg) and `?? playerStats.hitPoints ?? 0` (player leg) tails fabricated the
    // CASTER's 50 as a corrupt row's ceiling — FINITE, so the heal sailed with a
    // wrong clamp + lying hp_change row + an effect stamp on an unadjudicated
    // target (the #397 shape). The tails are deleted; an unresolvable max returns
    // undefined into the validate-first guard: loud console.error, ZERO writes.
    // One table over the three corrupt faces: no combatSummary row at all, a
    // monster row without maxHp (the census face), and a player row without
    // maxHp and no runtime hitPoints bucket.
    describe('unresolvable maxHp refusal (healer-frame tail retirement)', () => {
        it('refuses every corrupt maxHp face — loud console.error, unresolvable-maxHp popup, zero writes', async () => {
            const cases = [
                { summary: null, target: 'Goblin' },
                { summary: { creatures: [{ name: 'Goblin', type: 'monster' }, { name: casterName, type: 'player', maxHp: 50, currentHp: 25 }] }, target: 'Goblin' },
                { summary: { creatures: [{ name: 'BlightedAlly', type: 'player' }, { name: casterName, type: 'player', maxHp: 50, currentHp: 25 }] }, target: 'BlightedAlly' },
            ];
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                for (const { summary, target } of cases) {
                    errorSpy.mockClear();
                    getCombatSummary.mockReturnValue(summary);
                    getRuntimeValue.mockReturnValue(null);
                    evaluateAutoExpression.mockReturnValue(10);
                    const result = await applyRegenerateEffect(makeAction(), makeCaster(), campaignName, null, target);
                    expect(errorSpy).toHaveBeenCalledTimes(1);
                    expect(errorSpy.mock.calls[0][0]).toBe(`[regenerate] refusing Regenerate on ${target} — unresolvable target maxHp (runtime 'hitPoints'=null, no combatSummary row max). No heal, no regenerateActive, no effect stamp, no log row.`);
                    expect(result).toEqual({
                        type: 'popup',
                        payload: {
                            type: 'automation_info',
                            name: 'Regenerate',
                            description: `Regenerate: cannot resolve ${target}'s maximum HP — no runtime 'hitPoints' bucket and no combatSummary row max. No healing applied, no effect stamped.`,
                        },
                    });
                    expect(applyHealingToTarget).not.toHaveBeenCalled();
                    expect(addEntry.mock.calls).toEqual([]);
                    expect(setRuntimeValue.mock.calls).toEqual([]);
                }
            } finally {
                errorSpy.mockRestore();
            }
        });
    });
});
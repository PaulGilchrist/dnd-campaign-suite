// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 17:48:59
// Deterministic: handle() is pure over mocked getRuntimeValue/evaluateAutoExpression/
// getCombatContext; the save DC rides the REAL buildSaveDc (savePrompt.js unmocked —
// the handler delegates the row's authored DC contract instead of a baked CHA formula;
// the real-resolver precedent is quiveringPalmHandler.saveDc.test.js). Free-cast count
// truth table Number(runtime ?? (eval || 1)): runtime wins (0 included, ?? not || —
// the zero-count popup here is a DELIBERATE asymmetry vs mistyEscapeHandler, which
// defers exhaustion to its modal showing count 0; do not "unify" the two), eval-falsy
// defaults to 1, and 'CHA modifier_min_1' is the fallback expression when
// uses_expression is unset. Corrupt stored count → validate-first refusal: the zero
// gate never fails open on NaN. Fixture gotcha: makeAction's top-level ...overrides
// CLOBBERS the merged automation, so an automation override must carry the full DC
// contract (the existing override tests' shape).
// Seam: this is the 'stepsOfTheFey' producer of the shared stepsOfTheFeyTaunt modal
// and OWNS the _Steps_of_the_Fey_freeCastCount write-side pool via the modal payload's
// freeCastCountKey (decrement lives in the taunt-modal confirm lane). mistyEscape pins
// its read-only twin of the counter; bewitchingMagic pins its own mode (no dedupe per
// audit); modal-side render in StepsOfTheFeyTauntModal.*.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './stepsOfTheFeyHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

const { getRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { evaluateAutoExpression } = await import('../../../combat/automation/automationExpressions.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');

const campaignName = 'TestCampaign';
const playerName = 'TestWarlock';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 5,
        proficiency: 3,
        abilities: [{ name: 'Charisma', bonus: 2 }],
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Steps of the Fey',
        automation: {
            type: 'free_cast',
            uses_expression: 'CHA modifier_min_1',
            // The authored row's DC contract (2024 classes.json steps_of_the_fey:
            // saveDc:'ability' + saveAbility:'CHA') — buildSaveDc resolves it.
            saveDc: 'ability',
            saveAbility: 'CHA',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function setupUses(uses) {
    getRuntimeValue.mockImplementation((_name, key, _campaign) => {
        if (key === '_Steps_of_the_Fey_freeCastCount') return uses;
        return null;
    });
    evaluateAutoExpression.mockReturnValue(1);
}

function setupCombatContext(context) {
    getCombatContext.mockResolvedValue(context);
}

describe('stepsOfTheFeyHandler.handle', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    describe('guard: remaining uses check', () => {
        it('returns popup when no free uses remaining (count is 0)', async () => {
            // ?? not ||: runtime 0 wins over usesMax (1) and is GUARDED here with a
            // popup — the deliberate counterpart to mistyEscapeHandler, which shows
            // count 0 to its modal instead. Do not "unify" the two presentations.
            setupUses(0);
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Steps of the Fey');
            expect(result.payload.description).toBe('No free uses of Steps of the Fey remaining. Finish a Long Rest to regain them.');
            expect(result.payload.automation).toBe(action.automation);
            expect(getRuntimeValue).toHaveBeenCalledWith(playerName, '_Steps_of_the_Fey_freeCastCount', campaignName);
            expect(getCombatContext).not.toHaveBeenCalled();
        });
    });

    describe('free-cast count derivation: Number(runtime ?? (eval || 1))', () => {
        it('uses currentCount from runtime value in newCount (runtime wins over usesMax)', async () => {
            setupUses(3); // evaluateAutoExpression stub returns 1
            setupCombatContext({ creatures: [{ name: 'Goblin', type: 'npc' }] });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.payload.newCount).toBe(3);
        });

        it.each([
            ['passes the authored uses_expression through', { type: 'free_cast', uses_expression: '2d4', saveDc: 'ability', saveAbility: 'CHA' }, '2d4'],
            ['falls back to the default CHA expression when uses_expression is unset', { type: 'free_cast', saveDc: 'ability', saveAbility: 'CHA' }, 'CHA modifier_min_1'],
        ])('with runtime count unset: %s', async (_label, automation, expectedExpression) => {
            getRuntimeValue.mockReturnValue(null);
            evaluateAutoExpression.mockReturnValue(2);
            setupCombatContext({ creatures: [{ name: 'Goblin', type: 'npc' }] });

            const result = await handle(makeAction({ automation }), makePlayerStats(), campaignName, null);

            expect(evaluateAutoExpression).toHaveBeenCalledWith(expectedExpression, expect.any(Object));
            expect(result.payload.newCount).toBe(2);
        });

        it('defaults usesMax to 1 when expression evaluates falsy and runtime is unset', async () => {
            // || 1 sits on the eval result only — a runtime 0 pops up instead (above).
            getRuntimeValue.mockReturnValue(null);
            evaluateAutoExpression.mockReturnValue(0);
            setupCombatContext({ creatures: [{ name: 'Goblin', type: 'npc' }] });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.payload.newCount).toBe(1);
        });
    });

    // ── Corrupt free-cast count (validate-first, NaN-GATE TIER-2 (c)
    // defense-in-depth, census lane 6) ──
    // Same FENCE W shape as the mistyEscape lane (same bucket family,
    // evaluator-backed default → TWO-operand presence form). Pre-fix: 'abc' →
    // NaN, `NaN <= 0` FALSE → the zero gate FAILED OPEN and the NaN rode into
    // the modal payload as newCount (bounded: the modal's hasUses blocks option
    // selection, so no decrement write lands — the visible face is a "NaN
    // remaining" display leak plus a live free-cast Skip leg). The guard sits
    // BEFORE the zero gate and the combat context. Defect-naming popup, ZERO
    // writes, no log row. The two cases span the non-finite classes: a
    // non-numeric coercion to NaN and a numeric-but-infinite value.
    describe('corrupt free-cast count', () => {
        it.each([
            ['a non-numeric string', 'abc'],
            ['an infinite number', Infinity],
        ])('refuses a corrupt stored count (%s) with a defect-naming popup — the zero gate never fails open, no combat context, no writes', async (_label, stored) => {
            setupUses(stored);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction();
                const result = await handle(action, makePlayerStats(), campaignName, null);

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.name).toBe('Steps of the Fey');
                expect(result.payload.description).toBe(
                    'Steps of the Fey could not be used — its stored _Steps_of_the_Fey_freeCastCount counter is invalid. Nothing was spent.'
                );
                expect(result.payload.automation).toBe(action.automation);
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[stepsOfTheFeyHandler] Refusing Steps of the Fey — stored _Steps_of_the_Fey_freeCastCount is not a finite number:',
                    playerName, stored,
                );
                // The zero gate never fails open on a corrupt counter: no combat
                // context consulted, no popup/modal beyond the refusal.
                expect(getCombatContext).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('guard: combat context', () => {
        it.each([
            ['empty creature list', { creatures: [] }],
            ['null', null],
            ['missing creatures', {}],
        ])('returns Misty Step popup when combat context is %s', async (_label, context) => {
            setupUses(1);
            setupCombatContext(context);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.triggerMistyStep).toBe(true);
            expect(result.payload.description).toBe('Steps of the Fey: Cast Misty Step without expending a spell slot (1 remaining).<br/><br/>No creatures in combat for Taunting Step.');
        });
    });

    describe('guard: eligible targets', () => {
        it('returns popup when no creatures other than the warlock are in combat', async () => {
            // Single eligibleTargets.length === 0 branch — covers both the solo-warlock
            // roster and the same-name-NPC roster shape in one pin.
            setupUses(1);
            setupCombatContext({
                creatures: [
                    { name: playerName, type: 'player', currentHp: 20, maxHp: 20 },
                    { name: playerName, type: 'npc', currentHp: 5, maxHp: 10 },
                ],
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.triggerMistyStep).toBe(true);
            expect(result.payload.description).toBe('Steps of the Fey: Cast Misty Step without expending a spell slot (1 remaining).<br/><br/>No other creatures in combat for Taunting Step.');
        });
    });

    describe('modal return for creature selection', () => {
        it('returns modal with full payload composition and warlock filtered from targets', async () => {
            setupUses(2);
            setupCombatContext({
                creatures: [
                    { name: playerName, type: 'player', currentHp: 20, maxHp: 20 },
                    { name: playerName, type: 'npc', currentHp: 5, maxHp: 10 },
                    { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 10 },
                    { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 20 },
                ],
            });
            const action = makeAction();
            const playerStats = makePlayerStats();

            const result = await handle(action, playerStats, campaignName, null);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('stepsOfTheFeyTaunt');
            expect(result.payload.mode).toBe('stepsOfTheFey');
            // exact-name filter: warlock player AND same-name NPC excluded
            expect(result.payload.targets.map(t => t.name)).toEqual(['Goblin', 'Orc']);
            expect(result.payload.saveDc).toBe(13); // 8 + 2 (CHA via the row's saveAbility) + 3 (prof), via buildSaveDc
            expect(result.payload.featureName).toBe('Steps of the Fey');
            expect(result.payload.newCount).toBe(2);
            expect(result.payload.freeCastCountKey).toBe('_Steps_of_the_Fey_freeCastCount');
            expect(result.payload.campaignName).toBe(campaignName);
            expect(result.payload.action).toBe(action);
            expect(result.payload.playerStats).toBe(playerStats);
        });

        it('uses action.name as featureName and derives freeCastCountKey from it', async () => {
            setupUses(1);
            setupCombatContext({ creatures: [{ name: 'Goblin', type: 'npc' }] });
            const action = makeAction({ name: 'Custom Feature' });

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result.payload.featureName).toBe('Custom Feature');
            expect(result.payload.freeCastCountKey).toBe('_Custom_Feature_freeCastCount');
        });
    });

    describe('save DC calculation', () => {
        // The handler delegates the row's DC contract to the REAL buildSaveDc; these
        // two degenerate-stats cases are the only real-resolver coverage of its
        // corrupt-PB refusal and ability-miss default legs. A3 (owner ruling
        // 2026-12-29, landed): a missing proficiency is refused LOUDLY (console.error)
        // and resolves to the #481 honest NULL — the retired DC-10 fabrication
        // (8 + 2 + `|| 0`) is STRUCK. The ability-miss row is the OTHER face:
        // proficiency is valid there, so a real (smaller) DC resolves with NO refusal.
        // Recommended future home: savePrompt.test.js (its buildSaveDc block mocks
        // the ability lookup, so it cannot pin these) — then drop them from here.
        it.each([
            ['missing proficiency', { proficiency: undefined }, null], // A3: honest null + loud refusal — never 8 + 2 + 0
            ['missing Charisma bonus', { abilities: [] }, 11], // 8 + 0 (no CHA) + 3 (prof)
        ])('defaults cleanly with %s', async (_label, statsOverrides, expectedDc) => {
            setupUses(1);
            setupCombatContext({ creatures: [{ name: 'Goblin', type: 'npc' }] });

            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction(), makePlayerStats(statsOverrides), campaignName, null);

                if (expectedDc === null) {
                    // A3 honest-absence face: saveDc is null AND the refusal is loud.
                    expect(result.payload.saveDc).toBeNull();
                    expect(errSpy).toHaveBeenCalledWith(
                        '[buildSaveDc] automation "free_cast" has a missing or corrupt proficiency — refusing to fabricate a proficiency bonus (derived from level, +2..+6):',
                        playerName,
                        undefined
                    );
                } else {
                    // Valid-PB face: a real DC resolves, silently (no refusal).
                    expect(result.payload.saveDc).toBe(expectedDc);
                    expect(errSpy).not.toHaveBeenCalled();
                }
            } finally {
                errSpy.mockRestore();
            }
        });

        // fixpass#615 mutant guard: the DC's ability comes from the row's saveAbility
        // contract — a baked CHA formula would ignore it and print 8 + 2 + 3 = 13.
        // (makeAction's top-level ...overrides clobbers the merged automation, so the
        // override carries the full DC contract — the existing override tests' shape.)
        it('follows the row contract when saveAbility differs from Charisma', async () => {
            setupUses(1);
            setupCombatContext({ creatures: [{ name: 'Goblin', type: 'npc' }] });

            const result = await handle(
                makeAction({ automation: { saveDc: 'ability', saveAbility: 'WIS' } }),
                makePlayerStats({ abilities: [{ name: 'Charisma', bonus: 2 }, { name: 'Wisdom', bonus: 4 }] }),
                campaignName,
                null
            );

            expect(result.payload.saveDc).toBe(15); // 8 + 4 (WIS via saveAbility) + 3 (prof)
        });
    });
});
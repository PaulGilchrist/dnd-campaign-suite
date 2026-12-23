// @maintained-by-ai 2026-12-21
// Pins telekineticThrustHandler.js's OWN implementation copy (manual thrust row):
// handle save-delegation, applyTelekineticThrust save flow, applyThrustEffect
// prone-add + storage.set + own log composition. #925/#1017 log-honesty canon:
// the no-options "ready" face commits nothing (no spend, no effect) and writes
// NO ability_use row — the row is stamped only on the committed face (spend
// committed upstream). Does NOT pin the CLA-355
// telekineticThrustUses uses gate (owned by psionicStrikeHandler.thrustRestGate
// .test.js — all handle tests run at implicit uses=1 with no spend assertions)
// nor the CLA-273 round latches (psionicStrikeHandler.test.js).
// FLAG (source duplication, for final report): applyTelekineticThrust/
// applyThrustEffect here are near-copies of psionicStrikeHandler.resolveThrustChain/
// knockThrustTargetProne — this suite deliberately pins THIS copy's wording
// ("knocked X Prone and pushed 10 feet away", not psionicStrike's "pushed X
// 10 feet away"). No test removals until the source is unified; after unification
// this suite and the gate lane's manual-row tests collapse onto one implementation.
import { handle, applyTelekineticThrust } from './telekineticThrustHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as conditionSaveService from '../../../combat/conditions/conditionSaveService.js';
import storage from '../../../../services/ui/storage.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(),
}));

vi.mock('../../../../services/ui/storage.js', () => ({
    default: {
        set: vi.fn(() => Promise.resolve()),
    },
}));

vi.mock('../../../combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

// Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34) — the 2024 GENERAL
// condition-immunity oracle (isConditionImmune2024) mocked wholesale: this lane
// owns the handler's CONSULTATION of the immunity gate, not the oracle's faces
// (charmImmunity.test.js owns those). importActual-spread keeps every other
// export real (the #990 / DURABLE-INFRA discipline); the false default keeps
// every pre-existing pin byte-identical (those pins thread no roster, so the
// real oracle would also resolve false — the mock makes the consultation
// explicit and deterministic).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
    ...(await importOriginal()),
    isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

const makeAction = (auto = {}) => ({
    name: 'Telekinetic Thrust',
    automation: { type: 'telekinetic_thrust', saveType: 'STR', options: [], ...auto },
});

const makeActionWithOptions = (auto = {}) => ({
    name: 'Telekinetic Thrust',
    automation: { type: 'telekinetic_thrust', saveType: 'STR', options: [{ name: 'Push', effect: 'prone_and_push', value: 10 }], ...auto },
});

const makePlayerStats = (overrides = {}) => ({
    name: 'TestHero',
    ...overrides,
});

function setupSaveMock(saveResult = { success: true, total: 15, roll: 12, saveBonus: 3 }) {
    savePrompt.createSaveListener.mockReturnValue({
        promptId: 'test-id',
        promise: Promise.resolve(saveResult),
    });
}

describe('telekineticThrustHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        damageUtils.getCombatContext.mockResolvedValue(null);
        savePrompt.buildSaveDc.mockReturnValue(13);
        runtimeState.getRuntimeValue.mockReturnValue(null);
    });

    describe('handle', () => {
        it('returns info popup when no options available', async () => {
            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('ready');
            expect(result.payload.description).toContain('Psionic Strike');
        });

        it.each([
            [true, 'Goblin'],
            [false, null],
        ])('writes NO ability_use row on the no-options "ready" face when target exists: %s (no commit — #925/#1017 canon)', async (hasTarget, targetName) => {
            if (hasTarget) {
                damageUtils.getCombatContext.mockResolvedValue({
                    attacker: { nextTargetAttacking: targetName },
                });
                damageUtils.getTargetFromAttacker.mockReturnValue({ name: targetName });
            }

            await handle(makeAction(), makePlayerStats(), 'test-campaign', 'map');

            // The "ready" face commits NOTHING — no uses gate, no spend, no
            // effect (the spend + effect live behind options.length > 0). No
            // commit → no "used" row; the ready popup is the face's surface.
            expect(logService.addEntry).not.toHaveBeenCalled();
        });

        it('stamps the ability_use row on the committed face (options + target — spend committed upstream)', async () => {
            setupSaveMock();
            damageUtils.getCombatContext.mockResolvedValue({
                attacker: { nextTargetAttacking: 'Goblin' },
            });
            damageUtils.getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });

            await handle(makeActionWithOptions(), makePlayerStats(), 'test-campaign', 'map');

            // Byte-identical to the pre-#1017 commit-face row: the old
            // description ternary's false branch was dead here (targetName is
            // guarded non-null above the spend), so the collapsed expression
            // emits the same bytes.
            expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'ability_use',
                characterName: 'TestHero',
                abilityName: 'Telekinetic Thrust',
                description: 'Telekinetic Thrust used against Goblin',
            });
        });

        it.each([
            ['STR', 'STR'],
            ['DEX', 'DEX'],
        ])('uses %s saveType when specified in automation', async (autoSaveType, expectedType) => {
            setupSaveMock();
            damageUtils.getCombatContext.mockResolvedValue({
                attacker: { nextTargetAttacking: 'Goblin' },
            });
            damageUtils.getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });

            await handle(makeActionWithOptions({ saveType: autoSaveType }), makePlayerStats(), 'test-campaign', 'map');

            expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveType: expectedType,
                saveDc: 13,
            });
        });

        it('handles addEntry rejection gracefully in handle()', async () => {
            logService.addEntry.mockRejectedValue(new Error('log error'));
            setupSaveMock();
            damageUtils.getCombatContext.mockResolvedValue({
                attacker: { nextTargetAttacking: 'Goblin' },
            });
            damageUtils.getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });

            // The committed face is the only row-writing face left in handle()
            // (the "ready" face writes no rows post-#1017) — the use row's
            // rejection must still degrade gracefully there.
            const result = await handle(makeActionWithOptions(), makePlayerStats(), 'test-campaign', 'map');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Success');
        });
    });

    describe('applyTelekineticThrust', () => {
        it('returns null when no options available', async () => {
            const result = await applyTelekineticThrust({
    action: makeAction(),
    playerStats: makePlayerStats(),
    campaignName: 'test-campaign',
    targetName: 'Goblin',
    saveDc: 13,
    saveType: 'STR',
});

            expect(result).toBeNull();
        });

        it('returns popup with no-target message when targetName is null', async () => {
            const result = await applyTelekineticThrust({
                    action: makeActionWithOptions(),
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: null,
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No target selected');
        });

        it('creates a save listener and waits for the result', async () => {
            setupSaveMock({ success: false, total: 10, roll: 8, saveBonus: 2 });

            await applyTelekineticThrust({
                    action: makeActionWithOptions(),
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveType: 'STR',
                saveDc: 13,
            });
        });

        it('returns a popup indicating success when save passes', async () => {
            setupSaveMock({ success: true, total: 15, roll: 12, saveBonus: 3 });

            const result = await applyTelekineticThrust({
                    action: makeActionWithOptions(),
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Success');
            expect(result.payload.description).toContain('No effect applied');
        });

        it('returns a popup indicating failure and applies effect when save fails', async () => {
            setupSaveMock({ success: false, total: 10, roll: 8, saveBonus: 2 });

            const result = await applyTelekineticThrust({
                    action: makeActionWithOptions(),
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Failure');
            expect(result.payload.description).toContain('Push');
        });

        it('applies prone condition and push when save fails and target is not already prone', async () => {
            setupSaveMock({ success: false, total: 10, roll: 8, saveBonus: 2 });

            const combatContext = {
                creatures: [
                    { name: 'Goblin', conditions: [] },
                ],
            };
            damageUtils.getCombatContext.mockResolvedValue(combatContext);

            const result = await applyTelekineticThrust({
                    action: makeActionWithOptions(),
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Failure');
            expect(conditionSaveService.addCondition).toHaveBeenCalledWith(
                expect.objectContaining({
                    combatSummary: combatContext,
                    creatureName: 'Goblin',
                    conditionDef: { key: 'prone', label: 'Prone' },
                    dc: 13,
                    ability: 'STR',
                    getRuntimeValue: expect.any(Function),
                    setRuntimeValue: expect.any(Function),
                    campaignName: 'test-campaign',
                    playerStats: expect.any(Object),
                })
            );
            expect(storage.set).toHaveBeenCalledWith('combatSummary', combatContext, 'test-campaign');
            // Full-string own-copy pin: psionicStrike's near-copy logs "pushed X 10 feet
            // away" (no "knocked ... Prone and"), so this cannot silently pass on that copy.
            expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                description: 'TestHero knocked Goblin Prone and pushed 10 feet away.',
            }));
        });

        it('skips prone condition when target is already prone', async () => {
            setupSaveMock({ success: false, total: 10, roll: 8, saveBonus: 2 });

            const combatContext = {
                creatures: [
                    { name: 'Goblin', conditions: [{ key: 'prone' }] },
                ],
            };
            damageUtils.getCombatContext.mockResolvedValue(combatContext);

            const result = await applyTelekineticThrust({
                    action: makeActionWithOptions(),
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Failure');
            expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
        });

        it('uses option name in result message for unknown effect types', async () => {
            setupSaveMock({ success: false, total: 10, roll: 8, saveBonus: 2 });

            const combatContext = {
                creatures: [
                    { name: 'Goblin', conditions: [] },
                ],
            };
            damageUtils.getCombatContext.mockResolvedValue(combatContext);

            const actionWithUnknownEffect = {
                name: 'Telekinetic Thrust',
                automation: {
                    type: 'telekinetic_thrust',
                    saveType: 'STR',
                    options: [{ name: 'Unique Effect', effect: 'custom_effect', value: 15 }],
                },
            };

            const result = await applyTelekineticThrust({
                    action: actionWithUnknownEffect,
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Failure');
            expect(result.payload.description).toContain('Unique Effect');
        });

        it('handles missing target creature gracefully on failure', async () => {
            setupSaveMock({ success: false, total: 10, roll: 8, saveBonus: 2 });

            const combatContext = {
                creatures: [],
            };
            damageUtils.getCombatContext.mockResolvedValue(combatContext);

            const result = await applyTelekineticThrust({
                    action: makeActionWithOptions(),
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Failure');
            expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
        });

        it('handles addEntry rejection gracefully', async () => {
            setupSaveMock({ success: true, total: 15, roll: 12, saveBonus: 3 });
            logService.addEntry.mockRejectedValueOnce(new Error('log error')).mockResolvedValue(undefined);

            const result = await applyTelekineticThrust({
                    action: makeActionWithOptions(),
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Success');
        });

        it('refuses to fabricate a push distance when the option authors none — Prone still applies, log drops the push claim, LOUD (B5-13 / fixpass#1224 face (b))', async () => {
            setupSaveMock({ success: false, total: 10, roll: 8, saveBonus: 2 });

            const combatContext = {
                creatures: [
                    { name: 'Goblin', conditions: [] },
                ],
            };
            damageUtils.getCombatContext.mockResolvedValue(combatContext);

            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            // A corrupt row: a thrust option that authors NO value. The sole
            // live producer (2024 Telekinetic Adept L7, classes.json:5634-5639)
            // authors value: 10 — that 10 ft is the feature's book distance and
            // rides in the DATA, never a code fallback. The old `|| 10` tail
            // fabricated "pushed 10 feet away" for a valueless option.
            const actionWithoutValue = {
                name: 'Telekinetic Thrust',
                automation: {
                    type: 'telekinetic_thrust',
                    saveType: 'STR',
                    options: [{ name: 'Push', effect: 'prone_and_push' }],
                },
            };

            await applyTelekineticThrust({
                    action: actionWithoutValue,
                    playerStats: makePlayerStats(),
                    campaignName: 'test-campaign',
                    targetName: 'Goblin',
                    saveDc: 13,
                    saveType: 'STR',
                });

            // Loud: the corrupt option is named; no distance fabricated.
            expect(consoleError).toHaveBeenCalledWith(
                '[telekineticThrustHandler] option "Push" on "Telekinetic Thrust" authors no valid push distance — refusing to fabricate one:',
                undefined,
            );
            // Honest log: the Prone claim stands; the fabricated "pushed 10
            // feet away" tail is GONE (zero fabricated distances in any write).
            expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                description: 'TestHero knocked Goblin Prone.',
            }));
            // The mechanical effect is distance-independent: the Prone
            // condition still applies.
            expect(conditionSaveService.addCondition).toHaveBeenCalled();
            consoleError.mockRestore();
        });

        it('rejects when save listener promise rejects', async () => {
            savePrompt.createSaveListener.mockReturnValue({
                promptId: 'test-id',
                promise: Promise.reject(new Error('save failed')),
            });

            await expect(
                applyTelekineticThrust({
                        action: makeActionWithOptions(),
                        playerStats: makePlayerStats(),
                        campaignName: 'test-campaign',
                        targetName: 'Goblin',
                        saveDc: 13,
                        saveType: 'STR',
                    })
            ).rejects.toThrow('save failed');
        });
    });

    // Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34) — the 2024 GENERAL
    // condition-immunity rule (2024 PHB p.28) extended to this player-facing
    // class-feature lane: a 2024 creature immune to Prone automatically succeeds
    // on Telekinetic Thrust (all-or-nothing per #34(iv) — the whole effect is
    // suppressed). The gate reuses the #1037 shape (isConditionImmune2024 oracle
    // + the auto-success face: immune save_result row, zero condition writes, no
    // prompt). The roster rides the threaded `characters`.
    describe('condition-immunity gate — ruling #34(i) (2024 PHB p.28)', () => {
        beforeEach(() => {
            isConditionImmune2024.mockResolvedValue(false);
        });

        it('a 2024 Prone-immune target AUTOMATICALLY SUCCEEDS — no save prompt, immune save_result success row, ZERO condition writes', async () => {
            isConditionImmune2024.mockResolvedValue(true);
            damageUtils.getCombatContext.mockResolvedValue({
                attacker: { nextTargetAttacking: 'Goblin' },
            });
            damageUtils.getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
            const roster = [{ name: 'Goblin', rules: '2024', immunities: ['prone'] }];

            const result = await handle(makeActionWithOptions(), makePlayerStats(), 'test-campaign', 'map', roster);

            // The oracle is consulted for the Prone condition with the threaded roster.
            expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, roster, 'prone');
            // No save prompt armed — the whole effect is suppressed (all-or-nothing, #34(iv)).
            expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
            // Zero condition writes.
            expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
            // The immune save_result success row names the matched condition.
            expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'save_result',
                targetName: 'Goblin',
                success: true,
                description: 'Goblin automatically succeeds on the save against Telekinetic Thrust (immune to the Prone condition).',
            }));
            // The honest popup.
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('immune to the Prone condition');
        });

        it('FALSIFIER: a NON-immune target takes the normal save (oracle false → prompt armed, condition applied on fail)', async () => {
            damageUtils.getCombatContext.mockResolvedValue({
                attacker: { nextTargetAttacking: 'Goblin' },
                creatures: [{ name: 'Goblin', conditions: [] }],
            });
            damageUtils.getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
            setupSaveMock({ success: false, total: 8, roll: 5, saveBonus: 3 });

            await handle(makeActionWithOptions(), makePlayerStats(), 'test-campaign', 'map', []);

            expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'prone');
            expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveType: 'STR',
                saveDc: 13,
            });
            // The failed save applies the prone condition (the normal path — the gate did NOT fire).
            expect(conditionSaveService.addCondition).toHaveBeenCalled();
        });
    });
});

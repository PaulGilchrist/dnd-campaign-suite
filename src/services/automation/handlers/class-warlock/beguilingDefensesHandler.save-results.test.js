// @maintained-by-ai 2026-10-15
// Save-result sub-lane of the beguilingDefenses pair: covers the save-result
// listener registered by handle() — promptId guard, lastAttack stamping, the
// psychic retaliation contract, log composition, and listener teardown.
// Activation flow (uses gate, heal, save-prompt creation, popup, activation
// ability_use/hp_change logs) is owned by beguilingDefensesHandler.test.js.
// Deterministic: all seams mocked, vi.waitFor only — no game timers.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handle } from './beguilingDefensesHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn().mockResolvedValue({
        attackEvent: null,
        attackerName: null,
        targetName: null,
        primaryDamage: 0,
        secondaryDamage: 0,
        totalDamage: 0,
        damageTypes: [],
    }),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

// B2-9(b) 5e charm-reflection seams (the condition + clock application mirrors
// the compulsionService charm lane — compulsionEffect.test.js mocks them the
// same way). clauseDurationClock stays REAL (pure parser — the owner-duration-
// law conversion '1 minute' → {rounds:10, until:'combat'} is pinned through it).
vi.mock('../../../combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { findLastAttack } = await import('../../common/damageRollback.js');
const { addEntry } = await import('../../../ui/logService.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { buildSaveDc, createSaveListener } = await import('../../common/savePrompt.js');
const { applyHealingToTarget } = await import('../../../rules/combat/applyHealing.js');
const { applyDamageToTarget } = await import('../../../rules/combat/applyDamage.js');
const { addCondition } = await import('../../../combat/conditions/conditionSaveService.js');
const { addExpiration } = await import('../../../rules/effects/expirations.js');

const campaignName = 'test-campaign';
const playerName = 'WarlockGirl';

beforeEach(() => {
    vi.clearAllMocks();
});

afterEach(() => {
    vi.restoreAllMocks();
});

// B2-9(b) (owner ruling 2026-12-20): the handler is ruleset-gated — this
// file's pre-existing fixtures pin the 2024 listener lane (psychic
// retaliation), so the factory defaults to rules:'2024'. The 5e
// charm-reflection listener lane is pinned in the B2-9 describe below.
function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        abilities: [{ name: 'CHA', bonus: 4 }],
        proficiency: 3,
        rules: '2024',
        ...overrides,
    };
}

// The rules-ABSENT fixture — no `rules` key at all → the handler's canonical
// '5e' default leg (rulesFactory.js:27 idiom). The 5e charm-reflection
// listener tests below use this for the ABSENT-default pin.
function make5ePlayerStats(overrides = {}) {
    return {
        name: playerName,
        abilities: [{ name: 'CHA', bonus: 4 }],
        proficiency: 3,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Beguiling Defenses',
        automation: {
            type: 'beguiling_defenses',
            saveDc: 15,
            // Disk shape (S260 — 2026-12-23): the 2024 disk row DECLARES
            // uses 1 (the capped face this file's fixtures model). The 2014
            // disk row declares NO uses key (book-verified unlimited — pinned
            // in beguilingDefensesHandler.test.js). The retired
            // `auto.uses || 1` handler tail is gone, so fixtures carry the
            // declared face like production rows.
            uses: 1,
            // Disk shape (fixpass#1160 S94a no-legacy migration): BOTH disk
            // rows AUTHOR saveType 'WIS' — the retired `auto.saveType || 'WIS'`
            // lane tails are gone (validate-first handle()-entry guard), so
            // fixtures carry the declared face like production rows.
            saveType: 'WIS',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makeAttackResult(overrides = {}) {
    return {
        attackEvent: overrides.attackEvent ?? null,
        attackerName: overrides.attackerName ?? null,
        targetName: overrides.targetName ?? null,
        primaryDamage: overrides.primaryDamage ?? 0,
        secondaryDamage: overrides.secondaryDamage ?? 0,
        totalDamage: overrides.totalDamage ?? 0,
        damageTypes: overrides.damageTypes ?? [],
    };
}

function makeHitAttack(attacker, target) {
    return makeAttackResult({
        attackEvent: { timestamp: Date.now(), targetName: target, damageTypes: ['Piercing'] },
        attackerName: attacker,
        targetName: target,
        primaryDamage: 20,
        secondaryDamage: 0,
        totalDamage: 20,
        damageTypes: ['Piercing'],
    });
}

function setupHappyPath(attackResult) {
    findLastAttack.mockResolvedValue(attackResult || makeHitAttack('Goblin', playerName));
    getRuntimeValue.mockReturnValue(0);
    getCombatContext.mockResolvedValue({ creatures: [] });
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });
    applyHealingToTarget.mockReturnValue({ actualHeal: 10, oldHp: 15, newHp: 25 });
    applyDamageToTarget.mockReturnValue(null);
}

// Happy path with an existing lastAttack record so the save handler stamps it.
function setupStampingPath() {
    findLastAttack.mockResolvedValue(makeHitAttack('Goblin', playerName));
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'beguilingDefensesUses') return 0;
        if (key === 'lastAttack') return { attackId: 'old-attack' };
        return null;
    });
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });
    applyHealingToTarget.mockReturnValue({ actualHeal: 10, oldHp: 15, newHp: 25 });
    applyDamageToTarget.mockReturnValue(null);
}

function getSaveResultHandler(addEventListenerSpy) {
    const saveResultCall = addEventListenerSpy.mock.calls.find(
        call => call[0] === 'save-result'
    );
    return saveResultCall[1];
}

describe('beguilingDefensesHandler - save-result listener', () => {
    it('applies psychic damage on save failure and falls back to empty characters when null', async () => {
        setupHappyPath(makeHitAttack('Goblin', playerName));
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }], lastAttack: {} });

        const spy = vi.spyOn(window, 'addEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        const handler = getSaveResultHandler(spy);
        handler({
            detail: {
                promptId: 'test-prompt-id',
                success: false,
                total: 12,
                roll: 8,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(applyDamageToTarget).toHaveBeenCalled();
        }, { timeout: 100 });

        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 10, ['Psychic'], { campaignName, characters: ['Goblin'], ignoreResistance: false, attackerName: playerName });
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'roll',
            rollType: 'damage',
            name: 'Beguiling Defenses Psychic Retaliation',
            targetName: 'Goblin',
            damageType: 'Psychic',
            saveResult: 'failure',
            saveRoll: 8,
            saveBonus: 4,
        }));

        // Scenario 2: characters passed as null → empty-array fallback on the damage call
        vi.clearAllMocks();
        setupHappyPath(makeHitAttack('Goblin', playerName));
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }], lastAttack: {} });

        await handle(makeAction(), makePlayerStats(), campaignName, null, null);

        getSaveResultHandler(spy)({
            detail: {
                promptId: 'test-prompt-id',
                success: false,
                total: 12,
                roll: 8,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 10, ['Psychic'], { campaignName, characters: [], ignoreResistance: false, attackerName: playerName });
        }, { timeout: 100 });
    });

    // fixpass#1160 S94b (Class D — log-row honesty): the failure retaliation
    // 'roll' row stamps the ROW-SOURCED saveType (the closure's row face),
    // matching the description's interpolation — the hardcoded 'WIS' diverged
    // from the row's authored type on non-WIS rows. Healthy WIS rows (both
    // disk rows author WIS): the stamp is byte-identical to the retired
    // hardcode. Mutant: restore the hardcoded 'WIS' → the CHA face stamps
    // 'WIS' → the interpolation assertions redden.
    it('failure retaliation row stamps the row-sourced saveType (healthy WIS face + non-WIS interpolation)', async () => {
        // Healthy face: the stamp rides the row's authored WIS (byte-identical
        // to the retired hardcode).
        setupHappyPath(makeHitAttack('Goblin', playerName));
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }], lastAttack: {} });

        const spy = vi.spyOn(window, 'addEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        getSaveResultHandler(spy)({
            detail: { promptId: 'test-prompt-id', success: false, total: 12, roll: 8, bonus: 4 },
        });

        await vi.waitFor(() => {
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'roll',
                rollType: 'damage',
                name: 'Beguiling Defenses Psychic Retaliation',
                saveResult: 'failure',
                saveType: 'WIS',
            }));
        }, { timeout: 100 });

        // Non-WIS face: the row authors CHA — the stamp + description ride it
        // (never the hardcoded 'WIS').
        vi.clearAllMocks();
        setupHappyPath(makeHitAttack('Goblin', playerName));
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }], lastAttack: {} });

        await handle(makeAction({ automation: { uses: 1, saveType: 'CHA' } }), makePlayerStats(), campaignName, null, ['Goblin']);

        getSaveResultHandler(spy)({
            detail: { promptId: 'test-prompt-id', success: false, total: 12, roll: 8, bonus: 4 },
        });

        await vi.waitFor(() => {
            const rollCall = addEntry.mock.calls.find(
                call => call[1].type === 'roll' && call[1].rollType === 'damage'
            );
            expect(rollCall[1].saveType).toBe('CHA');
            expect(rollCall[1].description).toContain('failed CHA save');
        }, { timeout: 100 });
    });

    it('ignores save-result event with wrong promptId', async () => {
        setupHappyPath(makeHitAttack('Goblin', playerName));
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }], lastAttack: {} });

        const spy = vi.spyOn(window, 'addEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        const handler = getSaveResultHandler(spy);
        handler({
            detail: {
                promptId: 'wrong-prompt-id',
                success: false,
                total: 12,
                roll: 8,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'lastAttack', expect.any(Object));
        }, { timeout: 100 });
    });

    it('stores save result in lastAttack on save failure', async () => {
        setupStampingPath();

        const spy = vi.spyOn(window, 'addEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        const handler = getSaveResultHandler(spy);
        handler({
            detail: {
                promptId: 'test-prompt-id',
                success: false,
                total: 12,
                roll: 8,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'lastAttack',
                expect.objectContaining({
                    attackId: 'old-attack',
                    saveResult: 'failure',
                    saveDc: 15,
                    saveType: 'WIS',
                    saveRoll: 8,
                    saveBonus: 4,
                    saveTotal: 12,
                }),
                campaignName
            );
        }, { timeout: 100 });
    });

    it('stores save result in lastAttack on save success', async () => {
        setupStampingPath();

        const spy = vi.spyOn(window, 'addEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        const handler = getSaveResultHandler(spy);
        handler({
            detail: {
                promptId: 'test-prompt-id',
                success: true,
                total: 18,
                roll: 14,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'lastAttack',
                expect.objectContaining({
                    attackId: 'old-attack',
                    saveResult: 'success',
                    saveDc: 15,
                    saveType: 'WIS',
                    saveRoll: 14,
                    saveBonus: 4,
                    saveTotal: 18,
                }),
                campaignName
            );
        }, { timeout: 100 });
    });

    it('does not apply psychic damage when halfDamage is 0 on save failure', async () => {
        findLastAttack.mockResolvedValue(makeAttackResult({
            attackEvent: { timestamp: Date.now(), targetName: playerName, damageTypes: ['Piercing'] },
            attackerName: 'Goblin',
            targetName: playerName,
            totalDamage: 1,
            damageTypes: ['Piercing'],
        }));
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'beguilingDefensesUses') return 0;
            return null;
        });
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
        buildSaveDc.mockReturnValue(15);
        createSaveListener.mockReturnValue({ promptId: 'test-prompt-id' });
        applyHealingToTarget.mockReturnValue({ actualHeal: 0, oldHp: 15, newHp: 15 });
        applyDamageToTarget.mockReturnValue(null);

        const spy = vi.spyOn(window, 'addEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        const handler = getSaveResultHandler(spy);
        handler({
            detail: {
                promptId: 'test-prompt-id',
                success: false,
                total: 10,
                roll: 6,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(applyDamageToTarget).not.toHaveBeenCalled();
        }, { timeout: 100 });
    });

    it('logs save success on save success', async () => {
        setupHappyPath(makeHitAttack('Goblin', playerName));
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }], lastAttack: {} });

        const spy = vi.spyOn(window, 'addEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        const handler = getSaveResultHandler(spy);
        handler({
            detail: {
                promptId: 'test-prompt-id',
                success: true,
                total: 18,
                roll: 14,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'save_result',
                targetName: 'Goblin',
                saveDc: 15,
                saveType: 'WIS',
                success: true,
                saveRoll: 14,
                saveBonus: 4,
            }));
        }, { timeout: 100 });
    });

    it('logs error but still applies psychic damage when retaliation logging rejects', async () => {
        setupHappyPath(makeHitAttack('Goblin', playerName));
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }], lastAttack: {} });
        const errorSpy = vi.spyOn(console, 'error');

        const spy = vi.spyOn(window, 'addEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        // Reject the save-result listener's retaliation log only — the
        // activation addEntry calls have already resolved by this point.
        addEntry.mockRejectedValueOnce(new Error('log error'));

        const handler = getSaveResultHandler(spy);
        handler({
            detail: {
                promptId: 'test-prompt-id',
                success: false,
                total: 12,
                roll: 8,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(applyDamageToTarget).toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(
                '[beguilingDefenses] Error:',
                expect.any(Error),
            );
        }, { timeout: 100 });
        errorSpy.mockRestore();
    });

    it('removes event listener after handling save result', async () => {
        setupHappyPath(makeHitAttack('Goblin', playerName));
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }], lastAttack: {} });

        const addSpy = vi.spyOn(window, 'addEventListener');
        const removeSpy = vi.spyOn(window, 'removeEventListener');
        await handle(makeAction(), makePlayerStats(), campaignName, null, ['Goblin']);

        const handler = getSaveResultHandler(addSpy);
        handler({
            detail: {
                promptId: 'test-prompt-id',
                success: false,
                total: 12,
                roll: 8,
                bonus: 4,
            },
        });

        await vi.waitFor(() => {
            expect(removeSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
        }, { timeout: 100 });
    });

    // B2-9(b) (owner ruling 2026-12-20) — the 2014 charm-reflection resolution
    // lane for 5e characters: on a FAILED reflection save the charmer is
    // Charmed by the warlock — addCondition + the canonical 1-minute clock
    // (finite 10 rounds, 'combat' sweep marker per the owner duration law,
    // converted by the REAL clauseDurationClock parser); the "or until the
    // creature takes any damage" early-ender rides as an advisory note in the
    // condition row (the app's damage-end-clause pattern — dominate /
    // hypnoticPattern lanes), GM-adjudicated. On success: a save_result row,
    // no charm. Each test mints a UNIQUE promptId — stale listeners from
    // earlier tests can never cross-react.
    describe('B2-9(b) 5e charm reflection — save-result listener', () => {
        function makeCharmAttempt() {
            return makeAttackResult({
                attackEvent: { timestamp: Date.now(), targetName: playerName, rollType: 'save', saveResult: 'failure', saveConditions: ['charmed'] },
                attackerName: 'Dryad',
                targetName: playerName,
            });
        }

        function setup5eListener(promptId) {
            findLastAttack.mockResolvedValue(makeCharmAttempt());
            getRuntimeValue.mockImplementation((_name, key) => {
                if (key === 'beguilingDefensesUses') return 0;
                if (key === 'lastAttack') return { attackId: 'charm-attempt' };
                return null;
            });
            getCombatContext.mockResolvedValue({ creatures: [{ name: 'Dryad' }, { name: playerName }] });
            buildSaveDc.mockReturnValue(16);
            createSaveListener.mockReturnValue({ promptId });
        }

        it('failed save → charmer Charmed: addCondition + 10-round combat clock + condition row (no psychic retaliation)', async () => {
            const promptId = '5e-reflect-fail';
            setup5eListener(promptId);

            const spy = vi.spyOn(window, 'addEventListener');
            // rules ABSENT → the canonical 5e default (rulesFactory.js:27).
            await handle(makeAction(), make5ePlayerStats(), campaignName, null, []);

            const handler = getSaveResultHandler(spy);
            handler({ detail: { promptId, success: false, total: 10, roll: 6, bonus: 4 } });

            await vi.waitFor(() => {
                expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
                    creatureName: 'Dryad',
                    conditionDef: { key: 'charmed', label: 'Charmed' },
                    dc: 16,
                    ability: 'WIS',
                    campaignName,
                }));
            }, { timeout: 100 });

            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                attackerName: playerName,
                targetName: 'Dryad',
                effects: [{ type: 'charmed', condition: 'charmed' }],
                campaignName,
                rounds: 10,
                until: 'combat',
            }));
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'condition',
                action: 'applied',
                characterName: 'Dryad',
                condition: 'Charmed',
                reason: 'Beguiling Defenses',
            }));
            // The 2014 reflection is NOT the 2024 psychic retaliation.
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
        });

        it('failed save → stamps the reflection save onto lastAttack', async () => {
            const promptId = '5e-reflect-stamp';
            setup5eListener(promptId);

            const spy = vi.spyOn(window, 'addEventListener');
            await handle(makeAction(), make5ePlayerStats(), campaignName, null, []);

            const handler = getSaveResultHandler(spy);
            handler({ detail: { promptId, success: false, total: 10, roll: 6, bonus: 4 } });

            await vi.waitFor(() => {
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'campaign',
                    'lastAttack',
                    expect.objectContaining({
                        attackId: 'charm-attempt',
                        saveResult: 'failure',
                        saveDc: 16,
                        saveType: 'WIS',
                        saveRoll: 6,
                        saveBonus: 4,
                        saveTotal: 10,
                    }),
                    campaignName
                );
            }, { timeout: 100 });
        });

        it('successful save → save_result row, NO charm applied', async () => {
            const promptId = '5e-reflect-success';
            setup5eListener(promptId);

            const spy = vi.spyOn(window, 'addEventListener');
            await handle(makeAction(), make5ePlayerStats(), campaignName, null, []);

            const handler = getSaveResultHandler(spy);
            handler({ detail: { promptId, success: true, total: 18, roll: 14, bonus: 4 } });

            await vi.waitFor(() => {
                expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    type: 'save_result',
                    targetName: 'Dryad',
                    saveDc: 16,
                    saveType: 'WIS',
                    success: true,
                }));
            }, { timeout: 100 });

            expect(addCondition).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
        });

        it('ignores wrong promptId and removes the listener after handling', async () => {
            const promptId = '5e-reflect-guard';
            setup5eListener(promptId);

            const addSpy = vi.spyOn(window, 'addEventListener');
            const removeSpy = vi.spyOn(window, 'removeEventListener');
            await handle(makeAction(), make5ePlayerStats(), campaignName, null, []);

            const handler = getSaveResultHandler(addSpy);
            handler({ detail: { promptId: 'wrong-prompt-id', success: false, total: 10, roll: 6, bonus: 4 } });
            expect(addCondition).not.toHaveBeenCalled();

            handler({ detail: { promptId, success: false, total: 10, roll: 6, bonus: 4 } });
            await vi.waitFor(() => {
                expect(removeSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
            }, { timeout: 100 });
        });
    });
});

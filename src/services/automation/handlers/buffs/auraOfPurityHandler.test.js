// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:48:23
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

// registerTargetEffect update/append semantics are covered directly in
// targetEffectDefinitions.test.js — here we only pin the handler's call shape.
vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => {
    const mockStorage = {
        set: vi.fn(),
    };
    return { default: mockStorage };
});

import {
    handle,
    applyAuraOfPurity,
    getAuraOfPuritySaveAdvantageConditions,
    isAuraOfPurityActive,
} from './auraOfPurityHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import storage from '../../../ui/storage.js';

const campaignName = 'TestCampaign';
const casterName = 'Cleric';

function makePlayerStats(overrides = {}) {
    return {
        name: casterName,
        concentrationBonus: 2,
        ...overrides,
    };
}

function makeCombatSummary(creatureNames = []) {
    return {
        creatures: creatureNames.map((name) => ({ name })),
    };
}

// Key-aware getRuntimeValue mock: the S241 union reader consults
// 'auraOfPuritySaveAdvantageConditions' through the lane's own getter, so a
// blanket mockReturnValue of buff rows would feed it non-condition entries.
function mockRuntimeState({ activeBuffs = [], conditions = [] } = {}) {
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'activeBuffs') return activeBuffs;
        if (key === 'auraOfPuritySaveAdvantageConditions') return conditions;
        return [];
    });
}

describe('auraOfPurityHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        it('returns popup with all creature targets and automation config', async () => {
            combatData.getCombatSummary.mockReturnValue(
                makeCombatSummary(['Cleric', 'Ally1', 'Ally2', 'Enemy1'])
            );

            const automation = {
                type: 'aura_of_purity',
                resistanceTypes: ['Poison'],
                saveAdvantageConditions: ['blinded', 'charmed'],
            };
            const result = await handle(
                { name: 'Aura of Purity', automation },
                makePlayerStats(),
                campaignName,
                null
            );

            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    name: 'Aura of Purity',
                    creatureTargets: ['Cleric', 'Ally1', 'Ally2', 'Enemy1'],
                    maxTargets: 5,
                    automation,
                }),
            });
        });

        it('returns error popup when no combat context', async () => {
            combatData.getCombatSummary.mockReturnValue(null);

            const result = await handle(
                { name: 'Aura of Purity', automation: { type: 'aura_of_purity' } },
                makePlayerStats(),
                campaignName,
                null
            );

            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    description: expect.stringContaining('No combat context found'),
                }),
            });
        });
    });

    describe('applyAuraOfPurity', () => {
        it('returns null for invalid targetNames (empty, null, non-array)', async () => {
            const action = { name: 'Aura of Purity', automation: { type: 'aura_of_purity' } };

            for (const targetNames of [[], null, 'Ally1']) {
                expect(await applyAuraOfPurity(action, makePlayerStats(), campaignName, null, targetNames)).toBeNull();
            }
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        });

        // S69 [3] copy-honesty, strongest form: the popup interpolates the
        // VALIDATED row faces verbatim — a variant row (extra resistance type,
        // fewer conditions than the book list) must claim exactly what the row
        // grants. The exact-string pin kills BOTH the retired hardcode
        // (book-true "Poison" + 7-condition list — fails on 'Psychic') and any
        // sentence-format regression. Buff-write append semantics ride along:
        // the aura row is pushed ONTO the target's existing buffs, never
        // replacing them.
        it('appends the aura buff row onto existing buffs and returns the exact data-following popup copy', async () => {
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Ally1']));
            mockRuntimeState({ activeBuffs: [
                { name: 'Shield', effect: 'shield' },
                { name: 'Mage Armor', effect: 'mage_armor' },
            ] });

            const action = {
                name: 'Aura of Purity',
                spell: {},
                automation: {
                    type: 'aura_of_purity',
                    resistanceTypes: ['Poison', 'Psychic'],
                    saveAdvantageConditions: ['blinded', 'charmed'],
                },
            };

            const result = await applyAuraOfPurity(
                action,
                makePlayerStats(),
                campaignName,
                null,
                ['Ally1']
            );

            expect(result.type).toBe('popup');
            expect(result.payload.automationType).toBe('aura_of_purity');
            expect(result.payload.description).toBe(
                '1 target(s) gained resistance to Poison and Psychic damage and Advantage on saving throws against blinded, charmed conditions from Aura of Purity.'
            );
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Ally1',
                'activeBuffs',
                expect.arrayContaining([
                    expect.objectContaining({ name: 'Shield', effect: 'shield' }),
                    expect.objectContaining({ name: 'Mage Armor', effect: 'mage_armor' }),
                    expect.objectContaining({
                        name: 'Aura of Purity',
                        effect: 'aura_of_purity',
                        sourceCharacter: casterName,
                        resistanceTypes: ['Poison', 'Psychic'],
                    }),
                ]),
                campaignName
            );
        });

        it('fans out per target: registers the aura_of_purity targetEffect AND stores the validated save-advantage conditions for each target', async () => {
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Ally1', 'Ally2']));
            mockRuntimeState();

            const conditions = ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'poisoned', 'stunned'];
            await applyAuraOfPurity(
                { name: 'Aura of Purity', spell: {}, automation: { type: 'aura_of_purity', resistanceTypes: ['Poison'], saveAdvantageConditions: conditions } },
                makePlayerStats(),
                campaignName,
                null,
                ['Ally1', 'Ally2']
            );

            expect(registerTargetEffect).toHaveBeenCalledTimes(2);
            expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally1', 'aura_of_purity', casterName);
            expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally2', 'aura_of_purity', casterName);
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally1', 'auraOfPuritySaveAdvantageConditions', conditions, campaignName);
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Ally2', 'auraOfPuritySaveAdvantageConditions', conditions, campaignName);
        });

        // S241 (book: BOTH auras apply — the multi-caster face): the second
        // caster's write ADDS to the first's — the flat key holds the UNION,
        // never a clobber of the first caster's contribution. This test also
        // pins the no-duplicate-buff-row gate: the second caster adds NO second
        // buff row (the existingAura name gate), so the merged key is the ONLY
        // accumulation channel. The removal lane's surviving-rows standard
        // (#1193 liveness gate) composes as-is: no purity buff row left → aura
        // dead → key cleared as a dead record; a surviving row → the union
        // stands (pinned in cleanupConcentrationEffects.test.js S172/#1193).
        it('S241: a second caster merging onto an existing key writes the UNION (variant rows — deduped, existing-first), never clobbers or duplicates the first caster', async () => {
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Ally1']));
            // Caster A already purified Ally1: the key carries A's conditions
            // and A's buff row is there. B's variant row shares 'charmed'
            // with A's.
            const A_CONDITIONS = ['blinded', 'charmed'];
            const B_CONDITIONS = ['charmed', 'deafened'];
            mockRuntimeState({
                activeBuffs: [{ name: 'Aura of Purity', effect: 'aura_of_purity', sourceCharacter: 'ClericA' }],
                conditions: A_CONDITIONS,
            });

            await applyAuraOfPurity(
                { name: 'Aura of Purity', spell: {}, automation: { type: 'aura_of_purity', resistanceTypes: ['Poison'], saveAdvantageConditions: B_CONDITIONS } },
                makePlayerStats(),
                campaignName,
                null,
                ['Ally1']
            );

            // Exact merged-key assertion: the union — existing-first, deduped.
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Ally1',
                'auraOfPuritySaveAdvantageConditions',
                ['blinded', 'charmed', 'deafened'],
                campaignName
            );
            // The second caster adds NO second buff row (the existingAura
            // gate) — no activeBuffs write at all when the aura is already on.
            const buffsCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(call => call[1] === 'activeBuffs');
            expect(buffsCalls).toHaveLength(0);
        });

        // Class A #1131 (S46 — the #1089/#1125 validate-first twins on the
        // Aura of Purity automation faces): the retired `|| ['Poison']` /
        // `|| []` tails FABRICATED the resistance grant + silently half-applied
        // the spell (the condition save-advantage leg vanished with zero signal).
        // The disk 2024 row authors BOTH faces, so corrupt rows now REFUSE —
        // console-only per the post-spend confirm-lane law (refusalLog.js:7-8:
        // applyAuraOfPurity runs after prepareSpellCast consumed the slot, so a
        // "Nothing spent." W13=A row would be a false claim). Zero writes across
        // every lane the apply touches.
        it('Class A #1131: refuses with zero writes when the automation omits resistanceTypes or saveAdvantageConditions (the fabricated defaults are DELETED)', async () => {
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Ally1', 'Ally2']));
            mockRuntimeState();
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            // automation present but faces missing
            const result1 = await applyAuraOfPurity(
                { name: 'Aura of Purity', spell: {}, automation: { type: 'aura_of_purity' } },
                makePlayerStats(),
                campaignName,
                null,
                ['Ally1']
            );
            // automation entirely missing
            const result2 = await applyAuraOfPurity(
                { name: 'Aura of Purity', spell: {} },
                makePlayerStats(),
                campaignName,
                null,
                ['Ally2']
            );
            // faces authored as EMPTY arrays — the disk authors both faces
            // non-empty; [] folds as "no effect" at the consumers (a silent
            // no-op leg), so it is equally corrupt
            const result3 = await applyAuraOfPurity(
                { name: 'Aura of Purity', spell: {}, automation: { type: 'aura_of_purity', resistanceTypes: [], saveAdvantageConditions: [] } },
                makePlayerStats(),
                campaignName,
                null,
                ['Ally1']
            );

            expect(result1).toBeNull();
            expect(result2).toBeNull();
            expect(result3).toBeNull();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledTimes(3);
            consoleSpy.mockRestore();
        });

        it('registers the SP-008-family 10-minute clock per target (rounds 100, combat backstop, NO caster anchor)', async () => {
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Ally1']));
            mockRuntimeState();

            await applyAuraOfPurity(
                {
                    name: 'Aura of Purity',
                    spell: {},
                    automation: {
                        type: 'aura_of_purity',
                        resistanceTypes: ['Poison'],
                        saveAdvantageConditions: ['blinded'],
                    },
                },
                makePlayerStats(),
                campaignName,
                null,
                ['Ally1']
            );

            // SP-008 family (#1189/S171): explicit 10-minute clock (rounds 100),
            // NO caster round anchor — the anchor leg truncated the aura at the
            // caster's round-2 turn-start (the shape SP-008 retired for
            // aura_of_life, 87a0f78b8). Owner ruling D5 shape: the 'combat'
            // sweep class is DERIVED via sweepClassForRounds(100) — BACKSTOP
            // only, concentration stays the primary ender. The exact-object pin
            // proves expireOnCreatureName is ABSENT (toHaveBeenCalledWith is
            // exact — a surviving anchor key fails the pin).
            expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: casterName, targetName: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Aura of Purity' }], campaignName, rounds: 100, until: 'combat' });
        });

        it('adds concentration per target with the caster concentration bonus and persists combatSummary to storage', async () => {
            const mockCombatSummary = makeCombatSummary(['Cleric', 'Ally1']);
            combatData.getCombatSummary.mockReturnValue(mockCombatSummary);
            mockRuntimeState();

            await applyAuraOfPurity(
                { name: 'Aura of Purity', spell: {}, automation: { type: 'aura_of_purity', resistanceTypes: ['Poison'], saveAdvantageConditions: ['blinded', 'charmed'] } },
                makePlayerStats(),
                campaignName,
                null,
                ['Cleric', 'Ally1']
            );

            expect(concentrationService.addConcentration).toHaveBeenCalledTimes(2);
            expect(concentrationService.addConcentration).toHaveBeenCalledWith(
                expect.any(Object),
                casterName,
                'Aura of Purity',
                10 + 2
            );
            expect(storage.set).toHaveBeenCalledWith('combatSummary', mockCombatSummary, campaignName);
        });

        it('skips the concentration stamp with a loud console.error on a null combat summary — no TypeError crash, zero concentration/storage writes (#481 null-guard)', async () => {
            // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
            // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
            // pre-load). The guard skips the WHOLE stamp block (no addConcentration, no
            // storage.set of a null summary, no event) — the protectionFromEnergyHandler
            // sibling's shape. The per-target buff/te/conditions-key/clock legs still
            // complete (POST-SPEND: loud refusal + skip the stamp, nothing fabricated).
            for (const summary of [null, undefined]) {
                combatData.getCombatSummary.mockReturnValue(summary);
                mockRuntimeState();
                const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
                try {
                    const result = await applyAuraOfPurity(
                        { name: 'Aura of Purity', spell: {}, automation: { type: 'aura_of_purity', resistanceTypes: ['Poison'], saveAdvantageConditions: ['blinded', 'charmed'] } },
                        makePlayerStats(),
                        campaignName,
                        null,
                        ['Ally1']
                    );

                    expect(result.type, String(summary)).toBe('popup');
                    expect(expirations.addExpiration, String(summary)).toHaveBeenCalled();
                    expect(errorSpy, String(summary)).toHaveBeenCalledWith(
                        '[auraOfPurityHandler] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
                        casterName
                    );
                    expect(concentrationService.addConcentration, String(summary)).not.toHaveBeenCalled();
                    expect(storage.set, String(summary)).not.toHaveBeenCalled();
                } finally {
                    errorSpy.mockRestore();
                }
            }
        });

        it('logs to campaign for each target', async () => {
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Ally1', 'Ally2']));
            mockRuntimeState();

            await applyAuraOfPurity(
                {
                    name: 'Aura of Purity',
                    spell: {},
                    automation: {
                        type: 'aura_of_purity',
                        resistanceTypes: ['Poison'],
                        saveAdvantageConditions: ['blinded', 'charmed'],
                    },
                },
                makePlayerStats(),
                campaignName,
                null,
                ['Ally1', 'Ally2']
            );

            expect(logService.addEntry).toHaveBeenCalledTimes(2);
            expect(logService.addEntry).toHaveBeenCalledWith(
                campaignName,
                expect.objectContaining({
                    type: 'spell_effect',
                    characterName: casterName,
                    spellName: 'Aura of Purity',
                    targetName: 'Ally1',
                })
            );
        });
    });

    describe('getAuraOfPuritySaveAdvantageConditions', () => {
        it('returns the stored array as-is for a valid array and folds every non-array stored value to []', () => {
            const conditions = ['frightened', 'poisoned'];
            useRuntimeState.getRuntimeValue.mockReturnValue(conditions);

            expect(getAuraOfPuritySaveAdvantageConditions(casterName, campaignName)).toBe(conditions);
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(
                casterName,
                'auraOfPuritySaveAdvantageConditions',
                campaignName
            );

            for (const value of [null, undefined, 'not-an-array', 0, {}, { condition: 'frightened' }, '', true]) {
                useRuntimeState.getRuntimeValue.mockReturnValue(value);
                expect(getAuraOfPuritySaveAdvantageConditions(casterName, campaignName)).toEqual([]);
            }
        });
    });

    describe('isAuraOfPurityActive', () => {
        it('is true only when a buff row matches BOTH name and effect; false for null/undefined/empty or wrong name/effect rows', () => {
            useRuntimeState.getRuntimeValue.mockReturnValue([
                { name: 'Shield', effect: 'shield' },
                { name: 'Aura of Purity', effect: 'aura_of_purity' },
            ]);

            expect(isAuraOfPurityActive(casterName, campaignName)).toBe(true);
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(
                casterName,
                'activeBuffs',
                campaignName
            );

            for (const buffs of [null, undefined, [], [
                { name: 'Fire Shield', effect: 'fire_resistance' },
                { name: 'Aura of Purity', effect: 'fire_shield' },
                { name: 'Other Aura', effect: 'aura_of_purity' },
            ]]) {
                useRuntimeState.getRuntimeValue.mockReturnValue(buffs);
                expect(isAuraOfPurityActive(casterName, campaignName)).toBe(false);
            }
        });
    });
});

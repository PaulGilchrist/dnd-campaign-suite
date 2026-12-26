// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Studied Attacks MISS-TRIGGER GRANT lane (attackPostProcessing.js
// grantMissAdvantageEffects): a resolved (non-auto) miss against a target with
// a matching auto_effect/miss/next_attack_advantage passive appends vex-channel
// te rows to campaign.targetEffects — default duration until_start_of_next_turn,
// explicit duration wins — and logs one ability_use entry per granted effect.
// Owns the GRANT side only; the CONSUME side (one-shot/vex stripping) is owned
// by attackPostProcessing.nextAttackAdvantage.test.js, which delegates
// miss-trigger grants here. The d20 is mocked to a natural 3 vs AC 12 so the
// miss is intentional; the auto-miss case arms context.isAutoMiss instead.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { setRuntimeValue, getRuntimeValue } from '../runtime/useRuntimeState.js';
import { createLogAndShow } from './useLoggedDiceRollAttack.js';

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
    DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 3),
    rollExpression: vi.fn(),
}));

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getProperty: vi.fn(),
        setProperty: vi.fn(),
    },
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
    findCreatureByName: vi.fn(() => null),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 2, newHp: 8 })),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../../services/rules/effects/expirations.js', () => ({
    clearAllExpirationEffects: vi.fn(),
}));

vi.mock('../../services/rules/effects/restRules.js', () => ({
    clearHuntersMarkConcentration: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(),
    getUnbreakableMajestySaveDc: vi.fn(),
    hasAttackerTriggeredMajesty: vi.fn(),
    markAttackerTriggeredMajesty: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(),
}));

vi.mock('../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationDefense: vi.fn(),
    hasBardicInspirationOffense: vi.fn(),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getBaitAndSwitchAcBonus: vi.fn(() => 0),
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
  getSlowAcPenalty: () => 0,
    dispatchUnbreakableMajestySave: vi.fn(),
    hasPotentCantrip: vi.fn(),
    getShieldAcBonus: vi.fn(),
    getShieldOfFaithAcBonus: vi.fn(),
    getWardingBondAcBonus: vi.fn(() => 0),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/automation/handlers/spells/forcecageHandler.js', () => ({
    isForcecageBlocked: vi.fn(() => false),
    gateForcecageTeleportAttempt: vi.fn(async () => null),
}));

vi.mock('../../services/automation/handlers/spells/mazeHandler.js', () => ({
    isMazeBlocked: vi.fn(() => false),
}));

vi.mock('../../services/automation/handlers/spells/banishmentHandler.js', () => ({
    isBanishmentBlocked: vi.fn(() => false),
}));

vi.mock('../../services/automation/handlers/spells/imprisonmentHandler.js', () => ({
    isImprisonmentBlocked: vi.fn(() => false),
}));

vi.mock('../../services/automation/handlers/spells/prismaticSprayHandler.js', () => ({
    isPrismaticSprayBlocked: vi.fn(() => false),
}));

vi.mock('../../services/automation/handlers/spells/sanctuaryHandler.js', () => ({
    endSanctuary: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../services/automation/common/damageRollback.js', () => ({
    addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/compelledDuelHandler.js', () => ({
    checkCompelledDuelAttackExpiry: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
    getManeuversForRules: vi.fn(),
}));

import { addEntry as addEntryMock } from '../../services/ui/logService.js';

describe('createLogAndShow — Studied Attacks miss-trigger grant', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        autoDamageSourceRef: { current: null },
    };

    // Mirrors the 2024 Psi Warrior Studied Attacks declaration in
    // public/data/2024/classes.json: auto_effect/miss/next_attack_advantage.
    const MISS_PASSIVE = {
        type: 'auto_effect',
        name: 'Studied Attacks',
        trigger: 'miss',
        effect: 'next_attack_advantage',
    };

    // The exact te row a single Studied Attacks miss must append (default
    // duration, vex channel pinned to the missed target).
    const GRANTED_ROW = {
        target: 'TestFighter',
        source: 'Studied Attacks',
        effect: 'next_attack_advantage',
        vexTarget: 'Goblin',
        duration: 'until_start_of_next_turn',
    };

    function makePassives(passiveList) {
        return {
            targetName: 'Goblin',
            playerStats: {
                name: 'TestFighter',
                automation: { passives: passiveList },
            },
        };
    }

    function targetEffectsCalls() {
        return setRuntimeValue.mock.calls.filter(
            (call) => call[1] === 'targetEffects'
        );
    }

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReset().mockReturnValue(null);
        setRuntimeValue.mockReset().mockResolvedValue(undefined);
    });

    it('on a miss, grants the vex-channel effect with default duration and logs one ability_use entry', async () => {
        await createLogAndShow(deps)('Longsword', 0, 'attack', makePassives([MISS_PASSIVE]));

        const calls = targetEffectsCalls();
        expect(calls).toHaveLength(1);
        expect(calls[0][2]).toEqual([GRANTED_ROW]);
        expect(addEntryMock).toHaveBeenCalledTimes(1);
        expect(addEntryMock).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestFighter',
                abilityName: 'Studied Attacks',
                description: expect.stringContaining('Studied Attacks'),
                targetName: 'Goblin',
            })
        );
    });

    it('grants one row per matching passive, preserving an explicit duration', async () => {
        const passives = [
            MISS_PASSIVE,
            { ...MISS_PASSIVE, name: 'Another Miss Effect', duration: '1_round' },
        ];

        await createLogAndShow(deps)('Longsword', 0, 'attack', makePassives(passives));

        const calls = targetEffectsCalls();
        expect(calls).toHaveLength(1);
        expect(calls[0][2]).toEqual([
            GRANTED_ROW,
            { ...GRANTED_ROW, source: 'Another Miss Effect', duration: '1_round' },
        ]);
    });

    it.each([
        { label: 'the attack is an auto-miss', context: { ...makePassives([MISS_PASSIVE]), isAutoMiss: true } },
        { label: 'the passive trigger is not miss', context: makePassives([{ type: 'auto_effect', name: 'Hit Effect', trigger: 'hit', effect: 'next_attack_advantage' }]) },
        { label: 'the passive effect is not next_attack_advantage', context: makePassives([{ type: 'auto_effect', name: 'Wrong Effect', trigger: 'miss', effect: 'knock_prone' }]) },
        { label: 'playerStats has no automation block', context: { targetName: 'Goblin', playerStats: { name: 'TestFighter' } } },
        { label: 'the passives list is empty', context: makePassives([]) },
    ])('writes no targetEffects and logs nothing when $label', async ({ context }) => {
        await createLogAndShow(deps)('Longsword', 0, 'attack', context);

        expect(targetEffectsCalls()).toHaveLength(0);
        expect(addEntryMock).not.toHaveBeenCalled();
    });

    it('merges the granted row into existing campaign targetEffects', async () => {
        getRuntimeValue.mockImplementation((scope, key) => {
            if (scope === 'campaign' && key === 'targetEffects') {
                return [{ target: 'Other', effect: 'old_effect' }];
            }
            return null;
        });

        await createLogAndShow(deps)('Longsword', 0, 'attack', makePassives([MISS_PASSIVE]));

        const calls = targetEffectsCalls();
        expect(calls).toHaveLength(1);
        expect(calls[0][2]).toEqual([
            { target: 'Other', effect: 'old_effect' },
            GRANTED_ROW,
        ]);
    });
});
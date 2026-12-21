// @maintained-by-ai 2026-11-30
// Regression pin for bug-manual-save-chip-writes-duplicate-misattributed-rows:
// a plain Save-chip press (no saveDc — sheet Abilities Save column, monster
// card's own save chip) must write EXACTLY ONE roll row, attributed to the
// roller, matching the popup's raw-d20 + signed-bonus house convention. The
// armed board target must never be credited with the roller's own save.
// The DC-save adjudication lane (monster-card block save / save-based attack
// with saveDc) is the designed processNpcSave consumer and KEEPS its row.
// Mock stack mirrors the BASE lane (useLoggedDiceRollAttack.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollExpression: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
    DEBUG_FORCE_CRIT: false,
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

// #57 fold (saveProcessing.js:303) reads normalizeSaveType — mirror of the REAL
// full-word→abbr normalization (applyDamage.js:121-125); importOriginal would
// pull the real 30+ module applyDamage graph (reactionDamageHandler.test.js:84).
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (saveType) => {
        if (!saveType) return '';
        const upper = saveType.toUpperCase();
        return { STRENGTH: 'STR', DEXTERITY: 'DEX', CONSTITUTION: 'CON', INTELLIGENCE: 'INT', WISDOM: 'WIS', CHARISMA: 'CHA' }[upper] || upper;
    },
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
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
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(),
    hasAttackerTriggeredMajesty: vi.fn(() => false),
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

vi.mock('./loggedDiceRollUtils.js', () => ({
    getBaitAndSwitchAcBonus: vi.fn(() => 0),
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    getSlowAcPenalty: vi.fn(() => 0),
    dispatchUnbreakableMajestySave: vi.fn(),
    hasPotentCantrip: vi.fn(),
    getShieldAcBonus: vi.fn(() => 0),
    getShieldOfFaithAcBonus: vi.fn(() => 0),
    getWardingBondAcBonus: vi.fn(() => 0),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./attackBlockers.js', () => ({
    checkAttackBlockers: vi.fn(() => false),
}));

vi.mock('./handlers/sanctuarySave.js', () => ({
    handleSanctuarySave: vi.fn(() => true),
}));

vi.mock('./battleMaster.js', () => ({
    getKnownManeuvers: vi.fn(() => []),
    getSuperiorityDice: vi.fn(() => 0),
}));

vi.mock('../../services/automation/handlers/spells/sanctuaryHandler.js', () => ({
    endSanctuary: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
    getManeuversForRules: vi.fn(),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationDefense: vi.fn(),
    hasBardicInspirationOffense: vi.fn(),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(),
}));

import { rollD20 } from '../../services/dice/diceRoller.js';
import { getTargetFromAttacker, findCreatureByName } from '../../services/rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { addEntry } from '../../services/ui/logService.js';
import { createLogAndShow } from './useLoggedDiceRollAttack.js';

const ROLLER = 'Wild_Sage_Druid';
const CAMPAIGN = 'test-campaign';

describe('manual Save-chip press — one honest row, attributed to the roller', () => {
    let deps;
    let fn;

    beforeEach(() => {
        vi.clearAllMocks();
        deps = {
            characterName: ROLLER,
            campaignName: CAMPAIGN,
            characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
            setPopupHtml: vi.fn(),
            logEntry: vi.fn(),
        };
        fn = createLogAndShow(deps);

        rollD20.mockReturnValue(17);
        getTargetFromAttacker.mockReturnValue(null);
        findCreatureByName.mockReturnValue(null);
        loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc', ac: 12 }] });
        getRuntimeValue.mockReturnValue(null);
    });

    it('writes exactly ONE roll row for a plain save press with NO armed target', async () => {
        await fn('Intelligence', 5, 'save', {});
        expect(deps.logEntry).toHaveBeenCalledTimes(1);
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
            type: 'roll',
            rollType: 'save',
            name: 'Intelligence',
            characterName: ROLLER,
            rolls: [17],
            total: 17,
            bonus: 5,
        }));
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('writes exactly ONE roll row, attributed to the roller, with a monster ARMED as board target', async () => {
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin', type: 'npc', ac: 12 });
        await fn('Strength', -1, 'save', {});
        expect(deps.logEntry).toHaveBeenCalledTimes(1);
        // The single row is the roller's — the armed enemy is never credited
        // with the player's own saving throw (the old second row read
        // "Goblin makes the saving throw against Strength").
        for (const [entry] of deps.logEntry.mock.calls) {
            expect(entry.characterName).toBe(ROLLER);
        }
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
            type: 'roll',
            rollType: 'save',
            name: 'Strength',
            characterName: ROLLER,
            rolls: [17],
            total: 17,
            bonus: -1,
        }));
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('still stamps lastSaveRoll/_lastRollContext on the roller for a plain save press', async () => {
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin', type: 'npc', ac: 12 });
        await fn('Constitution', 2, 'save', {});
        expect(setRuntimeValue).toHaveBeenCalledWith(
            ROLLER, 'lastSaveRoll', expect.objectContaining({ d20: 17, bonus: 2 }), CAMPAIGN,
        );
        expect(setRuntimeValue).toHaveBeenCalledWith(
            ROLLER, '_lastRollContext', expect.objectContaining({ type: 'save' }), CAMPAIGN,
        );
    });

    it('keeps the DC-save adjudication row on the monster-card block-save seam', async () => {
        // Designed NPC-seam consumer: saveDc + attacker context — the saving
        // creature is the target and the adjudication row must survive.
        findCreatureByName.mockReturnValue({ name: 'Goblin', type: 'npc', ac: 12 });
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin', type: 'npc', ac: 12 });
        await fn('CON', 3, 'save', {
            attackerName: 'Ogre',
            targetName: 'Goblin',
            actionName: 'Ogre Blow',
            saveDc: 21,
            saveType: 'CON',
        });
        expect(deps.logEntry).toHaveBeenCalledTimes(2);
        expect(deps.logEntry).toHaveBeenLastCalledWith(expect.objectContaining({
            type: 'roll',
            rollType: 'save',
            name: 'Ogre Blow',
            characterName: 'Goblin',
            saveDc: 21,
            saveType: 'CON',
            saveResult: 'failure',
            attackerName: 'Ogre',
        }));
    });
});

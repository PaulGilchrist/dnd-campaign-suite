// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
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

    // Both plain-save entry points (sheet Abilities Save column, monster card's
    // own save chip) take the same no-saveDc path; the ARMED target is the
    // historical bug shape, so it runs as a case of one test, not a fork.
    it.each([
        { label: 'with NO armed target', ability: 'Intelligence', bonus: 5, armed: false },
        { label: 'with a monster ARMED as board target', ability: 'Strength', bonus: -1, armed: true },
    ])('plain Save-chip press $label writes exactly ONE roll row attributed to the roller', async ({ ability, bonus, armed }) => {
        if (armed) getTargetFromAttacker.mockReturnValue({ name: 'Goblin', type: 'npc', ac: 12 });
        await fn(ability, bonus, 'save', {});
        // Exactly one row, and it is the roller's — the armed enemy is never
        // credited with the player's own saving throw (the old second row read
        // "Goblin makes the saving throw against Strength").
        expect(deps.logEntry).toHaveBeenCalledTimes(1);
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
            type: 'roll',
            rollType: 'save',
            name: ability,
            characterName: ROLLER,
            rolls: [17],
            total: 17,
            bonus,
        }));
        // The row rides the caller's logEntry only — no campaign-log side write.
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('still stamps lastSaveRoll/_lastRollContext on the roller — never in another bucket', async () => {
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin', type: 'npc', ac: 12 });
        await fn('Constitution', 2, 'save', {});
        expect(setRuntimeValue).toHaveBeenCalledWith(
            ROLLER, 'lastSaveRoll', expect.objectContaining({ d20: 17, bonus: 2 }), CAMPAIGN,
        );
        expect(setRuntimeValue).toHaveBeenCalledWith(
            ROLLER, '_lastRollContext', expect.objectContaining({ type: 'save' }), CAMPAIGN,
        );
        // Attribution honesty: the save-context stamps never land in another
        // creature's bucket — the armed target is not the saver.
        for (const [who, key] of setRuntimeValue.mock.calls) {
            if (key === 'lastSaveRoll' || key === '_lastRollContext') expect(who).toBe(ROLLER);
        }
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

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// F-5.7-C family (Class D log honesty — the NPC-lane twin, #996 follow-on 1):
// applyFailedSaveConditions' playerIsImmuneToCondition suppressions (static race
// / feature automation / active buff / PFEG ward — indistinguishable at the
// boolean verdict) must leave the fleet's established suppression trace — the
// aura row's shape ("X is immune to Y — condition not applied.", type
// 'automation', automationType 'condition_immunity', the generic sibling of
// 'condition_immunity_aura'; the saveProcessing PC-lane twin landed in #996) —
// instead of a silent skip. This lane carries NO ward-specific row, so the ward
// basis gets the generic row ALONE (coexistence: exactly ONE row per
// suppression, never a double trace). The suppression BEHAVIOR is unchanged
// (edition-neutral). Seam-only: the immunity FORMULA is owned by
// services/combat/automation/automationImmunities.test.js — this file pins the
// suppression-TRACE face of the NPC save-damage lane.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const entries = [];

vi.mock('../../../services/rules/features/viciousMockeryService.js', () => ({
    triggerViciousMockeryForGeneric: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    formatDamageFormula: vi.fn((formula) => formula),
}));
vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));
vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

// Stand-in for automationImmunities.playerIsImmuneToCondition (the real formula
// is pinned at the services level): raw static immunities match, OR PFEG buff
// active AND condition charmed/frightened AND attacker type warded. This seam
// asserts only what handleNpcSaveDamage DOES with the verdict, never the mock's
// internals. Same shape as the saveProcessing suppression-seam stand-in (#996).
const WARDED = ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'];
vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
    hasGreatWeaponFighting: () => false,
    applyGreatWeaponFightingToDamage: (rolls) => rolls,
    evaluateAutoExpression: () => null,
    playerIsImmuneToCondition: ({ conditionKey, playerStats, sourceCreatureType }) => {
        const low = String(conditionKey || '').toLowerCase();
        if (Array.isArray(playerStats?.immunities) &&
            playerStats.immunities.some(i => String(i).toLowerCase() === low)) return true;
        const buffs = runtimeStore[`${playerStats?.name}.activeBuffs`] || [];
        if (!buffs.some(b => b.effect === 'protection_from_evil_and_good')) return false;
        if (low !== 'charmed' && low !== 'frightened') return false;
        return WARDED.some(t => t.toLowerCase() === String(sourceCreatureType || '').toLowerCase());
    },
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));
vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    hasPotentCantrip: vi.fn(),
    hasSoulstitchProtection: vi.fn(),
    clearSoulstitchStamp: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));
vi.mock('../../../services/combat/auras/coronaAuraUtils.js', () => ({
    getCoronaSaveDisadvantage: vi.fn(),
}));
vi.mock('../../../services/combat/auras/elderChampionAuraUtils.js', () => ({
    getElderChampionSaveDisadvantage: vi.fn(),
}));
vi.mock('../../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(),
}));
vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));
vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: (_campaignName, entry) => { entries.push(entry); return Promise.resolve(); },
}));
vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success, _dcSuccess) => success ? 0 : total),
    computeDamageAfterEvasion: vi.fn((total, success, dcSuccess, evasion) => {
        if (evasion && dcSuccess === 'half') return success ? 0 : Math.floor(total / 2);
        return success ? 0 : total;
    }),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    normalizeSaveType: vi.fn((t) => t),
}));

import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { rollSaveForCreature, applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { createNpcSaveDamageHandler } from './handleNpcSaveDamage.js';

const campaignName = 'test-campaign';

function resetState() {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    entries.length = 0;
}

// The NPC save-damage lane: the attacker (deps.characterName) rolls damage
// against an NPC target; a FAILED save applies context.statusEffects as
// conditions. The combatSummary carries the attacker creature so the lane's
// resolveCreatureType attestation resolves (Fiend for the ward face).
function makeDeps(characterName) {
    return {
        characterName,
        campaignName,
        characters: [
            { name: characterName },
            { name: 'Goblin', computedStats: { name: 'Goblin' } },
        ],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };
}

const combatSummary = {
    creatures: [
        { name: 'Goblin', type: 'npc', currentHp: 13, maxHp: 13 },
        { name: 'TestWizard', type: 'pc' },
        { name: 'Succubus 1', type: 'npc', monsterType: 'Fiend' },
    ],
};

async function resolveFailedSave({ attackerName = 'TestWizard', statusEffects = ['poisoned'], immunities = [], actionName = 'Charm' } = {}) {
    const deps = makeDeps(attackerName);
    deps.characters[1].computedStats.immunities = immunities;
    const fn = createNpcSaveDamageHandler(deps);
    await fn({
        name: actionName,
        formula: '1d10',
        total: 10,
        rolls: [6, 4],
        modifier: 0,
        context: {
            targetName: 'Goblin',
            saveDc: 12,
            saveType: 'wis',
            dcSuccess: 'none',
            damageType: 'psychic',
            attackerName,
            statusEffects,
        },
        adjustedTotal: 10,
        combatSummary,
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    resetState();
    rollSaveForCreature.mockReturnValue({ roll: 12, total: 14, bonus: 2, success: false, rawRolls: [12] });
    applyDamageToTarget.mockResolvedValue({ finalDamage: 10, newHp: 3, damageReduced: false });
    getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
    getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: false });
    isCircleOfPowerActive.mockReturnValue(false);
});

describe('F-5.7-C honest condition-immunity suppression trace on the NPC save-damage lane', () => {
    it('raw static immunity: condition suppressed with exactly one fleet suppression row, zero condition writes', async () => {
        await resolveFailedSave({ statusEffects: ['poisoned'], immunities: ['poisoned'] });

        expect(runtimeStore['Goblin.activeConditions']).toBeUndefined();
        const suppression = entries.filter(e => e.automationType === 'condition_immunity');
        expect(suppression).toHaveLength(1);
        expect(suppression[0]).toMatchObject({
            type: 'automation',
            characterName: 'Goblin',
            sourceName: 'TestWizard',
            abilityName: 'Charm',
        });
        expect(suppression[0].description).toBe('Goblin is immune to Poisoned — condition not applied.');
    });

    it('per-condition: only the immune condition is traced, the sibling still lands and applies', async () => {
        await resolveFailedSave({ statusEffects: ['poisoned', 'charmed'], immunities: ['poisoned'] });

        expect(runtimeStore['Goblin.activeConditions']).toEqual(['charmed']);
        const suppression = entries.filter(e => e.automationType === 'condition_immunity');
        expect(suppression).toHaveLength(1);
        expect(suppression[0].description).toBe('Goblin is immune to Poisoned — condition not applied.');
    });

    // Coexistence: this lane carries NO ward-specific row, so a ward-basis
    // suppression gets the generic fleet row ALONE — exactly ONE row, never a
    // double trace (contrast the saveProcessing lane, where the ward keeps its
    // `automation blocked` refusal and zero generic rows).
    it('PFEG ward suppression: the generic row alone, zero condition writes, no double trace', async () => {
        runtimeStore['Goblin.activeBuffs'] = [{ name: 'Protection from Evil and Good', effect: 'protection_from_evil_and_good' }];
        await resolveFailedSave({ attackerName: 'Succubus 1', statusEffects: ['charmed'] });

        expect(runtimeStore['Goblin.activeConditions']).toBeUndefined();
        const suppression = entries.filter(e => e.automationType === 'condition_immunity');
        expect(suppression).toHaveLength(1);
        expect(suppression[0]).toMatchObject({
            type: 'automation',
            characterName: 'Goblin',
            sourceName: 'Succubus 1',
            abilityName: 'Charm',
        });
        expect(suppression[0].description).toBe('Goblin is immune to Charmed — condition not applied.');
        expect(entries.some(e => e.type === 'automation blocked')).toBe(false);
    });

    it('no immunity: byte-inert — condition lands, zero suppression rows', async () => {
        await resolveFailedSave({ statusEffects: ['charmed'] });

        expect(runtimeStore['Goblin.activeConditions']).toEqual(['charmed']);
        expect(entries.some(e => e.automationType === 'condition_immunity')).toBe(false);
    });
});
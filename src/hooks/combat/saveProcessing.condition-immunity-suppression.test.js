// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:32:21
// F-5.7-C (Class D log honesty): applyFailedSaveConditions' NON-ward immunity
// suppressions (static race / feature automation / active buff — indistinguishable
// at the boolean playerIsImmuneToCondition verdict) must leave the fleet's
// established suppression trace — the aura row's shape ("X is immune to Y —
// condition not applied.", type 'automation', automationType 'condition_immunity',
// the generic sibling of 'condition_immunity_aura') — instead of a silent skip.
// The PFEG ward keeps its `automation blocked` refusal ALONE (coexistence: no
// double trace). Seam-only: the immunity FORMULA is owned by
// services/combat/automation/automationImmunities.test.js, the ward seam by
// saveProcessing.pfeg-charm-immunity.test.js, the aura split by the
// aura-of-courage/devotion files — this file pins the suppression-TRACE face.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const entries = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: () => ({ total: 8, rolls: [3, 5], modifier: 0 }),
}));

let pendingSaveResolve = null;
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => {
        const promise = new Promise((resolve) => { pendingSaveResolve = resolve; });
        return { promise };
    },
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (_campaignName, entry) => { entries.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({
        creatures: [
            { name: 'War_Cleric', type: 'pc' },
            { name: 'Succubus 1', type: 'npc', monsterType: 'Fiend' },
            { name: 'Bandit 1', type: 'npc', monsterType: 'Humanoid' },
        ],
        activeCreatureName: 'Bandit 1',
    }),
    getCombatSummary: () => null,
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toLowerCase(),
    computeDamageAfterEvasion: (total, saveSuccess) => (saveSuccess ? Math.floor(total / 2) : total),
    applyDamageToTarget: async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 40 }),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

// Stand-in for automationImmunities.playerIsImmuneToCondition (the real formula
// is pinned at the services level): raw static immunities match, OR PFEG buff
// active AND condition charmed/frightened AND attacker type warded. This seam
// asserts only what processSaveRoll DOES with the verdict, never the mock's
// internals. Same shape as the pfeg-charm-immunity stand-in.
const WARDED = ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'];
vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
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

import { processSaveRoll } from './saveProcessing.js';

const campaignName = 'test-campaign';

function resetState() {
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    entries.length = 0;
}

function seedWard() {
    runtimeStore['War_Cleric.activeBuffs'] = [{ name: 'Protection from Evil and Good', effect: 'protection_from_evil_and_good' }];
    runtimeStore['War_Cleric.protectionFromEvilAndGoodWardedTypes'] = WARDED;
}

async function resolveFailedSave(attackerName, saveConditions = ['charmed'], immunities = []) {
    const promise = processSaveRoll({
        rollType: 'save',
        target: { name: 'War_Cleric', type: 'player' },
        characterName: 'War_Cleric',
        campaignName,
        context: {
            saveDc: 15, saveType: 'CHA', attackerName,
            actionName: 'Charm', dcSuccess: 'none',
            autoDamageFormula: null, saveConditions,
            _characters: [{ name: 'War_Cleric', computedStats: { name: 'War_Cleric', immunities } }],
        },
        logEntry: () => {},
        setPopupHtml: vi.fn(),
    });
    pendingSaveResolve({ success: false, roll: 1, total: 7, saveBonus: 6, rawRolls: [], mode: 'normal' });
    await promise;
}

beforeEach(resetState);

describe('F-5.7-C honest condition-immunity suppression trace on the failed-save leg', () => {
    it('raw static immunity: condition suppressed with exactly one fleet suppression row, zero condition writes', async () => {
        await resolveFailedSave('Bandit 1', ['poisoned'], ['poisoned']);

        expect(runtimeStore['War_Cleric.activeConditions']).toBeUndefined();
        expect(entries.some(e => e.type === 'condition' && e.action === 'applied')).toBe(false);
        expect(entries.some(e => e.type === 'automation blocked')).toBe(false);
        const suppression = entries.filter(e => e.automationType === 'condition_immunity');
        expect(suppression).toHaveLength(1);
        expect(suppression[0]).toMatchObject({
            type: 'automation',
            characterName: 'War_Cleric',
            sourceName: 'Bandit 1',
            abilityName: 'Charm',
        });
        expect(suppression[0].description).toBe('War_Cleric is immune to Poisoned — condition not applied.');
    });

    // Per-condition loop (real bug history: a first-condition-only check once
    // suppressed siblings — see saveProcessing.js SP-094 comment): EVERY immune
    // condition leaves its OWN trace row (never an early stop after the first),
    // and the non-immune sibling is untouched.
    it('per-condition: each immune condition gets its own trace row, the non-immune sibling still lands', async () => {
        await resolveFailedSave('Bandit 1', ['poisoned', 'charmed', 'frightened'], ['poisoned', 'frightened']);

        expect(runtimeStore['War_Cleric.activeConditions']).toEqual(['charmed']);
        const suppression = entries.filter(e => e.automationType === 'condition_immunity');
        expect(suppression).toHaveLength(2);
        expect(suppression.map(e => e.description).sort()).toEqual([
            'War_Cleric is immune to Frightened — condition not applied.',
            'War_Cleric is immune to Poisoned — condition not applied.',
        ]);
        const applied = entries.find(e => e.type === 'condition' && e.action === 'applied');
        expect(applied).toMatchObject({ characterName: 'War_Cleric', condition: 'Charmed' });
    });

    // Coexistence: the ward's refusal is the ward's alone — a PFEG-blocked
    // condition gets exactly ONE `automation blocked` row and NO generic
    // suppression row (never a double trace for one suppression). The blocked
    // row's attribution/description is pinned verbatim in
    // saveProcessing.pfeg-charm-immunity.test.js; this pin owns the COUNT.
    it('PFEG ward coexistence: ward refusal alone, no generic suppression row', async () => {
        seedWard();
        await resolveFailedSave('Succubus 1', ['charmed'], []);

        expect(runtimeStore['War_Cleric.activeConditions']).toBeUndefined();
        const blocked = entries.filter(e => e.type === 'automation blocked');
        expect(blocked).toHaveLength(1);
        expect(entries.some(e => e.automationType === 'condition_immunity')).toBe(false);
    });

    // Byte-inert negative (delegated here by the pfeg sibling's header): with no
    // immunity at all the F-5.7-C loggers stay silent — no suppression row, no
    // blocked row. The applied-row shape is pinned in
    // saveProcessing.failed-save-conditions.test.js.
    it('no immunity: byte-inert — condition lands, zero suppression rows', async () => {
        await resolveFailedSave('Bandit 1', ['charmed'], []);

        expect(runtimeStore['War_Cleric.activeConditions']).toEqual(['charmed']);
        expect(entries.some(e => e.automationType === 'condition_immunity')).toBe(false);
        expect(entries.some(e => e.type === 'automation blocked')).toBe(false);
    });
});
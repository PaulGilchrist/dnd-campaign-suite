// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// createLogAndShow — campaign.targetEffects SAVE-FLANK seam: how the targetEffects
// list survives or is consumed when an attack roll resolves, via
// attackPostProcessing's clearHitConsumedEffects (hit-only vex / distracting-strike
// clears) + clearSapDisadvantage (CLA-158: disadvantage_next_attack is consumed by
// the attacker's next roll, hit OR miss). Owns the hit-consumption composite —
// including the deliberate same-snapshot quirk where the vex and distracting-strike
// blocks filter the SAME original snapshot and write independently — plus the
// zero-write guards (null/empty store, unresolved target, non-attack rollTypes).
// The Unbreakable Majesty save-outcome face (failed CHA save revokes the hit →
// hit-consumed te live on, sap still spent; a successful save resolves it) is
// owned by hitResolution.retire-echo.test.js — same fixture, same store
// assertions, plus verdict rows and the SSE retire-echo lifecycle. The
// attack-side trigger / DC / mark / dispatch twin is
// useLoggedDiceRollAttack.target-effects-majesty.test.js.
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
    setRuntimeBatch: vi.fn(),
    addStorageChangeListener: vi.fn(),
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

// Majesty mocks stay UN-ARMED (undefined → falsy) in this file so the save-prompt
// lane never enters these non-majesty tests; the mock blocks exist for
// hermeticity, not assertions. The save-outcome behavior is owned by
// hitResolution.retire-echo.test.js (see header).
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

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

import { rollD20 } from '../../services/dice/diceRoller.js';
import { getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { createLogAndShow } from './useLoggedDiceRollAttack.js';

describe('createLogAndShow - target effects save flank', () => {
    const deps = {
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        autoDamageSourceRef: { current: null },
    };

    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks keeps implementations — re-pin so no stateful store
        // or saved return value leaks from a previous test.
        rollD20.mockReset().mockReturnValue(15); // +3 vs ac:15 → hit unless revoked
        getTargetFromAttacker.mockReset().mockReturnValue({ name: 'Goblin', ac: 15 });
        getRuntimeValue.mockReset().mockReturnValue(null);
        setRuntimeValue.mockReset();
        loadCombatSummary.mockReset().mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc', ac: 15 }] });
    });

    // Stateful fake for campaign.targetEffects — getRuntimeValue reads and
    // setRuntimeValue writes the LATEST value, like the real runtime cache, so
    // the independent read/write blocks in attackPostProcessing are validated
    // against real store semantics instead of one frozen mock snapshot.
    let teStore;

    function mockTargetEffects(initial) {
        teStore = initial === null ? null : [...initial];
        getRuntimeValue.mockImplementation((name, prop) =>
            (name === 'campaign' && prop === 'targetEffects' ? teStore : null));
        setRuntimeValue.mockImplementation((name, prop, value) => {
            if (name === 'campaign' && prop === 'targetEffects') teStore = value;
            return Promise.resolve();
        });
    }

    function targetEffectWrites() {
        return setRuntimeValue.mock.calls.filter((call) => call[1] === 'targetEffects');
    }

    function roll(name, bonus, rollType, context = {}) {
        return createLogAndShow(deps)(name, bonus, rollType, context);
    }

    describe('hit consumption', () => {
        it('clears hit-consumed te and consumes attacker sap, preserving te not up for this hit', async () => {
            const vexGoblin = { effect: 'next_attack_advantage', target: 'TestWizard', vexTarget: 'Goblin', source: 'Vex' };
            const vexOrc = { effect: 'next_attack_advantage', target: 'TestWizard', vexTarget: 'Orc', source: 'Vex' };
            const distractByOther = { effect: 'distracting_strike_advantage', target: 'Goblin', source: 'OtherEnemy' };
            const distractBySelf = { effect: 'distracting_strike_advantage', target: 'Goblin', source: 'TestWizard' };
            const sap = { effect: 'disadvantage_next_attack', target: 'TestWizard', source: 'Hand of Harm', duration: 'until_used' };
            const other = { effect: 'other_effect', target: 'TestWizard' };
            mockTargetEffects([vexGoblin, vexOrc, distractByOther, distractBySelf, sap, other]);

            await roll('Longsword', 3, 'attack', { targetName: 'Goblin' });

            // Quirk preserved deliberately by attackPostProcessing.clearHitConsumedEffects:
            // the vex and distracting-strike blocks filter the SAME original
            // snapshot and write independently, so the distracting write
            // resurrects the just-cleared vex(Goblin); the sap block re-reads
            // freshest and strips only its own.
            expect(teStore).toEqual([vexGoblin, vexOrc, distractBySelf, other]);
        });

        it('consumes attacker sap disadvantage even on a miss (CLA-158)', async () => {
            const sap = { effect: 'disadvantage_next_attack', target: 'TestWizard', source: 'Hand of Harm', duration: 'until_used' };
            const other = { effect: 'other_effect', target: 'TestWizard' };
            mockTargetEffects([sap, other]);
            rollD20.mockReturnValue(2); // 2 + 3 = 5 vs ac 15 → miss

            await roll('Longsword', 3, 'attack', { targetName: 'Goblin' });

            expect(targetEffectWrites()).toHaveLength(1);
            expect(teStore).toEqual([other]);
        });
    });

    describe('non-attack rolls never touch targetEffects', () => {
        it.each`
            rollType
            ${'check'}
            ${'save'}
            ${'initiative'}
        `('does not clear target effects when rollType is "$rollType"', async ({ rollType }) => {
            mockTargetEffects([
                { effect: 'next_attack_advantage', target: 'TestWizard', vexTarget: 'Goblin' },
                { effect: 'disadvantage_next_attack', target: 'TestWizard' },
            ]);

            await roll('Athletics', 5, rollType, {});

            expect(targetEffectWrites()).toHaveLength(0);
        });
    });

    describe('zero-write guards', () => {
        it('does not write targetEffects when the list is null or empty', async () => {
            mockTargetEffects(null);
            await roll('Longsword', 3, 'attack', { targetName: 'Goblin' });
            expect(targetEffectWrites()).toHaveLength(0);

            mockTargetEffects([]);
            await roll('Longsword', 3, 'attack', { targetName: 'Goblin' });
            expect(targetEffectWrites()).toHaveLength(0);
        });

        it('does not write targetEffects when the attack resolves no target', async () => {
            mockTargetEffects([
                { effect: 'next_attack_advantage', target: 'TestWizard', vexTarget: 'Goblin' },
                { effect: 'disadvantage_next_attack', target: 'TestWizard' },
            ]);
            // No attacker row on the board → the no-target refusal gate stays
            // inert and the roll proceeds with an unresolved target; the
            // sap/te clears must still refuse to write (clearSapDisadvantage
            // is targetName-gated — without the guard the attacker's sap would
            // be consumed by a targetless roll).
            getTargetFromAttacker.mockReturnValue(null);

            await roll('Longsword', 3, 'attack', {});

            expect(targetEffectWrites()).toHaveLength(0);
        });
    });
});

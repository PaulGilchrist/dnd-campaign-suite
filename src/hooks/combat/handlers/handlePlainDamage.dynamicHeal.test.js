// fixpass#300 (#22 warMagic trio — ruling A) normal-lane CHOKEPOINT pins: the
// dynamic spell heal dispatch in handlePlainDamage — AFTER the hit's damage has
// applied, a 'half_damage' row (Vampiric Touch) heals its caster
// floor(finalDamage/2) through the canonical applyHealingToTarget chokepoint.
// The token rides the attack context (noSavePath producer + buildAutoDamage
// transport pins live in their own files); null/undefined on every non-heal
// row = byte-inert no-op. Mocks mirror handlePlainDamage.test.js (the base
// lane's mock census) PLUS the applyHealing chokepoint. Campaign lockdown:
// 'test-campaign'. NO-CLOCK: no timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    parseConstant: vi.fn(),
    formatDamageFormula: vi.fn((formula) => formula),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(),
    processAoeNpcs: vi.fn(),
    sendAoePlayerSaves: vi.fn(),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    readAoeContext: vi.fn(),
    hasPotentCantrip: vi.fn(),
    isMagicMissileImmune: vi.fn(),
    hasSoulstitchProtection: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success) => success ? Math.floor(total / 2) : total),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../../combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(),
}));

vi.mock('../../rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(),
}));

vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));

vi.mock('../../../services/rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { applyHealingToTarget } from '../../../services/rules/combat/applyHealing.js';
import { addEntry } from '../../../services/ui/logService.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

describe('handlePlainDamage — dynamic spell heal dispatch (fixpass#300 #22)', () => {
    const deps = {
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [{ name: 'TestWizard' }, { name: 'Goblin' }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockImplementation((key) => (key === 'campaign' ? [] : null));
        applyDamageToTarget.mockReturnValue({ finalDamage: 8, newHp: 5, damageReduced: false });
        loadCombatSummary.mockResolvedValue({
            creatures: [
                { name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 },
                { name: 'TestWizard', type: 'player', currentHp: 10, maxHp: 30 },
            ],
        });
        applyHealingToTarget.mockReturnValue({ actualHeal: 4, oldHp: 10, newHp: 14, maxHp: 30 });
    });

    // One plain hit; ctx overrides target the dynamic-heal seam.
    function attack(ctx = {}, argOverrides = {}) {
        return createLogDamageAndShow(deps)({
            name: 'Vampiric Touch', formula: '3d6', total: 8, rolls: [4, 2, 2], modifier: 0,
            context: { targetName: 'Goblin', damageType: 'Necrotic', ...ctx },
            ...argOverrides,
        });
    }

    const healEntries = () => addEntry.mock.calls.filter((c) => c[1]?.type === 'hp_change' && c[1]?.isHealing === true);

    it('heals the caster floor(finalDamage/2) AFTER the damage applied — canonical chokepoint + one hp_change row', async () => {
        applyDamageToTarget.mockReturnValue({ finalDamage: 7, newHp: 6, damageReduced: false });
        applyHealingToTarget.mockReturnValue({ actualHeal: 3, oldHp: 10, newHp: 13, maxHp: 30 });

        await attack({ dynamicHealToken: 'half_damage' });

        // damage first, heal second (order proof: the heal reads finalDamage).
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'TestWizard', 3, 'test-campaign');
        expect(applyDamageToTarget.mock.invocationCallOrder[0])
            .toBeLessThan(applyHealingToTarget.mock.invocationCallOrder[0]);

        expect(healEntries()).toHaveLength(1);
        expect(healEntries()[0][0]).toBe('test-campaign');
        expect(healEntries()[0][1]).toEqual({
            type: 'hp_change',
            targetName: 'TestWizard',
            delta: 3,
            currentHp: 13,
            maxHp: 30,
            isHealing: true,
            sourceName: 'TestWizard',
            note: 'Vampiric Touch',
            formula: 'half_damage',
            timestamp: expect.any(Number),
        });
    });

    it('is byte-inert without a token — every non-heal attack never touches the heal chokepoint', async () => {
        await attack();

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(healEntries()).toHaveLength(0);
    });

    it('writes nothing for an honest zero heal — immune/resistance-floor finalDamage 0', async () => {
        applyDamageToTarget.mockReturnValue({ finalDamage: 0, newHp: 13, damageReduced: false });

        await attack({ dynamicHealToken: 'half_damage' });

        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(healEntries()).toHaveLength(0);
    });

    it('heals the armed attacker identity when stamped (attackerName wins over the sheet owner)', async () => {
        applyDamageToTarget.mockReturnValue({ finalDamage: 9, newHp: 4, damageReduced: false });
        applyHealingToTarget.mockReturnValue({ actualHeal: 4, oldHp: 10, newHp: 14, maxHp: 30 });

        await attack({ dynamicHealToken: 'half_damage', attackerName: 'Ally Wizard' });

        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'Ally Wizard', 4, 'test-campaign');
        expect(healEntries()[0][1].sourceName).toBe('Ally Wizard');
    });

    it('never dispatches an out-of-contract token (the capability refuses loudly, writes nothing)', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await attack({ dynamicHealToken: 'max' });

        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(healEntries()).toHaveLength(0);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out of the dynamic-heal contract'));
        errorSpy.mockRestore();
    });
});
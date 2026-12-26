// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Plain-damage combined-row temp-HP absorb disclosure (2026-11-30
// temp-HP-absorb-copy backlog): writePlainHpResults stamps the honest real-HP
// delta plus tempHpAbsorbed/tempHpBefore/tempHpAfter so a fully THP-eaten hit
// never renders 'X takes 8 damage (103/103 HP)' against untouched HP.
// The combined two-leg case pins the merge ARGUMENT ORDER (secondary frame
// first) — the only lane-seam coverage of that wiring.
// Lane owners elsewhere: absorb producer + audit-message copy →
// applyDamage.tempHpAbsorb.test.js / logService.test.js; merge semantics →
// damageHandlerUtils.tempHpAbsorb.test.js; base hp_change shape →
// handlePlainDamage.hpEffects.test.js; rider mechanics →
// handlePlainDamage.secondaryDamage.test.js.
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
    hasIgnoreResistance: vi.fn(() => false),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    readAoeContext: vi.fn(),
    hasPotentCantrip: vi.fn(() => false),
    isMagicMissileImmune: vi.fn(() => false),
    hasSoulstitchProtection: vi.fn(() => false),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(() => false),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(() => false),
}));

vi.mock('../../rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(() => 0),
}));

vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { rollExpression } from '../../../services/dice/diceRoller.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../services/ui/logService.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

describe('Plain damage — temp-HP absorb disclosure', () => {
    const deps = {
        characterName: 'Goblin',
        campaignName: 'test-campaign',
        characters: [{ name: 'HexWarlock' }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
    });

    function stubTarget({ type = 'player', maxHp, applyResult }) {
        loadCombatSummary.mockResolvedValue({
            creatures: [{ name: 'HexWarlock', type, ac: 12, currentHp: maxHp, maxHp }],
        });
        getRuntimeValue.mockImplementation((_key, prop) => (prop === 'hitPoints' ? maxHp : null));
        applyDamageToTarget.mockReturnValue(applyResult);
    }

    function attack({ total = 8, rolls = [6], modifier = 2, context: contextOverrides } = {}) {
        return createLogDamageAndShow(deps)({
            name: 'Scimitar', formula: '1d6+2', total, rolls, modifier,
            context: { targetName: 'HexWarlock', damageType: 'slashing', ...contextOverrides },
        });
    }

    const hpEntry = () => addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change')?.[1];

    it('FULLY absorbed hit (THP ate all 8): delta 0 + absorb stamp, never the (103/103 HP) damage face', async () => {
        stubTarget({
            maxHp: 103,
            applyResult: {
                finalDamage: 8, oldHp: 103, newHp: 103, damageReduced: false,
                tempHpAbsorb: { absorbed: 8, before: 25, after: 17 },
            },
        });
        await attack();

        expect(hpEntry()).toEqual({
            type: 'hp_change', targetName: 'HexWarlock', delta: 0, currentHp: 103, maxHp: 103,
            isHealing: false, isUnconscious: false, isPlayer: true,
            // The plain-damage lane stamps the acting attacker.
            sourceName: 'Goblin',
            damageBreakdown: [{ damageType: 'slashing', amount: 8, resisted: false, status: null }],
            tempHpAbsorbed: 8, tempHpBefore: 25, tempHpAfter: 17,
        });
    });

    it('PARTIALLY absorbed hit (THP 5, damage 8): delta is the real HP loss, absorb stamp discloses the eaten leg', async () => {
        stubTarget({
            maxHp: 103,
            applyResult: {
                finalDamage: 8, oldHp: 103, newHp: 100, damageReduced: false,
                tempHpAbsorb: { absorbed: 5, before: 5, after: 0 },
            },
        });
        await attack();

        const entry = hpEntry();
        expect(entry).toMatchObject({
            delta: -3, currentHp: 100, maxHp: 103,
            tempHpAbsorbed: 5, tempHpBefore: 5, tempHpAfter: 0,
        });
        expect(setRuntimeValue).toHaveBeenCalledWith('HexWarlock', 'currentHitPoints', 100, 'test-campaign');
    });

    it('COMBINED two-leg hit (secondary eats THP 10→4, primary eats THP 4→0): ONE row, merged absorbed 10, before from the first leg, after from the last', async () => {
        loadCombatSummary.mockResolvedValue({
            creatures: [{ name: 'HexWarlock', type: 'player', ac: 12, currentHp: 103, maxHp: 103 }],
        });
        getRuntimeValue.mockImplementation((_key, prop) => (prop === 'hitPoints' ? 103 : null));
        rollExpression.mockReturnValueOnce({ total: 6, rolls: [6], modifier: 0 });
        // The secondary leg applies FIRST, then the primary — frame order is the merge contract.
        applyDamageToTarget
            .mockReturnValueOnce({ finalDamage: 6, oldHp: 103, newHp: 103, damageReduced: false, tempHpAbsorb: { absorbed: 6, before: 10, after: 4 } })
            .mockReturnValueOnce({ finalDamage: 8, oldHp: 103, newHp: 99, damageReduced: false, tempHpAbsorb: { absorbed: 4, before: 4, after: 0 } });

        await attack({ context: { autoDamageSecondaryFormula: '1d6', autoDamageSecondaryName: 'Rider', autoDamageSecondaryDamageType: 'piercing' } });

        const entry = hpEntry();
        expect(entry).toMatchObject({
            delta: -4, currentHp: 99, maxHp: 103,
            tempHpAbsorbed: 10, tempHpBefore: 10, tempHpAfter: 0,
        });
    });

    it('NO temp HP: hp_change bytes identical to the legacy face (no absorb keys stamped)', async () => {
        stubTarget({
            maxHp: 103,
            applyResult: {
                finalDamage: 8, oldHp: 103, newHp: 95, damageReduced: false,
                tempHpAbsorb: null,
            },
        });
        await attack();

        const entry = hpEntry();
        expect(entry).toMatchObject({ delta: -8, currentHp: 95, maxHp: 103, isUnconscious: false });
        expect(entry).not.toHaveProperty('tempHpAbsorbed');
        expect(entry).not.toHaveProperty('tempHpBefore');
        expect(entry).not.toHaveProperty('tempHpAfter');
    });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-08
// Run BT 2026-12-08 backlog: the monster-card plain-damage lane
// (applyDamageToTarget with suppressHpLog + writePlainHpResults) is the row
// producer for monster attacks — its hp_change rows carried no sourceName, so
// the Log line and narration dropped the attacker. The lane now stamps the
// acting creature (context.attackerName || deps.characterName), mirroring the
// attribution the sibling roll|damage rows already carry. Mock stack mirrors
// handlePlainDamage.tempHpAbsorb.test.js exactly.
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

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../services/ui/logService.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

describe('Plain damage — hp_change sourceName stamp (run BT 2026-12-08 backlog)', () => {
    const hpEntry = () => addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change')?.[1];

    function makeDeps(characterName) {
        return {
            characterName,
            campaignName: 'test-campaign',
            characters: [{ name: 'AasimarTest' }],
            setPopupHtml: vi.fn(),
            logEntry: vi.fn(),
        };
    }

    function stubVictim() {
        loadCombatSummary.mockResolvedValue({
            creatures: [{ name: 'AasimarTest', type: 'player', ac: 12, currentHp: 143, maxHp: 143 }],
        });
        getRuntimeValue.mockImplementation((_key, prop) => (prop === 'hitPoints' ? 143 : null));
        applyDamageToTarget.mockReturnValue({
            finalDamage: 14, oldHp: 143, newHp: 129, damageReduced: false,
        });
    }

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
    });

    it('monster attack on a PC: the hp_change row names the attacker (run-BT live face)', async () => {
        stubVictim();
        await createLogDamageAndShow(makeDeps('Goblin'))({
            name: 'Scimitar', formula: '1d6+2', total: 14, rolls: [6, 6], modifier: 2,
            context: { targetName: 'AasimarTest', damageType: 'slashing' },
        });

        expect(hpEntry()).toEqual(expect.objectContaining({
            type: 'hp_change',
            targetName: 'AasimarTest',
            delta: -14,
            currentHp: 129,
            maxHp: 143,
            isHealing: false,
            isPlayer: true,
            sourceName: 'Goblin',
        }));
    });

    it('context.attackerName wins over the acting character (redirect-style attribution)', async () => {
        stubVictim();
        await createLogDamageAndShow(makeDeps('Goblin Boss'))({
            name: 'Scimitar', formula: '1d6+2', total: 14, rolls: [6, 6], modifier: 2,
            context: { targetName: 'AasimarTest', damageType: 'slashing', attackerName: 'Goblin' },
        });

        expect(hpEntry().sourceName).toBe('Goblin');
    });
});

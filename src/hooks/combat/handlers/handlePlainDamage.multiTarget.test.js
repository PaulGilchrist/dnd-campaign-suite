// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: handlePlainDamage — MULTI-TARGET ITERATION owner. Module under test:
// src/hooks/combat/handlers/handlePlainDamage.js (reached via createLogDamageAndShow,
// src/hooks/combat/useLoggedDiceRollDamage.js). Census (ITERATION semantics only):
// fan-out order primary → twin → multi; exact per-target apply payloads + write
// counts; one authored-order log per target; the twin-only popup namespace; dedupe
// of non-distinct follow-ups + zero-write for off-roster targets (it.each);
// fan-out continuation past a failed apply. Owned elsewhere: twin/multi popup
// PAYLOAD bytes incl. the zero-byte multi row (.popupData — its header defers the
// fan-out/order/threading arms here); base resolution (.test.js); save-lane
// twin/multi (handleNpcSaveDamage.metamagic.test.js).
// 2026-12-11 pass (9 → 8 runs): cut the players-context multi arm — its claimed
// resistance-halving is UNOBSERVABLE through this lane (handleMultiPlainTarget
// discards the apply result, so no assertion can ever see the halved byte) and its
// payload pin duplicates the fan-out test's nth-call characters pin; multi-alone
// success is already a dedupe-table row. Mock hygiene: 4 vi.mock paths resolved
// nowhere — dormant (loggedDiceRollUtils, bardicInspirationState, empoweredSpell,
// metamagic; same disease .popupData fixed 2026-11-28) — repathed to the real
// modules; dead savePromptService/aoeService mocks cut with .popupData's live
// proof; the diceRoller crit-format sim cut (this lane never crits).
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
    playerIsImmuneToCondition: vi.fn(() => false),
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(() => false),
    getBardicInspirationDieSize: vi.fn(() => 0),
    getBardicInspirationDieSizeFromClass: vi.fn(() => 0),
}));

vi.mock('../../../services/rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(() => false),
}));

vi.mock('../../../services/rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(() => 0),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    readAoeContext: vi.fn(() => null),
    hasPotentCantrip: vi.fn(() => false),
    isMagicMissileImmune: vi.fn(() => false),
    hasSoulstitchProtection: vi.fn(() => false),
    clearSoulstitchStamp: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success, _dcSuccess) => success ? Math.floor(total / 2) : total),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

describe('handlePlainDamage — multi-target fan-out iteration', () => {
    const roster = {
        creatures: [
            { name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 },
            { name: 'Orc', type: 'npc', ac: 14, currentHp: 15, maxHp: 15 },
            { name: 'Skeleton', type: 'npc', ac: 13, currentHp: 12, maxHp: 12 },
        ],
    };
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        characters: [
            { name: 'TestFighter', computedStats: { armorClass: 16 } },
            { name: 'Goblin', computedStats: { armorClass: 12 } },
        ],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    beforeEach(() => {
        getRuntimeValue.mockReset().mockImplementation((key) => (key === 'campaign' ? [] : null));
        applyDamageToTarget.mockReset().mockReturnValue({ finalDamage: 7, newHp: 6, damageReduced: false });
        loadCombatSummary.mockReset().mockResolvedValue(roster);
        deps.logEntry.mockClear();
        deps.setPopupHtml.mockClear();
    });

    const spell = (context) => ({ name: 'Magic Missile', formula: '4d4+2', total: 10, rolls: [3, 2, 3, 2], modifier: 2, context });
    const applyTargetNames = () => applyDamageToTarget.mock.calls.map(([, targetName]) => targetName);
    const logShapes = () => deps.logEntry.mock.calls.map(([entry]) => ({ name: entry.name, targetName: entry.targetName, note: entry.note }));
    const finalPopup = () => deps.setPopupHtml.mock.calls.reduce((acc, [arg]) => (typeof arg === 'function' ? arg(acc) : arg), {});

    it('fans full damage primary → twin → multi: exact per-target apply payloads, one authored-order log per target, popup writes for primary+twin only', async () => {
        applyDamageToTarget
            .mockReturnValueOnce({ finalDamage: 8, newHp: 5, damageReduced: false })
            .mockReturnValueOnce({ finalDamage: 5, newHp: 10, damageReduced: false })
            .mockReturnValueOnce({ finalDamage: 6, newHp: 8, damageReduced: false });

        await createLogDamageAndShow(deps)(spell({ targetName: 'Goblin', damageType: 'force', metamagicTwinTarget: 'Orc', multiTarget: 'Skeleton' }));

        // Every leg threads the SAME characters payload (#941a: the multi leg used to
        // pass characters:null, silently dropping the player defense profile); only the
        // primary leg suppresses the hp log.
        expect(applyDamageToTarget).toHaveBeenCalledTimes(3);
        expect(applyDamageToTarget).toHaveBeenNthCalledWith(1, roster, 'Goblin', 10, ['force'], { campaignName: 'test-campaign', characters: deps.characters, ignoreResistance: false, attackerName: 'TestFighter', suppressHpLog: true });
        expect(applyDamageToTarget).toHaveBeenNthCalledWith(2, roster, 'Orc', 10, ['force'], { campaignName: 'test-campaign', characters: deps.characters, ignoreResistance: false, attackerName: 'TestFighter' });
        expect(applyDamageToTarget).toHaveBeenNthCalledWith(3, roster, 'Skeleton', 10, ['force'], { campaignName: 'test-campaign', characters: deps.characters, ignoreResistance: false, attackerName: 'TestFighter' });

        expect(logShapes()).toEqual([
            { name: 'Magic Missile', targetName: 'Goblin', note: 'combined_damage_roll' },
            { name: 'Magic Missile (Twinned)', targetName: 'Orc', note: 'twin_damage_roll_before_apply' },
            { name: 'Magic Missile (Words of Creation)', targetName: 'Skeleton', note: 'multi_damage_roll_before_apply' },
        ]);

        // #941b: the multi leg publishes NO popup bytes (it used to clobber the
        // twinTarget* namespace). Payload bytes are .popupData's census — pinned
        // here as write count + absence only.
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(2);
        const popup = finalPopup();
        expect(popup).toMatchObject({ twinTargetName: 'Orc', twinFinalDamage: 5, twinTargetCurrentHp: 10 });
        expect(popup).not.toHaveProperty('multiTargetName');
    });

    it('continues the fan-out when a follow-up apply fails — remaining target still takes damage and logs, and its bytes never land on the twin fields', async () => {
        applyDamageToTarget.mockImplementation((_summary, targetName) => targetName === 'Orc' ? null : { finalDamage: 7, newHp: 6, damageReduced: false });

        await createLogDamageAndShow(deps)(spell({ targetName: 'Goblin', damageType: 'force', metamagicTwinTarget: 'Orc', multiTarget: 'Skeleton' }));

        expect(applyTargetNames()).toEqual(['Goblin', 'Orc', 'Skeleton']);
        expect(logShapes().map((entry) => entry.targetName)).toEqual(['Goblin', 'Orc', 'Skeleton']);
        // Failed twin apply writes its optional-chained undefined bytes; the multi
        // leg's successful apply must NOT masquerade as twin bytes.
        const popup = finalPopup();
        expect(popup).toMatchObject({ twinTargetName: 'Orc' });
        expect(popup.twinFinalDamage).toBeUndefined();
        expect(popup).not.toHaveProperty('multiTargetName');
    });

    // Follow-up handlers run AFTER the primary's log and each logs exactly when it
    // applies, so log target names must mirror the apply target names 1:1. A
    // follow-up whose name equals the primary's, or that is off-roster, is skipped
    // BEFORE its log — zero applies, zero logs.
    const followupContexts = [
        { label: 'twin equals primary', context: { metamagicTwinTarget: 'Goblin' }, expected: ['Goblin'] },
        { label: 'multi equals primary', context: { multiTarget: 'Goblin' }, expected: ['Goblin'] },
        { label: 'twin is not in the roster', context: { metamagicTwinTarget: 'NonExistent' }, expected: ['Goblin'] },
        { label: 'multi is not in the roster', context: { multiTarget: 'NonExistent' }, expected: ['Goblin'] },
        { label: 'multi equals primary while twin is distinct', context: { metamagicTwinTarget: 'Orc', multiTarget: 'Goblin' }, expected: ['Goblin', 'Orc'] },
        { label: 'twin equals primary while multi is distinct', context: { metamagicTwinTarget: 'Goblin', multiTarget: 'Orc' }, expected: ['Goblin', 'Orc'] },
    ];

    it.each(followupContexts)('applies and logs exactly $expected — $label; skipped follow-ups get zero writes, zero logs', async ({ context, expected }) => {
        await createLogDamageAndShow(deps)(spell({ targetName: 'Goblin', damageType: 'force', ...context }));

        expect(applyTargetNames()).toEqual(expected);
        expect(logShapes().map((entry) => entry.targetName)).toEqual(expected);
    });
});
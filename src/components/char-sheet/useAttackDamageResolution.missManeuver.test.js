// @maintained-by-ai 2026-12-18
// PP103 lane (owner ruling 2026-12-17 — REVIVE): the popup-inline miss-maneuver
// adjudication seam (resolveMissManeuverStandalone) — the ruling's (b) shape.
// Owns: the miss-face guards (the step's own idiom attackRollRiders.js:34 +
// the isAutoMiss exclusion + the attack_roll_bonus effect gate — all BEFORE the
// executor, so a refused face never expends a die), the executor call shape
// (combat_superiority action + popup-derived attackInfo + registry-token
// maneuver), the conversion landing on the popup in place (setPopupHtml — the
// shared popup state; the flipped popup then rides the EXISTING Done-commit
// lane into damage — no pipeline ever runs on a miss), the ledger trail
// (executor spend flush + the conversion entry), and the PP102 die-state gate
// through the standalone (no fired die → loud refusal, never a re-roll).
// Lane ownership (do not duplicate here): the hook lane's precision dispatch +
// stash/resume semantics → .maneuvers.test.js; the die-math faces themselves
// (tri-state, equality boundary, effectiveAc authority, #33b/#33b refusal) →
// .mn014.test.js; the popup offer button + converted-total fold →
// DiceRollResult.missManeuver.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resolveMissManeuverStandalone } from './useAttackDamageResolution.js';

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    collectWeaponMastery: vi.fn(),
    evaluateAutoExpression: vi.fn(),
    hasTwoWeaponFighting: vi.fn(),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: vi.fn((name) => ({ baseName: name })),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
    getAttackRiderOptions: vi.fn(),
    getAttackRiderOptionsByContext: vi.fn(),
    executeAttackRiderManeuver: vi.fn(),
    applyManeuveringAllyGrant: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

import { rollExpression } from '../../services/dice/diceRoller.js';
import { evaluateAutoExpression } from '../../services/combat/automation/automationService.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { executeAttackRiderManeuver } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';

const CHAR = 'TestFighter';
const CAMPAIGN = 'test-campaign';

const PLAYER_STATS = {
    name: CHAR,
    level: 5,
    abilities: [
        { name: 'Strength', bonus: 3 },
        { name: 'Dexterity', bonus: 2 },
    ],
    proficiency: 3,
    automation: { actions: [], passives: [] },
};

// The registry-token shape — production carries 'superiority_die'
// (2024/maneuvers.json), never a concrete die expression.
const PRECISION = { name: 'Precision Attack', effect: 'attack_roll_bonus', dieExpression: 'superiority_die' };

// The PRODUCER miss-popup shape (buildPopupData — rolls/bonus/targetAc/
// effectiveAc/isCrit/hit; no isMiss key — no producer ever stamped it).
const MISS_POPUP = { name: 'Longsword', type: 'd20', rollType: 'attack', rolls: [12], bonus: 3, targetAc: 20, effectiveAc: 20, isCrit: false, hit: false, targetName: 'Goblin' };

function runStandalone(overrides = {}) {
    const setPopupHtml = vi.fn();
    const args = { maneuver: PRECISION, popupHtml: MISS_POPUP, playerStats: PLAYER_STATS, campaignName: CAMPAIGN, setPopupHtml, ...overrides };
    return { setPopupHtml, result: resolveMissManeuverStandalone(args) };
}

describe('PP103 — resolveMissManeuverStandalone (popup-inline miss-maneuver seam)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        // Poison the roller: any re-roll would fabricate a face even without
        // the call assertion — the PP103 hazard is dead by contract.
        rollExpression.mockReturnValue({ total: 99, rolls: [99], modifier: 0 });
        evaluateAutoExpression.mockReturnValue(99);
        addEntry.mockResolvedValue(undefined);
        setRuntimeValue.mockReturnValue(undefined);
    });

    it('applies the fired executor die through the seam with the honest total, the spend+conversion ledger, and the popup updated in place', async () => {
        const logEntries = [
            { type: 'ability_use', characterName: CHAR, abilityName: 'Precision Attack', description: 'Rolled d8 for 5.' },
            { type: 'ability_use', characterName: CHAR, abilityName: 'Precision Attack', description: 'Expend 1 Superiority Die.' },
        ];
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', dieValue: 5, logEntries });
        const { setPopupHtml, result } = runStandalone();

        const resolved = await result;

        // The executor call shape: the combat_superiority action + the popup-
        // derived attackInfo + the maneuver name — the real lane, real roll.
        expect(executeAttackRiderManeuver).toHaveBeenCalledWith(
            { automation: { type: 'combat_superiority', saveDc: 'ability', saveAbility: ['STR', 'DEX'] } },
            PLAYER_STATS, CAMPAIGN, 'Precision Attack',
            { targetName: 'Goblin', hit: false },
        );
        // The die is the executor's fired roll — never a re-roll.
        expect(rollExpression).not.toHaveBeenCalled();
        expect(evaluateAutoExpression).not.toHaveBeenCalled();
        // Honest arithmetic on the popup's own dice: 12 + 3 + 5 = 20 = AC → hit.
        expect(resolved).toEqual({
            formula: null, total: 0, rolls: [],
            isMissResult: true, hit: true,
            description: 'Precision Attack: Added 5 to the attack roll (12 + 3 + 5 = 20). The attack now hits!',
        });
        // The popup updates IN PLACE (the shared popup state — the flipped face
        // then rides the existing Done-commit lane into damage).
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith({
            ...MISS_POPUP, hit: true, total: 20, isNatural20: false,
            superiorityDieAdded: 5, originalTotal: 15, originalD20: 12,
        });
        // Ledger trail: executor spend entries flush first, then the conversion.
        expect(addEntry.mock.calls).toEqual([
            [CAMPAIGN, logEntries[0]],
            [CAMPAIGN, logEntries[1]],
            [CAMPAIGN, { type: 'ability_use', characterName: CHAR, name: 'Precision Attack', description: 'Precision Attack: Added 5 to the attack roll (12 + 3 + 5 = 20). The attack now hits!' }],
        ]);
        // The maneuver boosts the attack roll, never the damage formula.
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('keeps the standing miss when the honest arithmetic does not reach the AC', async () => {
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', dieValue: 3, logEntries: [] });
        const { setPopupHtml, result } = runStandalone();

        const resolved = await result;

        expect(resolved.hit).toBe(false);
        expect(resolved.description).toBe('Precision Attack: Added 3 to the attack roll (12 + 3 + 3 = 18). The attack still misses.');
        expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({ hit: false, total: 18, superiorityDieAdded: 3 }));
    });

    it.each([
        { branch: 'a HIT popup is not a miss face', popupHtml: { ...MISS_POPUP, hit: true } },
        { branch: 'an auto-miss has no adjudicated attack roll to convert', popupHtml: { ...MISS_POPUP, hit: false, isAutoMiss: true } },
        { branch: 'a null popup never adjudicates', popupHtml: null },
    ])('refuses WITHOUT expending a die on $branch', async ({ popupHtml }) => {
        const { result } = runStandalone({ popupHtml });

        expect(await result).toBeNull();
        // The guards run BEFORE the executor — nothing spent, nothing rolled.
        expect(executeAttackRiderManeuver).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('refuses a non-conversion miss effect WITHOUT expending a die', async () => {
        // The guard is synchronous — the spy must be armed BEFORE the seam runs.
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { result } = runStandalone({ maneuver: { name: 'Some Miss Maneuver', effect: 'next_attack_advantage', dieExpression: 'superiority_die' } });

        expect(await result).toBeNull();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('no inline conversion adjudication'));
        expect(executeAttackRiderManeuver).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it('refuses the conversion loudly when the executor result carries no fired die — the PP102 gate through the standalone', async () => {
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', logEntries: [] });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { setPopupHtml, result } = runStandalone();

        const resolved = await result;

        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('no expended superiority die'));
        expect(rollExpression).not.toHaveBeenCalled();
        expect(evaluateAutoExpression).not.toHaveBeenCalled();
        // Standing miss preserved; nothing fabricated reaches the popup or the ledger.
        expect(resolved).toEqual({
            formula: null, total: 0, rolls: [],
            isMissResult: true, hit: false,
            description: 'Precision Attack: the maneuver result carries no expended superiority die — no conversion was computed; the standing outcome is preserved.',
        });
        expect(setPopupHtml).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        errorSpy.mockRestore();
    });
});

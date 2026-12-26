// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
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
// #763 follow-ons (owner ruling 2026-12-19 Q3): the converted-hit persisted-
// record rewrite (persistConvertedAttackHit — the Stroke of Luck / Boon of
// Combat Prowess shape) and the MODE-SELECTED base die (the advantage face,
// not rolls[0]).
// Lane ownership (do not duplicate here): the hook lane's precision dispatch +
// stash/resume semantics → .maneuvers.test.js; the die-math faces themselves
// (tri-state, equality boundary, effectiveAc authority, #33b/#33b refusal) →
// .mn014.test.js; the popup offer button + converted-total fold →
// DiceRollResult.missManeuver.test.jsx; the persistConvertedAttackHit helper
// itself (records, markers, mode-selected log faces) →
// CharSheet.handlers.miss-conversion.test.jsx.
// 2026-12-25 trim: the failed-conversion + no-record-launder tests consolidated
// (one execution path); the effect-gate refusal folded into the guard census
// it.each; afterEach spy hygiene replaces the inline mockRestore leak hazard.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
import { setRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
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

    // Spy hygiene: console.error spies armed inside refusal tests must be
    // restored even when an assertion fails mid-test (inline mockRestore
    // would be skipped).
    afterEach(() => {
        vi.restoreAllMocks();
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

    it('a FAILED conversion keeps the standing miss and its honest record — no rewrite, no laundered hit', async () => {
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', dieValue: 3, logEntries: [] });
        // The stale hit:false record IS present — the gate must still refuse to
        // launder it (12 + 3 + 3 = 18 < AC 20: the attack still misses, the
        // record stays honest).
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'lastAttack') return { attackerName: CHAR, targetName: 'Goblin', d20: 12, bonus: 3, total: 15, hit: false };
            return undefined;
        });
        const { setPopupHtml, result } = runStandalone();

        const resolved = await result;

        expect(resolved.hit).toBe(false);
        expect(resolved.description).toBe('Precision Attack: Added 3 to the attack roll (12 + 3 + 3 = 18). The attack still misses.');
        expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({ hit: false, total: 18, superiorityDieAdded: 3 }));
        // #763(1) negative gate: only a FLIPPED conversion rewrites the records.
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it.each([
        { branch: 'a HIT popup is not a miss face', popupHtml: { ...MISS_POPUP, hit: true }, expectError: false },
        { branch: 'an auto-miss has no adjudicated attack roll to convert', popupHtml: { ...MISS_POPUP, hit: false, isAutoMiss: true }, expectError: false },
        { branch: 'a null popup never adjudicates', popupHtml: null, expectError: false },
        { branch: "a non-conversion miss effect is refused (effect gate)", popupHtml: MISS_POPUP, maneuver: { name: 'Some Miss Maneuver', effect: 'next_attack_advantage', dieExpression: 'superiority_die' }, expectError: true },
    ])('refuses WITHOUT expending a die on $branch', async ({ popupHtml, maneuver, expectError }) => {
        // The effect-gate guard is synchronous — the spy must be armed BEFORE
        // the seam runs.
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { result } = runStandalone({ popupHtml, ...(maneuver ? { maneuver } : {}) });

        expect(await result).toBeNull();
        // The guards run BEFORE the executor — nothing spent, nothing rolled.
        expect(executeAttackRiderManeuver).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        if (expectError) {
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('no inline conversion adjudication'));
        } else {
            expect(errorSpy).not.toHaveBeenCalled();
        }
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
    });

    // ── #763 follow-on (1): the converted-hit persisted-record rewrite ──────
    // The roll-time persistence (attackPostProcessing.storeCampaignLastAttack /
    // storeLastAttackRoll) stamped hit:false before the popup existed; without
    // the rewrite every "after you hit" rider (Stunning Strike gate,
    // cunningStrike sneak dice) denies a legitimate converted hit. The landed
    // Stroke of Luck / Boon of Combat Prowess shape — the seam calls the shared
    // helper on a FLIPPED conversion only.

    it('a converted hit rewrites the stale hit:false last-attack records — the hit-rider gates stop denying the converted hit', async () => {
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', dieValue: 5, logEntries: [] });
        const staleCampaign = { attackerName: CHAR, targetName: 'Goblin', d20: 12, bonus: 3, total: 15, hit: false };
        const staleRoll = { attackerName: CHAR, targetName: 'Goblin', d20: 12, hit: false };
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'lastAttack') return staleCampaign;
            if (name === CHAR && key === 'lastAttackRoll') return staleRoll;
            return undefined;
        });
        const { result } = runStandalone();

        await result;

        // 12 + 3 + 5 = 20 = AC → flipped hit → both records rewritten with the
        // exact conversion shape (hit:true + missConverted marker + the
        // converting feature — the original honest d20/total fields stay).
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', {
            ...staleCampaign, hit: true, missConverted: true, convertedBy: 'Precision Attack',
        }, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith(CHAR, 'lastAttackRoll', {
            ...staleRoll, hit: true, missConverted: true, convertedBy: 'Precision Attack',
        }, CAMPAIGN);
    });

    // ── #763 follow-on (2): the MODE-SELECTED base die ──────────────────────
    // The producer stamps BOTH raw dice under advantage/disadvantage
    // (buildPopupData — rolls: [r1, r2]); rolls[0] can be the discarded one.
    // The conversion must adjudicate on the same face the popup displays and
    // recomputes (DiceRollResult.computed.js computeFinalRoll).

    it('reads the MODE-SELECTED d20 — the advantage popup converts on the higher die, not rolls[0]', async () => {
        executeAttackRiderManeuver.mockResolvedValue({ type: 'popup', dieValue: 5, logEntries: [] });
        // rolls[0] = 5 would fabricate 5 + 3 + 5 = 13 and keep a legitimate
        // converted hit a miss; the mode-selected face is 17 → 17 + 3 + 5 = 25 = AC.
        const advPopup = { ...MISS_POPUP, rolls: [5, 17], forcedMode: 'advantage', targetAc: 25, effectiveAc: 25 };
        const { setPopupHtml, result } = runStandalone({ popupHtml: advPopup });

        const resolved = await result;

        expect(resolved).toEqual({
            formula: null, total: 0, rolls: [],
            isMissResult: true, hit: true,
            description: 'Precision Attack: Added 5 to the attack roll (17 + 3 + 5 = 25). The attack now hits!',
        });
        expect(setPopupHtml).toHaveBeenCalledWith({
            ...advPopup, hit: true, total: 25, isNatural20: false,
            superiorityDieAdded: 5, originalTotal: 20, originalD20: 17,
        });
    });
});

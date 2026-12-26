// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Evasive Footwork / bonus-action executor lane — direct-import suite for
// executeBonusActionManeuver (executeActionManeuvers.js). MN-007 Evasive
// Footwork's FULL leg contract rides ONE execution (die spend, exact-key
// baitAndSwitch* trio, appended no_opportunity_attacks te + both expiry
// clocks, Disengage event, popup + returned log envelope — never POSTed);
// the targetless popup rule, the no-dice exhaustion gate (W13=A refusal row)
// and the maneuver-not-found guard round it out. MN-008 Feinting-Attack pins
// the B5-11 round-threaded appliedRound (bottom describe).
// Canonical popup strings live in combatSuperiorityUtils.test.js — contain-checks
// only here. Die-size fallback (rollExpression null) is owned by
// combatSuperiorityActionManeuvers.test.js; Rally (buildRallyModal/gateRallyAllies
// in this source) is owned by executeActionManeuvers.rally.test.js (the twin copy
// in executeManeuver.js is pinned by combatSuperiorityHandlerManeuver-modals —
// neither is covered here); Riposte canon is executeActionManeuvers.riposte.test.js;
// Parry lane is executeActionManeuvers.parry.mn013.test.js. The executeManeuver.js
// RUNNER twin of the ac_bonus_disengage leg is pinned in
// combatSuperiorityHandlerManeuver-attack.test.js, which delegates this seam
// back here.
// Deterministic: mock runtime router, fixed rollExpression returns, turn-based rounds.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeBonusActionManeuver } from './executeActionManeuvers.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { loadManeuvers } from '../../../ui/dataLoader.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => [
        { name: 'Evasive Footwork', description: 'As a Bonus Action, take the Disengage action and gain AC.', actionType: 'bonus_action', effect: 'ac_bonus_disengage', dieExpression: 'superiority_die' },
        { name: 'Feinting Attack', description: 'You feint to deceive your target, making the next attack against it more likely to succeed.', actionType: 'bonus_action', effect: 'advantage_and_damage', dieExpression: 'superiority_die' },
    ]),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    // PP173/#402: the Disengage-event stamp (common/disengageEvent.js) reads
    // the SYNC cached board for the record's round — cold cache → null →
    // round 1 (the documented degradation, pinned in disengageEvent.test.js).
    getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [] }),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn().mockReturnValue({ total: 5 }),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => 8),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(async () => {}),
}));

const makePlayerStats = () => ({
    name: 'EvasiveFighter',
    level: 5,
    rules: '2024',
    automation: { passives: [] },
});

const mockRuntime = (overrides = {}) => {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (overrides[key] !== undefined) return overrides[key];
        return null;
    });
};

describe('executeBonusActionManeuver — MN-007 Evasive Footwork', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime({ superiorityDice: 4 });
    });

    // The full leg contract in ONE execution (the executeManeuver.js runner twin
    // consolidated identically in combatSuperiorityHandlerManeuver-attack.test.js).
    //
    // Owner-rider B4-7b (Charter Class-C AUTO-WAVE — B4-7 follow-on #1,
    // disengage-state family completion 2026-12-20): Evasive Footwork's RAW IS
    // "take the Disengage action" (2024 maneuvers.json ac_bonus_disengage), so
    // the no_opportunity_attacks STATE rides alongside the event on the #839
    // base-click rider shape — byte-mirror of the verified
    // bonusActionChoiceHandler.grantDisengage lane (CLA-067). The te is what RAW
    // OA enforcement consumes (opportunityTrigger / CharReactions
    // buildProtectedRefusal); the event stays the Guardian disjunct's own read
    // path. UNCONDITIONAL within the leg (a gated skip = the Class-A silent-
    // fail-open shape).
    it('applies the whole leg in ONE execution: die spend, AC trio, appended OA te + remove clock, clear clock, Disengage event, popup + returned log entry (never POSTed)', async () => {
        const existingRow = { target: 'ExistingRow', source: 'Step of the Wind', effect: 'no_opportunity_attacks', duration: 'until_start_of_next_turn' };
        mockRuntime({ superiorityDice: 4, targetEffects: [existingRow] });
        const playerStats = makePlayerStats();

        const result = await executeBonusActionManeuver({ name: 'Evasive Footwork' }, playerStats, 'test-campaign', 'Evasive Footwork');

        // Non-picker effect → the die is spent at handle time (4 → 3) and the
        // canonical temporary-AC surface is stamped (the rolled face + the
        // maneuver as the display source).
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', 3, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'baitAndSwitchActive', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'baitAndSwitchBonus', 5, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'baitAndSwitchSource', 'Evasive Footwork', 'test-campaign');
        // The creature-anchored clear clock.
        expect(addExpiration).toHaveBeenCalledWith({ attackerName: 'EvasiveFighter', targetName: 'EvasiveFighter', effects: [{ type: 'bait_and_switch_clear' }], campaignName: 'test-campaign', rounds: undefined, expireOnCreatureName: 'EvasiveFighter' });
        // B4-7b Face 1 — the canonical self-target te row APPENDED through the
        // canonical bucket seam (forwarded to setRuntimeValue; the pre-existing
        // row SURVIVES — alongside, never replacing).
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
            existingRow,
            { target: 'EvasiveFighter', source: 'Evasive Footwork', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ], 'test-campaign');
        // Face 2 — the single expiry clock: remove_target_effect at turn start.
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'EvasiveFighter',
            targetName: 'EvasiveFighter',
            effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Evasive Footwork', target: 'EvasiveFighter' }],
            campaignName: 'test-campaign',
            rounds: undefined,
            expireOnCreatureName: 'EvasiveFighter',
        });
        // PP173/#402: the Disengage-action EVENT — RAW "take the Disengage
        // action" (the 2024 Sentinel Guardian disjunct's read path), stamped
        // ALONGSIDE the state writes above (common/disengageEvent.js;
        // cold-cache round 1).
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastDisengageAction', expect.objectContaining({
            creatureName: 'EvasiveFighter',
            sourceName: 'Evasive Footwork',
            round: 1,
        }), 'test-campaign');
        // The popup carries the RAW outcome copy.
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('You take the Disengage action and gain +5 AC until the start of your next turn.');
        // Log-envelope contract — the runner flushes the RETURNED entries; the
        // executor never POSTs them itself (no duplicate log).
        expect(addEntry).not.toHaveBeenCalled();
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0]).toMatchObject({
            type: 'ability_use',
            characterName: 'EvasiveFighter',
            abilityName: 'Evasive Footwork',
        });
        expect(result.logEntries[0].description).toContain('Used Evasive Footwork as a bonus action. Rolled d8 for 5.');
    });

    it('omits "Target:" from popup and log even when a target is selected (targetless effect)', async () => {
        resolveTarget.mockResolvedValueOnce({ target: { name: 'Goblin' } });
        const playerStats = makePlayerStats();
        const result = await executeBonusActionManeuver({ name: 'Evasive Footwork' }, playerStats, 'test-campaign', 'Evasive Footwork');

        expect(result.type).toBe('popup');
        expect(result.payload.description).not.toContain('Target:');
        expect(result.logEntries[0].description).not.toContain('Target:');
    });

    // S262 (refusal-row family closure — Class C family extension): the
    // bonus-action press-time exhaustion gate is a genuine Face-D denial —
    // economy exhausted AT PRESS, before the roll and spend (both sit below).
    // Token 'no_dice_remaining' REUSED — this file's landed confirm-spend twin
    // + the S258 reaction pool-0 gate are the maneuver-specific canon. Row
    // before the unchanged popup, nothing spent, nothing rolled.
    it('refuses with zero roll, spend or state when no superiority dice remain — W13=A row + popup', async () => {
        mockRuntime({ superiorityDice: 0 });
        const playerStats = makePlayerStats();
        const result = await executeBonusActionManeuver({ name: 'Evasive Footwork' }, playerStats, 'test-campaign', 'Evasive Footwork');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No Superiority Dice remaining');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'evasive_footwork_refused',
            reason: 'no_dice_remaining',
            characterName: 'EvasiveFighter',
            abilityName: 'Evasive Footwork',
            description: 'Evasive Footwork refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
            timestamp: expect.any(Number),
        });
    });

    it('returns the not-found popup without rolling or spending when the maneuver is not in the loaded list', async () => {
        loadManeuvers.mockResolvedValueOnce([]);
        const playerStats = makePlayerStats();
        const result = await executeBonusActionManeuver({ name: 'Evasive Footwork' }, playerStats, 'test-campaign', 'Evasive Footwork');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('not found');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

// B5-11 canonical-read family completion (#889 — the executeActionManeuvers.js
// advantage_and_damage Feinting-Attack twin of the weaponMasteryHandler Vex/Sap
// stamps and the executeManeuver.js applyAdvantageAndDamage copy, both threaded
// in the same shape): the te row's appliedRound stamp is the CAMPAIGN-THREADED
// round read. The argument-aware mock mirrors production exactly: threaded →
// round 3; unthreaded → the constant-1 fallback (combatData.js:80/:113 —
// getCombatSummary(undefined) is null). Pre-fix the unthreaded stamp resolved 1
// and the appliedRound pin fails honestly.
describe('executeBonusActionManeuver — MN-008 Feinting Attack (B5-11 round-threaded appliedRound)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime({ superiorityDice: 4 });
    });

    it('stamps the self next_attack_advantage te with the campaign-threaded round and arms the 2-round expiry clock', async () => {
        vi.mocked(getCurrentCombatRound).mockImplementation((cn) => (cn ? 3 : 1));
        resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
        const playerStats = makePlayerStats();

        const result = await executeBonusActionManeuver({ name: 'Feinting Attack' }, playerStats, 'test-campaign', 'Feinting Attack');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Advantage on your next attack roll');
        // The target-name branch's POSITIVE side (advantage_and_damage ∉
        // BONUS_TARGETLESS_EFFECTS): the resolved target rides the popup — the
        // complement of the targetless negative pin in the describe above.
        expect(result.payload.description).toContain('Target: Goblin.');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'feintingAttackDieValue', 5, 'test-campaign');
        // The canonical self-target te row through writeTargetEffectsBucket —
        // exact append (forwarded to setRuntimeValue), appliedRound = the
        // threaded round 3 (NEVER the constant 1 an unthreaded read resolves).
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [{
            target: 'EvasiveFighter',
            source: 'Feinting Attack',
            effect: 'next_attack_advantage',
            vexTarget: 'Goblin',
            value: null,
            duration: 'until_end_of_turn',
            appliedRound: 3,
        }], 'test-campaign');
        expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign'); // never ()
        // The single until-end-of-turn expiry clock rides the expiration queue
        // (its own threaded appliedRound stamp — expirationQueue.js:32).
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'EvasiveFighter',
            targetName: 'EvasiveFighter',
            effects: [{ type: 'remove_target_effect', effectKey: 'next_attack_advantage', source: 'Feinting Attack', target: 'EvasiveFighter' }],
            campaignName: 'test-campaign',
            rounds: 2,
        });
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].abilityName).toBe('Feinting Attack');
    });
});

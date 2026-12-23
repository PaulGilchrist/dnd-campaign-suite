// @maintained-by-ai 2026-10-15: 2026-10-15
// executeManeuver.js lane — the pending-prompt executor's own RUNNER_STEPS
// effect branches: ally_movement / attack_roll_bonus / secondary_damage
// (no-candidates popup; chooser + stash pinned in executeManeuver.mn018) /
// ac_bonus_disengage / dash_and_damage / advantage_and_damage (MN-008) and
// the executor-level Relentless free-roll wiring (rollManeuverDie internals
// pinned in combatSuperiorityUtils + combatSuperiorityHandlerUtils).
// Condition/save outcomes and the popup+logEntries+expend envelope are NOT
// duplicated here — combatSuperiorityHandlerManeuver-conditions owns them via
// the same entry. AttackRider string twins live in that lane's own file.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeManeuver } from './combatSuperiorityHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../../services/ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => {
    // fixpass #1281 (S245): the 5e Evasive Footwork row — the 2014 mechanic
    // (movement-attached AC bonus, NO Disengage; effect ac_bonus_while_moving).
    // A DISTINCT row from the 2024 ac_bonus_disengage twin in the default list
    // (same maneuver name, different ruleset file — production loads one file
    // per ruleset; the mock is rules-aware so both faces stay pinnable here).
    const MANEUVERS_5E = [
        { name: 'Evasive Footwork', effect: 'ac_bonus_while_moving', actionType: 'movement', dieExpression: 'superiority_die' },
    ];
    const MANEUVERS_2024 = [
        { name: 'Trip Attack', effect: 'prone', trigger: 'weapon_attack_hit', saveType: 'STR', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Pushing Attack', effect: 'push', trigger: 'weapon_attack_hit', saveType: 'STR', value: 15, damageBonus: true, actionType: 'attack_rider' },
        { name: 'Goading Attack', effect: 'goad', trigger: 'weapon_attack_hit', saveType: 'WIS', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Disarming Attack', effect: 'disarm', trigger: 'weapon_attack_hit', saveType: 'STR', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Menacing Attack', effect: 'frightened', trigger: 'weapon_attack_hit', saveType: 'WIS', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Distracting Strike', effect: 'distracting_strike_advantage', trigger: 'weapon_attack_hit', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Maneuvering Attack', effect: 'ally_movement', trigger: 'weapon_attack_hit', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Precision Attack', effect: 'attack_roll_bonus', trigger: 'attack_roll_miss', actionType: 'attack_rider' },
        { name: 'Sweeping Attack', effect: 'secondary_damage', trigger: 'melee_weapon_attack_hit', damageBonus: false, actionType: 'attack_rider' },
        { name: 'Evasive Footwork', effect: 'ac_bonus_disengage', actionType: 'bonus_action' },
        { name: 'Feinting Attack', effect: 'advantage_and_damage', actionType: 'bonus_action' },
        { name: 'Lunging Attack', effect: 'dash_and_damage', actionType: 'bonus_action' },
        { name: 'Rally', effect: 'temp_hp', actionType: 'bonus_action', extraHpExpression: '1d4' },
        { name: "Commander's Strike", effect: null, actionType: 'grant_attack' },
        { name: 'Bait and Switch', effect: 'ac_bonus_and_swap', actionType: 'movement' },
        { name: 'Ambush', actionType: 'skill_check', skills: ['Stealth'], initiativeBonus: true, dieExpression: 'superiority_die' },
        { name: 'Tactical Assessment', actionType: 'skill_check', skills: ['Insight'], ability: 'Wisdom', dieExpression: 'superiority_die' },
        { name: 'Commanding Presence', actionType: 'skill_check', reactionSaveType: 'WIS', reactionEffect: 'disadvantage_next_attack', reactionDuration: 'until_end_of_next_turn' },
        { name: 'Parry', effect: 'damage_reduction', actionType: 'reaction' },
        { name: 'Riposte', effect: 'melee_attack_reaction', actionType: 'reaction' },
    ];
    return {
        loadManeuvers: vi.fn(async (rules) => (rules === '5e' ? MANEUVERS_5E : MANEUVERS_2024)),
        loadWildMagicSurgeTable: vi.fn(async () => []),
    };
});

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    // PP173/#402: the Disengage-event stamp (common/disengageEvent.js) reads
    // the SYNC cached board for the record's round — cold cache → null →
    // round 1 (the documented degradation, pinned in disengageEvent.test.js).
    getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin' }] }),
}));

vi.mock('../../../../services/automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue({ target: { name: 'Goblin' } }),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 4 })),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => {
        if (expr === 'superiority_die') return 8;
        if (expr === '1d6') return 6;
        return expr;
    }),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 15),
    createSaveListener: vi.fn(() => ({
        promise: Promise.resolve({ success: false }),
    })),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 4 })),
}));

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(() => 5),
    rangeToFeet: vi.fn((range) => {
        if (range === '5_ft') return 5;
        if (range === '8_ft') return 8;
        return 5;
    }),
}));

vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const SELECTION_KEY = 'BattleMasterManeuvers_selection';

const makePlayerStats = (overrides = {}) => ({
    name: 'TestFighter',
    proficiency: 3,
    abilities: [
        { name: 'STR', bonus: 4 },
        { name: 'DEX', bonus: 2 },
        { name: 'CON', bonus: 1 },
        { name: 'INT', bonus: 0 },
        { name: 'WIS', bonus: 0 },
        { name: 'CHA', bonus: 0 },
    ],
    level: 5,
    rules: '2024',
    attacks: [{ name: 'Longsword', weaponType: 'melee', damage: '1d8+4', damageType: 'slashing' }],
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

/* ------------------------------------------------------------------ */
/*  executeManeuver — attack/bonus action effects                      */
/* ------------------------------------------------------------------ */

describe('executeManeuver — attack/bonus action effects', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // S262 (refusal-row family closure — Class C family extension): the RUNNER
    // press-time exhaustion gate (executeManeuver.js — the non-grant_attack /
    // non-damage_reduction lane) is a genuine Face-D denial — economy exhausted
    // AT PRESS, before the roll/spend. Token 'no_dice_remaining' REUSED — the
    // maneuver lane's landed confirm-spend twin (executeActionManeuvers.js:80)
    // + the S258 reaction pool-0 gate. This runner gate had NO no-dice pin
    // before; added strongest-form.
    it('refuses with zero spend when no superiority dice remain', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 0;
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Trip Attack'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No Superiority Dice remaining');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'trip_attack_refused',
            reason: 'no_dice_remaining',
            characterName: 'TestFighter',
            abilityName: 'Trip Attack',
            description: 'Trip Attack refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
            timestamp: expect.any(Number),
        });
    });

    it('handles ally_movement effect', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Maneuvering Attack'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Maneuvering Attack'
        );

        expect(result.payload.description).toContain('Reaction to move');
    });

    it('handles attack_roll_bonus effect', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Precision Attack'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Precision Attack'
        );

        expect(result.payload.description).toContain('Add 4 to the attack roll');
    });

    it('handles secondary_damage effect', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Sweeping Attack'];
            // Class A #1098 (MN-018): the open leg validate-firsts the ORIGINAL
            // attack's damageType — a typeless lastAttack refuses before the
            // candidates gate. This test owns the NO-CANDIDATES popup contract,
            // so it stamps a healthy lastAttack (the retired `|| 'Slashing'`
            // tail let the pre-fix fixture slide through without one).
            if (key === 'lastAttack') return { hit: true, damageType: 'slashing', targetName: 'Goblin', d20Roll: 15, bonus: 7, total: 22 };
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Sweeping Attack'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toMatch(/No other creature is within 5 feet of Goblin/);
    });

    it('handles ac_bonus_disengage effect', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Evasive Footwork'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Evasive Footwork'
        );

        expect(result.payload.description).toContain('Disengage action');
        expect(result.payload.description).toContain('+4 AC');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'baitAndSwitchActive', true, 'test-campaign');
        // PP173/#402: the Disengage-action EVENT — RAW "take the Disengage
        // action" (the 2024 Sentinel Guardian disjunct's read path), stamped
        // ALONGSIDE the baitAndSwitch state writes (common/disengageEvent.js;
        // cold-cache round 1).
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastDisengageAction', expect.objectContaining({
            creatureName: 'TestFighter',
            sourceName: 'Evasive Footwork',
            round: 1,
        }), 'test-campaign');
    });

    // Owner-rider B4-7b (Charter Class-C AUTO-WAVE — B4-7 follow-on #1,
    // disengage-state family completion 2026-12-20): the pending-prompt RUNNER
    // seam of Evasive Footwork — RAW "take the Disengage action" (2024
    // maneuvers.json ac_bonus_disengage) — writes the no_opportunity_attacks
    // STATE alongside the event (byte-mirror of the verified
    // bonusActionChoiceHandler.grantDisengage lane; the bonus-action seam in
    // executeActionManeuvers.test.js pins the identical contract). The te is
    // what RAW OA enforcement consumes (opportunityTrigger / CharReactions
    // buildProtectedRefusal); UNCONDITIONAL within the leg (a gated skip = the
    // Class-A silent-fail-open shape).
    it('B4-7b: ac_bonus_disengage writes the self no_opportunity_attacks te + single expiry clock alongside the event', async () => {
        const existingRow = { target: 'ExistingRow', source: 'Step of the Wind', effect: 'no_opportunity_attacks', duration: 'until_start_of_next_turn' };
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Evasive Footwork'];
            if (key === 'targetEffects') return [existingRow];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Evasive Footwork'
        );

        expect(result.payload.description).toContain('Disengage action');
        // Face 1 — the canonical self-target te row APPENDED through the
        // canonical bucket seam (forwarded to setRuntimeValue; the pre-existing
        // row SURVIVES — alongside, never replacing).
        expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
            existingRow,
            { target: 'TestFighter', source: 'Evasive Footwork', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ], 'test-campaign');
        // Face 2 — the single expiry clock: remove_target_effect at turn start.
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestFighter',
            targetName: 'TestFighter',
            effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Evasive Footwork', target: 'TestFighter' }],
            campaignName: 'test-campaign',
            rounds: undefined,
            expireOnCreatureName: 'TestFighter',
        });
        // Alongside, never replacing: the baitAndSwitch AC write + the event
        // stamp still land (the rider ADDS state; it replaces nothing).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'baitAndSwitchActive', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastDisengageAction', expect.objectContaining({
            creatureName: 'TestFighter',
            sourceName: 'Evasive Footwork',
            round: 1,
        }), 'test-campaign');
    });

    // S245 (#1281) — 2014 Evasive Footwork (the 5e maneuvers.json row, the
    // rules-aware mock's '5e' face): BOOK "When you move, you can expend one
    // superiority die, rolling the die and adding the number rolled to your AC
    // until you stop moving." The modal Use flow (executeManeuver RUNNER_STEPS)
    // stamps the app's canonical temporary-AC surface (the baitAndSwitch trio)
    // + the creature-anchored bait_and_switch_clear clock (the holder's next
    // turn start — the shortest observable automatic seam; the book's "until
    // you stop moving" boundary is GM-observed, no app observer). NO Disengage
    // event/state — the 2014 movement mechanic is not the 2024 twin. The
    // movement-lane twin (executeMovementManeuver) is pinned in
    // combatSuperiorityMovementManeuvers.test.js.
    it('S245: 5e Evasive Footwork (ac_bonus_while_moving) stamps the AC trio + clear clock, targetless description, NO Disengage event/state', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Evasive Footwork'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats({ rules: '5e' }),
            'test-campaign',
            'Evasive Footwork'
        );

        expect(result.type).toBe('popup');
        // Book-true duration wording; TARGETLESS — no "Target: Goblin." suffix
        // (the effect is in NO_TARGET_SUFFIX_EFFECTS; the mutant that drops it
        // fails this exact-string pin).
        expect(result.payload.description).toBe('Evasive Footwork: Rolled d8 for 4. You add 4 to your AC until you stop moving.');

        // The canonical AC-bonus surface: the trio stamped with the ROLLED face
        // + the maneuver as the display source (CharSummary AC badge copy).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'baitAndSwitchActive', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'baitAndSwitchBonus', 4, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'baitAndSwitchSource', 'Evasive Footwork', 'test-campaign');

        // The single clear clock: bait_and_switch_clear, creature-anchored on
        // the holder (the Bait and Switch 2024 leg's byte-shape).
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestFighter',
            targetName: 'TestFighter',
            effects: [{ type: 'bait_and_switch_clear' }],
            campaignName: 'test-campaign',
            rounds: undefined,
            expireOnCreatureName: 'TestFighter',
        });

        // The die is spent at handle time (not a picker effect).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');

        // CONTRAST (2014 vs 2024): NO Disengage-action event stamp, NO
        // targetEffects write — neither belongs to the 2014 movement mechanic
        // (the 2024 ac_bonus_disengage leg above stamps BOTH; a mutant that
        // copies them into this branch fails here).
        expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'lastDisengageAction', expect.anything(), 'test-campaign');
        expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.anything(), 'test-campaign');
    });

    it('handles dash_and_damage effect', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Lunging Attack'];
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Lunging Attack'
        );

        expect(result.payload.description).toContain('Dash action');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'lungingAttackDieValue', 4, 'test-campaign');
    });

    it('uses Relentless when passive exists and not used this round', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 0;
            if (key === SELECTION_KEY) return ['Trip Attack'];
            if (key === 'relentlessUsedRound') return undefined;
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Trip Attack', automation: { type: 'combat_superiority' } },
            makePlayerStats({
                automation: { passives: [{ type: 'passive_rule', effect: 'relentless' }] },
            }),
            'test-campaign',
            'Trip Attack'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Relentless');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'relentlessUsedRound', { round: 1, activeCreature: 'TestFighter' }, 'test-campaign');
    });

    it('MN-008: Feinting Attack — regression test for advantage_and_damage effect', async () => {
        // B5-11 flip (#889 family completion — the executeManeuver.js
        // applyAdvantageAndDamage twin of the weaponMasteryHandler Vex/Sap
        // stamps): the appliedRound stamp is the CAMPAIGN-THREADED read. The
        // argument-aware mock mirrors production exactly: threaded → round 3;
        // unthreaded → the constant-1 fallback (combatData.js:80/:113 —
        // getCombatSummary(undefined) is null). Pre-fix the unthreaded stamp
        // resolved 1 and the appliedRound pin below fails honestly.
        vi.mocked(getCurrentCombatRound).mockImplementation((cn) => (cn ? 3 : 1));
        const mockTargetEffects = [];
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Feinting Attack'];
            if (key === 'targetEffects') return mockTargetEffects;
            return undefined;
        });

        const result = await executeManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Feinting Attack'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Advantage on your next attack roll');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'feintingAttackDieValue', 4, 'test-campaign');

        const targetEffectsCalls = setRuntimeValue.mock.calls.filter(
            call => call[1] === 'targetEffects'
        );
        expect(targetEffectsCalls.length).toBeGreaterThan(0);
        const lastTargetEffectCall = targetEffectsCalls[targetEffectsCalls.length - 1];
        const newEffect = lastTargetEffectCall[2].slice(-1)[0];
        expect(newEffect.effect).toBe('next_attack_advantage');
        expect(newEffect.target).toBe('TestFighter');
        expect(newEffect.vexTarget).toBe('Goblin');
        expect(newEffect.duration).toBe('until_end_of_turn');
        // B5-11 (#889 family): the campaign-threaded round, never the constant 1.
        expect(newEffect.appliedRound).toBe(3);
        expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign'); // never ()

        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].characterName).toBe('TestFighter');
        expect(result.logEntries[0].abilityName).toBe('Feinting Attack');
    });
});

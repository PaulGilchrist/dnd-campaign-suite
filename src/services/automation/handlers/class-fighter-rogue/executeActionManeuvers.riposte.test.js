// @maintained-by-ai 2026-10-15
// MN-017: Riposte trigger gates — gated arm-then-row (CLA-297/CLA-310 house standard)
// Canonical riposte executor suite: gates, latches, economy, no-side-effect refusals.
// Popup copy is canonically pinned in combatSuperiorityUtils.test.js — assert fragments here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeReactionManeuver } from './executeActionManeuvers.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
    setRuntimeBatch: vi.fn(),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => [
        { name: 'Riposte', description: 'Make a melee attack against the attacker.', actionType: 'reaction', effect: 'melee_attack_reaction', trigger: 'melee_attack_miss', dieExpression: 'superiority_die' },
    ]),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'EvasiveFighter' }, { name: 'Thug 1' }], round: 1, activeCreatureName: 'Thug 1' }),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn().mockReturnValue({ total: 7 }),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => 12),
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

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

const makePlayerStats = () => ({
    name: 'EvasiveFighter',
    level: 18,
    rules: '2024',
    attacks: [{ name: 'Shortsword', type: 'Action', hitBonus: 9, damage: '1d6+4', damageType: 'Piercing', range: 5 }],
    automation: { passives: [] },
});

const missTrigger = {
    // #803 rollType gate (ruling 2026-12-19 :1119): Riposte is an attack-only
    // lane, so the canonical trigger fixture is an attack record (a MISS is still
    // an attack roll — hit:false, rollType:'attack').
    attackEvent: { rollType: 'attack', attackerName: 'Thug 1', targetName: 'EvasiveFighter', hit: false, weaponType: 'melee', d20: 2, bonus: 3 },
    attackerName: 'Thug 1',
    targetName: 'EvasiveFighter',
    totalDamage: 0,
};

function mockKeys(extra = {}) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key in extra) return extra[key];
        if (key === 'superiorityDice') return 6;
        return null;
    });
}

// S253 (Class D refusal-row family): strongest-form pin for a Riposte
// trigger-gate W13=A refusal row — exact token/why/stamps. The why rides the
// popup copy first-letter-lowercased (single source); "Nothing spent." stays
// honest (every gated refusal precedes the die roll, spend and stamp).
function expectRiposteRefusalRow(reason, why) {
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'automation',
        automationType: 'riposte_refused',
        reason,
        characterName: 'EvasiveFighter',
        abilityName: 'Riposte',
        description: `Riposte refused: ${why} Nothing spent.`,
        timestamp: expect.any(Number),
    });
}

describe('executeReactionManeuver — MN-017 Riposte gates', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        findLastAttack.mockResolvedValue({ ...missTrigger });
        isWithinRange.mockResolvedValue(true);
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'EvasiveFighter' }, { name: 'Thug 1' }], round: 1, activeCreatureName: 'Thug 1' });
        mockKeys();
    });

    it('accepted riposte on valid melee miss: pool --, pending armed, attack vs attacker, latches stamped, ability_use log entry', async () => {
        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('attack_roll');
        expect(result.payload.targetName).toBe('Thug 1');
        expect(result.payload.attack.name).toBe('Shortsword');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', 5, 'test-campaign');
        // MN-017 Defect 1 fix: die arm + both latches land in ONE merged batch.
        expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
        expect(setRuntimeBatch).toHaveBeenCalledWith('EvasiveFighter', {
            pendingRiposteDieValue: 7,
            _Riposte_appliedAttack: 'd20:2+3:Thug 1',
            _Riposte_usedRound: 1,
        }, 'test-campaign');
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].description).toContain('Riposte (Reaction)');
        expect(result.logEntries[0].description).toContain('Thug 1');
        expect(result.logEntries[0].targetName).toBe('Thug 1');
    });

    it('refuses with no recent attack: no roll, no spend, no stamp — W13=A refusal row + popup', async () => {
        findLastAttack.mockResolvedValue({ attackEvent: null, attackerName: null, targetName: null, totalDamage: 0 });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No recent attack found');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // The W13=A row rides addEntry — the popup's own logEntries stays empty.
        expect(result.logEntries).toBeUndefined();
        expectRiposteRefusalRow('no_recent_attack', 'riposte: No recent attack found. Riposte triggers when a creature misses you with a melee attack roll.');
    });

    it.each([
        { label: 'save record', rollType: 'save' },
        { label: 'spell-save record', rollType: 'spell-save' },
        { label: 'record with no rollType (fail-closed)', rollType: undefined },
    ])('refuses a $label against the holder at the #803 rollType gate — no roll, no spend', async ({ rollType }) => {
        // The save lane stamps attackerName + targetName, so a non-attack record
        // against the holder must refuse at the rollType face (not reach the hit
        // check). Fail-closed on a missing rollType.
        findLastAttack.mockResolvedValue({
            attackEvent: { rollType, attackerName: 'Thug 1', targetName: 'EvasiveFighter', hit: false, weaponType: 'melee', d20: 2, bonus: 3 },
            attackerName: 'Thug 1',
            targetName: 'EvasiveFighter',
            totalDamage: 0,
        });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No recent attack found');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(result.logEntries).toBeUndefined();
        // S253: the #803 non-attack-stamp face shares gate 1's one refusal face
        // → the same 'no_recent_attack' W13=A row as the missing record.
        expectRiposteRefusalRow('no_recent_attack', 'riposte: No recent attack found. Riposte triggers when a creature misses you with a melee attack roll.');
    });

    it('refuses when holder was not the target of the last attack', async () => {
        findLastAttack.mockResolvedValue({ ...missTrigger, attackEvent: { ...missTrigger.attackEvent, targetName: 'HexWarlock' }, targetName: 'HexWarlock' });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('You were not the target of the last attack');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expectRiposteRefusalRow('not_target_of_last_attack', 'you were not the target of the last attack (HexWarlock was). Riposte only triggers when a creature misses you.');
    });

    it('refuses self-trigger (stale self-overwritten lastAttack)', async () => {
        findLastAttack.mockResolvedValue({ ...missTrigger, attackEvent: { ...missTrigger.attackEvent, attackerName: 'EvasiveFighter' }, attackerName: 'EvasiveFighter' });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('you cannot attack yourself');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expectRiposteRefusalRow('self_attack', 'riposte: you cannot attack yourself — the triggering attack must come from another creature.');
    });

    it('refuses when the last attack HIT (hit !== false)', async () => {
        findLastAttack.mockResolvedValue({ ...missTrigger, attackEvent: { ...missTrigger.attackEvent, hit: true }, totalDamage: 5 });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('was not a miss');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // 'not_a_miss' MINTED — the fleet 'attack_missed' is the hit-required
        // direction; this gate is the mirror (a miss is owed, the attack hit).
        expectRiposteRefusalRow('not_a_miss', 'the last attack against you was not a miss. Riposte triggers only when a creature misses you with a melee attack roll.');
    });

    it('refuses a ranged triggering attack (weaponType ranged)', async () => {
        findLastAttack.mockResolvedValue({ ...missTrigger, attackEvent: { ...missTrigger.attackEvent, weaponType: 'ranged' } });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Ranged attack');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // S256: 'attack_was_ranged' REUSED (reactionDamageHandler.js:247 fleet twin).
        expectRiposteRefusalRow('attack_was_ranged', 'the last attack was a Ranged attack. Riposte triggers only when a creature misses you with a melee attack roll.');
    });

    it('refuses when attacker is out of 5 ft on a mapped combat', async () => {
        isWithinRange.mockResolvedValue(false);

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('not within 5 feet');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // S256: 'out_of_range' REUSED (reactionDamageHandler.js:252 adjacent-attacker twin).
        expectRiposteRefusalRow('out_of_range', 'thug 1 is not within 5 feet of you. Riposte requires the attacker to be adjacent.');
    });

    it("refuses on the holder's own turn (reaction timing)", async () => {
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'EvasiveFighter' }], round: 1, activeCreatureName: 'EvasiveFighter' });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('own turn');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // S256: 'reaction_on_own_turn' MINTED (the mirror of wrathOfTheSea's
        // bonus-action 'not_your_turn' — direction-split, no cross-direction reuse).
        expectRiposteRefusalRow('reaction_on_own_turn', 'riposte is a Reaction — you cannot use it on your own turn.');
    });

    it('refuses a second riposte against the SAME attack instance (attack-instance latch)', async () => {
        mockKeys({ _Riposte_appliedAttack: 'd20:2+3:Thug 1' });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('already riposted this attack roll');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // S256: 'already_riposted_this_attack' MINTED (parry's
        // 'already_parry_this_attack' is the per-attack-latch naming twin).
        expectRiposteRefusalRow('already_riposted_this_attack', 'reaction already used — you have already riposted this attack roll. Your Reaction is spent until your next turn.');
    });

    it('refuses a second riposte in the SAME round on a different attack (reaction economy)', async () => {
        mockKeys({ _Riposte_appliedAttack: 'd20:5+3:Thug 1', _Riposte_usedRound: 1 });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('already used Riposte this round');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // S256: 'already_used_this_round' REUSED (the fleet round-latch canon).
        expectRiposteRefusalRow('already_used_this_round', 'you have already used Riposte this round — your Reaction is spent until your next turn.');
    });

    // corrupt-store FAIL-OPEN LATCH family (fixpass⚠#361 NaN-GATE family
    // precedent, dispatch 2026-12-16): a corrupt stored _Riposte_usedRound coerces
    // to NaN, `NaN === currentRound` is FALSE and the round latch FAILS OPEN
    // (same-round re-use — a DECISION leak, not a NaN write). The guard FAILS
    // CLOSED: loud console.error, defect-naming popup (this lane's refusals are
    // popup-only — no roll, no spend, no stamp, no log), ZERO writes. The finite
    // spent-face pin above stays byte-identical.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an object', {}],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
    ])('corrupt round latch (%s): refuses loudly with zero writes', async (_label, stored) => {
        mockKeys({ _Riposte_usedRound: stored });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('stored round latch is invalid');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[executeActionManeuvers] Refusing Riposte — stored round latch is not a finite number:',
                'EvasiveFighter', '_Riposte_usedRound',
            );
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeBatch).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('re-arms on the next round (round latch cleared at round wrap)', async () => {
        getCombatContext.mockResolvedValue({ creatures: [], round: 2, activeCreatureName: 'Thug 1' });
        findLastAttack.mockResolvedValue({
            attackEvent: { rollType: 'attack', attackerName: 'Thug 1', targetName: 'EvasiveFighter', hit: false, weaponType: 'melee', d20: 7, bonus: 3 },
            attackerName: 'Thug 1',
            targetName: 'EvasiveFighter',
            totalDamage: 0,
        });
        mockKeys({ _Riposte_appliedAttack: 'd20:2+3:Thug 1', _Riposte_usedRound: 1 });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('attack_roll');
        expect(setRuntimeBatch).toHaveBeenCalledWith('EvasiveFighter', expect.objectContaining({ _Riposte_usedRound: 2 }), 'test-campaign');
    });

    it('pool-0 gate popups before any trigger data is consulted: no findLastAttack, no spend', async () => {
        mockKeys({ superiorityDice: 0 });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No Superiority Dice remaining');
        expect(findLastAttack).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // S258 (Class C final sweep): the pool-0 press gate carries the fleet
        // exhaustion row — token REUSED from this file's confirm-spend twin
        // (no_dice_remaining, :80); why rides the popup copy first-letter-
        // lowercased; nothing spent (the gate precedes every roll/spend).
        expectRiposteRefusalRow('no_dice_remaining', 'no Superiority Dice remaining. Recharges on a Short or Long Rest.');
    });

    // S258 (Class C final sweep, #1298 remainder): the counterattack leg with
    // no attack to swing — a genuine Face-D denial AFTER the trigger gates
    // (the press is valid; the holder simply carries no attack). Nothing
    // rolls, spends or stamps; the row copies the reactionDamageHandler.js:1151
    // twin shape (token no_melee_attack_available REUSED).
    it('no melee attack available: refusal row + popup after the trigger gates — no roll, no spend, no stamp', async () => {
        const stats = makePlayerStats();
        stats.attacks = [];

        const result = await executeReactionManeuver({ name: 'Riposte' }, stats, 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No melee attack available');
        expectRiposteRefusalRow('no_melee_attack_available', 'no melee attack available.');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeBatch).not.toHaveBeenCalled();
    });

    it('rolls a free Relentless d8 without spending a die on a valid trigger', async () => {
        const stats = makePlayerStats();
        stats.automation.passives = [{ type: 'passive_rule', effect: 'relentless' }];
        mockKeys({ relentlessUsedRound: null });
        rollExpression.mockReturnValue({ total: 5 });

        const result = await executeReactionManeuver({ name: 'Riposte' }, stats, 'test-campaign', 'Riposte');

        expect(result.type).toBe('attack_roll');
        expect(rollExpression).toHaveBeenCalledWith('1d8');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'relentlessUsedRound', { round: 1, activeCreature: 'EvasiveFighter' }, 'test-campaign');
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', 5, 'test-campaign');
        expect(setRuntimeBatch).toHaveBeenCalledWith('EvasiveFighter', expect.objectContaining({ pendingRiposteDieValue: 5 }), 'test-campaign');
    });

    it('timestamped lastAttack identity is honored for the instance latch', async () => {
        findLastAttack.mockResolvedValue({
            ...missTrigger,
            attackEvent: { ...missTrigger.attackEvent, timestamp: 1234 },
        });
        mockKeys({ _Riposte_appliedAttack: '1234' });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('already riposted this attack roll');
        // S256: the timestamped-identity face shares the instance-latch row.
        expectRiposteRefusalRow('already_riposted_this_attack', 'reaction already used — you have already riposted this attack roll. Your Reaction is spent until your next turn.');
    });

    it('refuses on the holder\'s own turn via __initiative__ authority even when the cs mirror is stale (live defect 2)', async () => {
        // Live 2026-10-09: turn-start gate stamped "7:EvasiveFighter" but
        // combatSummary.activeCreatureName still lagged "Thug 1" → press FIRED.
        getCombatContext.mockResolvedValue({ creatures: [], round: 7, activeCreatureName: 'Bandit 1' });
        mockKeys({ '__initiative__': null });
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === '__initiative__' && key === 'lastAppliedTurnStartCreature') return '7:EvasiveFighter';
            if (key === 'superiorityDice') return 6;
            return null;
        });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('you cannot use it on your own turn');
        // S256: the __initiative__-authority face shares the own-turn row.
        expectRiposteRefusalRow('reaction_on_own_turn', 'riposte is a Reaction — you cannot use it on your own turn.');
        expect(setRuntimeBatch).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), 'test-campaign');
    });

    it('fires when __initiative__ gate names another creature even if the cs mirror stale-shows the holder', async () => {
        getCombatContext.mockResolvedValue({ creatures: [], round: 7, activeCreatureName: 'EvasiveFighter' });
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === '__initiative__' && key === 'lastAppliedTurnStartCreature') return '7:Thug 1';
            if (key === 'superiorityDice') return 6;
            return null;
        });

        const result = await executeReactionManeuver({ name: 'Riposte' }, makePlayerStats(), 'test-campaign', 'Riposte');

        expect(result.type).toBe('attack_roll');
        expect(setRuntimeBatch).toHaveBeenCalledWith('EvasiveFighter', expect.objectContaining({ _Riposte_usedRound: 7 }), 'test-campaign');
    });
});

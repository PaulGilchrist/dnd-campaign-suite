// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-016 Rally lane for executeActionManeuvers.js ONLY — the executeBonusActionManeuver
// temp_hp path: gateRallyAllies refusal (popup + refusal log, zero roll/spend/stamp),
// buildRallyModal payload (allyOptions, extraHp via extraHpExpression, totalHp,
// maneuverName — the confirm-leg refusal-name transport read by
// useCharActionsModalHandlers handleRallyChoiceConfirm), the
// rallyChoice envelope, and Relentless free-roll wiring through this executor.
// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5, #821 remainder item 7):
// the temp_hp open leg ROLLS but spends NOTHING — the spend intent (expendedDie) +
// the rolled face transport via the payload to the picker's confirm leg
// (spendSuperiorityDieOnConfirm); a cancelled pick wastes nothing. The open-time
// exhaustion refusal (nothing rolls) is pinned here; the confirm-leg spend faces
// live in executeActionManeuvers.confirmSpend.test.js + the routing-seam suite.
// Source-dup flags (continuation only, NOT fixed here): buildRallyModal/gateRallyAllies
// twins live in executeManeuver.js — pinned by combatSuperiorityHandlerManeuver-modals;
// the confirm side (executeRallyChoice) is owned by combatSuperiorityChoices — no
// confirm-side coverage here by design. Relentless latch internals are canonical in
// combatSuperiorityUtils.test.js — this lane pins the caller-side wiring only.
// Deterministic: mock runtime router, fixed rollExpression returns, turn-based rounds.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeBonusActionManeuver } from './executeActionManeuvers.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => [
        { name: 'Rally', description: 'Choose an ally to gain temporary hit points.', actionType: 'bonus_action', effect: 'temp_hp', dieExpression: 'superiority_die', extraHpExpression: 'fighter_level / 2' },
    ]),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'EvasiveFighter' }, { name: 'HexWarlock' }] }),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn().mockReturnValue({ total: 7 }),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expression) => (expression === 'fighter_level / 2' ? 9 : 12)),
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

const makePlayerStats = (passives = []) => ({
    name: 'EvasiveFighter',
    level: 18,
    rules: '2024',
    automation: { passives },
});

describe('executeBonusActionManeuver — MN-016 Rally', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'superiorityDice') return 6;
            return null;
        });
    });

    it('returns rallyChoice modal with ally options and die + fighter_level/2 temp HP — ZERO spend at open (W10(a): the face + spend intent transport to confirm)', async () => {
        const playerStats = makePlayerStats();
        const result = await executeBonusActionManeuver({ name: 'Rally' }, playerStats, 'test-campaign', 'Rally');

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('rallyChoice');
        expect(result.payload.allyOptions).toEqual([{ label: 'HexWarlock', value: 'HexWarlock' }]);
        expect(result.payload.dieValue).toBe(7);
        expect(result.payload.extraHp).toBe(9);
        expect(result.payload.totalHp).toBe(16);
        // The confirm leg names its refusal popup from the transported
        // maneuverName (useCharActionsModalHandlers:209-210) — it rides the
        // payload, never a confirm-time guess.
        expect(result.payload.maneuverName).toBe('Rally');
        expect(rollExpression).toHaveBeenCalledWith('1d12');
        // W10(a) spend-on-confirm: the open leg rolls + displays the face but
        // spends NOTHING — a cancelled pick (onSkip is a pure unmount) wastes
        // nothing. The spend intent rides the payload; the picker's confirm leg
        // (spendSuperiorityDieOnConfirm) is the ONE spend leg.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(result.payload.expendedDie).toBe(true);
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].description).toBe('Rally: Choose an ally to gain temporary hit points.');
        expect(result.payload.description).toBe('<b>Rally</b> (Bonus Action)<br/>Rolled d12 for 7.');
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('rolls a free Relentless d8 without expending a die and still returns the picker', async () => {
        rollExpression.mockReturnValue({ total: 5 });
        const playerStats = makePlayerStats([{ type: 'passive_rule', effect: 'relentless' }]);
        const result = await executeBonusActionManeuver({ name: 'Rally' }, playerStats, 'test-campaign', 'Rally');

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('rallyChoice');
        // "use the number instead of expending a Superiority Die" (2024 Battle
        // Master lv15): the free roll is the ONLY roll — the superiority d12 is
        // never rolled.
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(rollExpression).toHaveBeenCalledWith('1d8');
        expect(result.payload.dieValue).toBe(5);
        expect(result.payload.description).toBe('<b>Rally</b> (Bonus Action)<br/>Rolled d8 for 5 (Relentless).');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'relentlessUsedRound', { round: 1, activeCreature: 'EvasiveFighter' }, 'test-campaign');
        // W10(a): the Relentless free roll owes NO die — the spend intent
        // transports as false and the confirm leg applies the face with zero
        // pool writes. ANY superiorityDice write would be a spend, at any value.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(result.payload.expendedDie).toBe(false);
    });

    it('with no Superiority Dice remaining: refusal popup BEFORE anything rolls — zero spend, zero writes (open-time exhaustion gate)', async () => {
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key === 'superiorityDice') return 0;
            return null;
        });
        const playerStats = makePlayerStats();
        const result = await executeBonusActionManeuver({ name: 'Rally' }, playerStats, 'test-campaign', 'Rally');

        expect(result.type).toBe('popup');
        expect(result.payload).toMatchObject({ type: 'automation_info', name: 'Rally' });
        expect(result.payload.description).toBe('Rally: No Superiority Dice remaining. Recharges on a Short or Long Rest.');
        // Gate-at-handle: the honest refusal lands before the roll — nothing
        // rolls, nothing spends, nothing stamps.
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // S262 (refusal-row family closure): the open-time exhaustion gate is a
        // genuine Face-D denial — it now carries the fleet W13=A row (token
        // 'no_dice_remaining' REUSED from the maneuver lane's confirm-spend
        // twin) before the unchanged popup. Flip the old not-called pin to the
        // exact row.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'rally_refused',
            reason: 'no_dice_remaining',
            characterName: 'EvasiveFighter',
            abilityName: 'Rally',
            description: 'Rally refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
            timestamp: expect.any(Number),
        });
    });

    it('with no allies: no roll, no die spend, no Relentless latch — popup + refusal log entry only', async () => {
        const damageUtils = await import('../../../rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValueOnce({ creatures: [{ name: 'EvasiveFighter' }] });
        const playerStats = makePlayerStats([{ type: 'passive_rule', effect: 'relentless' }]);
        const result = await executeBonusActionManeuver({ name: 'Rally' }, playerStats, 'test-campaign', 'Rally');

        expect(result.type).toBe('popup');
        expect(result.payload).toMatchObject({ type: 'automation_info', name: 'Rally' });
        expect(result.payload.description).toBe('Rally: No allies available to receive Rally.');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].description).toBe('Rally: No allies available to receive Rally.');
    });
});

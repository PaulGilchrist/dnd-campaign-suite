// @maintained-by-ai 2026-12-19 — deterministic mocked-seam lane; every external
// module (runtime store, dice, log, damage, findLastAttack, expirations) is mocked,
// so only the Frost's Chill handler composition runs under test and no churn is
// needed unless the Frost's Chill handler contract itself moves.
//
// Seam vs. firesBurn: frostsChill has NO .regression sibling (firesBurn pushed its
// miss / no-damage parser-shape locks to giantAncestry-firesBurn.regression.test.js).
// If such a sibling is ever added for Frost's Chill, it should run the REAL
// findLastAttack parser and own the miss / no-damage refusal table.
//
// Gate refusal branches: the direct lane keeps one refusal pin proving the shared
// frostsChillAttackerGate (a pure pass-through alias of attackerRollGate) is wired
// at the direct entry. (The dispatch-lane happy path + refusal tables retired with
// their dead module — owner ruling 2026-12-19, :648 dead-code-retire.)
//
// Frost's Chill is the one ancestor that rides the shared damage lane AND stamps a
// speed_reduction targetEffect with an attacker-anchored clock (CLA-148: RAW
// "until the start of your next turn" — the code shape below pins current bytes;
// note the authored option description still reads "for 1 minute"), so its
// happy-path pin carries that extra shape.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn((_expr) => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

// Not a tested collaborator: the handler chain loads the real automationService
// module at import time; this factory stubs that deep load only.
vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((_expr) => 5),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    // fixpass#649: async contract — the engine is async (applyDamage.js:1286);
    // a sync mock hides the un-awaited shape (the census class).
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 5, newHp: 15, oldHp: 20, damageReduced: false })),
}));

// Not a tested collaborator: the traits module imports applyHealing at
// module scope (Stone's Endurance lane); this factory keeps that deep load out.
vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => ({ actualHeal: 12, oldHp: 10, newHp: 22 })),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(async () => ({
        // CLA-169: attackerRollGate requires hit===true (CLA-141 lane) — the
        // default trigger must be a valid HIT for hit-triggered ancestry rows.
        attackEvent: { rollType: 'attack', attackerName: 'TestHero', hit: true },
        attackerName: 'TestHero',
        targetName: 'Goblin',
        primaryDamage: 10,
        secondaryDamage: 0,
        totalDamage: 10,
        damageTypes: ['slashing'],
    })),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

import {
    handleFrostsChillDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { makePlayerStats } from './giantAncestry.test.setup.js';

// resetAllMocks restores the factory defaults above (incl. the full-hit findLastAttack
// record) after per-test mockResolvedValue overrides, and clears call counts.
beforeEach(() => { vi.resetAllMocks(); });

function makeUsesMock(usesKey, value) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key === usesKey) return value;
        return null;
    });
}

describe('giantAncestry Frost\'s Chill (mocked findLastAttack seam)', () => {
    describe('handleFrostsChillDirect (frosts_chill automation type)', () => {
        const directAction = {
            name: "Frost's Chill",
            automation: {
                type: 'frosts_chill',
                damage: '1d6',
                damageType: 'Cold',
                condition: 'speed_reduction',
                value: '10_ft',
                trigger: 'hit',
                uses: 'proficiency_bonus',
                recharge: 'long_rest',
                casting_time: '1 action',
            },
        };

        it('derives formula from action.automation, spends an exact-key use, stamps speed_reduction, and logs its own composition', async () => {
            makeUsesMock('frostsChillUses', 3);
            const result = await handleFrostsChillDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload).toEqual({
                type: 'damage',
                name: "Frost's Chill",
                formula: '1d6',
                rolls: [5],
                total: 5,
                finalDamage: 5,
                damageApplied: true,
                targetName: 'Goblin',
                targetOldHp: 20,
                targetCurrentHp: 15,
                damageType: 'Cold',
            });
            expect(rollExpression).toHaveBeenCalledTimes(1);
            expect(rollExpression).toHaveBeenCalledWith('1d6');
            expect(setRuntimeValue).toHaveBeenCalledTimes(2);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'frostsChillUses', 2, 'campaign');
            // Shared speed_reduction te stamped via applySpeedReductionEffect at the direct entry.
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                { target: 'Goblin', source: "Frost's Chill", effect: 'speed_reduction', value: 10, duration: 'until_start_of_next_turn' },
            ], 'campaign');
            expect(addExpiration).toHaveBeenCalledTimes(1);

            // Direct owns its damage-roll log — lowercase 'cold damage', distinct from
            // the shared logAncestryDamageRoll helper's 'Cold damage'.
            expect(addEntry).toHaveBeenCalledWith('campaign', {
                type: 'roll',
                rollType: 'damage',
                characterName: 'TestHero',
                name: "Frost's Chill Damage",
                targetName: 'Goblin',
                damageType: 'Cold',
                total: 5,
                formula: '1d6',
                rolls: [5],
                description: "TestHero used Frost's Chill to deal 5 cold damage to Goblin.",
            });
        });

        it('runs the shared frostsChillAttackerGate at the direct entry with zero spend/te/clock', async () => {
            makeUsesMock('frostsChillUses', 3);
            findLastAttack.mockResolvedValue({
                attackEvent: { rollType: 'attack', hit: true },
                attackerName: 'Orc',
                targetName: 'Goblin',
            });

            const result = await handleFrostsChillDirect(directAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Frost's Chill can only be used after you make an attack. Wait for your turn.");
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A part iv-c: the attacker-mismatch gate now logs through the
            // file's OWN attackerHitRefusal helper (not_your_attack — the token
            // IV-B minted for this exact attacker-mismatch semantics).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                characterName: 'TestHero',
                automationType: 'frosts_chill_refused',
                name: "Frost's Chill",
                description: "Frost's Chill refused — not_your_attack: Frost's Chill can only be used after you make an attack. Wait for your turn.",
            }));
            expect(addExpiration).not.toHaveBeenCalled();
        });
    });
});
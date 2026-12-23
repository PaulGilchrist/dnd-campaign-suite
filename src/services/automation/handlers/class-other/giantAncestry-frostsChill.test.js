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
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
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

        // fixpass#1247 (B5-13 S207 batch 1): the retired `|| 10` tail laundried
        // a FABRICATED −10 ft Speed reduction for a corrupt automation row.
        // Producer census: the one live frosts_chill row authors "10_ft"
        // (2024/races.json:574 — the book's "reduce its Speed by 10 feet"), so
        // a valueless/garbage value is corrupt-only → the handler refuses LOUDLY
        // with the file's defect-popup idiom, ZERO writes (before the uses
        // spend: no spend, no te, no clock, no log, no damage).
        it('a corrupt speed-reduction value refuses loudly — zero spend/te/clock/log/damage (B5-13, fixpass#1247)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('frostsChillUses', 3);
            const corruptAction = {
                name: "Frost's Chill",
                automation: { ...directAction.automation, value: undefined },
            };

            const result = await handleFrostsChillDirect(corruptAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Frost's Chill could not be used — its automation row authors no valid speed-reduction value. Nothing was spent.");
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Frost's Chill automation authors no valid speed-reduction value — refusing to fabricate one (B5-13):",
                undefined,
            );
            consoleError.mockRestore();
        });

        // fixpass#1250 (B5-13 S207 batch 2 — the #1247-H2 follow-on): the
        // retired `damage || '1d6'` / `damageType || 'Cold'` tails FABRICATED
        // game value for a corrupt automation row — the formula is the ROLLED
        // damage input and the type rides applyDamageToTarget's resistance/
        // immunity lanes. Producer census: the sole live frosts_chill row
        // authors BOTH fields (2024/races.json:571-572 — the book's "1d6
        // Cold damage"), so a valueless/garbage field is corrupt-only → the
        // resolver refuses LOUDLY with the defect-popup idiom, ZERO writes
        // (before the uses spend: no spend, no roll, no damage, no te, no
        // clock, no log).
        it('a corrupt damage field refuses loudly — zero roll/spend/te/clock/damage/log (B5-13, fixpass#1250)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('frostsChillUses', 3);
            const corruptAction = {
                name: "Frost's Chill",
                automation: { ...directAction.automation, damage: undefined },
            };

            const result = await handleFrostsChillDirect(corruptAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Frost's Chill could not be used — its automation row authors no valid damage formula or damage type. Nothing was spent.");
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Frost's Chill automation authors no valid damage formula/damage type — refusing to fabricate the roll (B5-13):",
                corruptAction.automation,
            );
            consoleError.mockRestore();
        });

        it('a corrupt damageType field refuses loudly — zero roll/spend/te/clock/damage/log (B5-13, fixpass#1250)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('frostsChillUses', 3);
            const corruptAction = {
                name: "Frost's Chill",
                automation: { ...directAction.automation, damageType: undefined },
            };

            const result = await handleFrostsChillDirect(corruptAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Frost's Chill could not be used — its automation row authors no valid damage formula or damage type. Nothing was spent.");
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Frost's Chill automation authors no valid damage formula/damage type — refusing to fabricate the roll (B5-13):",
                corruptAction.automation,
            );
            consoleError.mockRestore();
        });

        // The roll-result gate (the #1247 envenom gate-(b) precedent —
        // attackRiderHandler.js:786-790): a junk formula passes the string
        // field gate, but the #945 honest-null roll (rollExpression → null on
        // junk, diceRoller.js:163-164) must NOT launder into a spent use +
        // 0-damage log through applyAncestryDamage's `?? 0` leg (out of
        // fence — giantAncestryUtils.js:75).
        it('a junk damage formula (honest-null roll) refuses loudly — zero spend/te/clock/damage/log (B5-13, fixpass#1250)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            makeUsesMock('frostsChillUses', 3);
            rollExpression.mockReturnValue(null);
            const corruptAction = {
                name: "Frost's Chill",
                automation: { ...directAction.automation, damage: 'banana' },
            };

            const result = await handleFrostsChillDirect(corruptAction, makePlayerStats(), 'campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Frost's Chill could not be used — its damage roll produced no valid total. Nothing was spent.");
            expect(rollExpression).toHaveBeenCalledWith('banana');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalledWith(
                "[giantAncestry] Frost's Chill damage roll produced no valid total — refusing to fabricate damage (B5-13):",
                'banana',
            );
            consoleError.mockRestore();
        });
    });
});
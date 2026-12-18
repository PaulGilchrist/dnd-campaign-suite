// @maintained-by-ai 2026-11-26 — deterministic mocked-seam lane; every external
// module (runtime store, dice, log, damage, findLastAttack, expirations) is mocked,
// so only the Frost's Chill handler composition runs under test and no churn is
// needed unless the Frost's Chill handler contract itself moves.
//
// Seam vs. firesBurn: frostsChill has NO .regression sibling (firesBurn pushed its
// miss / no-damage parser-shape locks to giantAncestry-firesBurn.regression.test.js).
// Until such a sibling runs the REAL findLastAttack parser, THIS lane carries the
// CLA-141 logged miss / no-damage refusals — the only place the frosts_chill_refused
// log contract lives for Frost's Chill. If such a sibling is added, move the logged
// refusal table to it following the firesBurn seam recipe; the four ancestryInfoPopup
// gate branches (popup-only until W13=A part iv-c — they now log through
// attackerHitRefusal) stay here.
//
// Gate refusal branches: handleFrostsChill and handleFrostsChillDirect call the
// identical shared frostsChillAttackerGate — a pure pass-through alias of
// attackerRollGate — so the refusal branches ride assertion-identical it.each tables
// through dispatch (one pin for the shared gate, not two per branch), and the direct
// lane keeps one refusal pin to prove the shared gate is wired at the direct entry
// plus its distinct log composition (lowercase 'cold damage' vs the shared helper's
// 'Cold damage').
//
// Frost's Chill is the one ancestor that rides the shared damage lane AND stamps a
// speed_reduction targetEffect with an attacker-anchored clock (CLA-148: RAW
// "until the start of your next turn" — the code shape below pins current bytes;
// note the authored option description still reads "for 1 minute"), so its
// happy-path pins carry that extra shape. The dispatch happy path runs
// it.each([[3,2],[1,0]]) (cloudsJaunt/firesBurn pattern) to prove the spend is a
// plain currentUses - 1 with no clamp at 1.
//
// The option fixture is the real authored GIANT_OPTIONS entry via getOptionByName —
// disk-is-authority, the exact object the selection flow ships to the handler.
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

// Not a tested collaborator: the dispatch/traits modules import applyHealing at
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
    handleFrostsChill,
    handleFrostsChillDirect,
} from './giantAncestryHandler.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { makeAction, makePlayerStats } from './giantAncestry.test.setup.js';
import { getOptionByName } from './giantAncestryOptions.js';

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
    // Production option shape: the real authored GIANT_OPTIONS entry that
    // getOptionByName() hands to the dispatch handler.
    const option = getOptionByName("Frost's Chill");

    describe('handleFrostsChill (dispatch, option-driven)', () => {
        it.each([[3, 2], [1, 0]])('deals option-derived 1d6 Cold damage, spends %i→%i on the exact key, stamps speed_reduction + one clock, and logs', async (uses, remaining) => {
            makeUsesMock('frostsChillUses', uses);
            const result = await handleFrostsChill(makeAction(), makePlayerStats(), 'campaign', option);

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
            expect(applyDamageToTarget).toHaveBeenCalledWith(null, 'Goblin', 5, ['Cold'], {
                campaignName: 'campaign',
                characters: [],
                ignoreResistance: false,
                attackerName: 'TestHero',
            });

            // Two writes: the exact-key use spend and the speed_reduction te.
            expect(setRuntimeValue).toHaveBeenCalledTimes(2);
            expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'frostsChillUses', remaining, 'campaign');
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                { target: 'Goblin', source: "Frost's Chill", effect: 'speed_reduction', value: 10, duration: 'until_start_of_next_turn' },
            ], 'campaign');

            // CLA-148: RAW "until the start of your next turn" — ONE attacker-anchored clock.
            expect(addExpiration).toHaveBeenCalledTimes(1);
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'TestHero',
                targetName: 'Goblin',
                campaignName: 'campaign',
                rounds: undefined,
                expireOnCreatureName: 'TestHero',
                effects: [{ type: 'remove_target_effect', effectKey: 'speed_reduction', source: "Frost's Chill", target: 'Goblin' }],
            });

            // Shared damage-roll log (capital 'Cold') + shared condition log.
            expect(addEntry).toHaveBeenCalledTimes(2);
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
                description: "TestHero used Frost's Chill to deal 5 Cold damage to Goblin.",
            });
            expect(addEntry).toHaveBeenCalledWith('campaign', {
                type: 'condition',
                characterName: 'TestHero',
                targetName: 'Goblin',
                condition: 'speed_reduction',
                source: "Frost's Chill",
                description: "TestHero used Frost's Chill to reduce Goblin's speed by 10 ft until the start of TestHero's next turn.",
            });
        });

        // W13=A residue part iv-c: the four attackerRollGate trigger gates were
        // popup-only while this gate's OWN hit/damage gates log (attackerHitRefusal,
        // CLA-141 — the table below) — they now route through the same in-file
        // helper. One assertion-identical table; only the branch input, reason
        // token, and the Frost's Chill-worded message differ per row.
        it.each([
            ['there is no lastAttack', { attackEvent: null }, 'no_recent_attack',
                "Frost's Chill requires a recent attack. Use it after hitting a creature."],
            ['the last attack was made by another creature', {
                attackEvent: { rollType: 'attack', hit: true },
                attackerName: 'Orc',
                targetName: 'Goblin',
            }, 'not_your_attack',
            "Frost's Chill can only be used after you make an attack. Wait for your turn."],
            ['the last roll was not an attack roll', {
                attackEvent: { rollType: 'check' },
                attackerName: 'TestHero',
                targetName: 'Goblin',
            }, 'not_an_attack',
            "Frost's Chill can only be used after an attack roll."],
            ['the last attack has no target', {
                attackEvent: { rollType: 'attack', hit: true },
                attackerName: 'TestHero',
                targetName: null,
            }, 'no_armed_target',
            "Frost's Chill requires a target. No target found from the last attack."],
        ])('refuses with zero spend and logs frosts_chill_refused when %s', async (_case, lastAttack, reasonToken, description) => {
            makeUsesMock('frostsChillUses', 3);
            findLastAttack.mockResolvedValue(lastAttack);

            const result = await handleFrostsChill(makeAction(), makePlayerStats(), 'campaign', option);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe("Frost's Chill");
            expect(result.payload.description).toBe(description);
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                characterName: 'TestHero',
                automationType: 'frosts_chill_refused',
                name: "Frost's Chill",
                description: `Frost's Chill refused — ${reasonToken}: ${description}`,
            }));
            expect(addExpiration).not.toHaveBeenCalled();
        });

        // CLA-141 logged refusals (attackerHitRefusal): the ONLY place the
        // frosts_chill_refused log contract lives (no frostsChill.regression
        // sibling). Branches are exclusive — the miss row keeps totalDamage > 0
        // so only the hit===true check can fire.
        it.each([
            ['attack_missed',
                { attackEvent: { rollType: 'attack', hit: false }, attackerName: 'TestHero', targetName: 'Goblin', totalDamage: 10 },
                "Your last attack missed Goblin. Frost's Chill triggers only when you hit a target with an attack roll and deal damage to it."],
            ['no_damage_dealt',
                { attackEvent: { rollType: 'attack', hit: true }, attackerName: 'TestHero', targetName: 'Goblin', totalDamage: 0 },
                "Frost's Chill requires your attack to deal damage. No damage was dealt to Goblin."],
        ])('CLA-141 gate (%s): refuses with zero spend/te/clock and logs frosts_chill_refused', async (reasonToken, lastAttack, refusalText) => {
            makeUsesMock('frostsChillUses', 3);
            findLastAttack.mockResolvedValue(lastAttack);

            const result = await handleFrostsChill(makeAction(), makePlayerStats(), 'campaign', option);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(refusalText);
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'frosts_chill_refused',
                name: "Frost's Chill",
                description: `Frost's Chill refused — ${reasonToken}: ${refusalText}`,
            }));
        });

        it('refuses with no gate probe and zero spend when no uses remain', async () => {
            makeUsesMock('frostsChillUses', 0);
            const result = await handleFrostsChill(makeAction(), makePlayerStats(), 'campaign', option);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe("Frost's Chill has no uses remaining. Uses will reset on the next Long Rest.");
            expect(findLastAttack).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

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
            // the shared logAncestryDamageRoll helper's 'Cold damage' used by dispatch.
            // (The condition log rides the identical shared helper pinned above.)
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

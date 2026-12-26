// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-169 regression lock: Hill's Tumble – Goliath (Hill Giant).
//
// The REAL findLastAttack parser + attackerRollGate + registerTargetEffect run
// unmocked (runtime/log/expirations/damageUtils are mocked) and the tests seed
// the flat `campaign.lastAttack` record shape processAttackAfterResult writes,
// so parser/record-shape drift fails HERE.
//
// Original defects (locked by the two tests below):
//   - handler had NO hit/damage gate (spent a use and stamped te on a MISS,
//     no hills_tumble_refused log) — now shares attackerRollGate (CLA-141),
//   - te carried NO duration and the clock was attacker-anchored
//     (expireOnCreatureName=attacker drops the te off the target axis) —
//     now duration until_end_of_next_turn + ONE target-anchored rounds:2
//     clock (MA-0038/MA-0073 verified shape),
//   - getRuntimeValue('campaign','targetEffects') read without campaignName.
//
// Seams (firesBurn.regression family pattern — no lane re-pins another's):
//   - the main lane giantAncestry-hillsTumble.test.js MOCKS findLastAttack and
//     owns the steady-state exact-key spend pin, exact popup copy, the
//     attacker-mismatch wiring refusal and the no-uses popup;
//   - the hills_tumble info-builder envelope + routeAutomation routing are
//     pinned by automationInfoBuilder/elemental-handlers.test.js (disk-row
//     driven) and automationCollector.types.test.js — not re-routed here;
//   - the null-uses → proficiency-max fallback (long-rest re-arm) is pinned
//     through the shared resolveAncestryUses by
//     giantAncestry-cloudsJaunt.test.js USES_ROWS; the hillsTumbleUses key
//     wiring is pinned by the success test's spend assertion below.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => {}),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

import { handleHillsTumbleDirect } from './giantAncestryHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';

const PLAYER = 'GoliathHillGiant';
const TARGET = 'Bandit 1';
const CAMPAIGN = 'test-campaign';

function makePlayerStats() {
    return { name: PLAYER, proficiency: 6 };
}

// Exact automation shape authored in public/data/2024/races.json Hill Giant trait.
function makeDirectAction() {
    return {
        name: "Hill's Tumble",
        automation: {
            type: 'hills_tumble',
            trigger: 'melee_hit',
            effect: 'disadvantage_next_attack',
            uses: 'proficiency_bonus',
            recharge: 'long_rest',
            casting_time: '1 action',
        },
    };
}

function seedRuntime({ lastAttack, uses }) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === PLAYER && key === 'hillsTumbleUses') return uses;
        if (name === 'campaign' && key === 'lastAttack') return lastAttack;
        return null;
    });
}

function hitAttack(extra = {}) {
    return {
        attackerName: PLAYER,
        targetName: TARGET,
        d20: 6,
        bonus: 11,
        total: 17,
        targetAc: 12,
        hit: true,
        rollType: 'attack',
        weaponType: 'melee',
        primaryDamage: 19,
        actualDamage: 19,
        ...extra,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('CLA-169 Hill\'s Tumble regression (real findLastAttack parser)', () => {
    it('HIT + damage: decrements uses, stamps te with until_end_of_next_turn, arms ONE rounds:2 target-anchored clock, logs', async () => {
        seedRuntime({ uses: 6, lastAttack: hitAttack() });

        const result = await handleHillsTumbleDirect(makeDirectAction(), makePlayerStats(), CAMPAIGN);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain(TARGET);
        expect(result.payload.description).toContain('Disadvantage');
        expect(setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'hillsTumbleUses', 5, CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
            expect.objectContaining({
                target: TARGET,
                effect: 'disadvantage_next_attack',
                source: PLAYER,
                duration: 'until_end_of_next_turn',
            }),
        ]), CAMPAIGN, true);
        // One clock, target-anchored (rounds:2), NO attacker anchor (CLA-148 axis).
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: PLAYER,
            targetName: TARGET,
            campaignName: CAMPAIGN,
            rounds: 2,
            effects: [{ type: 'remove_target_effect', effectKey: 'disadvantage_next_attack', source: PLAYER, target: TARGET }],
        });
        // Exactly two rows — ability_use + condition (registerTargetEffect and
        // the bucket write add no log fan of their own).
        expect(addEntry).toHaveBeenCalledTimes(2);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'ability_use',
            characterName: PLAYER,
            abilityName: "Hill's Tumble",
        }));
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            targetName: TARGET,
            source: "Hill's Tumble",
        }));
    });

    // Gate refusals through the REAL parser. The hit/damage gates are owned by
    // this lane (the main lane MOCKS findLastAttack and defers them here). One
    // assertion-identical table — only the record, reason token, and popup copy
    // differ per row (firesBurn.regression idiom). attackerRollGate composes
    // the logged row as "<name> refused — <token>: <text>" (giantAncestryUtils
    // attackerHitRefusal); the zero-spend/zero-clock guards are the CLA-169
    // fires-on-miss defect lock.
    it.each([
        [
            'a MISS attack',
            hitAttack({ hit: false, primaryDamage: 0, actualDamage: 0, targetAc: 22 }),
            'attack_missed',
            `Your last attack missed ${TARGET}. Hill's Tumble triggers only when you hit a target with an attack roll and deal damage to it.`,
        ],
        [
            'a hit that dealt no damage',
            hitAttack({ primaryDamage: 0, actualDamage: 0 }),
            'no_damage_dealt',
            `Hill's Tumble requires your attack to deal damage. No damage was dealt to ${TARGET}.`,
        ],
    ])('refuses %s with zero spend, zero clock, and logs hills_tumble_refused', async (_label, lastAttack, reasonToken, refusalText) => {
        seedRuntime({ uses: 6, lastAttack });

        const result = await handleHillsTumbleDirect(makeDirectAction(), makePlayerStats(), CAMPAIGN);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe(refusalText);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'automation',
            characterName: PLAYER,
            automationType: 'hills_tumble_refused',
            name: "Hill's Tumble",
            description: `Hill's Tumble refused — ${reasonToken}: ${refusalText}`,
        }));
    });
});
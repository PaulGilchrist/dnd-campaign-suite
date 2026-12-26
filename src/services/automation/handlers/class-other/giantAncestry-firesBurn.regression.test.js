// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression test for CLA-141: Fire's Burn – Goliath (real findLastAttack parser).
//
// The handler must fire ONLY when campaign.lastAttack is the record shape
// `processAttackAfterResult` writes for a hit that dealt damage — the original
// defect was a stale skill-roll record satisfying the trigger ("requires a
// target" refusal). These tests run the REAL parser + attackerRollGate (every
// external module mocked) against those exact record shapes: the positive path
// and the gate refusals (missing record, the original skill-roll blocker,
// miss, no-damage).
//
// Seam vs. giantAncestry-firesBurn.test.js (main lane): the main lane MOCKS
// findLastAttack and owns the steady-state exact-key `firesBurnUses` spend
// pin, the single attackerRollGate wiring refusal, and the resolver
// corrupt-face pin at the direct entry (the dispatch-lane happy path + the
// four trigger-gate refusal table retired with their dead module —
// fixpass#838, owner ruling 2026-12-19); it explicitly defers the logged
// miss / no-damage refusals and every record-shape pin to this file. The
// fire_burn info-builder envelope and routeAutomation routing are pinned by
// automationInfoBuilder/elemental-handlers.test.js and
// automationCollector.types.test.js — not re-routed here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn((_expr) => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    // fixpass#649: async contract — the engine is async (applyDamage.js:1286);
    // a sync mock hides the un-awaited shape (the census class).
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 5, newHp: 55, oldHp: 60, damageReduced: false })),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => ({ actualHeal: 0, oldHp: 60, newHp: 60 })),
}));

import { handleFiresBurnDirect } from './giantAncestryHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';

const PLAYER = 'GoliathFireGiant';
const TARGET = 'Ogre 1';

// The lane reads only name + proficiency (resolveAncestryUses uses-max);
// no ability check rides Fire's Burn (the CON read lives in Stone's
// Endurance — giantAncestryTraits.js), so the fixture carries no abilities.
function makePlayerStats() {
    return { name: PLAYER, proficiency: 3 };
}

function makeDirectAction() {
    return {
        name: "Fire's Burn",
        automation: {
            type: 'fire_burn',
            damage: '1d10',
            damageType: 'Fire',
            trigger: 'hit',
            uses: 'proficiency_bonus',
            recharge: 'long_rest',
            casting_time: '1 action',
        },
    };
}

// Seed getRuntimeValue to return the provided campaign lastAttack + a uses count.
function seedRuntime({ lastAttack, uses }) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === PLAYER && key === 'firesBurnUses') return uses;
        if (name === 'campaign' && key === 'lastAttack') return lastAttack;
        return null;
    });
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('CLA-141 Fire Burn regression (real findLastAttack parser)', () => {
    it('applies 1d10 Fire damage, consumes a use, and logs after a real hit', async () => {
        seedRuntime({
            uses: 3,
            lastAttack: {
                attackerName: PLAYER,
                targetName: TARGET,
                d20: 9,
                bonus: 8,
                total: 17,
                targetAc: 11,
                hit: true,
                rollType: 'attack',
                damageType: 'Slashing',
                primaryDamage: 8,
            },
        });

        const result = await handleFiresBurnDirect(makeDirectAction(), makePlayerStats(), 'test-campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('damage');
        expect(result.payload.damageType).toBe('Fire');
        expect(result.payload.formula).toBe('1d10');
        expect(result.payload.targetName).toBe(TARGET);
        expect(applyDamageToTarget).toHaveBeenCalledWith(null, TARGET, 5, ['Fire'], { campaignName: 'test-campaign', characters: [], ignoreResistance: false, attackerName: PLAYER });
        expect(setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'firesBurnUses', 2, 'test-campaign');
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'roll',
            rollType: 'damage',
            characterName: PLAYER,
            targetName: TARGET,
            damageType: 'Fire',
            total: 5,
        }));
    });

    // Gate refusals through the REAL parser. The hit/damage gates are owned by
    // this lane (the main lane mocks findLastAttack and defers them here), plus
    // the original CLA-141 blocker shape (stale skill-roll record) and the
    // missing-record face (no last attack yet → the parser's default null
    // attackEvent → no_recent_attack — the gate's FIRST branch, unpinned in
    // every sibling lane). One assertion-identical table — only the record,
    // reason token, and popup copy differ per row. attackerRollGate composes
    // the logged row as "<name> refused — <token>: <text>" (giantAncestryUtils
    // attackerHitRefusal).
    it.each([
        [
            'no last-attack record at all',
            null,
            'no_recent_attack',
            "Fire's Burn requires a recent attack. Use it after hitting a creature.",
        ],
        [
            'a stale skill-roll record (the original blocker)',
            { attackerName: PLAYER, targetName: null, checkName: 'Sleight of Hand', rollType: 'skill', total: 0 },
            'not_an_attack',
            "Fire's Burn can only be used after an attack roll.",
        ],
        [
            'a MISS attack',
            { attackerName: PLAYER, targetName: TARGET, d20: 7, bonus: 11, total: 18, targetAc: 22, hit: false, rollType: 'attack' },
            'attack_missed',
            `Your last attack missed ${TARGET}. Fire's Burn triggers only when you hit a target with an attack roll and deal damage to it.`,
        ],
        [
            'a hit that dealt no damage',
            { attackerName: PLAYER, targetName: TARGET, d20: 15, bonus: 11, total: 26, targetAc: 22, hit: true, rollType: 'attack' },
            'no_damage_dealt',
            `Fire's Burn requires your attack to deal damage. No damage was dealt to ${TARGET}.`,
        ],
    ])('refuses %s with zero spend and logs fires_burn_refused', async (_label, lastAttack, reasonToken, refusalText) => {
        seedRuntime({ uses: 3, lastAttack });

        const result = await handleFiresBurnDirect(makeDirectAction(), makePlayerStats(), 'test-campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe(refusalText);
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'automation',
            characterName: PLAYER,
            automationType: 'fires_burn_refused',
            name: "Fire's Burn",
            description: `Fire's Burn refused — ${reasonToken}: ${refusalText}`,
        }));
    });
});

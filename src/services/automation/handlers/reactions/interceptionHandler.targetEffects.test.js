// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// interceptionHandler companion lane: the #10 REMOVAL (owner ruling 2026-12-20
// — W-REACTION, option (a)) — the success path writes ZERO campaign
// targetEffects and ZERO expirations. The pre-ruling upsertProtectionEffect
// (the 2014 Protection-style Disadvantage te write + its rounds:1
// remove_target_effect expiration) is DELETED: the VERIFIED 2024 and 2014
// Interception texts are damage-reduction-only. The Protection fighting
// style's own book-backed grant lives in reactionDebuffHandler ('reaction_
// debuff' → handleAttacksVsAlly) and is NOT this file's lane.
//
// THIS file = the #10 absence census on ONE success-path run:
//  • zero te bucket read AND write — a stored protection te for the SAME
//    defender survives byte-intact (the sharpest falsifier: the removal must
//    not clobber anyone else's grant), and a stale same-defender protection
//    is NOT replaced because NOTHING is written (the pre-ruling upsert pin,
//    flipped per the ruling);
//  • zero addExpiration (the rounds:1 remove_target_effect went with the
//    grant);
//  • no 'Disadvantage' claim in the success popup (the clause died with the
//    grant — .description.test.js delegates this absence check here);
//  • the ONLY runtime-store write left is the round latch (exactly-one char
//    write census — the consumption lane defers the fresh-mark stamp shape
//    to this file).
// The damage-reduction math itself is NOT re-pinned here — .damage.test.js
// owns reduction math, heal amounts, and the popup templates.
//
// Reactions family map: early-return gates → .test.js; latch/stamp/blocked-
// path no-writes → .consumption.test.js; reduction math → .damage.test.js;
// popup text templates → .description.test.js; addEntry rows →
// .logging.test.js; envelope shape → .returnValue.test.js.
//
// te-ownership split: generic te-removal semantics live at the target-effect-
// removal lane (#831); the registry golden-once for 'protection' lives in
// targetEffectDefinitions.test.js (#820) — keys here are sourced FROM the
// registry, never hand-typed.
//
// Deterministic: handler unmocked (#791); runtime store faithful keyed by
// (characterKey, propertyName) (#934); explicit combat-context defaults (#872);
// fixed fixture timestamps; zero network; no timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getEffectDefinition } from '../../../combat/conditions/targetEffectDefinitions.js';

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

// Owned by the consumption lane — mocked here for isolation only, never pinned
// beyond this census's addExpiration-never assertion.
vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './interceptionHandler.js';
import * as expirations from '../../../rules/effects/expirations.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as diceRoller from '../../../dice/diceRoller.js';

// ── Fixtures ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';
const playerName = 'Paladin';
const defenderName = 'Rogue';
const attackerName = 'Goblin';

// Golden-once (#820): keys sourced from the registry authority — loud TypeError module
// import if either entry is removed or renamed.
const PROTECTION = getEffectDefinition('protection').effect;
const NEAR_MISS = getEffectDefinition('protection_from_evil_and_good').effect;

const action = {
    name: 'Interception',
    automation: {
        type: 'interception',
        range: '5_ft',
        damageExpression: '1d10',
        damageBonusExpression: 'proficiency_bonus',
    },
};

const playerStats = {
    name: playerName,
    proficiency: 3,
    inventory: { equipped: ['Shield'] },
    equipment: [{ name: 'Shield', armor_category: 'Shield' }],
};

function teWrites() {
    return useRuntimeState.setRuntimeValue.mock.calls.filter(
        ([characterKey, propertyName]) =>
            characterKey === 'campaign' && propertyName === 'targetEffects'
    );
}

function withStoredEffects(effects) {
    useRuntimeState.getRuntimeValue.mockImplementation((characterKey, propertyName) => {
        if (characterKey === 'campaign' && propertyName === 'targetEffects') return effects;
        return null;
    });
}

// ── Tests ───────────────────────────────────────────────────────

describe('interceptionHandler #10 removal (zero targetEffects writes)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        withStoredEffects(null);
        targetResolver.resolveMapPositions.mockResolvedValue({
            attackerPos: { x: 0, y: 0 },
            targetPos: { x: 1, y: 0 },
        });
        rangeCheck.isWithinRange.mockResolvedValue(true);
        damageUtils.getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: attackerName });
        damageRollback.findLastAttack.mockResolvedValue({
            // #803 rollType gate (ruling 2026-12-19 :1119): attack-only lane.
            attackEvent: { rollType: 'attack', targetName: defenderName, timestamp: 1000, d20: 15, bonus: 5, hit: true, targetAc: 16 },
            attackerName,
            targetName: defenderName,
            totalDamage: 12,
            damageTypes: ['slashing'],
        });
        diceRoller.rollExpression.mockReturnValue({ total: 0, rolls: [0], modifier: 0 });
        useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    });

    it('the success path writes ZERO campaign targetEffects — a stored protection te for the SAME defender survives byte-intact, and no Disadvantage claim renders', async () => {
        // The sharpest falsifier for the removal: the stored bucket carries a
        // protection te for the very defender Interception protects (e.g. a
        // Protection fighting style's own grant) plus a near-miss effect. The
        // pre-#10 handler upserted over the same-defender slot; the fixed
        // handler must leave the WHOLE array untouched — zero writes, zero
        // bucket reads (the lane no longer consults it at all), so the stale
        // same-defender protection is NOT replaced.
        const sameDefenderProtection = { effect: PROTECTION, target: defenderName, source: 'GuardianFighter', duration: 'until_start_of_next_turn', timestamp: 100 };
        const nearMissSameTarget = { effect: NEAR_MISS, target: defenderName, source: 'Archmage', duration: '1_round', timestamp: 300 };
        const protectionOtherDefender = { effect: PROTECTION, target: 'OtherDefender', source: 'OldSource', duration: 'until_start_of_next_turn', timestamp: 200 };
        withStoredEffects([sameDefenderProtection, nearMissSameTarget, protectionOtherDefender]);

        const result = await handle(action, playerStats, campaignName, mapName);

        // The success face still renders (the damage-reduction lane is intact),
        // and the removed Disadvantage clause is gone from the popup — the
        // grant had no book basis in either edition (#10).
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('interpose yourself');
        expect(result.payload.description).not.toContain('Disadvantage');
        // Zero te bucket traffic in BOTH directions.
        expect(teWrites()).toHaveLength(0);
        expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
        // Zero expiration (the rounds:1 remove_target_effect went with the grant).
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // The ONLY runtime-store write left on the success path is the round
        // latch (the consumption lane — untouched by the ruling).
        const charWrites = useRuntimeState.setRuntimeValue.mock.calls.filter(
            ([characterKey]) => characterKey !== 'campaign'
        );
        expect(charWrites).toEqual([[playerName, 'interceptionUsedRound', { round: 1, activeCreature: attackerName, lastAttackTimestamp: 1000 }, campaignName]]);
    });
});

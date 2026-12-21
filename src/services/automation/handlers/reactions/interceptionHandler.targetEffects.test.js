// @maintained-by-ai 2026-12-20
// interceptionHandler companion lane: the #10 REMOVAL (owner ruling 2026-12-20
// — W-REACTION, option (a)) — the success path writes ZERO campaign
// targetEffects and ZERO expirations. The pre-ruling upsertProtectionEffect
// (the 2014 Protection-style Disadvantage te write + its rounds:1
// remove_target_effect expiration) is DELETED: the VERIFIED 2024 and 2014
// Interception texts are damage-reduction-only. The Protection fighting
// style's own book-backed grant lives in reactionDebuffHandler ('reaction_
// debuff' → handleAttacksVsAlly) and is NOT this file's lane.
//
// Reactions family map (interceptionHandler tests; each lane owns what it pins):
//  - .test.js (main):        early-return gates (no attack, shield/weapon, range).
//  - .consumption.test.js:   isReactionSpent latch, stampInterceptionRound mark,
//                            blocked-path no-writes (owns the addExpiration-never
//                            pins after the #10 removal).
//  - .damage.test.js:        reduction math, damage bonus resolution, heal amounts.
//  - .description.test.js:   popup text templates.
//  - .logging.test.js:       addEntry ability_use bytes (the single success row).
//  - .returnValue.test.js:   popup envelope shape every path.
//  - THIS file:            the #10 absence census — zero te bucket read/write,
//                          zero expiration, a foreign protection te for the SAME
//                          defender surviving byte-intact (the sharpest
//                          falsifier: the removal must not clobber anyone
//                          else's grant), and the damage-reduction lane proving
//                          byte-intact alongside it.
//
// te-ownership split: generic te-removal semantics live at the target-effect-removal lane
// (#831); the registry golden-once for 'protection' lives in targetEffectDefinitions.test.js
// (#820) — keys here are sourced FROM the registry, never hand-typed.
//
// Old -> new map (the pre-#10 upsert pins, flipped per the ruling — never deleted):
//  'pushes the exact protection effect while preserving every unrelated stored effect'
//                                                    -> test 1 (ZERO te writes; the
//                                                       stored array — including a
//                                                       protection te for the SAME
//                                                       defender — survives byte-intact)
//  'replaces an existing protection for the same defender in place …'
//                                                    -> test 2 (the stale same-defender
//                                                       protection is NOT replaced —
//                                                       nothing is written; the
//                                                       damage-reduction lane stays
//                                                       byte-intact)
//
// Deterministic: handler unmocked (#791); runtime store faithful keyed by
// (characterKey, propertyName) (#934); explicit combat-context defaults (#872); fixed
// fixture timestamps; zero network; no timers.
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

// Owned by the consumption lane — mocked here for isolation only, never pinned.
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

    it('the success path writes ZERO campaign targetEffects — a stored protection te for the SAME defender survives byte-intact', async () => {
        // The sharpest falsifier for the removal: the stored bucket carries a
        // protection te for the very defender Interception protects (e.g. a
        // Protection fighting style's own grant) plus two near-miss effects.
        // The pre-#10 handler upserted over the same-defender slot; the fixed
        // handler must leave the WHOLE array untouched — zero writes, zero
        // bucket reads (the lane no longer consults it at all).
        const sameDefenderProtection = { effect: PROTECTION, target: defenderName, source: 'GuardianFighter', duration: 'until_start_of_next_turn', timestamp: 100 };
        const nearMissSameTarget = { effect: NEAR_MISS, target: defenderName, source: 'Archmage', duration: '1_round', timestamp: 300 };
        const protectionOtherDefender = { effect: PROTECTION, target: 'OtherDefender', source: 'OldSource', duration: 'until_start_of_next_turn', timestamp: 200 };
        withStoredEffects([sameDefenderProtection, nearMissSameTarget, protectionOtherDefender]);

        const result = await handle(action, playerStats, campaignName, mapName);

        // The success face still renders (the damage-reduction lane is intact).
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('interpose yourself');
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

    it('the removal leaves the damage-reduction lane byte-intact — reduction rolls, heal applies, popup composes', async () => {
        diceRoller.rollExpression.mockReturnValue({ total: 8, rolls: [8], modifier: 0 });
        damageUtils.getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: attackerName, creatures: [] });

        const result = await handle(action, playerStats, campaignName, mapName);

        // The reduction math ran with the authored expression (1d10 + prof 3).
        expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
        expect(result.payload.description).toContain('Interception damage reduction: 1d10(8) + 3 = <b>11</b>');
        expect(result.payload.description).toContain('Reduced damage: <b>1</b>');
        // The no-book-basis Disadvantage claims are gone from the popup.
        expect(result.payload.description).not.toContain('Disadvantage');
    });
});

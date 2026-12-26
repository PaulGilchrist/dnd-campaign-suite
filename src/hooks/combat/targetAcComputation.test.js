// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Seam: computeTargetAc — the single AC math consumed by hitResolution.js and
// useLoggedDiceRollAttack.js at the attack-roll seam: player/NPC base-AC
// resolution, the SP-013/B5-7 Barkskin RULESET-AWARE FLOOR (5e 16 / 2024 17,
// following the CASTER's rules field — floor semantics, NOT an additive
// buff), and the L5-003 half-cover +2 stamp stacking ON TOP of the floor.
// Coverage split — do NOT re-add these faces here: channel stamp
// read/write/matching — coverService.test.js; producer→reader stamp wire
// (+2 sign) — coverService.half-cover-sign.test.js; stamp × furniture
// intersection + AUTO-MISS skip + audit reconciliation —
// targetAcComputation.cover-no-stack.test.js; buff application/casts —
// barkskinHandler.test.js; GM manual-add routing (#8A write side —
// createEffectAdderHandlers writes this bucket shape) —
// createEffectAdderHandlers.test.jsx; display pinning —
// CharSummary-BadgesAndAC.test.jsx / CharSummary-Badges.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { computeTargetAc } from './targetAcComputation.js';

const store = {};

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((name, key) => (store[`${name}.${key}`] ?? null)),
    setRuntimeValue: vi.fn(),
}));

const CAMPAIGN = 'test-campaign';
const ATTACK = { rollType: 'attack' };

// The cast-lane buff bucket barkskinHandler writes. source is OMITTED for the
// GM manual-add shape (#8A: no sourceCharacter, no duration — the no-fallback
// law stamps no clock); the write-side bytes are pinned in
// createEffectAdderHandlers.test.jsx.
function barkskin(name, source) {
    const buff = { name: 'Barkskin', effect: 'barkskin' };
    if (source !== undefined) buff.sourceCharacter = source;
    store[`${name}.activeBuffs`] = [buff];
}

describe('computeTargetAc', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        for (const k of Object.keys(store)) delete store[k];
    });

    describe('base AC resolution', () => {
        it.each([
            ['non-attack roll', { rollType: 'save' }, { name: 'DruidTarget', type: 'player' }],
            ['missing target', ATTACK, null],
        ])('returns undefined for %s', (_label, context, target) => {
            expect(computeTargetAc(context, target, [], CAMPAIGN)).toBeUndefined();
        });

        it.each([
            ['player computedStats', { name: 'Computed', type: 'player' },
                [{ name: 'Computed', computedStats: { armorClass: 16 } }], 16],
            ['player flat armorClass fallback', { name: 'Flat', type: 'player' },
                [{ name: 'Flat', armorClass: 13 }], 13],
            ['non-player (EB-joined) target.ac', { name: 'Goblin 1', type: 'npc', ac: 15 }, [], 15],
        ])('resolves %s', (_label, target, characters, expected) => {
            expect(computeTargetAc(ATTACK, target, characters, CAMPAIGN)).toBe(expected);
        });

        it('throws when no AC is resolvable for an attack target', () => {
            expect(() => computeTargetAc(ATTACK, { name: 'Broken', type: 'npc' }, [], CAMPAIGN))
                .toThrow(/no AC defined/);
            expect(() => computeTargetAc(ATTACK, { name: 'Missing', type: 'player' }, [], CAMPAIGN))
                .toThrow(/no AC defined/);
        });
    });

    describe('SP-013/B5-7 Barkskin floor', () => {
        it.each([
            ['5e-cast', 'Caster5e', { name: 'Caster5e', rules: '5e' }, 16],
            ['2024-cast', 'Caster2024', { name: 'Caster2024', rules: '2024' }, 17],
            // #8A GM manual-add shape / an unresolvable caster: no caster rules
            // resolves, so the rules-absent defaults-to-5e canonical applies
            // (rulesFactory.js:27 idiom) — never a fabricated floor.
            ['source-less (GM #8A manual add)', undefined, null, 16],
        ])('a %s barkskin floors the target — floor semantics, not additive', (_label, source, casterRow, floor) => {
            barkskin('DruidTarget', source);
            barkskin('PaladinTarget', source);
            barkskin('Goblin 1', source);
            const characters = [
                { name: 'DruidTarget', computedStats: { armorClass: 9 } },
                { name: 'PaladinTarget', computedStats: { armorClass: 20 } },
                ...(casterRow ? [casterRow] : []),
            ];
            expect(computeTargetAc(ATTACK, { name: 'DruidTarget', type: 'player' }, characters, CAMPAIGN)).toBe(floor);
            // A target already at or above the floor is untouched (floor, not ceiling).
            expect(computeTargetAc(ATTACK, { name: 'PaladinTarget', type: 'player' }, characters, CAMPAIGN)).toBe(20);
            // EB-joined (non-player) combatants floor too.
            expect(computeTargetAc(ATTACK, { name: 'Goblin 1', type: 'npc', ac: 15 }, characters, CAMPAIGN)).toBe(floor);
        });

        it('is name-keyed: an un-buffeted target is never floored', () => {
            barkskin('DruidTarget', 'Caster5e');
            const characters = [{ name: 'PlainTarget', computedStats: { armorClass: 9 } }];
            expect(computeTargetAc(ATTACK, { name: 'PlainTarget', type: 'player' }, characters, CAMPAIGN)).toBe(9);
        });
    });

    describe('L5-003 §8.3 half cover', () => {
        it('rides the context cover channel ON TOP of the Barkskin floor (targetAc stays the floored base)', () => {
            barkskin('DruidTarget', 'Caster2024');
            store['campaign._cover_shot'] = { attackerName: 'Hero', targetName: 'DruidTarget', ac: 2, blocker: 'Goblin', round: 1 };
            const ctx = { ...ATTACK, attackerName: 'Hero' };
            const target = { name: 'DruidTarget', type: 'player' };
            const characters = [
                { name: 'DruidTarget', computedStats: { armorClass: 9 } },
                { name: 'Caster2024', rules: '2024' },
            ];
            // Floor is a base-AC rule; the +2 circumstance bonus rides the
            // cover channel (computeEffectiveAc adds it) and never bumps
            // targetAc — the two are independent. The stamp × furniture
            // channel mechanics (tier, reason, no-stacking, AUTO-MISS) are
            // pinned in targetAcComputation.cover-no-stack.test.js.
            expect(computeTargetAc(ctx, target, characters, CAMPAIGN)).toBe(17);
            expect(ctx.coverAcBonus).toBe(2);
        });
    });

    // B5-7: the old isBarkskinAcFloorActive boolean gate is gone — the buff
    // lookup is private (findBarkskinBuff) and its rejection faces are pinned
    // here through the module's only public seam (computeTargetAc).
    describe('buff-bucket rejection faces', () => {
        it.each([
            ['a same-named non-barkskin effect key', [{ name: 'Barkskin', effect: 'mage_armor' }]],
            ['a malformed (non-array) bucket', 'not-an-array'],
        ])('never arms the floor: %s', (_label, bucket) => {
            store['A.activeBuffs'] = bucket;
            const characters = [{ name: 'A', computedStats: { armorClass: 9 } }];
            expect(computeTargetAc(ATTACK, { name: 'A', type: 'player' }, characters, CAMPAIGN)).toBe(9);
        });
    });
});

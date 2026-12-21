// @maintained-by-ai 2026-11-26
// Seam: computeTargetAc — the single AC math consumed by hitResolution.js and
// useLoggedDiceRollAttack.js at the attack-roll seam: player/NPC base-AC
// resolution, the SP-013/B5-7 Barkskin RULESET-AWARE FLOOR (5e 16 / 2024 17,
// following the CASTER's rules field — floor semantics, NOT an additive
// buff), and the L5-003 half-cover +2 stamp stacking ON TOP of the floor.
// Channel stamp read/write/matching lives in coverService.test.js;
// buff application in barkskinHandler.test.js; the GM manual-add routing
// (#8A — createEffectAdderHandlers writes this bucket shape) in
// createEffectAdderHandlers.test.jsx; display pinning in
// CharSummary-BadgesAndAC.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { computeTargetAc } from './targetAcComputation.js';

const store = {};

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn((name, key) => (store[`${name}.${key}`] ?? null)),
    setRuntimeValue: vi.fn(),
}));

const CAMPAIGN = 'test-campaign';
const ATTACK = { rollType: 'attack' };

function barkskin(name, sourceCharacter) {
    store[`${name}.activeBuffs`] = [{ name: 'Barkskin', effect: 'barkskin', sourceCharacter }];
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
        it('floors a 5e-cast barkskin at 16, leaves targets at or above 16 untouched', () => {
            barkskin('DruidTarget', 'Caster5e');
            barkskin('PaladinTarget', 'Caster5e');
            barkskin('Goblin 1', 'Caster5e');
            const characters = [
                { name: 'DruidTarget', computedStats: { armorClass: 9 } },
                { name: 'PaladinTarget', computedStats: { armorClass: 20 } },
                { name: 'Caster5e', rules: '5e' },
            ];
            expect(computeTargetAc(ATTACK, { name: 'DruidTarget', type: 'player' }, characters, CAMPAIGN)).toBe(16);
            expect(computeTargetAc(ATTACK, { name: 'PaladinTarget', type: 'player' }, characters, CAMPAIGN)).toBe(20);
            // EB-joined (non-player) combatants floor too
            expect(computeTargetAc(ATTACK, { name: 'Goblin 1', type: 'npc', ac: 15 }, characters, CAMPAIGN)).toBe(16);
        });

        it('floors a 2024-cast barkskin at 17, leaves targets at or above 17 untouched', () => {
            barkskin('DruidTarget', 'Caster2024');
            barkskin('PaladinTarget', 'Caster2024');
            barkskin('Goblin 1', 'Caster2024');
            const characters = [
                { name: 'DruidTarget', computedStats: { armorClass: 9 } },
                { name: 'PaladinTarget', computedStats: { armorClass: 20 } },
                { name: 'Caster2024', rules: '2024' },
            ];
            expect(computeTargetAc(ATTACK, { name: 'DruidTarget', type: 'player' }, characters, CAMPAIGN)).toBe(17);
            expect(computeTargetAc(ATTACK, { name: 'PaladinTarget', type: 'player' }, characters, CAMPAIGN)).toBe(20);
            // EB-joined (non-player) combatants floor too
            expect(computeTargetAc(ATTACK, { name: 'Goblin 1', type: 'npc', ac: 15 }, characters, CAMPAIGN)).toBe(17);
        });

        it('#8A: a GM manual-added barkskin without a source floors at the rules-absent 5e default', () => {
            // createEffectAdderHandlers routes the manual add into this exact
            // bucket shape (no duration — the no-fallback law stamps no clock);
            // with no sourceCharacter no caster resolves, so the rules-absent
            // defaults-to-5e canonical applies (16), never a fabricated floor.
            // The write-side bytes are pinned in createEffectAdderHandlers.test.jsx.
            store['DruidTarget.activeBuffs'] = [{ name: 'Barkskin', effect: 'barkskin' }];
            const characters = [{ name: 'DruidTarget', computedStats: { armorClass: 9 } }];
            expect(computeTargetAc(ATTACK, { name: 'DruidTarget', type: 'player' }, characters, CAMPAIGN)).toBe(16);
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
});

// B5-7: the old isBarkskinAcFloorActive boolean gate is gone — the buff lookup
// is private (findBarkskinBuff) and its semantics are pinned here through the
// module's only public seam (computeTargetAc).
describe('barkskin buff matching (through the computeTargetAc seam)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        for (const k of Object.keys(store)) delete store[k];
    });

    it('only matches the barkskin effect key — a same-named non-barkskin buff never arms the floor', () => {
        store['A.activeBuffs'] = [{ name: 'Barkskin', effect: 'mage_armor' }];
        const characters = [{ name: 'A', computedStats: { armorClass: 9 } }];
        expect(computeTargetAc(ATTACK, { name: 'A', type: 'player' }, characters, CAMPAIGN)).toBe(9);
    });

    it('a malformed (non-array) buff bucket never arms the floor', () => {
        store['A.activeBuffs'] = 'not-an-array';
        const characters = [{ name: 'A', computedStats: { armorClass: 9 } }];
        expect(computeTargetAc(ATTACK, { name: 'A', type: 'player' }, characters, CAMPAIGN)).toBe(9);
    });
});

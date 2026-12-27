// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:24:48
/**
 * Skeleton player-row HP re-bake (backlog 2026-12-04 heal descent, owner
 * ruling "re-bake route"). The campaign-select fallback bake runs before the
 * rules engine hydrates computedStats, so a fresh board can persist `1/1`
 * skeleton player rows — the fuel of the interleave family filed as
 * bug-heal-picker-interleaved-hp-pair. When truth becomes available every
 * row STILL carrying the skeleton bake is rewritten bucket-first:
 * `currentHitPoints` bucket > `hitPoints` bucket > roster/character stats.
 * The re-bake NEVER writes a character bucket — it only ever returns new
 * combatSummary rows — and it must not clobber rows a live combat already
 * advanced (rows whose maxHp is NOT the skeleton 1).
 *
 * Sibling lanes (do not re-pin here): the App enter-seam / stats-hydration
 * call sites → App.combat-summary-skeleton-rebake.test.jsx; the base mount-
 * merge contract → initiativeService.test.js (presence, second-turn and
 * activeCreatureName siblings own their deltas).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
    mergeCombatSummaryWithCharacters,
    rebakePlayerRowsWithHpTruth,
} from './initiativeService.js';

// The service reads HP buckets through the real runtime store; seed memory
// only (getStore lane — the same lane adoptCharBucketsFromEntry uses).
import { getStore, clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';

const identity = (name) => name;
const NO_BUCKET = () => ({});

const skeletonRow = (name, extra = {}) => ({
    name, type: 'player', currentHp: 1, maxHp: 1, ...extra,
});

describe('rebakePlayerRowsWithHpTruth — bucket-first HP truth for skeleton rows', () => {
    beforeEach(() => {
        clearRuntimeState('Ann');
        clearRuntimeState('Bob');
    });

    it('currentHitPoints bucket wins over the hitPoints bucket, stats, and the row', () => {
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        const character = { name: 'Ann', computedStats: { hitPoints: 143, currentHitPoints: 55 } };
        const rebaked = rebakePlayerRowsWithHpTruth(
            board, [character], identity,
            () => ({ currentHitPoints: 90, hitPoints: 143 }),
        );
        expect(rebaked.creatures[0]).toMatchObject({ currentHp: 90, maxHp: 143 });
    });

    it('thin hitPoints bucket (max only) resolves BOTH halves and beats roster stats — full-HP truth, no 1/1 left', () => {
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        const character = { name: 'Ann', computedStats: { hitPoints: 120, currentHitPoints: 120 } };
        const rebaked = rebakePlayerRowsWithHpTruth(
            board, [character], identity, () => ({ hitPoints: 143 }),
        );
        expect(rebaked.creatures[0]).toMatchObject({ currentHp: 143, maxHp: 143 });
    });

    it('roster stats are the tier when no bucket exists; a row with no truth at all is kept byte-identical', () => {
        const board = { round: 1, creatures: [skeletonRow('Ann'), skeletonRow('Bob')] };
        const characters = [
            { name: 'Ann', computedStats: { hitPoints: 112, currentHitPoints: 55 } },
            { name: 'Bob' },
        ];
        const rebaked = rebakePlayerRowsWithHpTruth(board, characters, identity, NO_BUCKET);
        expect(rebaked.creatures[0]).toMatchObject({ name: 'Ann', currentHp: 55, maxHp: 112 });
        // Bob has no truth anywhere — his skeleton row is kept byte-identical
        // (the row's own 1/1 is never treated as truth).
        expect(rebaked.creatures[1]).toBe(board.creatures[1]);
    });

    it('0 is a legitimate HP (downed), and a genuinely 1-HP character still shows 1', () => {
        const board = { round: 1, creatures: [skeletonRow('Ann'), skeletonRow('Bob')] };
        const rebaked = rebakePlayerRowsWithHpTruth(board, [], identity, (name) => (
            name === 'Ann'
                ? { currentHitPoints: 0, hitPoints: 143 }
                : { currentHitPoints: 1, hitPoints: 1 }
        ));
        expect(rebaked.creatures[0]).toMatchObject({ currentHp: 0, maxHp: 143 });
        // A true 1/1 character matches the bake values → nothing "changes".
        expect(rebaked.creatures[1]).toBe(board.creatures[1]);
    });

    it("'' and non-numeric bucket values are no-truth, never a Number() artifact", () => {
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        const rebaked = rebakePlayerRowsWithHpTruth(
            board, [{ name: 'Ann', computedStats: { hitPoints: 90, currentHitPoints: 40 } }], identity,
            () => ({ currentHitPoints: '', hitPoints: 'abc' }),
        );
        expect(rebaked.creatures[0]).toMatchObject({ currentHp: 40, maxHp: 90 });
    });

    // No MAX truth anywhere ⇒ the skeleton stands and the helper returns null
    // — the one-shot guard every caller rides. Minting a current over a
    // fabricated max is exactly the fake the fingerprint exists to catch.
    it.each([
        ['no truth at all', [{ name: 'Ann' }], NO_BUCKET],
        ['an empty roster', [], NO_BUCKET],
        // Live-proved 2026-12-04: files can embed STALE computedStats/HP
        // snapshots (file said 73 while the engine's fresh truth is 103), so
        // only the rules-engine output field (computedStats) and buckets are
        // truth tiers — a raw file row never re-bakes anything.
        ['RAW roster mirrors (top-level, no computedStats) are NOT truth', [{ name: 'Ann', currentHitPoints: 61, hitPoints: 90 }], NO_BUCKET],
        // The thin {currentHitPoints} bucket + row-max fallback tolerance is
        // the DISPLAY resolver's law, not a licence to bake 40/1 here:
        // bucket-current is valid truth only with a max to pair.
        ['a current-only bucket (no max to pair)', [], () => ({ currentHitPoints: 40 })],
    ])('%s ⇒ the skeleton stands and the helper returns null (no POST)', (_label, characters, readBucket) => {
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        expect(rebakePlayerRowsWithHpTruth(board, characters, identity, readBucket)).toBeNull();
    });

    it('never clobbers a board combat advanced past — rows with a real maxHp are engine truth', () => {
        const board = {
            round: 4,
            activeCreatureName: 'Ann',
            creatures: [
                { name: 'Ann', type: 'player', currentHp: 30, maxHp: 143, initiative: '12' },
                skeletonRow('Bob', { initiative: '8' }),
            ],
        };
        const rebaked = rebakePlayerRowsWithHpTruth(
            board, [], identity, () => ({ currentHitPoints: 1, hitPoints: 143 }),
        );
        // Ann advanced (real maxHp 143) → stale-hydration 1/143 never lands.
        expect(rebaked.creatures[0]).toBe(board.creatures[0]);
        // Bob still carries the skeleton → re-baked to the bucket truth: a
        // genuinely 1-HP character keeps showing 1 (now honestly 1 of 143).
        expect(rebaked.creatures[1]).toMatchObject({ name: 'Bob', currentHp: 1, maxHp: 143 });
    });

    it('non-player rows and second-turn transport twins are never touched', () => {
        const board = {
            round: 1,
            creatures: [
                // A 1-HP npc carries the same fingerprint — the type guard,
                // not the maxHp check, is what exempts it.
                { name: 'Goblin', type: 'npc', currentHp: 1, maxHp: 1 },
                { name: 'Ann (Second Turn)', type: 'player', secondTurn: true, holderName: 'Ann', currentHp: 1, maxHp: 1 },
            ],
        };
        expect(rebakePlayerRowsWithHpTruth(board, [{ name: 'Ann' }], identity, () => ({ hitPoints: 143 }))).toBeNull();
    });

    it('one-shot: a second pass over the re-baked board returns null — no write-storm', () => {
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        const once = rebakePlayerRowsWithHpTruth(board, [], identity, () => ({ currentHitPoints: 90, hitPoints: 143 }));
        expect(once).not.toBeNull();
        expect(once.creatures[0]).toMatchObject({ currentHp: 90, maxHp: 143 });
        expect(rebakePlayerRowsWithHpTruth(once, [], identity, () => ({ currentHitPoints: 90, hitPoints: 143 }))).toBeNull();
    });

    it('board metadata rides unchanged and only the re-baked rows are new objects', () => {
        const board = {
            round: 2,
            activeCreatureName: 'Ann',
            creatures: [skeletonRow('Ann', { initiative: '20' }), { name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 }],
        };
        const rebaked = rebakePlayerRowsWithHpTruth(board, [], identity, () => ({ hitPoints: 224 }));
        expect(rebaked.round).toBe(2);
        expect(rebaked.activeCreatureName).toBe('Ann');
        expect(rebaked.creatures[0]).toMatchObject({ initiative: '20', currentHp: 224, maxHp: 224 });
        expect(rebaked.creatures[1]).toBe(board.creatures[1]);
    });

    it('the default bucket reader resolves the live runtime store', () => {
        getStore('Ann').set('currentHitPoints', 66);
        getStore('Ann').set('hitPoints', 143);
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        const rebaked = rebakePlayerRowsWithHpTruth(board, [], identity);
        expect(rebaked.creatures[0]).toMatchObject({ currentHp: 66, maxHp: 143 });
    });
});

describe('mergeCombatSummaryWithCharacters — mount merge re-bakes stored skeleton rows', () => {
    beforeEach(() => {
        clearRuntimeState('Ann');
    });

    it('re-bakes the select-baked 1/1 skeleton against the settled roster before the mount POST', () => {
        const stored = {
            round: 1,
            activeCreatureName: 'Ann',
            creatures: [skeletonRow('Ann', { initiative: '', targetName: null, concentration: null })],
        };
        const characters = [{ name: 'Ann', computedStats: { hitPoints: 143 } }];
        const merged = mergeCombatSummaryWithCharacters(stored, characters, identity);
        expect(merged.creatures[0]).toMatchObject({
            name: 'Ann', type: 'player', currentHp: 143, maxHp: 143, initiative: '',
        });
        expect(merged.activeCreatureName).toBe('Ann');
    });

    it('bucket beats stats at the mount lane, and the lane only READS — the wounded bucket value stands', () => {
        getStore('Ann').set('currentHitPoints', 7);
        getStore('Ann').set('hitPoints', 143);
        const stored = { round: 1, creatures: [skeletonRow('Ann')] };
        const characters = [{ name: 'Ann', computedStats: { hitPoints: 143, currentHitPoints: 90 } }];
        const merged = mergeCombatSummaryWithCharacters(stored, characters, identity);
        expect(merged.creatures[0]).toMatchObject({ currentHp: 7, maxHp: 143 });
        // The re-bake never writes a character bucket: the wounded 7 stands.
        expect(getStore('Ann').get('currentHitPoints')).toBe(7);
    });

    it('an already-advanced board keeps its HP through the mount merge — the re-bake no-ops', () => {
        const stored = {
            round: 1,
            creatures: [{ name: 'Ann', type: 'player', initiative: '20', currentHp: 30, maxHp: 143 }],
        };
        const characters = [{ name: 'Ann', computedStats: { hitPoints: 143 } }];
        const merged = mergeCombatSummaryWithCharacters(stored, characters, identity);
        expect(merged.creatures[0]).toMatchObject({ name: 'Ann', currentHp: 30, maxHp: 143 });
    });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-04
/**
 * Skeleton player-row HP re-bake (backlog 2026-12-04 heal descent, owner
 * ruling "re-bake route"). The campaign-select fallback bake runs before the
 * rules engine hydrates computedStats, so a fresh board can persist `1/1`
 * skeleton player rows — the fuel of the interleave family filed as
 * bug-heal-picker-interleaved-hp-pair. When truth becomes available every
 * row STILL carrying the skeleton bake is rewritten bucket-first:
 * `currentHitPoints` bucket > `hitPoints` bucket > roster/character stats >
 * the caller's fallback. The re-bake NEVER writes a character bucket — it
 * only ever returns new combatSummary rows — and it must not clobber rows a
 * live combat already advanced (rows whose maxHp is NOT the skeleton 1).
 *
 * Pins:
 *  - bucket-first resolution order per half, 0 kept as a legitimate HP,
 *    ''/non-numeric treated as "no bucket truth";
 *  - a genuinely 1-HP character still shows 1; a wounded bucket keeps the
 *    wounded value over full-HP stats;
 *  - skeleton retained when no truth exists at all (helper returns null —
 *    the one-shot guard every caller rides);
 *  - advanced rows (maxHp ≠ 1), non-player rows, and second-turn transport
 *    twins are never touched;
 *  - one-shot: a second pass over the re-baked board returns null;
 *  - mergeCombatSummaryWithCharacters re-bakes a stored skeleton board
 *    against the settled roster before the mount POSTs it, and returns the
 *    SAME object when nothing matches (byte-identical mount writes).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    mergeCombatSummaryWithCharacters,
    rebakePlayerRowsWithHpTruth,
} from './initiativeService.js';

// The service reads HP buckets through the real runtime store; seed memory
// only (getStore lane — the same lane adoptCharBucketsFromEntry uses).
import { getStore, clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../dice/diceRoller.js', () => ({ rollD20: vi.fn(() => 10) }));
vi.mock('../npcs/monsterUtils.js', () => ({ getMonsterData: vi.fn(), getMonsterImageUrl: vi.fn() }));
vi.mock('./encounterToInitiative.js', () => ({ getMonsterSaveBonuses: vi.fn(() => ({})) }));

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
        const character = { name: 'Ann', computedStats: { hitPoints: 143 } };
        const rebaked = rebakePlayerRowsWithHpTruth(
            board, [character], identity,
            () => ({ currentHitPoints: 90, hitPoints: 143 }),
        );
        expect(rebaked.creatures[0]).toMatchObject({ currentHp: 90, maxHp: 143 });
    });

    it('hitPoints bucket (thin bucket) wins over roster stats — full-HP truth, no 1/1 left', () => {
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        const character = { name: 'Ann', computedStats: { hitPoints: 143, currentHitPoints: 120 } };
        const rebaked = rebakePlayerRowsWithHpTruth(
            board, [character], identity, () => ({ hitPoints: 143 }),
        );
        expect(rebaked.creatures[0]).toMatchObject({ currentHp: 143, maxHp: 143 });
    });

    it('roster stats are used when no bucket exists; the row values stand as the last resort', () => {
        const board = { round: 1, creatures: [skeletonRow('Ann'), skeletonRow('Bob')] };
        const characters = [
            { name: 'Ann', computedStats: { hitPoints: 112, currentHitPoints: 55 } },
            { name: 'Bob' },
        ];
        const rebaked = rebakePlayerRowsWithHpTruth(board, characters, identity, NO_BUCKET);
        expect(rebaked.creatures[0]).toMatchObject({ name: 'Ann', currentHp: 55, maxHp: 112 });
        // Bob has no truth anywhere — his skeleton row is kept byte-identical.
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

    it('skeleton retained when no truth exists at all — the helper returns null (no POST)', () => {
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        expect(rebakePlayerRowsWithHpTruth(board, [{ name: 'Ann' }], identity, NO_BUCKET)).toBeNull();
        expect(rebakePlayerRowsWithHpTruth(board, [], identity, NO_BUCKET)).toBeNull();
    });

    it('RAW roster file mirrors (top-level currentHitPoints/hitPoints, no computedStats) are NOT truth — the skeleton stands', () => {
        // Live-proved 2026-12-04: files can embed STALE computedStats/HP
        // snapshots (file said 73 while the engine's fresh truth is 103), so
        // only the rules-engine output field (computedStats) and buckets are
        // truth tiers — a raw file row never re-bakes anything.
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        expect(rebakePlayerRowsWithHpTruth(
            board, [{ name: 'Ann', currentHitPoints: 61, hitPoints: 90 }], identity, NO_BUCKET,
        )).toBeNull();
    });

    it('current truth WITHOUT any max truth never mints an invalid current>max pair', () => {
        // A raw character file carries only the currentHitPoints mirror (no
        // max field) — max resolves null ⇒ the skeleton stands untouched.
        const board = { round: 1, creatures: [skeletonRow('Ann')] };
        expect(rebakePlayerRowsWithHpTruth(
            board, [{ name: 'Ann', currentHitPoints: 40 }], identity, NO_BUCKET,
        )).toBeNull();
        // Same when the bucket carries current alone: statsMax is null, but
        // the bucket-current is still valid truth only with a max to pair —
        // the thin {currentHitPoints} bucket + row-max fallback tolerance is
        // the DISPLAY resolver's law, not a licence to bake 40/1 here.
        expect(rebakePlayerRowsWithHpTruth(
            board, [], identity, () => ({ currentHitPoints: 40 }),
        )).toBeNull();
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
            board, [], identity, (name) => (name === 'Ann'
                ? { currentHitPoints: 1, hitPoints: 143 }
                : { currentHitPoints: 1, hitPoints: 143 }),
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
                { name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 },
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

    it('bucket beats stats at the mount lane, and the run-time store is never written', () => {
        getStore('Ann').set('currentHitPoints', 7);
        getStore('Ann').set('hitPoints', 143);
        const stored = { round: 1, creatures: [skeletonRow('Ann')] };
        const characters = [{ name: 'Ann', computedStats: { hitPoints: 143 } }];
        const merged = mergeCombatSummaryWithCharacters(stored, characters, identity);
        expect(merged.creatures[0]).toMatchObject({ currentHp: 7, maxHp: 143 });
        // The re-bake only READS the bucket — the wounded value stands.
        expect(getStore('Ann').get('currentHitPoints')).toBe(7);
    });

    it('nothing to re-bake → the merged board returns unchanged (byte-identical mount writes)', () => {
        const stored = {
            round: 1,
            creatures: [{ name: 'Ann', type: 'player', initiative: '20', currentHp: 30, maxHp: 143 }],
        };
        const characters = [{ name: 'Ann', computedStats: { hitPoints: 143 } }];
        const merged = mergeCombatSummaryWithCharacters(stored, characters, identity);
        expect(merged.creatures[0]).toMatchObject({ currentHp: 30, maxHp: 143 });
    });

    it('setupCreatures-shaped rows (no HP fields) keep their cleared-board skeleton shape', () => {
        const stored = {
            round: 1,
            creatures: [{ name: 'Ann', type: 'player', initiative: '', targetName: null, concentration: null }],
        };
        const merged = mergeCombatSummaryWithCharacters(stored, [{ name: 'Ann' }], identity);
        expect(merged.creatures[0]).not.toHaveProperty('currentHp');
        expect(merged.creatures[0]).not.toHaveProperty('maxHp');
    });
});

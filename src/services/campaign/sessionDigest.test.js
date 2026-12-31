// Loose Threads digest (visual-enhancement plan P3-02) — pins the three
// owner-ruled semantics (2026-12-31) and the fail-soft leg contract:
//   1. unseen NPC = the GM's `met` flag; anything not `met === true` is
//      unseen (a row without the field has never been marked → unseen).
//   2. faction drift = current influence vs the `factionSnapshot` stamped on
//      the most recent PLAYED session; no baseline is an honest empty state.
//   3. carried-over hooks = the previous session's unchecked CUSTOM checklist
//      items + its notes (auto items are link-derived prep, never leftovers).
// Plus: a failed lane leg is reported in `failedLegs`, never read as empty.
import { describe, it, expect } from 'vitest';
import {
    buildLooseThreads,
    buildFactionSnapshot,
    findPreviousSession,
    findDriftBaseline,
} from './sessionDigest.js';

const session = (name, overrides = {}) => ({
    name,
    status: 'planned',
    playedAt: null,
    date: '',
    summary: '',
    notes: '',
    checklist: [],
    links: {},
    ...overrides,
});

describe('buildLooseThreads — open quests', () => {
    it('lists only quests whose status normalizes to active', () => {
        const threads = buildLooseThreads({
            sessions: [],
            quests: [
                { name: 'The Lost Artifact', status: 'active' },
                { name: 'Defeat the Giant Eagle', status: 'completed' },
                { name: 'Broken Promise', status: 'failed' },
                { name: 'No Status Quest' }, // absent status normalizes to active
            ],
            npcs: [],
            factions: [],
        });
        expect(threads.openQuests).toEqual(['The Lost Artifact', 'No Status Quest']);
        expect(threads.failedLegs).toEqual([]);
    });

    it('reports a failed quests leg as failed, never as "no open quests"', () => {
        const threads = buildLooseThreads({ sessions: [], quests: null, npcs: [], factions: [] });
        expect(threads.failedLegs).toContain('quests');
        expect(threads.openQuests).toEqual([]);
    });
});

describe('buildLooseThreads — unseen NPCs (owner ruling: the Met flag)', () => {
    it('treats anything not met === true as unseen, including a missing flag', () => {
        const threads = buildLooseThreads({
            sessions: [],
            quests: [],
            npcs: [
                { name: 'Marta Copperkettle', met: true },
                { name: 'Grixxa', met: false },
                { name: 'Legacy NPC' }, // no met field → never marked → unseen
            ],
            factions: [],
        });
        expect(threads.unseenNpcs).toEqual(['Grixxa', 'Legacy NPC']);
    });

    it('reports a failed npcs leg as failed', () => {
        const threads = buildLooseThreads({ sessions: [], quests: [], npcs: null, factions: [] });
        expect(threads.failedLegs).toContain('npcs');
    });
});

describe('buildLooseThreads — faction drift (owner ruling: snapshot at mark-played)', () => {
    const baselineSession = session('Session 7', {
        status: 'played',
        playedAt: '2026-12-20T12:00:00.000Z',
        factionSnapshot: { 'The Iron Consortium': 3, 'Free Citizens': 5 },
    });

    it('reports influence that changed since the most recent played snapshot', () => {
        const threads = buildLooseThreads({
            sessions: [baselineSession],
            quests: [],
            npcs: [],
            factions: [
                { name: 'The Iron Consortium', influence: 4 }, // drifted up
                { name: 'Free Citizens', influence: 5 },       // unchanged
                { name: 'New Guild', influence: 2 },           // no baseline → omitted
            ],
        });
        expect(threads.factionDrift.baselineSession).toBe('Session 7');
        expect(threads.factionDrift.rows).toEqual([
            { name: 'The Iron Consortium', from: 3, to: 4 },
        ]);
    });

    it('uses the MOST RECENT played snapshot, ignoring planned sessions', () => {
        const older = session('Session 5', {
            status: 'played',
            playedAt: '2026-11-01T12:00:00.000Z',
            factionSnapshot: { 'The Iron Consortium': 1 },
        });
        const threads = buildLooseThreads({
            sessions: [older, baselineSession],
            quests: [],
            npcs: [],
            factions: [{ name: 'The Iron Consortium', influence: 4 }],
        });
        expect(threads.factionDrift.baselineSession).toBe('Session 7');
        expect(threads.factionDrift.rows).toEqual([
            { name: 'The Iron Consortium', from: 3, to: 4 },
        ]);
    });

    it('is an honest empty state with no played snapshot yet', () => {
        const threads = buildLooseThreads({
            sessions: [session('Session 8')], // planned, no snapshot
            quests: [],
            npcs: [],
            factions: [{ name: 'The Iron Consortium', influence: 4 }],
        });
        expect(threads.factionDrift.baselineSession).toBeNull();
        expect(threads.factionDrift.rows).toEqual([]);
    });

    it('reports a failed factions leg as failed', () => {
        const threads = buildLooseThreads({ sessions: [baselineSession], quests: [], npcs: [], factions: null });
        expect(threads.failedLegs).toContain('factions');
        expect(threads.factionDrift.rows).toEqual([]);
    });
});

describe('buildLooseThreads — carried-over hooks (owner ruling: previous session leftovers)', () => {
    it('surfaces the previous session unchecked CUSTOM items and its notes', () => {
        const threads = buildLooseThreads({
            sessions: [
                session('Session 7', {
                    status: 'played',
                    playedAt: '2026-12-20T12:00:00.000Z',
                    notes: '  Keep the pact secret.  ',
                    checklist: [
                        { id: 'auto-map-cave', label: 'Cave set as active map', auto: true, done: false },
                        { id: 'custom-1', label: 'Prep the smuggler ledger', auto: false, done: false },
                        { id: 'custom-2', label: 'Done thing', auto: false, done: true },
                    ],
                }),
            ],
            quests: [],
            npcs: [],
            factions: [],
        });
        expect(threads.carriedHooks).toEqual({
            sessionName: 'Session 7',
            unchecked: [{ id: 'custom-1', label: 'Prep the smuggler ledger' }],
            notes: 'Keep the pact secret.',
        });
    });

    it('excludes the session being planned from "previous"', () => {
        const threads = buildLooseThreads({
            sessions: [
                session('Session 7', { status: 'played', playedAt: '2026-12-20T12:00:00.000Z', notes: 'old' }),
                session('Session 8', { status: 'planned', date: '2026-12-27', notes: 'current draft' }),
            ],
            quests: [],
            npcs: [],
            factions: [],
            planningSessionName: 'Session 8',
        });
        expect(threads.carriedHooks.sessionName).toBe('Session 7');
    });

    it('is null when there is no other session at all', () => {
        const threads = buildLooseThreads({
            sessions: [session('Session 8', { notes: 'only session' })],
            quests: [], npcs: [], factions: [],
            planningSessionName: 'Session 8',
        });
        expect(threads.carriedHooks).toBeNull();
    });
});

describe('findPreviousSession / findDriftBaseline helpers', () => {
    it('prefers playedAt recency, falling back to date, excluding the planning session', () => {
        const a = session('A', { status: 'played', playedAt: '2026-12-01T00:00:00.000Z' });
        const b = session('B', { date: '2026-12-15' });
        expect(findPreviousSession([a, b], 'Z').name).toBe('B'); // newer date wins
        expect(findPreviousSession([a, b], 'B').name).toBe('A');
        expect(findPreviousSession([a], 'A')).toBeNull();
    });

    it('finds the most recent played session carrying a snapshot', () => {
        const withSnap = session('Snap', { status: 'played', playedAt: '2026-12-01T00:00:00.000Z', factionSnapshot: { X: 1 } });
        const noSnap = session('NoSnap', { status: 'played', playedAt: '2026-12-10T00:00:00.000Z' });
        expect(findDriftBaseline([withSnap, noSnap]).sessionName).toBe('Snap');
        expect(findDriftBaseline([noSnap])).toBeNull();
        expect(findDriftBaseline([])).toBeNull();
    });
});

describe('buildFactionSnapshot', () => {
    it('keys current influence by faction name, omitting non-numeric influence', () => {
        expect(buildFactionSnapshot([
            { name: 'The Iron Consortium', influence: 3 },
            { name: 'Free Citizens', influence: 7 },
            { name: 'Bad Row', influence: 'five' },
        ])).toEqual({ 'The Iron Consortium': 3, 'Free Citizens': 7 });
    });

    it('is an empty object for no factions (never null)', () => {
        expect(buildFactionSnapshot([])).toEqual({});
        expect(buildFactionSnapshot(null)).toEqual({});
    });
});
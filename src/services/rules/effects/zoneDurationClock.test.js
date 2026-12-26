// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// L5-003 §8.3 (triage #1) — duration-clock producer tests.
// The clock here is the repo's ROUND counter: entries mature at initiative
// seams (roundToSet / getCurrentCombatRound), NEVER on wall-clock time
// (no-timers MANDATORY). Source audit: Date.now() appears ONLY inside
// addEntry log payloads (benign logging category), never in maturity math.
// OWNERSHIP SPLIT (2026-12-12 trim):
//  • THIS file owns the module's own contract — parser policy, arm ARGS,
//    the initiative-20 round-wrap drain (gate / dirty-store rewrite / NB-1
//    late-arrival survival / log / anchored-entry survival), and the T4 sweep
//    wrappers' gates, delegation ARGS, log copy and count passthrough.
//  • expirationQueue.js INTERNALS are owned elsewhere and therefore mocked
//    here: addExpiration's until-stamped payload (addExpiration.ba001-
//    single-write.test.js), maturity truth table + SWEEP_CLASS_SEAMS class
//    filtering (expirationQueue.test.js, concentrationBackstopDrainMatrix +
//    parkedSitesG3DrainMatrix against the REAL queue), real-sweeper eviction
//    and store scoping (encounterToInitiative.per-creature-seam.test.js).
//    The mock uses the REAL zero-import ladder leaf (durationLadder.js — no
//    hand-written mirror drift), a minimal maturity mirror for the drain, and
//    a plain count source for the class-filtered sweeper.
//  • Caller wiring (initiative/rest seams) is covered by
//    createCreatureHandlers.test.jsx / initiative.test.jsx / restRules-*
//    against this mocked module — not duplicated here.
//
// 2026-12-25 IMPROVE-AND-TRIM pass — 16 → 15 tests, no weakening:
//  • clauseDurationClock table trimmed 8 → 3 rows (one per ladder rung):
//    the multi-point rate pins ('10 minutes'→100, '8 hours'→4800, the
//    '10_minutes' underscore form, '2 hours'→1200) are REDUNDANT with the
//    census in concentrationBackstopDrainMatrix.test.js (same parser call on
//    the same numeric clause, hand-derived rungs — its '1_minute' row pins
//    the underscore form). The parser-level '24 hours' ⇒ {14400, longRest}
//    row STAYS: the census roster carries no ≥24h row and expirationQueue's
//    boundary table pins the ladder classifier, not this parser's day-scale
//    conversion. The refusal + mutual-exclusion legs are this file's per the
//    census header's explicit delegation.
//  • the two armDurationClockIfEnforced arg tests CONSOLIDATED into one
//    it.each — identical assertion structure, ≥1-minute vs sub-minute data.
//  • durationArmNote STRENGTHENED with the negative half of the Q9 display
//    law: rest/longRest copy must NOT contain 'initiative' (toContain alone
//    would pass a copy that borrows BOTH seams).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));
vi.mock('./expirationQueue.js', async () => {
    // The ladder classifier is the REAL pure leaf (expirationQueue.js merely
    // re-exports it) — zero-import module, no engine graph, no mirror drift.
    const { sweepClassForRounds } = await vi.importActual('./durationLadder.js');
    return {
        addExpiration: vi.fn(),
        sweepClassForRounds,
        // Minimal mirror of the real maturity rule (currentRound >=
        // appliedRound + rounds; creature anchors mature ONLY when an
        // activeName is supplied — the round-wrap drain passes null, so
        // anchored entries must survive there). The exhaustive consumer proof
        // lives in this folder's queue tests (real processExpirationList).
        processExpirationList: vi.fn((list, currentRound, _owner, _campaignName, activeName) => {
            const processed = [];
            let expiredCount = 0;
            for (const item of list) {
                const rounds = item.expiryRounds ?? Infinity;
                const isRoundExpired = Number.isFinite(item.appliedRound) && currentRound >= item.appliedRound + rounds;
                const isCreatureExpired = !!(item.expireOnCreatureName && activeName
                    && item.expireOnCreatureName === activeName && currentRound > item.appliedRound);
                if (isRoundExpired || isCreatureExpired) expiredCount++;
                else processed.push(item);
            }
            return { processed, expiredCount, changed: expiredCount > 0 };
        }),
        // Minimal mirror of the real reload-merge (identity Set + serialized-
        // byte fallback); the exhaustive consumer proof lives in this folder's
        // queue write-race lanes (mergeAfterDispatch is expirationQueue-owned).
        // Zero nested writes ⇒ byte-parity with the fallback survivor list.
        mergeAfterDispatch: vi.fn((list, fallback, expired) => {
            if (!Array.isArray(list) || !list.length) return fallback;
            const doomed = new Set(expired);
            const doomedBytes = expired.map(e => JSON.stringify(e));
            return list.filter(e => !doomed.has(e) && !doomedBytes.includes(JSON.stringify(e)));
        }),
        // The class-filtered sweep itself is queue-owned (real-queue proofs:
        // per-creature-seam lane + drain matrices). The wrappers under test
        // owe only delegation ARGS + log copy + count passthrough, so the
        // sweeper is a plain count source each test sets explicitly.
        sweepCombatScopedExpirations: vi.fn(() => 0),
    };
});
vi.mock('./turnStartEffects.js', () => ({ KEY: 'pendingExpirations' }));
vi.mock('../../encounters/combatData.js', () => ({ getCurrentCombatRound: vi.fn(() => 1) }));
vi.mock('../../ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));

import { clauseDurationRounds, clauseDurationClock, durationArmNote, zonesClockEnforcementLive, armDurationClockIfEnforced, drainRoundWrapClocks, sweepNewCombatClocks, sweepRestClocks } from './zoneDurationClock.js';
import { getRuntimeValue, setRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, processExpirationList, sweepCombatScopedExpirations } from './expirationQueue.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';
import { addEntry } from '../../ui/logService.js';

const ZONES_ON = { mode: 'on', zones: true };

beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null);
    getAllStoreKeys.mockReturnValue([]);
    getCurrentCombatRound.mockReturnValue(1);
    sweepCombatScopedExpirations.mockReturnValue(0);
});

describe('authored-duration parsing policy (CLA-334 recipe + owner duration law 2026-11-29)', () => {
    it('sub-minute durations parse to finite round counts; explicit rounds beat a trailing initiative clause', () => {
        const finite = [
            ['1 round', 1],
            ['2_rounds', 2],
            ['2 rounds', 2],
            ['until the end of next turn — 3 rounds', 3],
            ['2 rounds, ends earlier on initiative count 20', 2],
            // initiative-count-20 lair cadence ⇒ 1: matures at the very next round wrap (§8.3 rank 3)
            ['until initiative count 20 next round (advisory)', 1],
            ['until_initiative_count_20_next_round', 1],
            ['until initiative count 20 on the next round (contested Charisma check to escape early — GM-enforced)', 1],
        ];
        for (const [text, rounds] of finite) {
            expect(clauseDurationRounds(text)).toBe(rounds);
        }
    });

    it('authored >=1 MINUTE ⇒ canonical owner-law shape: FINITE minutes×10/hours×600 + the UNIVERSAL ELAPSED-TIME LADDER class (1 round = 6 seconds; ≥1m <1h combat, ≥1h <24h rest, ≥24h longRest — Infinity RETIRED, AGENTS.md restated 2026-11-29)', () => {
        // One row per ladder rung — the multi-point rate pins live in the
        // concentrationBackstopDrainMatrix census (same parser, disk quotes).
        for (const [text, rounds, until] of [
            ['1 minute', 10, 'combat'], // the canonical owner-law example
            ['1 hour', 600, 'rest'],
            ['24 hours', 14400, 'longRest'], // day-scale rung — parser-level pin (census roster has no ≥24h row)
        ]) {
            expect(clauseDurationClock(text), text).toEqual({ rounds, until });
            // The sub-minute parser REFUSES ≥1-minute clauses — exactly one
            // canonical clock shape per duration; a law-classed count ALWAYS
            // rides its marker (a bare countdown is the superseded pre-2026-10
            // shape, never emitted here).
            expect(clauseDurationRounds(text), text).toBeUndefined();
        }
        // Sub-minute counts stay plain: no marker is ever fabricated for them.
        expect(clauseDurationRounds('2 rounds')).toBe(2);
        expect(clauseDurationClock('2 rounds')).toBeUndefined();
    });

    it('indefinite / re-crest-bounded / unauthored durations parse to NOTHING — never a fabricated clock (MA-1215)', () => {
        const unclocked = [
            'concentration',
            'until dismissed',
            'until dismissed or used again (advisory)',
            // BOUNDED BY RE-CREST, not by the trailing initiative clause — never clocked to the cadence
            'until the dragon uses this lair action again or dies; mud hardens at initiative count 20 next round (advisory)',
            null,
            undefined,
            '',
        ];
        for (const text of unclocked) {
            expect(clauseDurationRounds(text)).toBeUndefined();
            expect(clauseDurationClock(text)).toBeUndefined();
        }
    });
});

describe('zonesClockEnforcementLive', () => {
    it('true ONLY with campaign + mode on + zones flag', () => {
        getRuntimeValue.mockReturnValue(ZONES_ON);
        expect(zonesClockEnforcementLive('test-campaign')).toBe(true);
        for (const enforcement of [null, undefined, { mode: 'off', zones: true }, { mode: 'on', zones: false }]) {
            getRuntimeValue.mockReturnValue(enforcement);
            expect(zonesClockEnforcementLive('test-campaign')).toBe(false);
        }
        getRuntimeValue.mockReturnValue(ZONES_ON);
        expect(zonesClockEnforcementLive(null)).toBe(false);
    });
});

describe('armDurationClockIfEnforced', () => {
    const base = {
        campaignName: 'test-campaign',
        ownerName: 'Dragon',
        targetName: 'Dragon',
        effects: [{ type: 'remove_target_effect', effectKey: 'lair_darkness', source: 'Dragon', target: 'Dragon' }],
        durationText: '1 minute',
    };

    // Both legs of the arming contract in one table. The ≥1-minute leg returns
    // the ladder CLASS sentinel (display prose only — the STORED entry carries
    // the finite number) and rides until on the arm; the sub-minute leg returns
    // the plain count with NO until key. Arming ARGS are this module's contract;
    // the until-stamped payload written INSIDE addExpiration is owned VERBATIM
    // by addExpiration.ba001-single-write.test.js.
    it.each([
        { durationText: '1 minute', armed: 'combat', rounds: 10, marker: { until: 'combat' } },
        { durationText: '2 rounds', armed: 2, rounds: 2, marker: {} },
    ])('live + "$durationText" ⇒ ONE merged arm with exact args — returns $armed (≥1 minute ⇒ finite count + until marker, 1 minute ⇒ 10 rounds owner duration law; sub-minute ⇒ plain count, no until key)', ({ durationText, armed, rounds, marker }) => {
        getRuntimeValue.mockReturnValue(ZONES_ON);
        expect(armDurationClockIfEnforced({ ...base, durationText })).toBe(armed);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'Dragon',
            targetName: 'Dragon',
            effects: base.effects,
            campaignName: 'test-campaign',
            rounds,
            ...marker,
        });
    });

    it('NEVER arms — returns null with ZERO writes whenever enforcement is off or nothing is authored', () => {
        const noArmCases = [
            [{ ...base }, null, 'enforcement absent'],
            [{ ...base }, { mode: 'off', zones: true }, 'enforcement mode off'],
            [{ ...base }, { mode: 'on', zones: false }, 'zones flag off even with text present'],
            [{ ...base, campaignName: null }, ZONES_ON, 'no campaign'],
            [{ ...base, ownerName: null }, ZONES_ON, 'no owner store'],
            [{ ...base, effects: [] }, ZONES_ON, 'empty effects'],
            [{ ...base, durationText: 'concentration' }, ZONES_ON, 'concentration stays concentration'],
            [{ ...base, durationText: 'until dismissed' }, ZONES_ON, 'dismiss-bounded'],
            [{ ...base, durationText: null }, ZONES_ON, 'no duration text'],
        ];
        for (const [ctx, enforcement] of noArmCases) {
            getRuntimeValue.mockReturnValue(enforcement);
            expect(armDurationClockIfEnforced(ctx)).toBeNull();
        }
        expect(addExpiration).not.toHaveBeenCalled();
    });

    it('durationArmNote: each class reads its OWN seams (Q9 display law — the rest/longRest copy never borrows the initiative-roll claim); finite counts read as plain round clocks', () => {
        expect(durationArmNote('combat')).toContain('next initiative roll or a rest');
        expect(durationArmNote('rest')).toContain('short or long rest');
        expect(durationArmNote('longRest')).toContain('at a long rest');
        // Negative half of the Q9 law: the rest-seam classes must NEVER carry
        // the initiative-roll claim — toContain alone would pass a copy that
        // borrows BOTH seams.
        expect(durationArmNote('rest')).not.toContain('initiative');
        expect(durationArmNote('longRest')).not.toContain('initiative');
        expect(durationArmNote(2)).toBe('2 rounds (enforcement: zones)');
    });
});

describe('drainRoundWrapClocks — initiative-20 cadence seam (rank 3)', () => {
    const lairEntry = (appliedRound, expiryRounds = 1) => ({
        target: 'Hero',
        effects: [{ type: 'remove_target_effect', effectKey: 'lair_fog_cloud', source: 'Dragon', target: 'Hero' }],
        appliedRound,
        expiryRounds,
        expireOnCreatureName: null,
    });

    it('enforcement off / no campaign ⇒ zero scans, zero writes (byte-parity)', () => {
        getRuntimeValue.mockReturnValue(null);
        expect(drainRoundWrapClocks({ campaignName: 'test-campaign', roundToSet: 2 })).toBe(0);
        expect(drainRoundWrapClocks({ campaignName: null, roundToSet: 2 })).toBe(0);
        expect(getAllStoreKeys).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('zones ON: matures round clocks at the wrap, rewrites the DIRTY store once, logs the count — creature-anchored entries SURVIVE and survivor-only stores are NOT rewritten', () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'enforcement') return ZONES_ON;
            if (name === 'Dragon' && key === 'pendingExpirations') return [lairEntry(1), lairEntry(1, 5)];
            if (name === 'Hero' && key === 'pendingExpirations') return [{ ...lairEntry(0, Infinity), expireOnCreatureName: 'Hero' }];
            if (name === 'Goblin' && key === 'pendingExpirations') return [lairEntry(1, 5)]; // nothing matured
            return null;
        });
        getAllStoreKeys.mockReturnValue(['campaign', 'Dragon', 'Hero', 'Goblin']);
        expect(drainRoundWrapClocks({ campaignName: 'test-campaign', roundToSet: 2 })).toBe(1);
        // ONE rewrite — the dirty Dragon store, carrying the un-matured
        // survivor only. Hero's anchored entry must NOT expire (drain passes
        // activeName: null — if it leaked its store key as activeName, the
        // anchor would fire), and Goblin's survivor-only store stays
        // byte-untouched (changed=false ⇒ no write).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('Dragon', 'pendingExpirations', [lairEntry(1, 5)], 'test-campaign');
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            automationType: 'enforcement_clock_expired',
            characterName: 'Campaign',
            description: expect.stringContaining('Initiative-20 cadence: 1 zone/effect clock expired at the round-2 wrap'),
        }));
    });

    it('no roundToSet falls back to getCurrentCombatRound at the seam', () => {
        getCurrentCombatRound.mockReturnValue(2);
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'enforcement') return ZONES_ON;
            if (key === 'pendingExpirations') return [lairEntry(1)];
            return null;
        });
        getAllStoreKeys.mockReturnValue(['Dragon']);
        expect(drainRoundWrapClocks({ campaignName: 'test-campaign' })).toBe(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('Dragon', 'pendingExpirations', [], 'test-campaign');
    });

    // TERMINAL processExpirationList override (vi.clearAllMocks keeps mock
    // implementations): the sweep-wrapper lanes below never consume it, so
    // the override stays contained to this pin.
    it('NB-1 reload-merge: a clock armed mid-dispatch on the SAME store by a dispatch leg (the FP immunity-grant producer — its nested addExpiration replaces the store before the caller rewrites) SURVIVES the wrap rewrite; the pre-fix blind processed write squashed it', () => {
        // Identity-preserving store (the real store keeps entry references
        // across get/set — mergeAfterDispatch's identity arm). The store starts
        // with one matured FP ladder clock whose frightful_presence_immunity_grant
        // leg fires grantFrightfulPresenceImmunity's nested addExpiration DURING
        // processing — the real emitter replaces the store with [..old,
        // lateArrival] before its first await, so the caller's pre-dispatch
        // `list` reference stays the OLD array while the reload sees the new.
        const fpClock = {
            target: 'Hero',
            effects: [{ type: 'frightful_presence_immunity_grant' }],
            appliedRound: 1,
            expiryRounds: 1,
            expireOnCreatureName: null,
        };
        const immunityClock = {
            target: 'Hero',
            effects: [{ type: 'remove_target_effect', effectKey: 'frightful_presence_immunity', source: 'Dracolich', target: 'Hero' }],
            appliedRound: 2,
            expiryRounds: 14400,
            expireOnCreatureName: null,
            until: 'longRest',
        };
        let store = [fpClock];
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'enforcement') return ZONES_ON;
            if (name === 'Dracolich' && key === 'pendingExpirations') return store;
            return null;
        });
        getAllStoreKeys.mockReturnValue(['campaign', 'Dracolich']);
        processExpirationList.mockImplementation(() => {
            // The dispatch leg's nested arm lands on THIS store mid-processing.
            store = [...store, immunityClock];
            return { processed: [], expiredCount: 1, changed: true };
        });
        expect(drainRoundWrapClocks({ campaignName: 'test-campaign', roundToSet: 2 })).toBe(1);
        // Strongest form: the write carries the late arrival's bytes — the FP
        // clock was the store's ONLY entry, so the pre-fix blind `processed`
        // write here would be [] and silently squash the 14400-round day-scale
        // clock (immunity te immortal until manual GM clear — an AGENTS.md
        // Duration-policy violation for an authored ≥24h duration).
        expect(setRuntimeValue).toHaveBeenCalledWith('Dracolich', 'pendingExpirations', [immunityClock], 'test-campaign');
    });
});

describe('no-timers T4 — sweep wrappers: gates, delegation args, log copy', () => {
    it('gates: enforcement OFF (board) or no resting-creature name (rest) ⇒ ZERO delegation, zero log', async () => {
        getRuntimeValue.mockReturnValue(null);
        expect(await sweepNewCombatClocks('test-campaign')).toBe(0);
        expect(await sweepNewCombatClocks(null)).toBe(0);
        expect(await sweepRestClocks('test-campaign', 'short')).toBe(0);
        expect(sweepCombatScopedExpirations).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('board clear: delegates the ALL-stores sweep (seam newCombat, NO ownerName) and logs the swept count', async () => {
        getRuntimeValue.mockImplementation((name, key) =>
            (name === 'campaign' && key === 'enforcement' ? ZONES_ON : null));
        sweepCombatScopedExpirations.mockReturnValue(1);
        expect(await sweepNewCombatClocks('test-campaign')).toBe(1);
        // Delegation WITHOUT ownerName = every store; the class filter +
        // survivor rewrite INSIDE the queue are owned by the real-queue
        // suites (per-creature-seam lane proves the real sweeper evicts
        // until:'combat' entries board-wide and logs the same count).
        expect(sweepCombatScopedExpirations).toHaveBeenCalledWith({ campaignName: 'test-campaign', seam: 'newCombat' });
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            automationType: 'enforcement_clock_expired',
            characterName: 'Campaign',
            description: expect.stringContaining('Combat board cleared: 1 combat-scoped effect ended'),
        }));
    });

    it('rests: short AND long map to their ladder seams scoped to the RESTING creature only (owner ruling 2026-11-10), with class-neutral "timed effects" audit copy (backlog 2026-11-30 — never call an hour/day-scale drain "combat-scoped")', async () => {
        for (const [restKind, seam, owner, count, want] of [
            ['short', 'shortRest', 'Hero1', 1, "Short rest: Hero1's 1 timed effect ended (enforcement: zones)."],
            ['long', 'longRest', 'Dragon', 1, "Long rest: Dragon's 1 timed effect ended (enforcement: zones)."],
            // A long rest drains a MIX of ladder rungs — no single class label
            // would stay honest, so the row names no class at all.
            ['long', 'longRest', 'Dragon', 3, "Long rest: Dragon's 3 timed effects ended (enforcement: zones)."],
        ]) {
            vi.clearAllMocks();
            sweepCombatScopedExpirations.mockReturnValue(count);
            expect(await sweepRestClocks('test-campaign', restKind, owner)).toBe(count);
            // Delegation WITH ownerName = just the resting creature's store,
            // never the board-wide sweep (per-creature seam law), carrying the
            // ladder seam kind ('shortRest'/'longRest').
            expect(sweepCombatScopedExpirations).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                ownerName: owner,
                seam,
            });
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                automationType: 'enforcement_clock_expired',
                characterName: owner,
                description: want,
            }));
            // The exact-row pin above already excludes the stale class label;
            // this guard fails loudly if the copy ever re-borrows it.
            expect(addEntry.mock.calls[0][1].description).not.toContain('combat-scoped');
        }
    });

    it('zero swept ⇒ count returned but NO log row at either seam (the swept > 0 guard — nothing armed stays silent)', async () => {
        getRuntimeValue.mockImplementation((name, key) =>
            (name === 'campaign' && key === 'enforcement' ? ZONES_ON : null));
        sweepCombatScopedExpirations.mockReturnValue(0);
        expect(await sweepNewCombatClocks('test-campaign')).toBe(0);
        expect(await sweepRestClocks('test-campaign', 'short', 'Dragon')).toBe(0);
        // Both seams DID delegate (non-vacuous) — the silence is the zero-count guard.
        expect(sweepCombatScopedExpirations).toHaveBeenCalledTimes(2);
        expect(addEntry).not.toHaveBeenCalled();
    });
});
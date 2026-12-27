// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:36:29
// W-MONK #44 — the Trickery Blessing confirm-leg duration clock
// (tricksterBlessingClock.js). The expirations barrel is mocked (the
// addExpiration spy is the observable), while the canonical parser
// (clauseDurationClock ← zoneDurationClock ← durationLadder) runs REAL —
// the derivation under test is the owner duration law's, not a mock's.
// The mock set mirrors buffHandler.basic-effects.test.js (the suite that
// proves this module graph loads side-effect-free under it). Caller wiring
// (which leg the confirm modal calls, and its copy) is owned by
// useCharActionsModalHandlers.buffs.test.js — it mocks THIS module, so
// nothing here duplicates it.
// Owner ruling 6.6(2) (#931 residual, 2026-12-21): the RE-GRANT leg
// refreshes the live clock (single row, anchor reset) instead of stacking
// a twin — addExpiration APPENDS (no per-target/buff dedupe), so a second
// arm would leave the ORIGINAL earlier-firing entry as the effective ender
// (stale early removal + duplicate row).
//
// Disk anchors (public/data/classes.json + public/data/2024/classes.json):
// the 5e Trickery row's authored '1 hour' arms the canonical FINITE 600-
// round clock + 'rest' sweep marker (AGENTS.md 2026-11-29 ladder: ≥1 h
// <24 h — a short OR long rest drains it early, count maturity ends it at
// 1 hour, an initiative roll NEVER does); the 2024 row's 'long_rest'
// parses to NO clock (manual seam — the long-rest wipe is its ender).
// Both rows share the 'advantage_on_stealth' effect key — the one
// EFFECT_DELEGATES (buffHandler.js) fingerprint that opens the shared
// target-picker modal.
//
// 2026-12-27 IMPROVE-AND-TRIM pass — 12 → 10 runs, no weakening:
//  • '1_hour' underscore-idiom row REMOVED — the module passes durationText
//    straight to clauseDurationClock (zero transform), and the parser's
//    underscore tolerance is owned by the census in
//    concentrationBackstopDrainMatrix.test.js (its '1_minute' row).
//  • the two disk-anchor tests CONSOLIDATED into one (same fixture helpers,
//    one story: the disk rows drive the clock ruleset-neutrally).
//  • the same-round byte-identical refresh row REMOVED — subsumed by the
//    reset row's full-list toEqual (any corrupted field fails there); what
//    it pinned was the spread's bytes, not a contract.
//  • the two no-clock-to-refresh rows CONSOLIDATED into one it.each and
//    GAINED a malformed-entry row (the effects-array guard: a malformed
//    store entry is honestly refused — false + zero writes, never a crash
//    or a fabricated clock — no-fallback law).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    // The barrel re-export of the store key the refresh leg reads/writes
    // (mirrors turnStartEffects.js:23 — the mock set owns the value here).
    KEY: 'pendingExpirations',
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { armTricksterBlessingClock, refreshTricksterBlessingClock } from './tricksterBlessingClock.js';
import * as expirations from '../../rules/effects/expirations.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'TestCleric';
const TARGET = 'Ally1';
const BUFF = 'Blessing of the Trickster';

const arm = (overrides = {}) => armTricksterBlessingClock({
    casterName: CASTER,
    targetName: TARGET,
    buffName: BUFF,
    durationText: '1 hour',
    campaignName: CAMPAIGN,
    ...overrides,
});

describe('armTricksterBlessingClock', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("arms the canonical {600, 'rest'} clock for the 5e row's authored '1 hour'", () => {
        const clock = arm();

        expect(clock).toEqual({ rounds: 600, until: 'rest' });
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: CASTER,
            targetName: TARGET,
            effects: [{ type: 'remove_active_buff', buffName: BUFF }],
            campaignName: CAMPAIGN,
            rounds: 600,
            until: 'rest',
        });
    });

    it.each([
        ["the 2024 row's 'long_rest' marker (manual seam — long-rest wipe is the ender)", 'long_rest'],
        ['indefinite text (MA-1215: never fabricate a clock)', 'until dispelled'],
        ['empty string', ''],
        ['undefined duration', undefined],
    ])('arms NO clock for %s', (_label, durationText) => {
        const clock = arm({ durationText });

        expect(clock).toBeNull();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    describe('disk anchors (both ruleset rows)', () => {
        const classes5e = JSON.parse(readFileSync('public/data/classes.json', 'utf8'));
        const classes2024 = JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8'));

        const trickery5e = () => {
            const cleric = classes5e.find(c => c.name === 'Cleric');
            const trickery = cleric.subclasses.find(sc => sc.name === 'Trickery');
            const level1 = trickery.class_levels.find(l => l.level === 1);
            return level1.features.find(f => f.name === BUFF);
        };
        const trickery2024 = () => {
            const cleric = classes2024.find(c => c.name === 'Cleric');
            const trickery = cleric.majors.find(m => m.name === 'Trickery Domain');
            return trickery.features.find(f => f.name === BUFF);
        };

        it('the disk rows drive the clock ruleset-neutrally: the 5e row carries the W-MONK #44 book automation (2014 PHB: action, Touch, other than yourself, 1 hour) and its authored duration arms the canonical {600, \'rest\'} clock; the 2024 row\'s duration arms NO clock', () => {
            const feature5e = trickery5e();
            expect(feature5e).toBeDefined();
            // The no-self restriction is book text on the row description
            // (2014 PHB p.62) + enforced by the picker's is2024 self-refusal
            // gate (SecondaryTargetModals.jsx, owner ruling W4(A)) — the
            // target token itself is the fleet's 'willing_creature' vocabulary.
            expect(feature5e.automation).toEqual({
                type: 'temp_buff',
                effect: 'advantage_on_stealth',
                action: 'action',
                range: 'Touch',
                target: 'willing_creature',
                duration: '1 hour',
                casting_time: '1 action',
            });
            expect(feature5e.description).toContain('other than yourself');

            // Both rows ride the ONE effect fingerprint → the shared
            // EFFECT_DELEGATES.advantage_on_stealth picker lane.
            const feature2024 = trickery2024();
            expect(feature2024).toBeDefined();
            expect(feature2024.automation.effect).toBe('advantage_on_stealth');

            // The disk duration BYTES drive the clock: 5e arms, 2024 does not.
            arm({ durationText: feature5e.automation.duration });
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
            expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 600, until: 'rest' }));

            vi.clearAllMocks();
            arm({ durationText: feature2024.automation.duration });
            expect(expirations.addExpiration).not.toHaveBeenCalled();
        });
    });
});

// Owner ruling 6.6(2) (#931 residual, 2026-12-21) — the re-grant leg
// REFRESHES the live clock instead of stacking a twin: the refresh
// rewrites the ONE live entry's appliedRound anchor — the finite count +
// sweep marker ride untouched, maturity stays at the round seam (owner
// duration law). The 2024 row arms NO clock ('long_rest' parses to no
// clock), so its re-grant finds nothing to refresh: false, ZERO writes.
describe('refreshTricksterBlessingClock', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const liveEntry = (overrides = {}) => ({
        target: TARGET,
        effects: [{ type: 'remove_active_buff', buffName: BUFF }],
        appliedRound: 10,
        expiryRounds: 600,
        expireOnCreatureName: null,
        until: 'rest',
        ...overrides,
    });

    const refresh = (overrides = {}) => refreshTricksterBlessingClock({
        casterName: CASTER,
        targetName: TARGET,
        buffName: BUFF,
        campaignName: CAMPAIGN,
        ...overrides,
    });

    it('resets the ONE live clock anchor to the current round — single merged write, count + until marker untouched, addExpiration NEVER re-called (no stacked twin), unrelated entries survive', () => {
        const unrelated = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Other Blessing' }], appliedRound: 5, expiryRounds: 10, expireOnCreatureName: null };
        getRuntimeValue.mockReturnValue([unrelated, liveEntry()]);
        getCurrentCombatRound.mockReturnValue(50);

        expect(refresh()).toBe(true);

        expect(getRuntimeValue).toHaveBeenCalledWith(CASTER, 'pendingExpirations');
        expect(getCurrentCombatRound).toHaveBeenCalledWith(CAMPAIGN);
        // ONE merged write (the BA-001 lesson — two un-awaited writes on the
        // same replace route could reorder network-side).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(CASTER, 'pendingExpirations', [
            unrelated,
            { ...liveEntry(), appliedRound: 50 },
        ], CAMPAIGN);
        // The refresh NEVER stacks: a second addExpiration would append a
        // twin clock whose original still fires first — the exact defect
        // ruling 6.6(2) bars.
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it.each([
        ['no live entry for the (target, buff) pair (the 2024 long_rest shape: no clock ever armed)', [
            liveEntry({ target: 'SomeoneElse' }),
            liveEntry({ effects: [{ type: 'remove_active_buff', buffName: 'Other Blessing' }] }),
        ]],
        ['malformed entry — effects not an array (the guard refuses it: no crash, no fabrication)', [
            { target: TARGET, effects: 'not-an-array', appliedRound: 10 },
        ]],
        ['missing/non-array store list', null],
    ])('nothing to refresh (%s) → false, ZERO writes', (_label, storeList) => {
        getRuntimeValue.mockReturnValue(storeList);

        expect(refresh()).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });
});

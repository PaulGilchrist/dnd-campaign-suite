// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:23:17
// CLA-333 Option A: base Dash is a free Bonus Action, always available. Expending 1
// Focus Point is the opt-in upgrade to Disengage + Dash + doubled jump. The handler
// auto-upgrades when FP are available and falls back to the free Dash at FP<cost — it
// NEVER refuses (a Monk always gets the base free Dash).
//
// Lane: stepOfTheWind-specific gate/resources/telemetry at the source. Destructive
// Stride internals are canon in destructiveStrideHandler's own lanes — this file pins
// the DELEGATION ONLY (call args + result pass-through + epitome gate). The
// disengage-event stamp internals are canon in common/disengageEvent.test.js; this
// file pins only that the upgrade face stamps it (and the free face stamps nothing).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./destructiveStrideHandler.js', () => ({
    handle: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './stepOfTheWindHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as destructiveStride from './destructiveStrideHandler.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestMonk',
        level: 2,
        class: {
            class_levels: [{ level: 2, focus_points: 2 }],
        },
        specialActions: [],
        ...overrides,
    };
}

// automation overrides MERGE into the base (never replace it), so a fixture can
// never accidentally drop the type key.
function makeAction(overrides = {}) {
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Step of the Wind',
        description: 'Take Dash as Bonus Action, or expend 1 Focus Point for Disengage + Dash with doubled jump distance.',
        automation: {
            type: 'step_of_the_wind',
            ...automationOverrides,
        },
        ...rest,
    };
}

function setupRuntimeMocks(mocks) {
    runtimeState.getRuntimeValue.mockImplementation((player, prop, camp) => {
        const key = `${player}:${prop}:${camp}`;
        return key in mocks ? mocks[key] : undefined;
    });
}

const focusWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'focusPoints');

const FREE_POPUP = 'TestMonk used Step of the Wind: Dash as a Bonus Action (free — no Focus Point available to expend for Disengage + doubled jump).';

// ── Tests: FP upgrade branch (FP >= cost → spend + Disengage) ─
// One contract, one call: the upgrade spends exactly 1 FP, resyncs the UI, logs,
// and grants the Disengage mechanical output (self te row + event stamp + a
// turn-start expiration whose source matches the te row). The free face stamps
// NOTHING — pinned by the zero-write assertion in the free-Dash block below.

describe('stepOfTheWindHandler — FP upgrade (spend 1 FP → Disengage + Dash)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('FP=2: spends exactly 1 FP once, popup + resync event + log, te row + Disengage stamp + expiration', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:TestCampaign': 2,
            'campaign:targetEffects:TestCampaign': [
                { target: 'Goblin', source: 'Someone', effect: 'next_attack_advantage' },
            ],
        });
        const listener = vi.fn();
        window.addEventListener('focus-points-updated', listener);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);
        window.removeEventListener('focus-points-updated', listener);

        // Popup shape + copy
        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Step of the Wind');
        expect(result.payload.automationType).toBe('step_of_the_wind');
        expect(result.payload.automation).toEqual({ type: 'step_of_the_wind' });
        expect(result.payload.description).toBe('TestMonk expended 1 Focus Point on Step of the Wind: Disengage + Dash as a bonus action, doubled jump distance. (1 Focus Points remaining).');
        // CLA-333: exactly ONE focusPoints write per activation (no double-spend)
        expect(focusWrites()).toHaveLength(1);
        expect(focusWrites()[0]).toEqual(['TestMonk', 'focusPoints', 1, campaignName]);
        // UI resync event
        expect(listener).toHaveBeenCalledTimes(1);
        // Campaign log (mandatory for every automation)
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestMonk',
            abilityName: 'Step of the Wind',
            description: 'TestMonk spent 1 Focus Point on Step of the Wind: Disengage + Dash as a bonus action (no Opportunity Attacks against you until the start of your next turn); jump distance doubled',
        });
        // Disengage mechanical output: the self no_opportunity_attacks te row
        // APPENDED to the stored bucket via writeTargetEffectsBucket (the te
        // STAYS — OA enforcement consumes it).
        const teWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects');
        expect(teWrites).toHaveLength(1);
        expect(teWrites[0][0]).toBe('campaign');
        expect(teWrites[0][3]).toBe(campaignName);
        expect(teWrites[0][2]).toEqual([
            { target: 'Goblin', source: 'Someone', effect: 'next_attack_advantage' },
            { target: 'TestMonk', source: 'Step of the Wind', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ]);
        // PP173/#402: the Disengage-action EVENT stamps ALONGSIDE the te on
        // the upgrade face (the event is the 2024 Sentinel Guardian disjunct's
        // own read path, common/disengageEvent.js; real combatData cache is
        // cold → round 1).
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign', 'lastDisengageAction',
            expect.objectContaining({ creatureName: 'TestMonk', sourceName: 'Step of the Wind', round: 1 }),
            campaignName,
        );
        // The turn-start expiration removes the te row; its source must match
        // the te row's source (remove_target_effect matches on source).
        expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'TestMonk', targetName: 'TestMonk', effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Step of the Wind', target: 'TestMonk' }], campaignName, rounds: undefined, expireOnCreatureName: 'TestMonk' });
    });
});

// ── Tests: free Dash branch (FP < cost → NEVER refused) ───────

describe('stepOfTheWindHandler — free Dash (FP < cost, Option A: never refused)', () => {
    beforeEach(() => vi.clearAllMocks());

    it.each([
        { label: 'FP=0 at production cost amount 1', focus: 0, automation: { cost: { resource: 'focus_points', amount: 1 } } },
        { label: 'FP=1 below cost 2 does not spend the available FP', focus: 1, automation: { cost: { amount: 2 } } },
        { label: 'cost amount 0 defaults to cost 1', focus: 0, automation: { cost: { amount: 0 } } },
    ])('$label → free Dash popup + log, zero state writes, zero expirations', async ({ focus, automation }) => {
        setupRuntimeMocks({ 'TestMonk:focusPoints:TestCampaign': focus });

        const result = await handle(makeAction({ automation }), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(FREE_POPUP);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: 'TestMonk',
            abilityName: 'Step of the Wind',
            description: 'TestMonk used Step of the Wind to Dash as a bonus action (free; no Focus Point available, so no Disengage or doubled jump)',
        });
    });

    it('missing / null / unmatched class data → maxFocus 0 → free Dash, never the upgrade', async () => {
        setupRuntimeMocks({});
        const cases = [
            { name: 'TestMonk', level: 2 },                       // no class object
            makePlayerStats({ class: { class_levels: null } }),   // null class_levels
            makePlayerStats({ class: {} }),                       // no class_levels key
            makePlayerStats({ level: 5, class: { class_levels: [{ level: 99, focus_points: 3 }] } }), // no matching level
        ];
        for (const stats of cases) {
            const result = await handle(makeAction(), stats, campaignName);
            expect(result.payload.description).toBe(FREE_POPUP);
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        }
    });
});

// ── Tests: focus points resolution (?? maxFocus, runtime precedence) ──

describe('stepOfTheWindHandler — focus points resolution (upgrade branch)', () => {
    beforeEach(() => vi.clearAllMocks());

    it.each([
        { label: 'runtime undefined → maxFocus from class_levels', mocks: {}, remaining: 1 },
        { label: 'runtime value wins; FP==cost boundary spends to 0', mocks: { 'TestMonk:focusPoints:TestCampaign': 1 }, remaining: 0 },
    ])('FP resolution — $label', async ({ mocks, remaining }) => {
        setupRuntimeMocks(mocks);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain(`(${remaining} Focus Points remaining)`);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('TestMonk', 'focusPoints', remaining, campaignName);
    });
});

// ── Tests: Heightened Step of the Wind ─────────────────────────

describe('stepOfTheWindHandler — Heightened Step of the Wind (FP upgrade)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('adds the willing-creature clause to popup and log; the expiration source follows the action name', async () => {
        setupRuntimeMocks({ 'TestMonk:focusPoints:TestCampaign': 2 });

        const result = await handle(makeAction({ name: 'Heightened Step of the Wind' }), makePlayerStats(), campaignName);

        expect(result.payload.name).toBe('Heightened Step of the Wind');
        expect(result.payload.description).toBe('TestMonk expended 1 Focus Point on Heightened Step of the Wind: Disengage + Dash as a bonus action, doubled jump distance. Moving a willing creature within 5 feet (Large or smaller) with you. (1 Focus Points remaining).');
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            abilityName: 'Heightened Step of the Wind',
            description: expect.stringContaining('moving a willing creature within 5 feet (Large or smaller) with you'),
        }));
        // The expiration source follows the action name — remove_target_effect
        // matches on source, so the row must stay removable.
        expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Heightened Step of the Wind', target: 'TestMonk' }],
        }));
    });
});

// ── Tests: Destructive Stride delegation (pin delegation only) ──
// Destructive Stride internals (epitome-gate/modal opener inside its own handle)
// are canon in destructiveStrideHandler.* lanes. These pins cover only that this
// handler reads its own epitome key, finds the feature, forwards exact args, and
// passes the result through. S77 (fixpass#1144): the carrier feature migrated
// 'Destructive Stride' → 'Elemental Epitome' (the book grants Destructive Stride
// inside Elemental Epitome; the standalone row was deleted) — the fixtures below
// carry the Epitome row shape.

describe('stepOfTheWindHandler — Destructive Stride delegation', () => {
    beforeEach(() => vi.clearAllMocks());

    it('invokes Destructive Stride with the Elemental Epitome feature and passes its result through', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:TestCampaign': 2,
            'TestMonk:elementalEpitomeActive:TestCampaign': true,
        });

        const epitomeFeature = { name: 'Elemental Epitome', automation: { type: 'elemental_epitome' } };
        const playerStats = makePlayerStats({ specialActions: [epitomeFeature] });
        const dsResult = { type: 'modal', modalName: 'destructiveStride', payload: { action: {}, playerStats: {}, campaignName } };
        destructiveStride.handle.mockResolvedValueOnce(dsResult);

        const result = await handle(makeAction(), playerStats, campaignName);

        expect(destructiveStride.handle).toHaveBeenCalledWith(epitomeFeature, playerStats, campaignName);
        expect(result).toBe(dsResult);
    });

    it('does not invoke Destructive Stride when the epitome gate is off or the feature is absent', async () => {
        setupRuntimeMocks({
            'TestMonk:focusPoints:TestCampaign': 2,
            'TestMonk:elementalEpitomeActive:TestCampaign': false,
        });
        await handle(makeAction(), makePlayerStats(), campaignName);

        setupRuntimeMocks({
            'TestMonk:focusPoints:TestCampaign': 2,
            'TestMonk:elementalEpitomeActive:TestCampaign': true,
        });
        await handle(makeAction(), makePlayerStats({ specialActions: [{ name: 'Other' }] }), campaignName);
        await handle(makeAction(), makePlayerStats({ specialActions: [] }), campaignName);
        await handle(makeAction(), makePlayerStats({ specialActions: null }), campaignName);

        expect(destructiveStride.handle).not.toHaveBeenCalled();
    });
});

// ── Tests: error handling ──────────────────────────────────────

describe('stepOfTheWindHandler — error handling', () => {
    beforeEach(() => vi.clearAllMocks());

    it('still returns the popup when the campaign log write rejects', async () => {
        setupRuntimeMocks({ 'TestMonk:focusPoints:TestCampaign': 2 });
        logService.addEntry.mockRejectedValueOnce(new Error('log error'));

        const result = await handle(makeAction(), makePlayerStats(), campaignName);
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('(1 Focus Points remaining)');
    });
});
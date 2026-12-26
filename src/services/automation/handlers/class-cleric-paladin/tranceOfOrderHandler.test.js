// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic unit coverage for the Trance of Order handler (CLA-364): the
// runtime-store state machine — free press (uses 0 + active true + refresh
// event, no SP spent even with a wealthy pool), the 5 SP restore at the exact
// >= 5 boundary (spend pinned at 5, never the whole pool; null uses =
// available, BUG-A; already-active gate, BUG-B), and refusals with a
// zero-spend census. Every popup and log row is pinned full-shape (activation
// payloads carry NO automationType; refusals do) with a frozen Date.now on the
// refusal rows, plus the three addEntry catch guards. Adjacent seams live in
// sibling suites and are NOT duplicated here: modifier rows
// (automationModifiers.test.js), the info-builder card
// (automationInfoBuilder/sorcery.test.js), the never-seeded uses latch
// (trackedResourcesAdditional), Long-Rest null re-arm (restRules-longRest),
// and initiative clear-down (useInitiativeEffects.activeStateClearing). No
// timers or wall-clock coupling — durations here are static popup text only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handle } from './tranceOfOrderHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as metamagic from '../../../../hooks/combat/useMetamagic.js';
import * as classFeatures from '../../../character/classFeatures.js';
import * as logService from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../hooks/combat/useMetamagic.js', () => ({
    spendSorceryPoints: vi.fn(),
    getCurrentSorceryPoints: vi.fn(),
}));

vi.mock('../../../character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'test-campaign';
const playerName = 'Test Character';
const activeKey = 'tranceOfOrderActive';
const usesKey = 'tranceOfOrderUses';
const AUTO = {
    type: 'trance_of_order',
    action: 'bonus_action',
    duration: '1_minute',
    restoreCost: 5,
};

function makeAction(name = 'Trance of Order') {
    return { name, automation: AUTO };
}

// The handler consumes only playerStats.name — class data arrives via the
// mocked getClassFeatures, SP via the mocked metamagic reads.
function makePlayerStats() {
    return { name: playerName };
}

// Runtime-store router over the two trance keys.
function mockStore({ active = false, uses = 1 }) {
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
        if (key === activeKey) return active;
        if (key === usesKey) return uses;
        return null;
    });
}

// Activation payloads OMIT automationType; refusal payloads include it —
// full-shape toEqual pins the divergence.
function activationPopup(featureName, description) {
    return {
        type: 'popup',
        payload: { type: 'automation_info', name: featureName, description, automation: AUTO },
    };
}

function refusalPopup(featureName, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: AUTO.type,
            description,
            automation: AUTO,
        },
    };
}

// The shared commit contract of both activation paths: exactly two writes in
// source order (uses → active) and exactly one UI refresh event.
function expectActivationCommit(dispatchSpy) {
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
        [playerName, usesKey, 0, campaignName],
        [playerName, activeKey, true, campaignName],
    ]);
    expect(dispatchSpy.mock.calls.map(([e]) => e.type)).toEqual(['trance-of-order-updated']);
}

describe('tranceOfOrderHandler', () => {
    let dispatchSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    });

    afterEach(() => {
        dispatchSpy.mockRestore();
    });

    describe('handle() — free press', () => {
        // The stored-uses state machine, CLA-364 BUG-A (null/unset means the
        // once-per-Long-Rest free use is still available — warpingImplosion
        // null-as-available pattern) — and name derivation in one family. SP
        // stays wealthy in every case so `spendSorceryPoints` never called
        // proves the press cost nothing.
        it.each([
            { title: 'consumes the stored use', uses: 1, action: makeAction(), featureName: 'Trance of Order' },
            { title: 'treats null/unset uses as the free press (first press or Long-Rest re-arm, CLA-364 BUG-A)', uses: null, action: makeAction(), featureName: 'Trance of Order' },
            { title: 'frames popup and log with a custom action name', uses: 1, action: makeAction('Custom Feature'), featureName: 'Custom Feature' },
            { title: "defaults the name to 'Trance of Order' when action.name is absent", uses: 1, action: { automation: AUTO }, featureName: 'Trance of Order' },
        ])('$title', async (tc) => {
            mockStore({ active: false, uses: tc.uses });
            metamagic.getCurrentSorceryPoints.mockReturnValue(20);
            classFeatures.getClassFeatures.mockReturnValue({ maxSorceryPoints: 20 });

            const result = await handle(tc.action, makePlayerStats(), campaignName, null);

            expect(result).toEqual(activationPopup(
                tc.featureName,
                `${tc.featureName} activated. Attack rolls against you can't benefit from Advantage. D20 tests treat 9 or lower as 10.`,
            ));
            expect(metamagic.spendSorceryPoints).not.toHaveBeenCalled();
            expectActivationCommit(dispatchSpy);
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: tc.featureName,
                description: `${playerName} activated ${tc.featureName} (Bonus Action, 1 minute). Attack rolls against you can't benefit from Advantage. D20 tests treat 9 or lower as 10.`,
            });
        });
    });

    describe('handle() — 5 SP restore', () => {
        // uses=0 with currentSP at/above the boundary must spend EXACTLY 5 —
        // never the whole pool — and activate. The class max flows into both
        // the affordability read and the spend clamp; null class features
        // defend down to 0 (`?.maxSorceryPoints || 0`).
        it.each([
            { title: 'at the exact boundary (currentSP === 5), clamped to the class max', currentSP: 5, features: { maxSorceryPoints: 10 }, maxSP: 10 },
            { title: 'defaults maxSP to 0 on null class features', currentSP: 5, features: null, maxSP: 0 },
            { title: 'spends exactly 5 even when the pool is wealthy (currentSP 20)', currentSP: 20, features: { maxSorceryPoints: 10 }, maxSP: 10 },
            { title: 'frames popup and log with a custom action name, not a hardcoded one (run2#1748)', currentSP: 5, features: { maxSorceryPoints: 10 }, maxSP: 10, actionName: 'Custom Feature' },
        ])('5 SP restore: $title', async (tc) => {
            mockStore({ active: false, uses: 0 });
            metamagic.getCurrentSorceryPoints.mockReturnValue(tc.currentSP);
            classFeatures.getClassFeatures.mockReturnValue(tc.features);

            const featureName = tc.actionName || 'Trance of Order';
            const result = await handle(makeAction(tc.actionName), makePlayerStats(), campaignName, null);

            expect(result).toEqual(activationPopup(
                featureName,
                `${featureName} activated (5 SP spent). Attack rolls against you can't benefit from Advantage. D20 tests treat 9 or lower as 10.`,
            ));
            expect(metamagic.getCurrentSorceryPoints).toHaveBeenCalledWith(playerName, tc.maxSP);
            expect(metamagic.spendSorceryPoints).toHaveBeenCalledTimes(1);
            expect(metamagic.spendSorceryPoints).toHaveBeenCalledWith(playerName, 5, campaignName, tc.maxSP);
            expectActivationCommit(dispatchSpy);
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: featureName,
                description: `${playerName} restored and activated ${featureName} by spending 5 Sorcery Points.`,
            });
        });
    });

    describe('handle() — refusals (logged, zero spend)', () => {
        // Each refusal face: exact full-shape popup, one full refusal log row
        // (frozen timestamp), and a zero-spend census — no SP consumed, no
        // runtime write, no refresh event.
        it.each([
            {
                title: 'no uses left and currentSP below the 5 SP restore boundary (currentSP 4)',
                store: { active: false, uses: 0 },
                currentSP: 4,
                popupDescription: 'Trance of Order has no uses remaining. Recharges on a Long Rest, or you can spend 5 Sorcery Points to restore.',
                logDescription: 'Trance of Order refused: trance_of_order_refused no_uses — not enough Sorcery Points to restore (needs 5). Nothing spent.',
            },
            {
                title: 'already active even with a stored use and 20 SP affordable (CLA-364 BUG-B)',
                store: { active: true, uses: 1 },
                currentSP: 20,
                popupDescription: 'Trance of Order is already active. It lasts 1 minute.',
                logDescription: 'Trance of Order refused: trance_of_order_refused already_active. It lasts 1 minute. Nothing spent.',
            },
        ])('refuses with zero spend: $title', async (tc) => {
            mockStore(tc.store);
            metamagic.getCurrentSorceryPoints.mockReturnValue(tc.currentSP);
            classFeatures.getClassFeatures.mockReturnValue({ maxSorceryPoints: 10 });
            const now = Date.now();
            const dateSpy = vi.spyOn(Date, 'now').mockReturnValue(now);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result).toEqual(refusalPopup('Trance of Order', tc.popupDescription));
            expect(metamagic.spendSorceryPoints).not.toHaveBeenCalled();
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(dispatchSpy).not.toHaveBeenCalled();
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                characterName: playerName,
                abilityName: 'Trance of Order',
                automationType: AUTO.type,
                description: tc.logDescription,
                timestamp: now,
            });
            dateSpy.mockRestore();
        });
    });

    // Shared contract of the .catch(e => console.error(...)) guards on all
    // three addEntry sites: a failed log write never breaks the popup or the
    // commit — each branch still completes its state machine.
    it('logs to console and still commits when addEntry rejects (all three paths)', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        logService.addEntry.mockRejectedValue(new Error('log failed'));
        classFeatures.getClassFeatures.mockReturnValue({ maxSorceryPoints: 10 });
        metamagic.getCurrentSorceryPoints.mockReturnValue(5);

        mockStore({ active: true, uses: 0 });
        const refusal = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(refusal.payload.description).toContain('already active');

        mockStore({ active: false, uses: 1 });
        const free = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(free.payload.description).toContain('activated.');

        mockStore({ active: false, uses: 0 });
        const restore = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(restore.payload.description).toContain('(5 SP spent)');

        expect(metamagic.spendSorceryPoints).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(4);
        expect(dispatchSpy.mock.calls.map(([e]) => e.type)).toEqual([
            'trance-of-order-updated',
            'trance-of-order-updated',
        ]);
        expect(consoleSpy).toHaveBeenCalledTimes(3);
        expect(consoleSpy).toHaveBeenCalledWith('[tranceOfOrder] Error:', expect.any(Error));
        consoleSpy.mockRestore();
    });
});
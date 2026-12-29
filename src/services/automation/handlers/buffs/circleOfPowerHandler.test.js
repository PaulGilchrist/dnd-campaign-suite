// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:48:23 — deterministic unit tests for the circleOfPowerHandler
// public contract (handle popup, applyCircleOfPower writes/registrations, isCircleOfPowerActive).
// registerTargetEffect update/append semantics are covered directly in
// targetEffectDefinitions.test.js — here we only pin the handler's call shape.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    KEY: 'pendingExpirations',
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { handle, applyCircleOfPower, isCircleOfPowerActive } from './circleOfPowerHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const casterName = 'Cleric';

const action = {
    name: 'Circle of Power',
    automation: { type: 'circle_of_power' },
};

const EFFECT_TEXTS = [
    'Advantage on saving throws against spells and other magical effects',
    'No damage on a successful save vs half-damage effects',
];

function makePlayerStats(overrides = {}) {
    return {
        name: casterName,
        concentrationBonus: 2,
        ...overrides,
    };
}

function makeCombatSummary(creatureNames = []) {
    return {
        creatures: creatureNames.map((name) => ({ name })),
    };
}

// ── Tests ────────────────────────────────────────────────────────

describe('circleOfPowerHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        it('returns popup with all creature targets including caster, maxTargets 5', async () => {
            combatData.getCombatSummary.mockReturnValue(
                makeCombatSummary(['Cleric', 'Ally1', 'Ally2', 'Enemy1'])
            );

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    name: 'Circle of Power',
                    creatureTargets: ['Cleric', 'Ally1', 'Ally2', 'Enemy1'],
                    maxTargets: 5,
                    automation: { type: 'circle_of_power' },
                }),
            });
        });

        it('returns error popup when no combat context', async () => {
            combatData.getCombatSummary.mockReturnValue(null);

            const result = await handle(action, makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    description: expect.stringContaining('No combat context found'),
                }),
            });
        });

    });

    describe('applyCircleOfPower', () => {
        beforeEach(() => {
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Ally1', 'Ally2']));
            // fresh array per read — the handler mutates the returned activeBuffs array in place
            useRuntimeState.getRuntimeValue.mockImplementation(() => []);
        });

        it('returns null for invalid targetNames (empty, null, non-array) with no side effects', async () => {
            for (const targetNames of [[], null, 'Ally1']) {
                expect(await applyCircleOfPower(action, makePlayerStats(), campaignName, null, targetNames)).toBeNull();
            }
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        });

        it('applies the buff + registers a targetEffect for each target, and returns success popup', async () => {
            const result = await applyCircleOfPower(action, makePlayerStats(), campaignName, null, ['Ally1', 'Ally2']);

            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    name: 'Circle of Power',
                    automationType: 'circle_of_power',
                    description: expect.stringContaining('2 target(s)'),
                }),
            });

            const buff = {
                name: 'Circle of Power',
                effect: 'circle_of_power',
                duration: 'Concentration, up to 10 minutes',
                sourceCharacter: casterName,
            };
            for (const target of ['Ally1', 'Ally2']) {
                expect(useRuntimeState.setRuntimeValue)
                    .toHaveBeenCalledWith(target, 'activeBuffs', [buff], campaignName);
                expect(registerTargetEffect)
                    .toHaveBeenCalledWith(campaignName, target, 'circle_of_power', casterName);
            }
        });

        it('does not rewrite activeBuffs when the target already has the buff, but still registers the targetEffect', async () => {
            useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                if (key === 'activeBuffs') {
                    return [{ name: 'Circle of Power', effect: 'circle_of_power', sourceCharacter: casterName }];
                }
                return [];
            });

            await applyCircleOfPower(action, makePlayerStats(), campaignName, null, ['Ally1']);

            const buffWrites = useRuntimeState.setRuntimeValue.mock.calls.filter(
                (call) => call[1] === 'activeBuffs',
            );
            expect(buffWrites).toHaveLength(0);
            expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally1', 'circle_of_power', casterName);
        });

        it('registers a buff-removal expiration for each target anchored on the caster', async () => {
            await applyCircleOfPower(action, makePlayerStats(), campaignName, null, ['Ally1', 'Ally2']);

            expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
            for (const target of ['Ally1', 'Ally2']) {
                expect(expirations.addExpiration).toHaveBeenCalledWith({
                    attackerName: casterName,
                    targetName: target,
                    effects: [expect.objectContaining({ type: 'remove_active_buff', buffName: 'Circle of Power' })],
                    campaignName,
                    rounds: undefined,
                    expireOnCreatureName: casterName,
                });
            }
        });

        it('adds concentration for the caster with duration 10 + concentrationBonus (min 10)', async () => {
            await applyCircleOfPower(action, makePlayerStats({ concentrationBonus: 2 }), campaignName, null, ['Ally1']);
            expect(concentrationService.addConcentration).toHaveBeenCalledWith(
                expect.any(Object), casterName, 'Circle of Power', 12,
            );

            await applyCircleOfPower(action, { name: casterName }, campaignName, null, ['Ally1']);
            expect(concentrationService.addConcentration).toHaveBeenLastCalledWith(
                expect.any(Object), casterName, 'Circle of Power', 10,
            );
        });

        it('skips the concentration stamp with a loud console.error on a null combat summary — no TypeError crash, zero concentration writes (#481 null-guard)', async () => {
            // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
            // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
            // pre-load). The guard skips the stamp; the per-target buff/te/clock + log legs
            // still complete (POST-SPEND: loud refusal + skip the stamp, nothing fabricated).
            for (const summary of [null, undefined]) {
                combatData.getCombatSummary.mockReturnValue(summary);
                const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
                try {
                    const result = await applyCircleOfPower(action, makePlayerStats(), campaignName, null, ['Ally1']);

                    expect(result.type, String(summary)).toBe('popup');
                    expect(expirations.addExpiration, String(summary)).toHaveBeenCalled();
                    expect(errorSpy, String(summary)).toHaveBeenCalledWith(
                        '[circleOfPower] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
                        casterName
                    );
                    expect(concentrationService.addConcentration, String(summary)).not.toHaveBeenCalled();
                } finally {
                    errorSpy.mockRestore();
                }
            }
        });

        it('logs a spell_effect entry for each target with both effect clauses', async () => {
            await applyCircleOfPower(action, makePlayerStats(), campaignName, null, ['Ally1', 'Ally2']);

            expect(logService.addEntry).toHaveBeenCalledTimes(2);
            for (const target of ['Ally1', 'Ally2']) {
                expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                    type: 'spell_effect',
                    characterName: casterName,
                    spellName: 'Circle of Power',
                    targetName: target,
                    effects: EFFECT_TEXTS,
                    timestamp: expect.any(Number),
                }));
            }
        });
    });

    describe('isCircleOfPowerActive', () => {
        it('returns true when a circle_of_power targetEffect exists for the target', () => {
            useRuntimeState.getRuntimeValue.mockReturnValue([
                { effect: 'circle_of_power', target: 'Ally1', source: casterName },
                { effect: 'haste', target: 'Ally2', source: 'Wizard' },
            ]);
            expect(isCircleOfPowerActive('Ally1', campaignName)).toBe(true);
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
        });

        it('returns false when no targetEffect matches (other effects, or a different target)', () => {
            useRuntimeState.getRuntimeValue.mockReturnValue([
                { effect: 'haste', target: 'Ally1', source: 'Wizard' },
                { effect: 'foresight', target: 'Ally2', source: 'Wizard' },
                { effect: 'circle_of_power', target: 'OtherPlayer', source: casterName },
            ]);
            expect(isCircleOfPowerActive('Ally1', campaignName)).toBe(false);
        });

        it('returns false when the targetEffects store is empty or missing', () => {
            for (const stored of [[], null, undefined]) {
                useRuntimeState.getRuntimeValue.mockReturnValue(stored);
                expect(isCircleOfPowerActive('Ally1', campaignName)).toBe(false);
            }
        });
    });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal) and its clock entry rides on in the caster's store; a re-cast arms a
// SECOND hold and the older one fires first — stripping the fresh buff. The
// fix: drop the (buff, target) entry BEFORE arming (the foresight re-grant-
// hygiene shape). This lane arms its hold on EVERY cast (the buff stamp is the
// skip-if-exists face), so the drop rides the arm unconditionally — one live
// clock per (buff, target) at all times, never a stacked twin (the
// tricksterBlessingClock 6.6(2) doctrine). Ruling pins: re-grant after early
// consumption → exactly ONE live clock; foreign (other buff name) AND
// sibling-target clocks survive byte-identical; no lingering entry ⇒ zero-write
// no-op (idempotent). The hold shape itself (rounds: undefined +
// expireOnCreatureName anchor) is pinned by the pre-existing arm test above.
describe('circleOfPowerHandler S73 clock-replace-on-stamp', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        combatData.getCombatSummary.mockReturnValue(makeCombatSummary([casterName, 'Ally1', 'Ally2']));
    });

    it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical', async () => {
        // Early-consumed state: the buff row is GONE (manual removal), but the
        // first cast's hold still rides the caster's pendingExpirations.
        const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Circle of Power' }], appliedRound: 1, expiryRounds: Infinity, expireOnCreatureName: casterName };
        const SIBLING_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Circle of Power' }], appliedRound: 2, expiryRounds: Infinity, expireOnCreatureName: casterName };
        const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
        useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === casterName) return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
            return []; // fresh grant — the buff was consumed early
        });

        await applyCircleOfPower(action, makePlayerStats(), campaignName, null, ['Ally1']);

        // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
        // target's live clock and the foreign buff-name clock survive
        // byte-identical in ONE kept-list write on the caster store.
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            casterName, 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], campaignName);
        // The fresh arm: exactly ONE addExpiration (the anchored-hold shape).
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: casterName,
            targetName: 'Ally1',
            effects: [expect.objectContaining({ type: 'remove_active_buff', buffName: 'Circle of Power' })],
            campaignName,
            rounds: undefined,
            expireOnCreatureName: casterName,
        });
    });

    it('buff ALIVE re-cast (per-cast arm lane): the live hold is re-anchored via drop-then-arm — still exactly ONE clock, no buff rewrite, never a stacked twin', async () => {
        const LIVE_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Circle of Power' }], appliedRound: 1, expiryRounds: Infinity, expireOnCreatureName: casterName };
        useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'pendingExpirations' && name === casterName) return [LIVE_CLOCK];
            if (key === 'activeBuffs' && name === 'Ally1') return [{ name: 'Circle of Power', effect: 'circle_of_power', sourceCharacter: casterName }];
            return [];
        });

        await applyCircleOfPower(action, makePlayerStats(), campaignName, null, ['Ally1']);

        // The old hold is dropped (kept list empty) and the fresh one arms —
        // ONE clock survives the re-cast, anchored at the fresh arm.
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            casterName, 'pendingExpirations', [], campaignName);
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        // The skip-if-exists buff face is untouched: no buff rewrite.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.any(Array), campaignName);
    });

    it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
        for (const stored of [[], null, undefined]) {
            vi.clearAllMocks();
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary([casterName, 'Ally1']));
            useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'pendingExpirations' && name === casterName) return stored;
                return [];
            });

            await applyCircleOfPower(action, makePlayerStats(), campaignName, null, ['Ally1']);

            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
                casterName, 'pendingExpirations', expect.any(Array), campaignName);
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        }
    });
});

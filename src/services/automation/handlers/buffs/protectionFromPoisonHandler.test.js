// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 12:08:37
// Unit tests for protectionFromPoisonHandler.js — deterministic contract:
// handle() picker payloads + guards, applyProtectionFromPoison() store writes
// (exact payloads), expiration registration, campaign log, and the
// isProtectionFromPoisonActive() lookup. All deps are mocked.
// Scope split (same as longstriderHandler.test.js): the class×seam drain matrix
// is owned by rules/effects/expirationQueue.test.js and
// concentrationBackstopDrainMatrix.test.js — this file pins only the handler's
// exact armed-row args. Since S27/#1153 the armed clock + the cast-log duration
// claim DERIVE from the row's PROVEN duration (no hardcoded 600/'rest'): the
// production '1 hour' row pins {600,'rest'} byte-identically, and the variant
// ladder classes / unparseable durations get their own threading pins below.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

// NOTE: targetEffectDefinitions is NOT mocked — the handler never calls
// getEffectDefinition. It uses a hardcoded EFFECT_KEY string instead.

// ── Imports ────────────────────────────────────────────────────────────────

import {
    handle,
    applyProtectionFromPoison,
    isProtectionFromPoisonActive,
} from './protectionFromPoisonHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';

// ── Constants & Helpers ────────────────────────────────────────────────────

const CAMPAIGN_NAME = 'test-campaign';
const PLAYER_NAME = 'TestCharacter';
const SPELL_NAME = 'Protection from Poison';
const EFFECT_KEY = 'protection_from_poison';

function makePlayerStats(overrides = {}) {
    return { name: PLAYER_NAME, level: 5, proficiency: 3, spellAbilities: { saveDc: 13 }, ...overrides };
}

function makeAction(automation = {}) {
    return {
        name: SPELL_NAME,
        automation: { duration: '1 hour', range: 'Touch', ...automation },
    };
}

// The buff payload carries no target name — pinned exactly as the handler builds it.
function expectedBuff(duration = '1 hour') {
    return {
        name: SPELL_NAME,
        effect: EFFECT_KEY,
        duration,
        sourceCharacter: PLAYER_NAME,
        resistanceTypes: ['Poison'],
        saveAdvantageTypes: ['poisoned'],
    };
}

function expectedTargetEffect(target = 'Ally1', duration = '1 hour') {
    return { target, effect: EFFECT_KEY, source: PLAYER_NAME, duration };
}

// Mock the handler's store reads by key instead of brittle positional
// mockReturnValueOnce chains: (target,'activeConditions'), (target,'activeBuffs'),
// ('campaign','targetEffects'), (caster,'pendingExpirations').
function mockReads({ conditions = [], buffs = [], targetEffects = [], pendingExpirations } = {}) {
    useRuntimeState.getRuntimeValue.mockImplementation((_key, prop) => {
        if (prop === 'activeConditions') return conditions;
        if (prop === 'activeBuffs') return buffs;
        if (prop === 'targetEffects') return targetEffects;
        if (prop === 'pendingExpirations') return pendingExpirations;
        return undefined;
    });
}

function callsFor(prop) {
    return useRuntimeState.setRuntimeValue.mock.calls.filter((c) => c[1] === prop);
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('protectionFromPoisonHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Reset getRuntimeValue so tests can set their own return values.
        useRuntimeState.getRuntimeValue.mockReset();
        logService.addEntry.mockReset().mockResolvedValue(undefined);
        // Mock Date.now for deterministic timestamp assertions.
        vi.spyOn(global.Date, 'now').mockReturnValue(1700000000000);
    });

    describe('handle', () => {
        it('returns exact error popup when no combat context', async () => {
            combatData.getCombatSummary.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: SPELL_NAME,
                    description: `No combat context found. Cannot apply ${SPELL_NAME}.`,
                },
            });
        });

        it('returns full target-selection payload with caster prepended and the automation threaded through', async () => {
            combatData.getCombatSummary.mockReturnValue({
                creatures: [{ name: 'Ally1' }, { name: 'Ally2' }],
            });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'protection_from_poison_target_selection',
                    name: SPELL_NAME,
                    creatureTargets: [PLAYER_NAME, 'Ally1', 'Ally2'],
                    range: 'Touch',
                    automation: { duration: '1 hour', range: 'Touch' },
                },
            });
        });

        it('does not duplicate caster when already in creature list', async () => {
            combatData.getCombatSummary.mockReturnValue({
                creatures: [{ name: PLAYER_NAME }, { name: 'Ally1' }],
            });

            const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

            expect(result.payload.creatureTargets).toEqual([PLAYER_NAME, 'Ally1']);
        });

        it('threads a non-default automation range onto the picker (the row is the sole author — no hardcode)', async () => {
            combatData.getCombatSummary.mockReturnValue({
                creatures: [{ name: 'Ally1' }],
            });

            const result = await handle(makeAction({ range: '30 feet' }), makePlayerStats(), CAMPAIGN_NAME, null);

            expect(result.payload.range).toBe('30 feet');
        });

        it('REFUSES console-only with zero writes when the action carries no automation object — NO campaign-log row (Class A #1110 range guard; W13-A data-hole alignment: the retired Touch default AND the range_missing refusal row are both DELETED)', async () => {
            combatData.getCombatSummary.mockReturnValue({
                creatures: [{ name: 'Ally1' }],
            });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            // Corrupt face: no automation block → auto {} → no range → refusal.
            const result = await handle({ name: SPELL_NAME }, makePlayerStats(), CAMPAIGN_NAME, null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('range could not be resolved');
            expect(errSpy).toHaveBeenCalledWith(
                '[protectionFromPoisonHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):',
                undefined,
            );
            // W13-A (refusalLog.js:7-8): a corrupt row range is a developer
            // data-hole — BOTH rulesets' disk Protection from Poison rows author
            // range 'Touch' on the protection_from_poison automation block (the
            // row is the sole author, #1092 S16) — NOT a rules refusal row. The
            // guard is console-only (lane 70, owner ruling 2026-12-29; the
            // 'range_missing' machine token retired with the row).
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            errSpy.mockRestore();
        });
    });

    describe('applyProtectionFromPoison', () => {
        it('returns null with no side effects for missing or empty target result', async () => {
            for (const bad of [null, undefined, {}, { targetName: '' }]) {
                expect(await applyProtectionFromPoison(
                    makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, bad
                )).toBeNull();
            }

            expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        });

        it('S66/#1119: refuses console-only with zero writes when the automation carries no duration (the retired `|| \'1 hour\'` fabrication is DELETED)', async () => {
            // Validate-first guard before ANY store write. POST-SPEND SITE (the
            // confirm lane pays the slot via prepareSpellCast before the apply),
            // so the #1119/S66 post-spend doctrine: loud console.error + honest
            // popup with NO spend claim + NO refusal-log row (a "Nothing spent."
            // row is a false claim once the slot is paid). The fabricated
            // '1 hour' never launders onto the buff/te rows.
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const corruptAction = { name: SPELL_NAME, automation: { type: 'protection_from_poison', range: 'Touch' } };

            const result = await applyProtectionFromPoison(corruptAction, makePlayerStats(), CAMPAIGN_NAME, null, { targetName: 'Ally1' });

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe(SPELL_NAME);
            expect(result.payload.description).toContain('refused');
            expect(consoleSpy).toHaveBeenCalledWith(
                '[protectionFromPoisonHandler] Spell row carries no duration — refusing the apply with zero writes (never fabricate):',
                corruptAction
            );
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            consoleSpy.mockRestore();
        });

        it('happy path: exact condition removal, buff, target effect, expiration, log, and popup', async () => {
            mockReads({ conditions: ['Poisoned', 'exhausted', 'frightened'] });
            const target = 'Ally1';

            const result = await applyProtectionFromPoison(
                makeAction({ type: 'buff' }), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: target }
            );

            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(target, 'activeConditions');

            // Poisoned removed (case-insensitive), others preserved, in one exact write.
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                target, 'activeConditions', ['exhausted', 'frightened'], CAMPAIGN_NAME
            );

            // Exact buff payload on a fresh target.
            expect(callsFor('activeBuffs')).toEqual([
                [target, 'activeBuffs', [expectedBuff()], CAMPAIGN_NAME],
            ]);

            // Exact campaign-level badge effect.
            expect(callsFor('targetEffects')).toEqual([
                ['campaign', 'targetEffects', [expectedTargetEffect(target)], CAMPAIGN_NAME],
            ]);

            // S27/#1153: the armed clock RIDES THE PROVEN DURATION (the retired
            // hardcoded 600/'rest' is DELETED). Disk authors '1 hour', no
            // concentration ⇒ clauseDurationClock ⇒ finite 600-round backstop
            // (1 round = 6 seconds) + class DERIVED via sweepClassForRounds
            // (600 ⇒ 'rest') — byte-identical to the retired hardcode for the
            // production row. Drain semantics are owned by
            // rules/effects/expirationQueue.test.js and
            // concentrationBackstopDrainMatrix.test.js.
            expect(expirations.addExpiration).toHaveBeenCalledWith({
                attackerName: PLAYER_NAME,
                targetName: target,
                effects: [
                    { type: 'remove_active_buff', buffName: SPELL_NAME },
                    { type: 'remove_target_effect', effectKey: EFFECT_KEY, source: PLAYER_NAME },
                ],
                campaignName: CAMPAIGN_NAME,
                rounds: 600,
                until: 'rest',
            });

            expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
                type: 'ability_use',
                characterName: PLAYER_NAME,
                abilityName: SPELL_NAME,
                description: `${PLAYER_NAME} cast ${SPELL_NAME} on ${target}. Poisoned condition removed. Target has Advantage on saving throws vs Poisoned and Resistance to Poison damage. Duration 1 hour (600 rounds at 1 round = 6 seconds), no concentration. A rest ends it earlier.`,
                targetName: target,
                timestamp: 1700000000000,
            });

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: SPELL_NAME,
                    automationType: 'buff',
                    description: `${SPELL_NAME} applied to ${target}. Poisoned condition removed. Target has Advantage on saving throws vs Poisoned and Resistance to Poison damage.`,
                    automation: { duration: '1 hour', range: 'Touch', type: 'buff' },
                },
            });
        });

        it('S27/#1153: the expiry clock + log claim ride the PROVEN duration through the law parser (the retired hardcoded 600/\'rest\' is DELETED)', async () => {
            // The production '1 hour' row arms {600,'rest'} (pinned in the happy
            // path above). Variants: a ≥1-minute clause re-derives the ladder
            // class; a sub-minute count stays a PLAIN finite clock (no marker);
            // an unparseable duration arms NO clock at all (designed-immortal
            // dead-hold ruling) and the log claims honest absence.
            const variants = [
                {
                    duration: 'Concentration, up to 10 minutes',
                    clock: { rounds: 100, until: 'combat' },
                    claim: 'Duration Concentration, up to 10 minutes (100 rounds at 1 round = 6 seconds), no concentration. A new combat or a rest ends it earlier.',
                },
                {
                    duration: '2 rounds',
                    clock: { rounds: 2, until: null },
                    claim: 'Duration 2 rounds, no concentration. Lasts 2 rounds.',
                },
                {
                    duration: 'soon',
                    clock: null,
                    claim: 'Duration soon, no concentration. No expiry clock armed — the authored duration does not parse to a finite count; the ward stands until manual removal.',
                },
            ];

            for (const v of variants) {
                useRuntimeState.setRuntimeValue.mockClear();
                expirations.addExpiration.mockClear();
                logService.addEntry.mockClear();
                mockReads();

                await applyProtectionFromPoison(
                    makeAction({ duration: v.duration }), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: 'Ally1' }
                );

                if (v.clock) {
                    expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                        targetName: 'Ally1', rounds: v.clock.rounds, until: v.clock.until,
                    }));
                } else {
                    expect(expirations.addExpiration).not.toHaveBeenCalled();
                }
                expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    description: expect.stringContaining(v.claim),
                }));
            }
        });

        it('skips activeConditions write and still applies buff when target is not poisoned', async () => {
            for (const conditions of [['exhausted'], [], undefined, null]) {
                useRuntimeState.setRuntimeValue.mockClear();
                mockReads({ conditions });

                const result = await applyProtectionFromPoison(
                    makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: PLAYER_NAME }
                );

                expect(callsFor('activeConditions')).toHaveLength(0);
                expect(callsFor('activeBuffs')).toHaveLength(1);
                expect(result.type).toBe('popup');
            }
        });

        it('replaces existing buff and preserves unrelated buffs', async () => {
            mockReads({
                buffs: [
                    { name: SPELL_NAME, effect: EFFECT_KEY, duration: '10 minutes' },
                    { name: 'Mage Armor', effect: 'mage_armor' },
                ],
            });

            const result = await applyProtectionFromPoison(
                makeAction({ duration: '1 hour' }), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: PLAYER_NAME }
            );

            expect(callsFor('activeBuffs')).toEqual([
                [PLAYER_NAME, 'activeBuffs', [{ name: 'Mage Armor', effect: 'mage_armor' }, expectedBuff()], CAMPAIGN_NAME],
            ]);
            expect(result.type).toBe('popup');
        });

        it('applies fresh buff when stored activeBuffs is null or undefined', async () => {
            for (const stored of [null, undefined]) {
                useRuntimeState.setRuntimeValue.mockClear();
                mockReads({ buffs: stored });

                await applyProtectionFromPoison(
                    makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: PLAYER_NAME }
                );

                expect(callsFor('activeBuffs')).toEqual([
                    [PLAYER_NAME, 'activeBuffs', [expectedBuff()], CAMPAIGN_NAME],
                ]);
            }
        });

        it('preserves existing target effects including array-target format', async () => {
            const existing = { target: ['ExistingTarget'], effect: 'other_effect', source: 'OtherCaster' };
            mockReads({ targetEffects: [existing] });

            await applyProtectionFromPoison(
                makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: 'Ally1' }
            );

            expect(callsFor('targetEffects')).toEqual([
                ['campaign', 'targetEffects', [existing, expectedTargetEffect('Ally1')], CAMPAIGN_NAME],
            ]);
        });

        it('deduplicates own prior target effect (same target, effect, source)', async () => {
            const other = { target: 'Other', effect: 'other_effect', source: 'Other' };
            mockReads({
                targetEffects: [
                    { target: PLAYER_NAME, effect: EFFECT_KEY, source: PLAYER_NAME },
                    other,
                ],
            });

            await applyProtectionFromPoison(
                makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: PLAYER_NAME }
            );

            expect(callsFor('targetEffects')).toEqual([
                ['campaign', 'targetEffects', [other, expectedTargetEffect(PLAYER_NAME)], CAMPAIGN_NAME],
            ]);
        });

        it('does NOT impose concentration or touch combatSummary (SP-095: RAW concentration:false)', async () => {
            mockReads();

            await applyProtectionFromPoison(
                makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: 'Ally1' }
            );

            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(callsFor('combatSummary')).toHaveLength(0);
        });

        it('re-cast on the same target retires its stale queued clock before arming a fresh one', async () => {
            const stale = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: SPELL_NAME }], appliedRound: 1, expiryRounds: 600, until: 'rest' };
            const foreign = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Longstrider' }], appliedRound: 1, expiryRounds: 600, until: 'rest' };
            mockReads({ pendingExpirations: [stale, foreign] });

            await applyProtectionFromPoison(
                makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: 'Ally1' }
            );

            // Only the stale Protection-from-Poison clock is retired; the
            // foreign entry survives verbatim — the old count can never
            // mature onto the new ward early.
            expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
                PLAYER_NAME, 'pendingExpirations', [foreign], CAMPAIGN_NAME
            );
            // And a fresh clock is armed for the new ward.
            expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
            expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'Ally1', rounds: 600, until: 'rest',
            }));
        });

        it('returns popup and logs console error when addEntry rejects', async () => {
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            mockReads();
            logService.addEntry.mockRejectedValue(new Error('disk full'));

            const result = await applyProtectionFromPoison(
                makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, { targetName: 'Ally1' }
            );

            expect(result.type).toBe('popup');
            expect(consoleSpy).toHaveBeenCalledWith(
                '[protectionFromPoisonHandler] Error:',
                expect.any(Error)
            );

            consoleSpy.mockRestore();
        });
    });

    describe('isProtectionFromPoisonActive', () => {
        it('returns true when buff is active alongside other buffs', () => {
            mockReads({
                buffs: [
                    { name: 'Mage Armor', effect: 'mage_armor' },
                    { name: SPELL_NAME, effect: EFFECT_KEY },
                ],
            });

            expect(isProtectionFromPoisonActive(PLAYER_NAME, CAMPAIGN_NAME)).toBe(true);
            expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'activeBuffs', CAMPAIGN_NAME);
        });

        it('returns false for every non-matching store (unrelated buff, empty, null, undefined, name-match-but-different-effect)', () => {
            const stores = [
                [{ name: 'Mage Armor', effect: 'mage_armor' }],
                [],
                null,
                undefined,
                [{ name: SPELL_NAME, effect: 'some_other_effect' }],
            ];
            for (const buffs of stores) {
                mockReads({ buffs });
                expect(isProtectionFromPoisonActive(PLAYER_NAME, CAMPAIGN_NAME), JSON.stringify(buffs)).toBe(false);
            }
        });
    });
});

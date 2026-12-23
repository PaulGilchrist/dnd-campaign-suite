// @maintained-by-ai 2026-12-11
/**
 * ray of enfeeblement — SINGLE spells lane on rayOfEnfeeblementHandler.js
 * (204 lines — was 211 at the 2026-12-11 full read, fixpass#292 cut the dead
 * export; 25 → 21 by consolidation).
 *
 * LIVE DISPATCH (verified): rules/spells/spellCastService/execution/
 * triggerSpells.js L327 → rayOfEnfeeblementService.js triggerRayOfEnfeeblement
 * (distinct module, own test file) → executeHandler → automation/index.js L575
 * `ray_of_enfeeblement: handleRayOfEnfeeblement` → handle() below.
 *
 * RULES SHAPE — pin what IS (repo's authored interpretation, matches registry):
 *  - Failed CON save → te `ray_of_enfeeble_debuff` with strCheckDisadvantage +
 *    rayOfEnfeebleDamageReduction (-1d8), duration 'concentration', dc stored
 *    for badge-click repeat saves. Registry text targetEffectDefinitions.js
 *    mirrors this ("Disadvantage on Strength-based d20 tests and -1d8").
 *    LIVE consumers pinned elsewhere: d20RollComputation.js (reads
 *    te.strCheckDisadvantage), handlePlainDamage.js (reads the te key),
 *    ConditionEffectBadges.jsx (badge + dc reroll click), conditionEffects.js
 *    (flag projection).
 *  - Successful save → one-shot te `disadvantage_next_attack` (shared multi-
 *    producer channel: ray, viciousMockeryHandler, reactionDebuffHandler,
 *    executeActionManeuvers, giantAncestryUtils, weaponMastery all write it —
 *    distinct producers, not dupes; this lane pins ray's own writes only).
 *    Consumed/cleared by attackPostProcessing.js; this lane's expiration seam
 *    carries expireOnCreatureName=caster ("until the start of caster's next
 *    turn") — an anchored seam, never a fabricated clock.
 *  - RULESET FACE GUARD (census #1263/F4): the name-keyed gate (triggerSpells.js:346
 *    → index.js:469) routes BOTH rulesets' casts here, but this lane models the
 *    2024 CON-save face ONLY (PHB'24 p.311) — an attack-face row (the 5e row:
 *    attack_type:"ranged", PHB p.269 — NO cast save; book-correct per #1257 §1)
 *    REFUSES before any side effect (B5-13 validate-first: loud console.error +
 *    honest popup, zero writes/prompts — GM adjudicates until the attack-lane
 *    model exists, feature-scale owner lane). The 2024 save-face row
 *    (attack_type:null + dc CON) passes unchanged — the control.
 *
 * DURATION LAW (owner ruling 2026-11-29, G2 D1=B backstop): the failed lane
 * queues the authored 'Up to 1 minute' (disk spells.json, concentration:true)
 * through clauseDurationClock AT CAST TIME → finite {rounds: 10, until:
 * 'combat'} backstop — NEVER a rounds:Infinity hold. Concentration remains the
 * primary ender (concentrationService clearPendingExpirations) and the
 * end-of-turn repeat-CON-save lane ends it earlier by RAW; first seam wins.
 *
 * REAL (unmocked) seams — intentional: writeTargetEffectsBucket (canonical
 * te-bucket writer; its setRuntimeValue call is intercepted by the
 * runtime-store mock below) and clauseDurationClock/sweepClassForRounds (pure
 * parser) run for real, pinning the authored-duration → law-shape integration.
 *
 * DEAD-API FLAG — isRayOfEnfeeblementActive (was handler L206-211): the
 * handler's OWN export RETIRED (fixpass#292, owner 🗑 blanket 2026-12-13) —
 * whole-export cut, handler 211 → 204 lines. fixpass#291 had retired the dead
 * BARREL PLUMBING first (automation/index.js's import member, was L261, and
 * re-export member, was L610 — deleted, lines surviving with their live
 * siblings), which left the export with ZERO consumers repo-wide
 * (direct/barrel/namespace/bracket grep-empty); #292 re-verified that census
 * independently before cutting — no test retired (this file imports only
 * `handle`). The te lane is consumed directly via the key/flags above, never
 * via this predicate. Same pattern as #1916 isCreatureTrappedInForcecage /
 * isCompelledDuelActive — test block already removed.
 *
 * abilities-ARRAY inspection (polymorph #prod-bug class): handler never reads
 * playerStats.abilities; savePrompt.js buildSaveDc consumes the ARRAY via
 * getAbilityModifier(playerStats.abilities, ability) and is mocked here —
 * makePlayerStats' [{name:'Intelligence',bonus:4}] array shape matches.
 * No `.CON?.bonus` object-access bug in this module.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './rayOfEnfeeblementHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 10),
    createSaveListener: vi.fn(() => ({
        promptId: 'test-prompt-id',
        promise: Promise.resolve({ success: false }),
    })),
}));

vi.mock('../../common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(() => Promise.resolve()),
}));

// deleteRuntimeKey is exported to keep the mock module-complete for
// writeTargetEffectsBucket (its evict branch never fires here — the bucket
// always receives ≥1 row).
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => []),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getProperty: vi.fn(),
        setProperty: vi.fn(),
    },
}));

// ── Imported mocks ─────────────────────────────────────────────

import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import storage from '../../../ui/storage.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';

// ── Helpers ────────────────────────────────────────────────────

function makePlayerStats(overrides = {}) {
    return {
        name: 'Test Wizard',
        proficiency: 2,
        abilities: [{ name: 'Intelligence', bonus: 4 }],
        ...overrides,
    };
}

// MERGE semantics: automation overrides fold onto the default automation so a
// partial override still carries targetName unless explicitly replaced.
function makeAction(overrides = {}) {
    const { automation, ...rest } = overrides;
    return {
        name: 'Ray of Enfeeblement',
        automation: { targetName: 'Goblin', ...(automation || {}) },
        ...rest,
    };
}

function resolveSave(success) {
    createSaveListener.mockReturnValue({
        promptId: 'test-prompt-id',
        promise: Promise.resolve({ success }),
    });
}

function metaWrites() {
    return setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditionMeta');
}

// ── Tests ──────────────────────────────────────────────────────

describe('rayOfEnfeeblementHandler', () => {
    beforeEach(() => {
        vi.resetAllMocks(); // restores factory defaults (fail-save promise, dc 10, [])
        getCombatSummary.mockReturnValue({ creatures: [] });
    });

    describe('handle — failed save', () => {
        it('returns the failed-save popup — exact payload with own-composition description', async () => {
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), 'test-campaign', null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Ray of Enfeeblement',
                    targetName: 'Goblin',
                    description: 'Goblin failed the CON save. Goblin has Disadvantage on Strength-based d20 tests and subtracts 1d8 from all damage rolls (Concentration, up to 1 minute). Goblin repeats the save at the end of each turn.',
                    automation: action.automation,
                },
            });
        });

        it('builds the dc from automation+stats and opens the CON save prompt — exact args', async () => {
            const stats = makePlayerStats();
            const action = makeAction();

            await handle(action, stats, 'test-campaign', null);

            expect(buildSaveDc).toHaveBeenCalledWith(action.automation, stats);
            expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveType: 'CON',
                saveDc: 10,
                dcSuccess: 'none',
                disadvantage: false,
            });
        });

        it('logs the cast (ability_use) and the applied-condition entry — exact fields', async () => {
            buildSaveDc.mockReturnValue(12);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenNthCalledWith(1, 'test-campaign', {
                type: 'ability_use',
                characterName: 'Test Wizard',
                abilityName: 'Ray of Enfeeblement',
                description: 'Test Wizard casts Ray of Enfeeblement on Goblin. Goblin must make a CON save (DC 12).',
                promptId: 'test-prompt-id',
            });
            expect(addEntry).toHaveBeenNthCalledWith(2, 'test-campaign', {
                type: 'condition',
                action: 'applied',
                characterName: 'Goblin',
                condition: 'Ray of Enfeeblement debuff',
                reason: 'Ray of Enfeeblement (failed save)',
                note: 'Goblin has Disadvantage on Strength-based d20 tests and subtracts 1d8 from all damage rolls (Concentration, up to 1 minute). Target repeats CON save at end of each turn.',
                timestamp: expect.any(Number),
            });
        });

        it('writes the exact ray_of_enfeeble_debuff te — slotLevel defaults to 2, honours the upcast override', async () => {
            getRuntimeValue.mockReturnValue([]);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                {
                    target: 'Goblin',
                    effect: 'ray_of_enfeeble_debuff',
                    source: 'Test Wizard',
                    slotLevel: 2,
                    duration: 'concentration',
                    dc: 10,
                    strCheckDisadvantage: true,
                    rayOfEnfeebleDamageReduction: true,
                },
            ], 'test-campaign');

            vi.resetAllMocks();
            getRuntimeValue.mockReturnValue([]);

            await handle(makeAction({ automation: { slotLevel: 4 } }), makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                {
                    target: 'Goblin',
                    effect: 'ray_of_enfeeble_debuff',
                    source: 'Test Wizard',
                    slotLevel: 4,
                    duration: 'concentration',
                    dc: 10,
                    strCheckDisadvantage: true,
                    rayOfEnfeebleDamageReduction: true,
                },
            ], 'test-campaign');
        });

        it('replaces the same-caster te in place, keeps other casters and unrelated te', async () => {
            const sameCasterEffect = {
                target: 'Goblin',
                effect: 'ray_of_enfeeble_debuff',
                source: 'Test Wizard',
                slotLevel: 2,
                duration: 'concentration',
                strCheckDisadvantage: true,
                rayOfEnfeebleDamageReduction: true,
            };
            const otherEffect = {
                target: 'Goblin',
                effect: 'ray_of_enfeeble_debuff',
                source: 'Other Wizard',
                slotLevel: 2,
                duration: 'concentration',
                strCheckDisadvantage: true,
                rayOfEnfeebleDamageReduction: true,
            };
            getRuntimeValue.mockReturnValue([sameCasterEffect, otherEffect, { target: 'Goblin', effect: 'other' }]);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            const newEffects = setRuntimeValue.mock.calls[0][2];
            expect(newEffects).toHaveLength(3);
            expect(newEffects[0]).toEqual({
                target: 'Goblin',
                effect: 'ray_of_enfeeble_debuff',
                source: 'Test Wizard',
                slotLevel: 2,
                duration: 'concentration',
                dc: 10,
                strCheckDisadvantage: true,
                rayOfEnfeebleDamageReduction: true,
            });
            expect(newEffects[1]).toBe(otherEffect);
            expect(newEffects[2]).toEqual({ target: 'Goblin', effect: 'other' });
        });

        it('queues the authored "Up to 1 minute" backstop as finite {rounds: 10, until: "combat"} — concentration remains the primary ender', async () => {
            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Test Wizard',
                targetName: 'Goblin',
                effects: [{
                    type: 'remove_target_effect',
                    effectKey: 'ray_of_enfeeble_debuff',
                    source: 'Test Wizard',
                }],
                campaignName: 'test-campaign',
                rounds: 10,
                until: 'combat',
            });
        });

        it('merges activeConditionMeta with existing entries and survives a null meta store', async () => {
            buildSaveDc.mockReturnValue(17);
            getRuntimeValue.mockImplementation((scope, key) => {
                if (scope === 'campaign' && key === 'targetEffects') return [];
                if (scope === 'Goblin' && key === 'activeConditionMeta') return { poisoned: { dc: 12, ability: 'con' } };
                return [];
            });

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(metaWrites()).toEqual([
                [
                    'Goblin',
                    'activeConditionMeta',
                    {
                        poisoned: { dc: 12, ability: 'con' },
                        ray_of_enfeeble_debuff: { dc: 17, ability: 'con' },
                    },
                    'test-campaign',
                ],
            ]);

            // null meta store: `|| {}` guard yields a fresh map
            vi.resetAllMocks();
            buildSaveDc.mockReturnValue(15);
            getRuntimeValue.mockImplementation((scope, key) => {
                if (scope === 'Goblin' && key === 'activeConditionMeta') return null;
                return [];
            });

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(metaWrites()).toEqual([
                ['Goblin', 'activeConditionMeta', { ray_of_enfeeble_debuff: { dc: 15, ability: 'con' } }, 'test-campaign'],
            ]);
        });

        it('tracks caster concentration, persists the combatSummary with the resolved dc, and announces the update', async () => {
            const cs = { creatures: [{ name: 'Test Wizard' }] };
            getCombatSummary.mockReturnValue(cs);
            buildSaveDc.mockReturnValue(17);
            let updateEvents = 0;
            const onUpdate = () => { updateEvents++; };
            window.addEventListener('combat-summary-updated', onUpdate);

            try {
                await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

                expect(addConcentration).toHaveBeenCalledWith(cs, 'Test Wizard', 'Ray of Enfeeblement', 17);
                expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, 'test-campaign');
                expect(updateEvents).toBe(1);
            } finally {
                window.removeEventListener('combat-summary-updated', onUpdate);
            }
        });

        it('skips concentration add and persistence when no combat summary exists', async () => {
            getCombatSummary.mockReturnValue(null);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(addConcentration).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
        });

        it('stores the spell last-attack snapshot for the rollback lane — exact args', async () => {
            buildSaveDc.mockReturnValue(12);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(storeSpellLastAttack).toHaveBeenCalledWith('test-campaign', {
                casterName: 'Test Wizard',
                spellName: 'Ray of Enfeeblement',
                saveType: 'CON',
                saveDc: 12,
                attackScope: 'single',
            });
        });
    });

    describe('handle — successful save', () => {
        it('returns the exact success popup payload — no targetName key is emitted', async () => {
            resolveSave(true);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Ray of Enfeeblement',
                    description: 'Goblin succeeded on the CON save. Goblin has Disadvantage on the next attack roll until the start of Test Wizard\'s next turn.',
                },
            });
        });

        it('logs the save_result and automation_info entries — exact fields', async () => {
            resolveSave(true);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledTimes(3); // ability_use + save_result + automation_info
            expect(addEntry).toHaveBeenNthCalledWith(2, 'test-campaign', {
                type: 'save_result',
                characterName: 'Test Wizard',
                rollType: 'save-ray-of-enfeeblement',
                targetName: 'Goblin',
                saveDc: 10,
                saveType: 'CON',
                success: true,
                description: 'Goblin succeeded on CON save against Ray of Enfeeblement.',
            });
            expect(addEntry).toHaveBeenNthCalledWith(3, 'test-campaign', {
                type: 'automation_info',
                action: 'applied',
                characterName: 'Goblin',
                effect: 'Disadvantage on next attack roll',
                reason: 'Ray of Enfeeblement (successful save)',
                note: 'Goblin has Disadvantage on the next attack roll until the start of Test Wizard\'s next turn.',
                timestamp: expect.any(Number),
            });
        });

        it('writes the exact disadvantage_next_attack te — fresh store and null-store guard', async () => {
            resolveSave(true);
            getRuntimeValue.mockReturnValue([]);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                { target: 'Goblin', source: 'Test Wizard', effect: 'disadvantage_next_attack' },
            ], 'test-campaign');

            vi.resetAllMocks();
            resolveSave(true);
            getRuntimeValue.mockReturnValue(null);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                { target: 'Goblin', source: 'Test Wizard', effect: 'disadvantage_next_attack' },
            ], 'test-campaign');
        });

        it('replaces the same-caster disadvantage te in place, keeps other casters', async () => {
            resolveSave(true);
            const otherEffect = {
                target: 'Goblin',
                source: 'Other Wizard',
                effect: 'disadvantage_next_attack',
            };
            getRuntimeValue.mockReturnValue([
                { target: 'Goblin', source: 'Test Wizard', effect: 'disadvantage_next_attack' },
                otherEffect,
            ]);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            const newEffects = setRuntimeValue.mock.calls[0][2];
            expect(newEffects).toHaveLength(2);
            expect(newEffects[0]).toEqual({
                target: 'Goblin',
                source: 'Test Wizard',
                effect: 'disadvantage_next_attack',
            });
            expect(newEffects[1]).toBe(otherEffect);
        });

        it('queues the one-shot expiration on the caster-turn seam — rounds undefined, expireOnCreatureName=caster', async () => {
            resolveSave(true);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Test Wizard',
                targetName: 'Goblin',
                effects: [{
                    type: 'remove_target_effect',
                    effectKey: 'disadvantage_next_attack',
                    source: 'Test Wizard',
                }],
                campaignName: 'test-campaign',
                rounds: undefined,
                expireOnCreatureName: 'Test Wizard',
            });
        });

        it('success path stays out of the debuff lane — te write only, no meta, no concentration, no persistence', async () => {
            resolveSave(true);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(setRuntimeValue).toHaveBeenCalledTimes(1); // campaign:targetEffects only
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects',
                expect.arrayContaining([expect.objectContaining({ effect: 'disadvantage_next_attack' })]),
                'test-campaign');
            expect(metaWrites()).toHaveLength(0);
            expect(getRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditionMeta', 'test-campaign');
            expect(addConcentration).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
        });
    });

    describe('edge cases and error handling', () => {
        it('defaults targetName to Unknown when automation is missing or null', async () => {
            const resultMissing = await handle({ name: 'Ray of Enfeeblement' }, makePlayerStats(), 'test-campaign', null);
            expect(resultMissing.payload.targetName).toBe('Unknown');

            const resultNull = await handle({ name: 'Ray of Enfeeblement', automation: null }, makePlayerStats(), 'test-campaign', null);
            expect(resultNull.payload.targetName).toBe('Unknown');

            expect(createSaveListener).toHaveBeenNthCalledWith(2, 'test-campaign', {
                targetName: 'Unknown',
                saveType: 'CON',
                saveDc: 10,
                dcSuccess: 'none',
                disadvantage: false,
            });
        });

        it('threads the resolved dc and a custom targetName through prompt, te and popup', async () => {
            buildSaveDc.mockReturnValue(17);

            const result = await handle(makeAction({ automation: { targetName: 'Thug 1' } }), makePlayerStats(), 'test-campaign', null);

            expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Thug 1',
                saveType: 'CON',
                saveDc: 17,
                dcSuccess: 'none',
                disadvantage: false,
            });
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects',
                expect.arrayContaining([expect.objectContaining({ target: 'Thug 1', effect: 'ray_of_enfeeble_debuff', dc: 17 })]),
                'test-campaign');
            expect(result.payload.targetName).toBe('Thug 1');
        });

        it('sets disadvantage on the save prompt from metamagicHeighten', async () => {
            await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), 'test-campaign', null);

            expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveType: 'CON',
                saveDc: 10,
                dcSuccess: 'none',
                disadvantage: true,
            });
        });

        it('defaults missing roll/total to 0 on addTargetResult — both lanes', async () => {
            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(addTargetResult).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveResult: 'failure',
                roll: 0,
                total: 0,
                conditions: ['ray_of_enfeeble_debuff'],
                appliedDamage: 0,
            });

            vi.resetAllMocks();
            resolveSave(true);

            await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(addTargetResult).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveResult: 'success',
                roll: 0,
                total: 0,
                conditions: [],
                appliedDamage: 0,
            });
        });

        it('survives addEntry rejection on both lanes — console.error per site, popup still resolves', async () => {
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            addEntry.mockImplementation(() => Promise.reject(new Error('log failure')));

            // failed lane: ability_use + condition
            const failed = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
            expect(consoleErrorSpy).toHaveBeenCalledWith('[rayOfEnfeeblement] Error:', expect.any(Error));
            expect(failed.type).toBe('popup');

            // success lane: ability_use + save_result + automation_info
            consoleErrorSpy.mockClear();
            addEntry.mockClear(); // keeps the rejecting implementation
            resolveSave(true);

            const succeeded = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);
            expect(addEntry).toHaveBeenCalledTimes(3);
            expect(consoleErrorSpy).toHaveBeenCalledTimes(3);
            expect(consoleErrorSpy).toHaveBeenCalledWith('[rayOfEnfeeblement] Error:', expect.any(Error));
            expect(succeeded.type).toBe('popup');

            consoleErrorSpy.mockRestore();
        });
    });

    // ── Census #1263 (F4) — ruleset face guard ─────────────────────────────
    // The name-keyed gate routes BOTH rulesets' casts here (triggerSpells.js:346
    // → index.js:469), but this handler models the 2024 CON-save face ONLY. The
    // 5e row is the 2014 attack face (attack_type:"ranged", NO cast save — PHB
    // p.269; book-correct per #1257 §1, which nulled attack_type on the 2024
    // save-spell row) — the guard refuses it BEFORE any side effect (B5-13).
    // The discriminator is attack_type itself — the same byte #1257's data
    // work adjudicated. makeAction carries no spell row (the synthetic shapes
    // above predate the guard); the live caller (rayOfEnfeeblementService.js:8)
    // always forwards the disk row, so these pins ride the REAL shapes.
    const RAY_2024_FACE = { attack_type: null, dc: { dc_type: 'CON', dc_success: 'none' } };
    const RAY_5E_FACE = { attack_type: 'ranged' }; // the 5e row carries NO dc key (no save exists)

    describe('census #1263 (F4) — the 2014 attack-face row REFUSES; the 2024 save-face row passes (control)', () => {
        it('refuses the 2014 attack-face row — exact console bytes, honest popup, zero writes/prompts/log entries (B5-13 validate-first)', async () => {
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction({ spell: RAY_5E_FACE }), makePlayerStats(), 'test-campaign', null);

                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith("[rayOfEnfeeblement] refusing the ranged-spell-attack-face row — the handler models the 2024 CON-save face only (PHB'24 p.311); the 2014 attack model (PHB p.269) is unimplemented — GM adjudicates; zero writes, no save prompt");

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Ray of Enfeeblement',
                        description: 'Ray of Enfeeblement (2014) is a ranged spell attack — on a hit, the target deals only half damage with weapon attacks that use Strength until the spell ends, and it can make a Constitution saving throw at the end of each of its turns to end the spell (PHB p.269). This automation models the 2024 Constitution-save face only; the 2014 attack model is unimplemented — the GM adjudicates this cast.',
                    },
                });

                // Zero side effects — the refusal precedes buildSaveDc,
                // storeSpellLastAttack, the save prompt, the te write, the log
                // entries, the expiration clock, and the concentration add.
                expect(buildSaveDc).not.toHaveBeenCalled();
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(storeSpellLastAttack).not.toHaveBeenCalled();
                expect(addTargetResult).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                expect(addExpiration).not.toHaveBeenCalled();
                expect(addConcentration).not.toHaveBeenCalled();
                expect(storage.set).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('the 2024 save-face row (attack_type:null + dc CON) passes the guard — rides the full CON-save lane (control, no regression)', async () => {
            const result = await handle(makeAction({ spell: RAY_2024_FACE }), makePlayerStats(), 'test-campaign', null);

            expect(buildSaveDc).toHaveBeenCalledTimes(1);
            expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
                targetName: 'Goblin',
                saveType: 'CON',
                saveDc: 10,
                dcSuccess: 'none',
                disadvantage: false,
            });
            expect(result.type).toBe('popup');
        });
    });

    // DEAD-API (flag comment, #1916 precedent): isRayOfEnfeeblementActive
    // (was handler L206-211) — its former 6-test block removed; the export
    // itself RETIRED (fixpass#292, owner 🗑 blanket 2026-12-13 — whole-export
    // cut after fixpass#291 retired the dead barrel plumbing). Debuff liveness
    // is read directly from the te key/flags by d20RollComputation,
    // handlePlainDamage, conditionEffects and the badge. Nothing here depends
    // on it.
});
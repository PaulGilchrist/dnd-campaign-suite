// @maintained-by-ai 2026-12-11
/**
 * ray of enfeeblement — SINGLE spells lane on rayOfEnfeeblementHandler.js
 * (393 lines at the fixpass#1276 full read — the 2014 attack face
 * handleAttackFace + its book-cite comments; was 235 at #1263, 211 pre-#292).
 *
 * LIVE DISPATCH (verified): rules/spells/spellCastService/execution/
 * triggerSpells.js L327 → rayOfEnfeeblementService.js triggerRayOfEnfeeblement
 * (distinct module, own test file) → executeHandler → automation/index.js L575
 * `ray_of_enfeeblement: handleRayOfEnfeeblement` → handle() below.
 *
 * RULES SHAPE — FACE DISPATCH on the row's attack_type (#1257 §1 / #1264
 * data work adjudicated the two bytes); pin what IS per face:
 *  - 2014 ATTACK face (the 5e row, attack_type:"ranged", PHB p.269 —
 *    fixpass#1276, owner ruling 2026-12-23 "build it"): ranged spell attack
 *    (rollD20 + spellAbilities.toHit + combat-summary ac, PP39 tri-state —
 *    the warMagicSpellHandler handler-side shape) → HIT stamps te
 *    `ray_of_enfeeble_half_damage` (registry; the B1-3 resistance_save_bonus
 *    same-spell-second-face precedent — the 2024 key's name-keyed consumers
 *    never fire on it, so NO 2024 rider rides the 2014 face) + concentration +
 *    {10,'combat'} backstop + the end-of-turn CON-save record (dc + meta).
 *    NO cast save (the book grants none): no prompt, no spell-save snapshot,
 *    no save record. The #1263 validate-first refusal is RETIRED.
 *  - 2024 SAVE face (the 2024 row, attack_type:null + dc CON, PHB'24 p.311 —
 *    the control lane, unchanged):
 *    - Failed CON save → te `ray_of_enfeeble_debuff` with strCheckDisadvantage +
 *      rayOfEnfeebleDamageReduction (-1d8), duration 'concentration', dc stored
 *      for badge-click repeat saves. Registry text targetEffectDefinitions.js
 *      mirrors this ("Disadvantage on Strength-based d20 tests and -1d8").
 *      LIVE consumers pinned elsewhere: d20RollComputation.js (reads
 *      te.strCheckDisadvantage), handlePlainDamage.js (reads the te key),
 *      ConditionEffectBadges.jsx (badge + dc reroll click), conditionEffects.js
 *      (flag projection).
 *    - Successful save → one-shot te `disadvantage_next_attack` (shared multi-
 *      producer channel: ray, viciousMockeryHandler, reactionDebuffHandler,
 *      executeActionManeuvers, giantAncestryUtils, weaponMastery all write it —
 *      distinct producers, not dupes; this lane pins ray's own writes only).
 *      Consumed/cleared by attackPostProcessing.js; this lane's expiration seam
 *      carries expireOnCreatureName=caster ("until the start of caster's next
 *      turn") — an anchored seam, never a fabricated clock.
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

// fixpass#1276 (S247 FACE 1): the 2014 attack face rolls d20 — the warMagic
// handler-side precedent's roll seam. Factory default 15 (a hitting roll at
// the standard test setup: 15 + toHit 5 >= AC 15).
vi.mock('../../../dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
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
import { rollD20 } from '../../../dice/diceRoller.js';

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

    // ── fixpass#1276 (S247 FACE 1) — the 2014 attack face + the 2024 control ──
    // The name-keyed gate routes BOTH rulesets' casts here (triggerSpells.js →
    // index.js:469). The #1263 validate-first refusal on attack-face rows is
    // RETIRED (owner ruling 2026-12-23: "all book written rules must be honestly
    // implemented and accurate to those rules"): the 5e row (attack_type:"ranged",
    // PHB p.269 — book-correct per #1257 §1, KEPT-with-evidence by #1264) now
    // EXECUTES the book structure — ranged spell attack + the half-damage te
    // (`ray_of_enfeeble_half_damage`, the B1-3 same-spell-second-face precedent)
    // + the end-of-turn CON-save record. The 2024 row (attack_type:null + dc CON,
    // PHB'24 p.311) rides the unchanged CON-save lane — the control. makeAction
    // carries no spell row (the synthetic shapes above predate the face
    // dispatch); the live caller (rayOfEnfeeblementService.js:8) always forwards
    // the disk row, so these pins ride the REAL shapes.
    const RAY_2024_FACE = { attack_type: null, dc: { dc_type: 'CON', dc_success: 'none' } };
    const RAY_5E_FACE = { attack_type: 'ranged' }; // the 5e row carries NO dc key (no cast save exists)

    // The attack-face setup: a combat summary carrying the target's ac (the
    // monster-row face — the handler-side AC source, warMagicSpellHandler
    // precedent), a toHit-bearing caster, and a configurable d20.
    function attackFace({ d20 = 15, toHit = 5, ac = 15 } = {}) {
        rollD20.mockReturnValue(d20);
        getCombatSummary.mockReturnValue({ creatures: [{ name: 'Goblin', ac }] });
        return {
            action: makeAction({ spell: RAY_5E_FACE }),
            stats: makePlayerStats({ spellAbilities: { toHit } }),
        };
    }

    describe('fixpass#1276 — the 5e attack-face row EXECUTES the book structure (the #1263 refusal is retired)', () => {
        it('FALSIFIER — a hit casts the book face: the attack roll resolves + the half-damage effect stamps, NOT a refusal', async () => {
            const { action, stats } = attackFace();

            const result = await handle(action, stats, 'test-campaign', null);

            // The roll happened — no refusal console.error, no refusal popup.
            expect(rollD20).toHaveBeenCalledTimes(1);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('was hit by the ranged spell attack');
            // The book's effect is stamped under the 2014 key — NOT the 2024 key.
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                expect.objectContaining({ effect: 'ray_of_enfeeble_half_damage' }),
            ], 'test-campaign');
            expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects',
                expect.arrayContaining([expect.objectContaining({ effect: 'ray_of_enfeeble_debuff' })]),
                'test-campaign');
            // NO cast-save face — the 2014 spell has NO cast save (PHB p.269):
            // no prompt, no spell-save snapshot, no save record.
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(storeSpellLastAttack).not.toHaveBeenCalled();
            expect(addTargetResult).not.toHaveBeenCalled();
        });

        it('hit — the exact attack-roll log row (PP39 verdict, the warMagic handler-side shape)', async () => {
            const { action, stats } = attackFace();

            await handle(action, stats, 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledTimes(2); // attack roll + condition applied
            expect(addEntry).toHaveBeenNthCalledWith(1, 'test-campaign', {
                type: 'roll',
                characterName: 'Test Wizard',
                rollType: 'attack',
                name: 'Ray of Enfeeblement (spell attack)',
                rolls: [15],
                total: 20,
                bonus: 5,
                isNatural20: false,
                isNatural1: false,
                targetName: 'Goblin',
                targetAc: 15,
                hit: true,
                timestamp: expect.any(Number),
            });
        });

        it('hit — the exact te write: half-damage key, NO 2024 riders, no fabricated slotLevel, the book end-of-turn dc', async () => {
            getRuntimeValue.mockReturnValue([]);
            const { action, stats } = attackFace();

            await handle(action, stats, 'test-campaign', null);

            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
                {
                    target: 'Goblin',
                    effect: 'ray_of_enfeeble_half_damage',
                    source: 'Test Wizard',
                    duration: 'concentration',
                    dc: 10,
                },
            ], 'test-campaign');
        });

        it('hit — the end-of-turn save meta (dc + con), caster concentration, persistence, and the {10, combat} backstop on the new key', async () => {
            const cs = { creatures: [{ name: 'Goblin', ac: 15 }] };
            getCombatSummary.mockReturnValue(cs);
            getRuntimeValue.mockReturnValue([]);
            const { action, stats } = attackFace();
            let updateEvents = 0;
            const onUpdate = () => { updateEvents++; };
            window.addEventListener('combat-summary-updated', onUpdate);

            try {
                await handle(action, stats, 'test-campaign', null);

                expect(metaWrites()).toEqual([
                    ['Goblin', 'activeConditionMeta', { ray_of_enfeeble_half_damage: { dc: 10, ability: 'con' } }, 'test-campaign'],
                ]);
                expect(addConcentration).toHaveBeenCalledWith(cs, 'Test Wizard', 'Ray of Enfeeblement', 10);
                expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, 'test-campaign');
                expect(updateEvents).toBe(1);
                expect(addExpiration).toHaveBeenCalledWith({
                    attackerName: 'Test Wizard',
                    targetName: 'Goblin',
                    effects: [{
                        type: 'remove_target_effect',
                        effectKey: 'ray_of_enfeeble_half_damage',
                        source: 'Test Wizard',
                    }],
                    campaignName: 'test-campaign',
                    rounds: 10,
                    until: 'combat',
                });
            } finally {
                window.removeEventListener('combat-summary-updated', onUpdate);
            }
        });

        it('hit — the exact condition log + popup (book copy, the end-of-turn save named)', async () => {
            const { action, stats } = attackFace();

            const result = await handle(action, stats, 'test-campaign', null);

            expect(addEntry).toHaveBeenNthCalledWith(2, 'test-campaign', {
                type: 'condition',
                action: 'applied',
                characterName: 'Goblin',
                condition: 'Ray of Enfeeblement (half damage)',
                reason: 'Ray of Enfeeblement (attack hit)',
                note: 'Goblin deals only half damage with weapon attacks that use Strength until the spell ends (Concentration, up to 1 minute). At the end of each of its turns it can make a Constitution saving throw (DC 10) to end the spell.',
                timestamp: expect.any(Number),
            });
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Ray of Enfeeblement',
                    targetName: 'Goblin',
                    description: 'Goblin was hit by the ranged spell attack. Goblin deals only half damage with weapon attacks that use Strength until the spell ends (Concentration, up to 1 minute). At the end of each of its turns it can make a Constitution saving throw (DC 10) to end the spell.',
                    automation: action.automation,
                },
            });
        });

        it('NO-FABRICATION — the hit face stamps NO cast save: no prompt, no spell-save snapshot, no save record, no CON-save cast bytes', async () => {
            getRuntimeValue.mockReturnValue([]);
            const { action, stats } = attackFace();

            await handle(action, stats, 'test-campaign', null);

            expect(createSaveListener).not.toHaveBeenCalled();
            expect(storeSpellLastAttack).not.toHaveBeenCalled();
            expect(addTargetResult).not.toHaveBeenCalled();
            // The 2024 cast log's bytes ("must make a CON save (DC X)") never
            // appear — the only log rows are the attack roll + the condition.
            const allLogBytes = JSON.stringify(addEntry.mock.calls);
            expect(allLogBytes).not.toContain('must make a CON save');
            expect(allLogBytes).not.toContain('save-ray-of-enfeeblement');
        });

        it('miss — a natural 1 is a definitive miss (PP39 auto-miss, AC-independent): roll logged, ZERO effect writes', async () => {
            const { action, stats } = attackFace({ d20: 1, toHit: 20, ac: 15 }); // 1+20 >= 15 would hit — the auto-miss rule wins

            const result = await handle(action, stats, 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledTimes(1); // the roll log ONLY
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'roll',
                rollType: 'attack',
                rolls: [1],
                total: 21,
                isNatural1: true,
                hit: false,
            }));
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addConcentration).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(storeSpellLastAttack).not.toHaveBeenCalled();
            expect(addTargetResult).not.toHaveBeenCalled();
            expect(result.payload.description).toContain('missed Goblin');
        });

        it('miss — a plain miss (d20 + toHit < AC): roll logged with hit:false, ZERO effect writes', async () => {
            const { action, stats } = attackFace({ d20: 3, toHit: 5, ac: 15 }); // 8 < 15

            const result = await handle(action, stats, 'test-campaign', null);

            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'roll',
                rollType: 'attack',
                rolls: [3],
                total: 8,
                isNatural1: false,
                hit: false,
                targetAc: 15,
            }));
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addConcentration).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
            expect(result.payload.description).toContain('missed Goblin');
        });

        it('null verdict — AC unknown (a player-row face): the roll logs hit:null, NO effect, NO console.error (PP39 honest face, not a defect)', async () => {
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const { action, stats } = attackFace();
                // Re-override AFTER attackFace(): a target row with NO ac — the
                // player-row face (combat-summary rows for players carry none;
                // the character record is the player-AC source, a hub/UI-lane
                // resolver the handler cannot reach — PP39 null verdict).
                getCombatSummary.mockReturnValue({ creatures: [{ name: 'Goblin' }] });

                const result = await handle(action, stats, 'test-campaign', null);

                expect(addEntry).toHaveBeenCalledTimes(1);
                expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                    type: 'roll',
                    rollType: 'attack',
                    targetAc: null,
                    hit: null,
                }));
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addConcentration).not.toHaveBeenCalled();
                expect(addExpiration).not.toHaveBeenCalled();
                expect(consoleErrorSpy).not.toHaveBeenCalled();
                expect(result.payload.description).toContain('could not be resolved');
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('the 2024 save-face row (attack_type:null + dc CON) rides the full CON-save lane — the unchanged control', async () => {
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
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 — deterministic unit tests for the damageRollback.js public contract.
// All I/O (runtime store, combat context, healing, log, conditions) is mocked, so these
// tests exercise stable pure selection/arithmetic behaviour that does not churn with app changes.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    findLastAttack,
    findAttackRollAgainstTarget,
    rollbackDamage,
    findMostRecentRollAcrossCreatures,
    normalizeSchool,
    storeSpellLastAttack,
    addTargetResult,
    rollbackSpellEffects,
} from './damageRollback.js';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../combat/conditions/conditionSaveService.js', () => ({
    removeCondition: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    // writeTargetEffectsBucket routes an EMPTY surviving bucket to
    // deleteRuntimeKey (targetEffectsBucket.js:101) — the Counterspell-on-Maze
    // rollback (owner ruling 5.1) empties the bucket, so the mock must carry
    // the real module's export or the eviction path throws.
    deleteRuntimeKey: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { getCombatContext } from '../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../rules/combat/applyHealing.js';
import { addEntry } from '../../ui/logService.js';
import { removeCondition } from '../../combat/conditions/conditionSaveService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function resetMocks() {
    vi.clearAllMocks();
    getCombatContext.mockResolvedValue(null);
    getRuntimeValue.mockReturnValue(null);
    setRuntimeValue.mockResolvedValue(undefined);
    applyHealingToTarget.mockReturnValue(null);
    removeCondition.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
}

function makeLastAttack(overrides = {}) {
    return {
        attackerName: 'Goblin',
        targetName: 'Hero',
        d20: 15,
        hit: true,
        primaryDamage: 8,
        rawDamage: 8,
        secondaryDamage: 0,
        damageTypes: ['Slashing'],
        rollType: 'attack',
        ...overrides,
    };
}

function makeSpellLastAttack(overrides = {}) {
    return {
        attackerName: 'Goblin',
        targetName: 'Hero',
        attackName: 'Fire Bolt',
        damageName: 'Fire Bolt',
        primaryDamage: 8,
        secondaryDamage: 0,
        actualDamage: 8,
        affectedTargets: ['Hero'],
        statusEffects: null,
        ...overrides,
    };
}

// ── Tests ────────────────────────────────────────────────────────

describe('damageRollback', () => {
    beforeEach(resetMocks);
    afterEach(vi.restoreAllMocks);

    // ─── findLastAttack ────────────────────────────────────────

    describe('findLastAttack', () => {
        it('returns default values when lastAttack is absent', async () => {
            getRuntimeValue.mockReturnValue(null);
            const result = await findLastAttack(campaignName);
            expect(result).toEqual({
                attackEvent: null, attackerName: null, targetName: null,
                primaryDamage: 0, secondaryDamage: 0, totalDamage: 0, damageTypes: [],
            });
        });

        it('derives primary/secondary/total damage with the documented precedence', async () => {
            // actualDamage present → it IS the total canon, primary/secondary
            // still ride as stamped.
            getRuntimeValue.mockReturnValue(makeLastAttack({ primaryDamage: 8, secondaryDamage: 3, actualDamage: 5 }));
            let result = await findLastAttack(campaignName);
            expect(result.totalDamage).toBe(5);
            expect(result.primaryDamage).toBe(8);
            expect(result.secondaryDamage).toBe(3);

            // an AUTHORED actualDamage of 0 rides (?? semantics, never || —
            // the #1214 honest-null law): the total is 0, not the sum.
            getRuntimeValue.mockReturnValue(makeLastAttack({ primaryDamage: 8, secondaryDamage: 3, actualDamage: 0 }));
            result = await findLastAttack(campaignName);
            expect(result.totalDamage).toBe(0);

            // actualDamage absent → sum of primary + secondary.
            getRuntimeValue.mockReturnValue(makeLastAttack({ primaryDamage: 8, secondaryDamage: 3 }));
            result = await findLastAttack(campaignName);
            expect(result.totalDamage).toBe(11);

            // primary falls back to rawDamage when primaryDamage is falsy.
            getRuntimeValue.mockReturnValue(makeLastAttack({ primaryDamage: 0, rawDamage: 7 }));
            result = await findLastAttack(campaignName);
            expect(result.primaryDamage).toBe(7);
            expect(result.totalDamage).toBe(7);
        });

        it('returns damageTypes and synthesizes the primary/secondary damage type fields', async () => {
            let attack = makeLastAttack({ damageTypes: ['Fire', 'Cold'] });
            getRuntimeValue.mockReturnValue(attack);
            let result = await findLastAttack(campaignName);
            expect(result.damageTypes).toEqual(['Fire', 'Cold']);
            expect(result.primaryDamageType).toBeNull();

            attack = makeLastAttack({ damageTypes: undefined });
            getRuntimeValue.mockReturnValue(attack);
            result = await findLastAttack(campaignName);
            expect(result.damageTypes).toEqual([]);

            // damageReductionHandler.js:518 and superiorHunterDefenseHandler.js:79-80
            // read the synthesized single-type fields off the findLastAttack
            // result: explicit stamp wins, else the singular damageType, else null.
            attack = makeLastAttack({ damageType: 'Fire' });
            getRuntimeValue.mockReturnValue(attack);
            result = await findLastAttack(campaignName);
            expect(result.primaryDamageType).toBe('Fire');
            expect(result.secondaryDamageType).toBeNull();

            attack = makeLastAttack({ primaryDamageType: 'Cold', damageType: 'Fire', secondaryDamageType: 'Poison' });
            getRuntimeValue.mockReturnValue(attack);
            result = await findLastAttack(campaignName);
            expect(result.primaryDamageType).toBe('Cold');
            expect(result.secondaryDamageType).toBe('Poison');
        });

        it('returns attackerName, targetName, and attackEvent from the attack event', async () => {
            const attack = makeLastAttack({ attackerName: 'Orc', targetName: 'Wizard', d20: 17, hit: true });
            getRuntimeValue.mockReturnValue(attack);

            const result = await findLastAttack(campaignName);
            // attackEvent is enriched with affectedTargets and statusEffects
            expect(result.attackEvent.attackerName).toBe('Orc');
            expect(result.attackEvent.targetName).toBe('Wizard');
            expect(result.attackEvent.d20).toBe(17);
            expect(result.attackEvent.hit).toBe(true);
            expect(result.attackEvent.affectedTargets).toEqual(['Wizard']);
            expect(result.attackEvent.statusEffects).toBeNull();
            expect(result.attackerName).toBe('Orc');
            expect(result.targetName).toBe('Wizard');
        });

        it('passes through the trigger stamp (CLA-315 Slow Fall gate)', async () => {
            const attack = makeLastAttack({ attackerName: 'Collapsing Floor', targetName: 'Monk', trigger: 'falling', damageTypes: ['bludgeoning'] });
            getRuntimeValue.mockReturnValue(attack);

            const result = await findLastAttack(campaignName);
            expect(result.trigger).toBe('falling');
            expect(result.attackEvent.trigger).toBe('falling');

            const plain = makeLastAttack({ attackerName: 'Thug 1', targetName: 'Monk' });
            getRuntimeValue.mockReturnValue(plain);
            const plainResult = await findLastAttack(campaignName);
            expect(plainResult.trigger).toBeNull();
        });
    });

    // ─── findAttackRollAgainstTarget ─────────────────────────

    describe('findAttackRollAgainstTarget', () => {
        it('returns null when no lastAttack exists or targetName does not match', async () => {
            getRuntimeValue.mockReturnValue(null);
            let result = await findAttackRollAgainstTarget('Hero', campaignName);
            expect(result).toEqual({ attackEvent: null, attackerName: null });

            const attack = makeLastAttack({ targetName: 'Wizard' });
            getRuntimeValue.mockReturnValue(attack);
            result = await findAttackRollAgainstTarget('Hero', campaignName);
            expect(result.attackEvent).toBeNull();
            expect(result.attackerName).toBeNull();
        });

        it('returns attack event and attackerName when targetName matches', async () => {
            const attack = makeLastAttack({ targetName: 'Hero', attackerName: 'Goblin' });
            getRuntimeValue.mockReturnValue(attack);

            const result = await findAttackRollAgainstTarget('Hero', campaignName);
            // attackEvent is enriched with affectedTargets and statusEffects
            expect(result.attackEvent.targetName).toBe('Hero');
            expect(result.attackEvent.attackerName).toBe('Goblin');
            expect(result.attackEvent.affectedTargets).toEqual(['Hero']);
            expect(result.attackEvent.statusEffects).toBeNull();
            expect(result.attackerName).toBe('Goblin');
        });

        // W16(a) ruling (test-maintain-gated.md SESSION 25, #436 follow-on 2):
        // the reaction lane is FILTERED TO ATTACKS — a SAVE record whose
        // targetName matches (the save-lane producers stamp targetName but NO
        // targetAc) must NOT satisfy the reaction trigger; the attack record
        // above still must. The gate is a single rollType !== 'attack'
        // comparison — one row per producer family (save, spell-save, check,
        // damage) plus the fail-closed missing case. Mutant: drop the rollType
        // gate in findAttackRollAgainstTarget → every row below goes RED.
        it.each([
            // Producer-faithful save stamp (saveProcessing.js
            // stampPlayerSaveLastAttack :70-89 shape): targetName present,
            // NO targetAc, rollType 'save'.
            ['save', { rollType: 'save', saveType: 'DEX', saveDc: 15, attackName: 'Fire Breath', isSpellDamage: true }],
            ['spell-save', { rollType: 'spell-save', saveType: 'DEX', saveDc: 15 }],
            ['check', { rollType: 'check', checkName: 'Stealth' }],
            ['damage', { rollType: 'damage', damageType: 'Fire' }],
            ['missing rollType (fail-closed)', { rollType: undefined }],
        ])('refuses non-attack rollType %s even when targetName matches', async (_label, overrides) => {
            getRuntimeValue.mockReturnValue(makeLastAttack({ targetName: 'Hero', ...overrides }));

            const result = await findAttackRollAgainstTarget('Hero', campaignName);
            expect(result).toEqual({ attackEvent: null, attackerName: null });
        });
    });

    // ─── rollbackDamage ────────────────────────────────────────

    describe('rollbackDamage', () => {
        it('returns 0 and skips healing when conditions are not met', async () => {
            // no lastAttack
            getRuntimeValue.mockReturnValue(null);
            getCombatContext.mockResolvedValue({ creatures: [] });
            let result = await rollbackDamage('Goblin', 'Hero', campaignName, 'Mirror Image');
            expect(result).toBe(0);

            // attackerName mismatch
            getRuntimeValue.mockReturnValue(makeLastAttack({ attackerName: 'Orc' }));
            result = await rollbackDamage('Goblin', 'Hero', campaignName, 'Mirror Image');
            expect(result).toBe(0);

            // targetName mismatch
            getRuntimeValue.mockReturnValue(makeLastAttack({ targetName: 'Wizard' }));
            result = await rollbackDamage('Goblin', 'Hero', campaignName, 'Mirror Image');
            expect(result).toBe(0);

            // zero damage
            getRuntimeValue.mockReturnValue(makeLastAttack({ primaryDamage: 0, secondaryDamage: 0, actualDamage: 0 }));
            result = await rollbackDamage('Goblin', 'Hero', campaignName, 'Mirror Image');
            expect(result).toBe(0);

            // negative damage
            getRuntimeValue.mockReturnValue(makeLastAttack({ actualDamage: -5 }));
            result = await rollbackDamage('Goblin', 'Hero', campaignName, 'Mirror Image');
            expect(result).toBe(0);

            // combat context unavailable
            getRuntimeValue.mockReturnValue(makeLastAttack());
            getCombatContext.mockResolvedValue(null);
            result = await rollbackDamage('Goblin', 'Hero', campaignName, 'Mirror Image');
            expect(result).toBe(0);

            // no guard case ever reached the healing lane
            expect(applyHealingToTarget).not.toHaveBeenCalled();
        });

        it('heals the target for the total damage, returns it, and logs an ability_use entry', async () => {
            const attack = makeLastAttack({
                attackerName: 'Orc',
                targetName: 'Cleric',
                primaryDamage: 10,
                secondaryDamage: 2,
                actualDamage: 12,
            });
            getRuntimeValue.mockReturnValue(attack);
            const cs = { creatures: [{ name: 'Cleric' }] };
            getCombatContext.mockResolvedValue(cs);
            applyHealingToTarget.mockReturnValue({ newHp: 25, actualHeal: 12, oldHp: 13 });

            const result = await rollbackDamage('Orc', 'Cleric', campaignName, 'Feather Fall');

            expect(result).toBe(12);
            expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Cleric', 12, campaignName);

            expect(addEntry).toHaveBeenCalledTimes(1);
            const [logCampaign, logPayload] = addEntry.mock.calls[0];
            expect(logCampaign).toBe(campaignName);
            expect(logPayload.type).toBe('ability_use');
            expect(logPayload.characterName).toBe('Cleric');
            expect(logPayload.abilityName).toBe('Feather Fall');
            expect(logPayload.targetName).toBe('Orc');
            expect(typeof logPayload.timestamp).toBe('number');
            expect(logPayload.description).toContain('Orc');
            expect(logPayload.description).toContain('Cleric');
            expect(logPayload.description).toContain('12 HP');
            expect(logPayload.description).toContain('Feather Fall');
        });

        it('returns 0 when applyHealingToTarget returns no newHp', async () => {
            const attack = makeLastAttack({ attackerName: 'Goblin', targetName: 'Hero' });
            getRuntimeValue.mockReturnValue(attack);
            const cs = { creatures: [{ name: 'Hero' }] };
            getCombatContext.mockResolvedValue(cs);
            applyHealingToTarget.mockReturnValue(null);

            const result = await rollbackDamage('Goblin', 'Hero', campaignName, 'Mirror Image');

            expect(result).toBe(0);
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('re-throws addEntry errors after logging them', async () => {
            const attack = makeLastAttack({ attackerName: 'Goblin', targetName: 'Hero' });
            getRuntimeValue.mockReturnValue(attack);
            const cs = { creatures: [{ name: 'Hero' }] };
            getCombatContext.mockResolvedValue(cs);
            applyHealingToTarget.mockReturnValue({ newHp: 20, actualHeal: 8, oldHp: 12 });
            addEntry.mockRejectedValue(new Error('DB error'));

            await expect(
                rollbackDamage('Goblin', 'Hero', campaignName, 'Mirror Image')
            ).rejects.toThrow('DB error');
        });
    });

    // ─── findMostRecentRollAcrossCreatures ─────────────────────

    describe('findMostRecentRollAcrossCreatures', () => {
        it('returns null when no lastAttack exists', async () => {
            getRuntimeValue.mockReturnValue(null);
            const result = await findMostRecentRollAcrossCreatures(campaignName);
            expect(result).toBeNull();
        });

        it('returns the correct eventType based on rollType with creatureName fallback', async () => {
            const rollTypeTests = [
                { rollType: 'attack', attackerName: 'Goblin', targetName: null, eventType: 'attack', creatureName: 'Goblin' },
                { rollType: 'check', attackerName: 'Hero', targetName: null, eventType: 'ability', creatureName: 'Hero' },
                { rollType: 'skill', attackerName: null, targetName: 'Hero', eventType: 'ability', creatureName: 'Hero' },
                { rollType: 'save', attackerName: null, targetName: 'Wizard', eventType: 'save', creatureName: 'Wizard' },
            ];

            for (const { rollType, attackerName, targetName, eventType, creatureName } of rollTypeTests) {
                const attack = makeLastAttack({ rollType, attackerName, targetName });
                getRuntimeValue.mockReturnValue(attack);

                const result = await findMostRecentRollAcrossCreatures(campaignName);

                expect(result.eventType).toBe(eventType);
                expect(result.creatureName).toBe(creatureName);
                expect(result.eventData).toBe(attack);
                expect(result.isStale).toBe(false);
            }
        });
    });

    // ─── normalizeSchool ───────────────────────────────────────

    describe('normalizeSchool', () => {
        it('lowercases school names and normalizes empty or missing values to null', () => {
            expect(normalizeSchool('Evocation')).toBe('evocation');
            expect(normalizeSchool('NECROMANCY')).toBe('necromancy');
            expect(normalizeSchool('')).toBeNull();
            expect(normalizeSchool(undefined)).toBeNull();
            expect(normalizeSchool(null)).toBeNull();
        });
    });

    // ─── storeSpellLastAttack ──────────────────────────────────

    describe('storeSpellLastAttack', () => {
        it('stores a spell-save lastAttack entry with defaults and stores it under campaign/lastAttack', () => {
            storeSpellLastAttack(campaignName, {
                casterName: 'Goblin Shaman',
                spellName: 'Fireball',
                saveType: 'DEX',
                saveDc: 13,
                attackScope: 'aoe',
                damageFormula: '8d6',
                damageType: 'Fire',
                damageOnSuccess: 4,
                damageOnFailure: 8,
                spellSchool: 'Evocation',
            });

            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            const [scope, key, entry, campaign] = setRuntimeValue.mock.calls[0];
            expect(scope).toBe('campaign');
            expect(key).toBe('lastAttack');
            expect(campaign).toBe(campaignName);
            expect(entry).toMatchObject({
                attackerName: 'Goblin Shaman',
                attackName: 'Fireball',
                rollType: 'spell-save',
                spellSchool: 'evocation',
                saveType: 'DEX',
                saveDc: 13,
                attackScope: 'aoe',
                damageFormula: '8d6',
                damageType: 'Fire',
                // fixpass#661 (#658 plural census, spell-save face): the plural
                // canon rides beside the singular — damageTypes[0] IS the
                // singular stamp; strict readers (Thought Shield :1050 /
                // Energy Redirection :1251 / damageReductionHandler
                // matchesTrigger) read ONLY the plural. MUTANT: revert
                // storeSpellLastAttack's damageTypes hunk → RED here and on
                // the untyped pin below.
                damageTypes: ['Fire'],
                damageOnSuccess: 4,
                damageOnFailure: 8,
                targetResults: [],
                affectedTargets: [],
                statusEffects: [],
                rawDamage: 0,
                primaryDamage: 0,
                actualDamage: 0,
                damageApplied: false,
            });
            expect(typeof entry.timestamp).toBe('number');
        });

        it('defaults optional config fields without throwing', () => {
            storeSpellLastAttack(campaignName, {
                casterName: 'Wizard',
                spellName: 'Command',
                saveType: 'WIS',
                saveDc: 15,
                attackScope: 'single',
            });

            const entry = setRuntimeValue.mock.calls[0][2];
            expect(entry.spellSchool).toBeNull();
            expect(entry.damageFormula).toBeNull();
            expect(entry.damageType).toBeNull();
            // fixpass#661: the condition-only face (no damageType in config)
            // lands the honest-empty plural — never [null], never absent.
            expect(entry.damageTypes).toEqual([]);
            expect(entry.damageOnSuccess).toBe(0);
            expect(entry.damageOnFailure).toBe(0);

            // fixpass#1256 byte-identity law (the unthreaded control): an
            // unthreaded caller carries no overchannelSpellLevel → the key
            // stays ABSENT — byte-identical row for the ~38 unthreaded call
            // sites. The resolver reads the face with != null, so absence is
            // the same honest fall-through to the attackName lookup — but the
            // row must NOT grow a key (the literal unconditional `?? null`
            // glyph reddened the fence-external exact-row pin
            // stinkingCloudHandler.test.js).
            expect('overchannelSpellLevel' in entry).toBe(false);
        });

        // fixpass#1256 (S225 staged plan batch 1 — the producer prerequisite):
        // the Counterspell priority-2 face. MUTANT: revert the producer's
        // overchannelSpellLevel hunk → the upcast pin + the cantrip pin RED.
        describe('overchannelSpellLevel stamp (#1214 honest-null law)', () => {
            it('upcast falsifier: a threaded paid level rides the row at the PAID slot (not the base)', () => {
                storeSpellLastAttack(campaignName, {
                    casterName: 'Wizard',
                    spellName: 'Hold Monster',
                    saveType: 'WIS',
                    saveDc: 17,
                    attackScope: 'aoe',
                    overchannelSpellLevel: 5,
                });

                const entry = setRuntimeValue.mock.calls[0][2];
                expect(entry.overchannelSpellLevel).toBe(5);
            });

            it('cantrip falsifier: an authored 0 rides, never collapses (?? -style guard, not ||)', () => {
                storeSpellLastAttack(campaignName, {
                    casterName: 'Wizard',
                    spellName: 'Ray of Frost',
                    saveType: 'DEX',
                    saveDc: 13,
                    attackScope: 'single',
                    overchannelSpellLevel: 0,
                });

                const entry = setRuntimeValue.mock.calls[0][2];
                expect(entry.overchannelSpellLevel).toBe(0);
            });
        });
    });

    // ─── addTargetResult ───────────────────────────────────────

    describe('addTargetResult', () => {
        it('returns without storing when no lastAttack exists or it is not a spell-save entry', async () => {
            getRuntimeValue.mockReturnValue(null);
            await addTargetResult(campaignName, { targetName: 'Hero', saveResult: 'failure' });
            expect(setRuntimeValue).not.toHaveBeenCalled();

            getRuntimeValue.mockReturnValue(makeLastAttack()); // rollType: 'attack'
            await addTargetResult(campaignName, { targetName: 'Hero', saveResult: 'failure' });
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('appends the target result and recomputes aggregate fields', async () => {
            const existing = {
                rollType: 'spell-save',
                targetResults: [{
                    targetName: 'Hero',
                    saveResult: 'failure',
                    roll: 5,
                    total: 7,
                    conditions: ['paralyzed'],
                    appliedDamage: 9,
                }],
                affectedTargets: ['Hero'],
                statusEffects: ['paralyzed'],
                rawDamage: 9,
                primaryDamage: 9,
                actualDamage: 9,
                damageApplied: true,
            };
            getRuntimeValue.mockReturnValue(existing);

            await addTargetResult(campaignName, {
                targetName: 'Wizard',
                saveResult: 'success',
                roll: 14,
                total: 16,
                conditions: [],
                appliedDamage: 4,
            });

            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            const [scope, key, updated, campaign] = setRuntimeValue.mock.calls[0];
            expect(scope).toBe('campaign');
            expect(key).toBe('lastAttack');
            expect(campaign).toBe(campaignName);

            expect(updated.targetResults).toHaveLength(2);
            expect(updated.targetResults[1]).toEqual({
                targetName: 'Wizard',
                saveResult: 'success',
                roll: 14,
                total: 16,
                conditions: [],
                appliedDamage: 4,
            });
            expect(updated.affectedTargets).toEqual(['Hero', 'Wizard']);
            expect(updated.statusEffects).toEqual(['paralyzed']);
            expect(updated.rawDamage).toBe(13);
            expect(updated.primaryDamage).toBe(13);
            expect(updated.actualDamage).toBe(13);
            expect(updated.damageApplied).toBe(true);
            // existing entry is not mutated
            expect(existing.actualDamage).toBe(9);
        });

        it('fills every entry default and clears damageApplied when aggregated damage is zero', async () => {
            getRuntimeValue.mockReturnValue({ rollType: 'spell-save', targetResults: [] });

            // Bare result: only targetName given — every optional field must
            // land its documented default (saveResult 'failure', roll/total 0,
            // conditions [], appliedDamage 0), never undefined.
            await addTargetResult(campaignName, { targetName: 'Hero' });

            const updated = setRuntimeValue.mock.calls[0][2];
            expect(updated.targetResults).toEqual([{
                targetName: 'Hero',
                saveResult: 'failure',
                roll: 0,
                total: 0,
                conditions: [],
                appliedDamage: 0,
            }]);
            expect(updated.actualDamage).toBe(0);
            expect(updated.damageApplied).toBe(false);
            expect(updated.statusEffects).toEqual([]);
        });
    });

    // ─── rollbackSpellEffects ─────────────────────────────────

    describe('rollbackSpellEffects', () => {
        const cs = { creatures: [{ name: 'Hero', currentHp: 10, maxHp: 20 }] };

        it('returns early when no combat context is provided and fetch returns null', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getCombatContext.mockResolvedValue(null);
            const result = await rollbackSpellEffects(makeSpellLastAttack(), campaignName, 'Counterspell');
            expect(errorSpy).toHaveBeenCalled();
            expect(result).toEqual({ targetsHealed: 0, conditionsRemoved: [], effectsRemoved: 0, damageHealed: 0, logDescription: '' });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('uses the provided combat context when given, re-fetches when absent', async () => {
            applyHealingToTarget.mockReturnValue({ newHp: 18, actualHeal: 8, oldHp: 10 });

            const provided = await rollbackSpellEffects(makeSpellLastAttack(), campaignName, 'Counterspell', cs);
            expect(getCombatContext).not.toHaveBeenCalled();
            expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Hero', 8, campaignName);
            expect(provided.damageHealed).toBe(8);
            expect(provided.targetsHealed).toBe(1);

            getCombatContext.mockResolvedValue(cs);
            const refetched = await rollbackSpellEffects(makeSpellLastAttack(), campaignName, 'Counterspell');
            expect(getCombatContext).toHaveBeenCalledWith(campaignName);
            expect(refetched.damageHealed).toBe(8);
        });

        it('derives the healed damage from actualDamage, falling back to primary + secondary', async () => {
            // actualDamage present → it IS the heal amount.
            const withActual = makeSpellLastAttack({ primaryDamage: 15, secondaryDamage: 3, actualDamage: 9 });
            applyHealingToTarget.mockReturnValue({ newHp: 19, actualHeal: 9, oldHp: 10 });

            const a = await rollbackSpellEffects(withActual, campaignName, 'Counterspell', cs);

            expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Hero', 9, campaignName);
            expect(a.damageHealed).toBe(9);

            // actualDamage absent → sum of primary + secondary.
            applyHealingToTarget.mockClear();
            const summed = makeSpellLastAttack({ primaryDamage: 8, secondaryDamage: 5, actualDamage: undefined });
            applyHealingToTarget.mockReturnValue({ newHp: 23, actualHeal: 13, oldHp: 10 });

            const b = await rollbackSpellEffects(summed, campaignName, 'Counterspell', cs);

            expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Hero', 13, campaignName);
            expect(b.damageHealed).toBe(13);
        });

        it('heals per-target damage from targetResults when present', async () => {
            const attack = makeSpellLastAttack({
                targetResults: [
                    { targetName: 'Hero', appliedDamage: 7, conditions: ['burning'] },
                    { targetName: 'Wizard', appliedDamage: 3, conditions: [] },
                ],
            });
            applyHealingToTarget.mockReturnValue({ newHp: 20, actualHeal: 7, oldHp: 13 });

            const result = await rollbackSpellEffects(attack, campaignName, 'Counterspell', cs);

            expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Hero', 7, campaignName);
            expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Wizard', 3, campaignName);
            expect(result.targetsHealed).toBe(2);
            expect(result.damageHealed).toBe(10);
            expect(result.conditionsRemoved).toEqual([{ targetName: 'Hero', condition: 'burning' }]);
        });

        it('removes conditions from lastAttack.statusEffects', async () => {
            const attack = makeSpellLastAttack({ statusEffects: ['burning', 'frightened'] });

            await rollbackSpellEffects(attack, campaignName, 'Counterspell', cs);

            expect(removeCondition).toHaveBeenCalledTimes(2);
            expect(removeCondition).toHaveBeenCalledWith({ combatSummary: cs, creatureName: 'Hero', condition: 'burning', getRuntimeValue, setRuntimeValue, campaignName });
            expect(removeCondition).toHaveBeenCalledWith({ combatSummary: cs, creatureName: 'Hero', condition: 'frightened', getRuntimeValue, setRuntimeValue, campaignName });
        });

        it('removes targetEffects for the attacker', async () => {
            const storedEffects = [
                { target: 'Hero', source: 'Goblin', effect: 'fire' },
                { target: 'Hero', source: 'Orc', effect: 'poison' },
            ];
            getRuntimeValue.mockReturnValue(storedEffects);

            const result = await rollbackSpellEffects(makeSpellLastAttack(), campaignName, 'Counterspell', cs);

            expect(result.effectsRemoved).toBe(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [{ target: 'Hero', source: 'Orc', effect: 'poison' }], campaignName);
        });

        it('handles AoE with multiple targets', async () => {
            const attack = makeSpellLastAttack({
                affectedTargets: ['Hero', 'Wizard'],
                primaryDamage: 10,
                actualDamage: 10,
            });
            applyHealingToTarget.mockReturnValue({ newHp: 20, actualHeal: 10, oldHp: 10 });

            const result = await rollbackSpellEffects(attack, campaignName, 'Counterspell', cs);

            expect(applyHealingToTarget).toHaveBeenCalledTimes(2);
            expect(result.targetsHealed).toBe(2);
            expect(result.damageHealed).toBe(20);
        });

        it('builds the log description from the spell-name face chain and the rollback summary', async () => {
            applyHealingToTarget.mockReturnValue({ newHp: 20, actualHeal: 8, oldHp: 10 });

            // attackName is the primary name face; the summary carries the
            // healed HP, condition count, and the target clause.
            const fireball = await rollbackSpellEffects(makeSpellLastAttack({ attackName: 'Fireball', statusEffects: ['burning'] }), campaignName, 'Counterspell', cs);
            expect(fireball.logDescription).toContain("Goblin's spell 'Fireball'");
            expect(fireball.logDescription).toContain('8 HP healed');
            expect(fireball.logDescription).toContain('1 condition(s) removed');
            expect(fireball.logDescription).toContain('Hero');

            // damageName is the fallback face when attackName is absent.
            const bolt = await rollbackSpellEffects(makeSpellLastAttack({ attackName: undefined, damageName: 'Lightning Bolt' }), campaignName, 'Counterspell', cs);
            expect(bolt.logDescription).toContain("'Lightning Bolt'");

            // neither face → the honest 'unknown spell' placeholder.
            const unknown = await rollbackSpellEffects(makeSpellLastAttack({ attackName: undefined, damageName: undefined }), campaignName, 'Counterspell', cs);
            expect(unknown.logDescription).toContain("'unknown spell'");
        });

        // Owner ruling 5.1 (2026-12-21, #12 audit-confirmed) — the
        // Counterspell-on-Maze END-TO-END face: the post-fix Maze stamp
        // (saveless-application ledger records the target — affectedTargets
        // ['Goblin'] + statusEffects ['incapacitated'] + the targetResults
        // entry whose payload IS the effect) rolls back for REAL: the
        // Incapacitated condition + the maze targetEffect are undone, and
        // the log names the target — no dangling "on ." artifact, no save
        // claim (B2-3 no-save-no-claim).
        it('undoes the Maze effect end-to-end and logs honestly — no "on ." artifact, no save claim (owner ruling 5.1)', async () => {
            const mazeStamp = {
                attackerName: 'TestCaster',
                attackName: 'Maze',
                rollType: 'spell-save',
                saveType: null,
                saveDc: 0,
                attackScope: 'single',
                targetResults: [
                    { targetName: 'Goblin', saveResult: 'failure', roll: 0, total: 0, conditions: ['incapacitated'], appliedDamage: 0 },
                ],
                affectedTargets: ['Goblin'],
                statusEffects: ['incapacitated'],
                rawDamage: 0,
                primaryDamage: 0,
                actualDamage: 0,
                damageApplied: false,
                timestamp: 1,
            };
            const mazeTe = { effect: 'maze', target: 'Goblin', source: 'TestCaster', dc: 20, duration: 'Concentration, up to 10 minutes', concentration: true };
            // Full chain: the stamp rides the runtime store through
            // findLastAttack — what counterSpellHandler actually passes in.
            getRuntimeValue.mockImplementation((scope, key) => {
                if (key === 'lastAttack') return mazeStamp;
                if (key === 'targetEffects') return [mazeTe];
                return null;
            });
            const goblinCs = { creatures: [{ name: 'Goblin', currentHp: 10, maxHp: 20 }] };

            const found = await findLastAttack(campaignName);
            const result = await rollbackSpellEffects(found.attackEvent, campaignName, 'Counterspell', goblinCs);

            // The banishment is undone: the Incapacitated condition removed,
            // the maze targetEffect cleared. Zero damage healed (Maze deals none).
            expect(removeCondition).toHaveBeenCalledWith({
                combatSummary: goblinCs, creatureName: 'Goblin', condition: 'incapacitated',
                getRuntimeValue, setRuntimeValue, campaignName,
            });
            expect(result.conditionsRemoved).toEqual([{ targetName: 'Goblin', condition: 'incapacitated' }]);
            expect(result.effectsRemoved).toBe(1);
            // The maze te was the bucket's ONLY row — the empty surviving
            // bucket routes through deleteRuntimeKey (the evict branch), not
            // setRuntimeValue.
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
            expect(applyHealingToTarget).not.toHaveBeenCalled();

            // Honest log: the target is named; no dangling "on ." and no save
            // claim (B2-3 — the rollback log claims no save).
            expect(result.logDescription).toBe(
                "TestCaster's spell 'Maze' was countered — no damage dealt, 1 condition(s) removed, 1 target effect(s) cleared on Goblin.",
            );
            expect(result.logDescription).not.toContain('save');
        });

        // Owner ruling 5.1 (2026-12-21): the || fallback was defeated by a
        // truthy empty affectedTargets ([] is truthy). Empty now falls
        // through to the stamp's targetName (the attack lane's own canon —
        // storeCampaignLastAttack: affectedTargets || [targetName]) and the
        // rollback actually runs.
        it('rolls back via the targetName fallback when affectedTargets is an empty array (owner ruling 5.1)', async () => {
            const attack = makeSpellLastAttack({ affectedTargets: [], statusEffects: ['burning'], actualDamage: 0, primaryDamage: 0 });
            getRuntimeValue.mockReturnValue([]);

            const result = await rollbackSpellEffects(attack, campaignName, 'Counterspell', cs);

            expect(removeCondition).toHaveBeenCalledWith({
                combatSummary: cs, creatureName: 'Hero', condition: 'burning',
                getRuntimeValue, setRuntimeValue, campaignName,
            });
            expect(result.conditionsRemoved).toEqual([{ targetName: 'Hero', condition: 'burning' }]);
        });

        // Owner ruling 5.1 (2026-12-21): a stamp with NO target face anywhere
        // (empty affectedTargets AND no targetName) resolves to an honest
        // empty list — loud refusal, zero fabricated targets, and the log
        // omits the "on X" clause instead of the dangling "on ." artifact.
        it('refuses honestly with a loud error when the stamp carries no target face — no fabrication, no "on ." artifact (owner ruling 5.1)', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const attack = makeSpellLastAttack({ affectedTargets: [], targetName: undefined, statusEffects: ['burning'], actualDamage: 0, primaryDamage: 0 });
            getRuntimeValue.mockReturnValue([]);

            const result = await rollbackSpellEffects(attack, campaignName, 'Counterspell', cs);

            expect(errorSpy).toHaveBeenCalled();
            expect(removeCondition).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(result.conditionsRemoved).toEqual([]);
            expect(result.effectsRemoved).toBe(0);
            expect(result.logDescription).not.toContain(' on .');
            expect(result.logDescription).not.toContain('undefined');
            expect(result.logDescription).toBe(
                "Goblin's spell 'Fire Bolt' was countered — no damage dealt, no conditions to remove, no target effects to clear.",
            );
            errorSpy.mockRestore();
        });
    });
});

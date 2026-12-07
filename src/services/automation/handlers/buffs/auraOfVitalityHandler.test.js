// @maintained-by-ai 2026-10-15: 2026-10-15
// Deterministic contract tests for auraOfVitalityHandler: every external
// boundary (runtime store, dice, healing, expirations, log, combat data,
// concentration, targetEffects registry) is mocked at module level, so these
// tests do not churn when unrelated app code moves.
// NB: registerTargetEffect update/append/dedup semantics are owned by
// targetEffectDefinitions.test.js — here we only pin the handler's call shape.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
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

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

// registerTargetEffect update/append/dedup semantics are covered directly in
// targetEffectDefinitions.test.js — here we only pin the handler's call shape.
vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
}));

import { handle, applyAuraOfVitality, isAuraOfVitalityActive } from './auraOfVitalityHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';

const campaignName = 'test-campaign';
const casterName = 'Cleric';
const defaultAction = { name: 'Aura of Vitality', automation: { type: 'aura_of_vitality' } };

function makePlayerStats(overrides = {}) {
    return { name: casterName, concentrationBonus: 2, ...overrides };
}

function mockCreatures(creatures) {
    combatData.getCombatSummary.mockReturnValue({ creatures });
}

function mockDefaultCombat() {
    mockCreatures([
        { name: 'Cleric', maxHp: 50, currentHp: 25 },
        { name: 'Ally1', type: 'npc', maxHp: 50, currentHp: 40 },
    ]);
}

function mockHealDice(total, rolls = [4, 3]) {
    diceRoller.rollExpression.mockReturnValue({ total, rolls, modifier: 0, formula: '2d6' });
}

describe('auraOfVitalityHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockHealDice(7);
    });

    describe('handle', () => {
        it('returns popup with all creature targets and maxTargets 1', async () => {
            mockCreatures([
                { name: 'Cleric' },
                { name: 'Ally1' },
                { name: 'Ally2' },
                { name: 'Enemy1' },
            ]);
            const result = await handle(defaultAction, makePlayerStats(), campaignName, null);
            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    name: 'Aura of Vitality',
                    creatureTargets: ['Cleric', 'Ally1', 'Ally2', 'Enemy1'],
                    maxTargets: 1,
                }),
            });
        });

        it('returns error popup when no combat context', async () => {
            combatData.getCombatSummary.mockReturnValue(null);
            const result = await handle(defaultAction, makePlayerStats(), campaignName, null);
            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    description: expect.stringContaining('No combat context found'),
                }),
            });
        });

        it('returns popup with empty creatureTargets when combat has no creatures', async () => {
            mockCreatures([]);
            const result = await handle(defaultAction, makePlayerStats(), campaignName, null);
            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    creatureTargets: [],
                    maxTargets: 1,
                }),
            });
        });

        it('passes automation through to the popup payload, defaulting to {}', async () => {
            mockDefaultCombat();
            const custom = { type: 'aura_of_vitality', healExpression: '3d6', customFlag: true };
            const withAutomation = await handle({ ...defaultAction, automation: custom }, makePlayerStats(), campaignName, null);
            expect(withAutomation.payload.automation).toEqual(custom);

            const bare = await handle({ name: 'Aura of Vitality' }, makePlayerStats(), campaignName, null);
            expect(bare.payload.automation).toEqual({});
        });
    });

    describe('applyAuraOfVitality', () => {
        it('returns null without rolling for an empty, null, or non-array target list', async () => {
            for (const targets of [[], null, 'Ally1']) {
                expect(await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, targets)).toBeNull();
            }
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
        });

        it('returns error popup when no combat context', async () => {
            combatData.getCombatSummary.mockReturnValue(null);
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    description: expect.stringContaining('No combat context found'),
                }),
            });
        });

        it('returns error popup when target not found in combat', async () => {
            mockDefaultCombat();
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Unknown']);
            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    description: expect.stringContaining('Target Unknown not found in combat'),
                }),
            });
        });

        it('returns error popup when rollExpression fails', async () => {
            mockDefaultCombat();
            diceRoller.rollExpression.mockReturnValue(null);
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    description: expect.stringContaining('Failed to roll healing'),
                }),
            });
        });

        it.each([
            ['npc', { type: 'npc', maxHp: null, currentHp: 30 }],
            ['player', { type: 'player', maxHp: null, currentHp: 30 }],
        ])('refuses a null-maxHp %s creature with the post-payment refusal face: paid-honest popup + exactly one aura_of_vitality_refused row, zero effect writes', async (_label, creature) => {
            mockCreatures([{ name: 'Ally1', ...creature }]);
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            // getRuntimeValue is unmocked here → the caster carries no aura targetEffect,
            // so this press is the activation cast: the honest copy names the expended slot.
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Aura of Vitality',
                    description: "Aura of Vitality could not heal Ally1 — the target's Hit Points maximum could not be resolved. The spell slot was expended; no healing applied.",
                },
            });
            // ONE log row — the refusal audit row; no hp_change, no ability_use.
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry.mock.calls[0][0]).toBe(campaignName);
            expect(logService.addEntry.mock.calls[0][1]).toEqual({
                type: 'automation',
                automationType: 'aura_of_vitality_refused',
                reason: 'unresolved_target_max_hp',
                characterName: casterName,
                abilityName: 'Aura of Vitality',
                spellName: 'Aura of Vitality',
                targetName: 'Ally1',
                description: "Aura of Vitality refused: could not resolve Ally1's Hit Points maximum (no runtime row or combatSummary row) — spell slot expended. No healing.",
                timestamp: expect.any(Number),
            });
            // zero effect writes on the skip face
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            // console belt stays BEHIND the user-facing disclosure (converted-sibling pattern)
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy.mock.calls[0][0]).toContain('Cannot determine maxHp for Ally1');
            consoleSpy.mockRestore();
        });

        it('activation-cast disclosure differential: aura-active caster gets the free-recast copy on both the row and the popup', async () => {
            mockCreatures([{ name: 'Ally1', type: 'npc', maxHp: null, currentHp: 30 }]);
            // The caster carries the aura targetEffect → this press is a FREE bonus-action
            // recast (auraOfVitalityFreeCast); the copy must NOT claim a new slot was paid.
            useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                if (entity === 'campaign' && key === 'targetEffects') {
                    return [{ effect: 'aura_of_vitality', target: casterName }];
                }
                return null;
            });
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result.payload.description).toBe("Aura of Vitality could not heal Ally1 — the target's Hit Points maximum could not be resolved. No additional spell slot was expended (the aura stays active); no healing applied.");
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry.mock.calls[0][1].description).toBe("Aura of Vitality refused: could not resolve Ally1's Hit Points maximum (no runtime row or combatSummary row) — aura still active, no additional spell slot expended. No healing.");
            consoleSpy.mockRestore();
        });

        it.each([
            ['npc', { type: 'npc', maxHp: 50, currentHp: null }],
            ['player', { type: 'player', maxHp: 50, currentHp: null }],
        ])('refuses a null-currentHp %s creature with the refusal face: popup + exactly one aura_of_vitality_refused row (unresolved_target_current_hp)', async (_label, creature) => {
            mockCreatures([{ name: 'Ally1', ...creature }]);
            // Player path reads HP from the runtime store — give it a valid
            // maxHp so the test exercises the currentHp guard, not maxHp's.
            useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                if (entity === 'Ally1' && key === 'hitPoints') return creature.maxHp;
                return null;
            });
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Aura of Vitality',
                    description: "Aura of Vitality could not heal Ally1 — the target's current Hit Points could not be resolved. The spell slot was expended; no healing applied.",
                },
            });
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            const row = logService.addEntry.mock.calls[0][1];
            expect(row).toMatchObject({
                type: 'automation',
                automationType: 'aura_of_vitality_refused',
                reason: 'unresolved_target_current_hp',
                targetName: 'Ally1',
            });
            expect(row.description).toContain('could not resolve Ally1\'s current Hit Points');
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy.mock.calls[0][0]).toContain('Cannot determine currentHp for Ally1');
            consoleSpy.mockRestore();
        });

        // bug-aov-free-recast-refuses-thin-bucket-target-picker-promised
        // (2026-12-07): the free-recast commit lane must honor the SAME HP-truth
        // law the picker arms with (liveTargetHp.resolveLiveTargetHp: bucket
        // current + combatSummary row MAX FALLBACK). A thin {currentHitPoints}
        // bucket — the app-documented legitimate shape — previously resolved
        // maxHp null with no row fallback, refused a heal the picker had
        // honestly armed (`Select HexWarlock, 20 of 103 HP`), and the refusal
        // row additionally claimed "(no runtime row or combatSummary row)"
        // while the belt printed creature.maxHp=103.
        describe('thin-bucket row-max fallback (picker-vs-commit parity)', () => {
            const thinCreature = { name: 'HexWarlock', type: 'player', maxHp: 103, currentHp: 103 };

            function mockThinBucket() {
                useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                    if (entity === 'HexWarlock' && key === 'currentHitPoints') return 20;
                    return null; // no 'hitPoints' in the bucket; caster carries no aura row
                });
            }

            it('heals a thin-{currentHitPoints} player bucket against the row max: roll 10 commits min(10, 103-20) with an honest hp_change, zero refusal row', async () => {
                mockCreatures([thinCreature]);
                mockThinBucket();
                mockHealDice(10);
                const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['HexWarlock']);
                expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'HexWarlock', 10, campaignName);
                expect(result.payload.description).toContain('Target heals 10 HP');
                const hpRow = logService.addEntry.mock.calls[0][1];
                expect(hpRow).toMatchObject({ type: 'hp_change', targetName: 'HexWarlock', delta: 10, currentHp: 30, maxHp: 103, isHealing: true });
                expect(logService.addEntry.mock.calls.map(c => c[1].automationType)).not.toContain('aura_of_vitality_refused');
            });

            it('clamps a big roll at the row-max headroom: roll 90 against a 20-current thin bucket heals exactly 83 (103-20), never past the row ceiling', async () => {
                mockCreatures([thinCreature]);
                mockThinBucket();
                mockHealDice(90, [5, 4]);
                await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['HexWarlock']);
                expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'HexWarlock', 83, campaignName);
                const hpRow = logService.addEntry.mock.calls[0][1];
                expect(hpRow).toMatchObject({ type: 'hp_change', delta: 83, currentHp: 103, maxHp: 103 });
            });

            it('free-recast face: aura-active caster commits the thin-bucket heal for zero slots and writes no refusal row', async () => {
                mockCreatures([thinCreature]);
                useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                    if (entity === 'campaign' && key === 'targetEffects') {
                        return [{ effect: 'aura_of_vitality', target: casterName }];
                    }
                    if (entity === 'HexWarlock' && key === 'currentHitPoints') return 20;
                    return null;
                });
                mockHealDice(6);
                const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['HexWarlock']);
                expect(result.payload.description).toContain('Target heals 6 HP');
                expect(logService.addEntry.mock.calls.map(c => c[1].automationType)).not.toContain('aura_of_vitality_refused');
                expect(registerTargetEffect).toHaveBeenCalledTimes(2);
            });

            it('max-only bucket refusal copy names ONLY the genuinely missing source: bucket hitPoints + row current, missing currentHitPoints → "(no runtime row)" — the combatSummary row is never misclaimed', async () => {
                mockCreatures([thinCreature]);
                useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                    if (entity === 'HexWarlock' && key === 'hitPoints') return 103;
                    return null; // currentHitPoints absent — the twin's interleave-suppressed direction stays fail-closed
                });
                const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
                const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['HexWarlock']);
                expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
                expect(logService.addEntry).toHaveBeenCalledTimes(1);
                expect(logService.addEntry.mock.calls[0][1]).toMatchObject({
                    type: 'automation',
                    automationType: 'aura_of_vitality_refused',
                    reason: 'unresolved_target_current_hp',
                });
                expect(logService.addEntry.mock.calls[0][1].description).toBe(
                    "Aura of Vitality refused: could not resolve HexWarlock's current Hit Points (no runtime row) — spell slot expended. No healing."
                );
                expect(result.payload.description).toContain('current Hit Points could not be resolved');
                consoleSpy.mockRestore();
            });
        });

        // bug-heal-lanes-revive-dead-creatures (2026-12-06): the live witness
        // healed a defeated 0/7 Goblin back to 7/7 — a free resurrection via a
        // 3rd-level concentration heal. The lane now refuses BEFORE the roll
        // with its own aura_of_vitality_refused idiom (dead_target token),
        // zero effect writes — the full-HP `heals 0` face stays for FULL
        // targets only.
        it('refuses a dead npc target BEFORE the roll: popup + exactly one aura_of_vitality_refused row (dead_target), zero effect writes', async () => {
            mockCreatures([{ name: 'Goblin', type: 'npc', maxHp: 7, currentHp: 0 }]);
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Goblin']);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Aura of Vitality',
                    description: "Aura of Vitality cannot heal Goblin — the target is dead and healing does not revive the dead. The spell slot was expended; no healing applied.",
                },
            });
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry.mock.calls[0][1]).toEqual({
                type: 'automation',
                automationType: 'aura_of_vitality_refused',
                reason: 'dead_target',
                characterName: casterName,
                abilityName: 'Aura of Vitality',
                spellName: 'Aura of Vitality',
                targetName: 'Goblin',
                description: "Aura of Vitality refused: Goblin is dead — healing does not revive a dead creature (a resurrection feature such as Revivify is required) — spell slot expended. No healing.",
                timestamp: expect.any(Number),
            });
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
        });

        it('refuses an isDead-latched PC (terminal death) with the same dead_target face', async () => {
            mockCreatures([{ name: 'Ally1', type: 'player', maxHp: 50 }]);
            useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                if (entity === 'Ally1' && key === 'isDead') return 1;
                if (entity === 'Ally1' && key === 'currentHitPoints') return 0;
                return null;
            });
            await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry.mock.calls[0][1]).toMatchObject({
                automationType: 'aura_of_vitality_refused',
                reason: 'dead_target',
                targetName: 'Ally1',
            });
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        });

        it('dying 0-HP PC WITHOUT the isDead latch still crosses (heal wakes them — RAW, not a refuse)', async () => {
            mockCreatures([{ name: 'Ally1', type: 'player', maxHp: 50 }]);
            useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                if (entity === 'Ally1' && key === 'hitPoints') return 50;
                if (entity === 'Ally1' && key === 'currentHitPoints') return 0;
                return null;
            });
            mockHealDice(6);
            await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'Ally1', 6, campaignName);
            expect(logService.addEntry.mock.calls[0][1]).toMatchObject({ type: 'hp_change', delta: 6 });
        });

        it('honesty belt: a seam refusal mid-dwell (actualHeal 0) logs a zero delta, never the resurrecting intent', async () => {
            mockDefaultCombat();
            mockHealDice(10);
            applyHealing.applyHealingToTarget.mockReturnValue({ actualHeal: 0, oldHp: 40, newHp: 40, maxHp: 50 });
            await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(logService.addEntry.mock.calls[0][1]).toMatchObject({
                type: 'hp_change',
                delta: 0,
                currentHp: 40,
            });
            expect(logService.addEntry.mock.calls[1][1].description).toContain('Target heals 0 HP (rolled 2d6: 10)');
            applyHealing.applyHealingToTarget.mockReset(); // vi.clearAllMocks keeps implementations — never leak the refusal belt
        });

        // Heal-expression resolution table: every expected value is distinct
        // from the '2d6' fallback where a specific branch is under test.
        it.each([
            ['default 2d6 when nothing supplies an expression', undefined, undefined, undefined, '2d6'],
            ['custom automation healExpression', { healExpression: '2d8' }, undefined, undefined, '2d8'],
            ['spell table exact match beats default', undefined, { heal_at_slot_level: { '3': '3d6' } }, 3, '3d6'],
            ['spell table highestBelow when no exact match', undefined, { heal_at_slot_level: { '2': '2d6+bonus', '4': '4d6' } }, 3, '2d6+bonus'],
            ['falls back to default when all table levels are above slot level', undefined, { heal_at_slot_level: { '5': '6d6' } }, 3, '2d6'],
            ['falls back to default when spell has no heal_at_slot_level', undefined, { someOtherProp: true }, 3, '2d6'],
            ['spell table beats automation healExpression', { healExpression: '2d8' }, { heal_at_slot_level: { '3': '3d6' } }, 3, '3d6'],
            ['automation slotLevel overrides spellSlotLevel', { slotLevel: 3 }, { heal_at_slot_level: { '3': '3d6', '5': '5d6' } }, 5, '3d6'],
            ['defaults to slot level 3 when neither slot source is given', undefined, { heal_at_slot_level: { '3': '3d6' } }, undefined, '3d6'],
        ])('resolves heal expression: %s', async (_label, automation, spell, spellSlotLevel, expected) => {
            mockDefaultCombat();
            mockHealDice(10);
            const action = {
                name: 'Aura of Vitality',
                automation: { type: 'aura_of_vitality', ...automation },
                ...(spell ? { spell } : {}),
                ...(spellSlotLevel !== undefined ? { spellSlotLevel } : {}),
            };
            await applyAuraOfVitality(action, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(diceRoller.rollExpression).toHaveBeenCalledWith(expected);
        });

        it('does not call applyHealingToTarget when target is at full health', async () => {
            mockCreatures([{ name: 'Ally1', type: 'npc', maxHp: 50, currentHp: 50 }]);
            mockHealDice(10);
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result.payload.description).toContain('Ally1');
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(logService.addEntry).toHaveBeenCalledTimes(2);
        });

        it('clamps healAmount to remaining HP when target is partially healed', async () => {
            mockCreatures([{ name: 'Ally1', type: 'npc', maxHp: 50, currentHp: 45 }]);
            mockHealDice(10);
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'Ally1', 5, campaignName);
            expect(result.payload.description).toContain('Target heals 5 HP');
        });

        it('applies healing, registers targetEffect on target and caster, adds expirations and concentration', async () => {
            mockDefaultCombat();
            mockHealDice(8, [5, 3]);
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    name: 'Aura of Vitality',
                    description: expect.stringContaining('Ally1'),
                    automation: defaultAction.automation,
                }),
            });
            expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'Ally1', 8, campaignName);
            // Badge on the healed creature + same marker on the caster (free-cast check).
            expect(registerTargetEffect).toHaveBeenCalledTimes(2);
            expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally1', 'aura_of_vitality', casterName);
            expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, casterName, 'aura_of_vitality', casterName);
            expect(expirations.addExpiration).toHaveBeenCalledWith({
                attackerName: casterName,
                targetName: 'Ally1',
                effects: [{ type: 'remove_active_buff', buffName: 'Aura of Vitality' }],
                campaignName,
                rounds: undefined,
                expireOnCreatureName: casterName,
            });
            expect(concentrationService.addConcentration).toHaveBeenCalledWith(expect.any(Object), casterName, 'Aura of Vitality', 12);
            expect(logService.addEntry).toHaveBeenCalledTimes(2);
        });

        it.each([
            ['player', true],
            ['npc', false],
        ])('reads HP from the runtime store for %s creatures: %s', async (type, usesRuntime) => {
            mockCreatures([{ name: 'Ally1', type, maxHp: 50, currentHp: 30 }]);
            if (usesRuntime) {
                useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                    if (entity !== 'Ally1') return null;
                    if (key === 'hitPoints') return 50;
                    if (key === 'currentHitPoints') return 30;
                    return null;
                });
            } else {
                useRuntimeState.getRuntimeValue.mockReturnValue(null);
            }
            mockHealDice(8);
            await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            if (usesRuntime) {
                expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith('Ally1', 'hitPoints');
                expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith('Ally1', 'currentHitPoints', campaignName);
            } else {
                expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('Ally1', 'hitPoints');
                expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('Ally1', 'currentHitPoints', campaignName);
            }
        });

        it.each([
            [null, 10],
            [5, 15],
        ])('passes concentration DC 10+bonus (%s bonus -> DC %s)', async (bonus, expectedDc) => {
            mockDefaultCombat();
            mockHealDice(8);
            await applyAuraOfVitality(defaultAction, makePlayerStats({ concentrationBonus: bonus }), campaignName, null, ['Ally1']);
            expect(concentrationService.addConcentration).toHaveBeenCalledWith(expect.any(Object), casterName, 'Aura of Vitality', expectedDc);
        });

        it('logs ability_use entry with correct description format', async () => {
            mockDefaultCombat();
            mockHealDice(8, [5, 3]);
            await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            const abilityUseCall = logService.addEntry.mock.calls[1][1];
            expect(abilityUseCall.type).toBe('ability_use');
            expect(abilityUseCall.characterName).toBe(casterName);
            expect(abilityUseCall.abilityName).toBe('Aura of Vitality');
            expect(abilityUseCall.description).toContain('Cleric casts Aura of Vitality on Ally1');
            expect(abilityUseCall.description).toContain('Target heals 8 HP');
            expect(abilityUseCall.description).toContain('rolled 2d6: 8');
        });

        it('logs hp_change entry with correct data', async () => {
            mockDefaultCombat();
            mockHealDice(8, [5, 3]);
            await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            const hpChangeCall = logService.addEntry.mock.calls[0][1];
            expect(hpChangeCall.type).toBe('hp_change');
            expect(hpChangeCall.targetName).toBe('Ally1');
            expect(hpChangeCall.delta).toBe(8);
            expect(hpChangeCall.currentHp).toBe(48);
            expect(hpChangeCall.maxHp).toBe(50);
            expect(hpChangeCall.isHealing).toBe(true);
            expect(hpChangeCall.sourceName).toBe(casterName);
            expect(hpChangeCall.formula).toBe('2d6');
        });

        it('swallows addEntry rejection with console.error (log failure never breaks the heal)', async () => {
            mockDefaultCombat();
            mockHealDice(8);
            const logError = new Error('log failed');
            logService.addEntry.mockRejectedValue(logError);
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(console.error).toHaveBeenCalledWith('[auraOfVitality] Error:', logError);
            consoleSpy.mockRestore();
        });
    });

    describe('isAuraOfVitalityActive', () => {
        it('returns true when aura effect is active on target', () => {
            useRuntimeState.getRuntimeValue.mockReturnValue([
                { target: 'Ally1', effect: 'aura_of_vitality', source: casterName, duration: 'concentration' },
                { target: 'Ally2', effect: 'haste', source: casterName },
            ]);
            expect(isAuraOfVitalityActive('Ally1', campaignName)).toBe(true);
        });

        it.each([
            ['aura is on another target', [{ target: 'Ally2', effect: 'aura_of_vitality', source: casterName }]],
            ['no target effects', []],
            ['targetEffects is null', null],
        ])('returns false when %s', (_label, effects) => {
            useRuntimeState.getRuntimeValue.mockReturnValue(effects);
            expect(isAuraOfVitalityActive('Ally1', campaignName)).toBe(false);
        });
    });
});

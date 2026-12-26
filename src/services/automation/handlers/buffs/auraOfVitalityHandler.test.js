// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Deterministic contract tests for auraOfVitalityHandler: every external
// boundary (runtime store, dice, healing, expirations, log, combat data,
// concentration, targetEffects registry) is mocked at module level, and the
// shared mocks get explicit deterministic defaults in beforeEach — vitest's
// clearAllMocks clears calls but NOT implementations. NB: registerTargetEffect
// update/append/dedup semantics are owned by targetEffectDefinitions.test.js —
// here we only pin the handler's call shape.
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
// The default fixture authors the disk-true slot and heal expression (the 2024
// spell row: automation.healExpression "2d6", confirm lane forwards
// spellSlotLevel). The no-fallback law means slotless / expressionless rows
// refuse — pinned separately below; the neutral fixture must not lean on a
// fabrication tail.
const defaultAction = { name: 'Aura of Vitality', automation: { type: 'aura_of_vitality', healExpression: '2d6' }, spellSlotLevel: 3 };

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
        // Deterministic defaults — kill cross-test implementation leaks:
        // empty runtime store (no aura rows, no HP buckets), healing seam
        // inert unless a test overrides it, log resolves happily.
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        applyHealing.applyHealingToTarget.mockReturnValue(undefined);
        logService.addEntry.mockResolvedValue(undefined);
        mockHealDice(7);
    });

    describe('handle', () => {
        it.each([
            ['a populated board', [{ name: 'Cleric' }, { name: 'Ally1' }, { name: 'Ally2' }, { name: 'Enemy1' }], ['Cleric', 'Ally1', 'Ally2', 'Enemy1']],
            ['an empty board', [], []],
        ])('returns popup with creature targets and maxTargets 1 for %s', async (_label, creatures, expectedTargets) => {
            mockCreatures(creatures);
            const result = await handle(defaultAction, makePlayerStats(), campaignName, null);
            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    name: 'Aura of Vitality',
                    creatureTargets: expectedTargets,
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
            expect(result.payload.description).toContain('Target Unknown not found in combat');
        });

        it('returns error popup when rollExpression fails', async () => {
            mockDefaultCombat();
            diceRoller.rollExpression.mockReturnValue(null);
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result.payload.description).toContain('Failed to roll healing');
        });

        // Post-payment refusal face (activation cast): the honest copy names the
        // expended slot, exactly ONE aura_of_vitality_refused row, zero effect
        // writes, console belt BEHIND the user-facing disclosure.
        it.each([
            ['unresolved maxHp', { name: 'Ally1', type: 'npc', maxHp: null, currentHp: 30 }, 'unresolved_target_max_hp', 'Hit Points maximum', 'Cannot determine maxHp for Ally1'],
            ['unresolved currentHp', { name: 'Ally1', type: 'npc', maxHp: 50, currentHp: null }, 'unresolved_target_current_hp', 'current Hit Points', 'Cannot determine currentHp for Ally1'],
        ])('refuses a creature with %s: paid-honest popup + one refusal row, zero effect writes', async (_label, creature, reason, what, consoleFragment) => {
            mockCreatures([creature]);
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Aura of Vitality',
                    description: `Aura of Vitality could not heal Ally1 — the target's ${what} could not be resolved. The spell slot was expended; no healing applied.`,
                },
            });
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry.mock.calls[0][0]).toBe(campaignName);
            const row = logService.addEntry.mock.calls[0][1];
            expect(row).toMatchObject({ type: 'automation', automationType: 'aura_of_vitality_refused', reason, targetName: 'Ally1' });
            expect(row.description).toContain(`could not resolve Ally1's ${what}`);
            expect(row.description).toContain('spell slot expended');
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy.mock.calls[0][0]).toContain(consoleFragment);
            consoleSpy.mockRestore();
        });

        it('activation-cast disclosure differential: aura-active caster gets the free-recast copy on both the row and the popup', async () => {
            mockCreatures([{ name: 'Ally1', type: 'npc', maxHp: null, currentHp: 30 }]);
            // The caster carries the aura targetEffect → this press is a FREE
            // bonus-action recast (auraOfVitalityFreeCast); the copy must NOT
            // claim a new slot was paid.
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

        // bug-aov-free-recast-refuses-thin-bucket-target-picker-promised
        // (2026-12-07): the commit lane must honor the SAME HP-truth law the
        // picker arms with (liveTargetHp: bucket current + combatSummary row
        // MAX FALLBACK). A thin {currentHitPoints} bucket — the app-documented
        // legitimate shape — must resolve maxHp from the row, not refuse.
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
                expect(logService.addEntry.mock.calls[0][1]).toMatchObject({ type: 'hp_change', targetName: 'HexWarlock', delta: 10, currentHp: 30, maxHp: 103, isHealing: true });
                expect(logService.addEntry.mock.calls.map(c => c[1].automationType)).not.toContain('aura_of_vitality_refused');
            });

            it('clamps a big roll at the row-max headroom: roll 90 against a 20-current thin bucket heals exactly 83 (103-20), never past the row ceiling', async () => {
                mockCreatures([thinCreature]);
                mockThinBucket();
                mockHealDice(90, [5, 4]);
                await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['HexWarlock']);
                expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'HexWarlock', 83, campaignName);
                expect(logService.addEntry.mock.calls[0][1]).toMatchObject({ type: 'hp_change', delta: 83, currentHp: 103, maxHp: 103 });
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

        // bug-heal-lanes-revive-dead-creatures (2026-12-06): ordinary healing
        // does not revive the dead — the lane refuses BEFORE the roll with the
        // aura_of_vitality_refused idiom (dead_target), zero effect writes.
        it.each([
            ['a dead npc row', () => mockCreatures([{ name: 'Goblin', type: 'npc', maxHp: 7, currentHp: 0 }]), 'Goblin'],
            ['an isDead-latched PC', () => {
                mockCreatures([{ name: 'Ally1', type: 'player', maxHp: 50 }]);
                useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                    if (entity === 'Ally1' && key === 'isDead') return 1;
                    if (entity === 'Ally1' && key === 'currentHitPoints') return 0;
                    return null;
                });
            }, 'Ally1'],
        ])('refuses %s as dead_target BEFORE the roll: popup + one refusal row, zero effect writes', async (_label, setup, targetName) => {
            setup();
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, [targetName]);
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Aura of Vitality',
                    description: `Aura of Vitality cannot heal ${targetName} — the target is dead and healing does not revive the dead. The spell slot was expended; no healing applied.`,
                },
            });
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            const row = logService.addEntry.mock.calls[0][1];
            expect(row).toMatchObject({ type: 'automation', automationType: 'aura_of_vitality_refused', reason: 'dead_target', targetName });
            expect(row.description).toContain(`${targetName} is dead`);
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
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
        });

        // Heal-expression resolution table: every expected value is distinct
        // from a fabricated default where a specific branch is under test.
        it.each([
            ['custom automation healExpression', { healExpression: '2d8' }, undefined, 3, '2d8'],
            ['spell table exact match beats default', undefined, { heal_at_slot_level: { '3': '3d6' } }, 3, '3d6'],
            ['spell table beats automation healExpression', { healExpression: '2d8' }, { heal_at_slot_level: { '3': '3d6' } }, 3, '3d6'],
            ['automation slotLevel overrides spellSlotLevel', { slotLevel: 3 }, { heal_at_slot_level: { '3': '3d6', '5': '5d6' } }, 5, '3d6'],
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

        // No-fallback law (B5-13): a corrupt row with no resolvable heal
        // expression refuses LOUD before the roll — the retired `|| '2d6'`
        // tail and the retired highestBelow adjacent read (which launders a
        // below-rung) are both gone; an exact rung-less slot resolves through
        // the row's authored healExpression or refuses here. Console-only per
        // the B3-1/A5 family shape: zero writes, no popup.
        it.each([
            ['no ladder and no healExpression', { spell: { someOtherProp: true } }],
            ['ladder with no rung for the slot and no healExpression', { spell: { heal_at_slot_level: { '2': '2d6+bonus', '4': '4d6' } } }],
        ])('refuses a row with %s (never fabricated or laundered)', async (_label, extra) => {
            mockDefaultCombat();
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const action = {
                name: 'Aura of Vitality',
                automation: { type: 'aura_of_vitality' },
                spellSlotLevel: 3,
                ...extra,
            };
            const result = await applyAuraOfVitality(action, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result).toBeNull();
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            consoleSpy.mockRestore();
        });

        // No-fallback law: the retired `|| 3` tail fabricated a slot onto a
        // corrupt cast row — a slotless row now refuses LOUD before the roll,
        // console-only, zero writes.
        it('refuses a slotless row before the roll (never fabricated slot 3)', async () => {
            mockDefaultCombat();
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const action = {
                name: 'Aura of Vitality',
                automation: { type: 'aura_of_vitality' },
                spell: { heal_at_slot_level: { '3': '3d6' } },
            };
            const result = await applyAuraOfVitality(action, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result).toBeNull();
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy.mock.calls[0][0]).toContain('auraOfVitalityHandler');
            expect(consoleSpy.mock.calls[0][0]).toContain('no slot level resolves');
            consoleSpy.mockRestore();
        });

        it('full-HP target: zero intent skips the heal seam and stamps a zero-delta hp_change at max', async () => {
            mockCreatures([{ name: 'Ally1', type: 'npc', maxHp: 50, currentHp: 50 }]);
            mockHealDice(10);
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result.payload.description).toContain('Target heals 0 HP');
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(logService.addEntry).toHaveBeenCalledTimes(2);
            expect(logService.addEntry.mock.calls[0][1]).toMatchObject({ type: 'hp_change', delta: 0, currentHp: 50, maxHp: 50 });
            expect(logService.addEntry.mock.calls[1][1].type).toBe('ability_use');
        });

        // The committed-heal happy path, end to end: heal seam, both badges,
        // the SP-008-family 1-minute backstop clock (te-strip leg, rounds 10,
        // until 'combat', NO caster anchor — toHaveBeenCalledWith is EXACT, so
        // a surviving remove_active_buff leg OR a surviving caster anchor fails
        // this pin), concentration, and the honest log rows.
        it('commits a heal: applies, badges target + caster, arms the backstop clock and concentration, logs hp_change then ability_use', async () => {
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
                effects: [{ type: 'remove_target_effect', effectKey: 'aura_of_vitality', source: casterName }],
                campaignName,
                rounds: 10,
                until: 'combat',
            });
            expect(concentrationService.addConcentration).toHaveBeenCalledWith(expect.any(Object), casterName, 'Aura of Vitality', 12);
            expect(logService.addEntry).toHaveBeenCalledTimes(2);
            expect(logService.addEntry.mock.calls[0][1]).toMatchObject({
                type: 'hp_change',
                targetName: 'Ally1',
                delta: 8,
                currentHp: 48,
                maxHp: 50,
                isHealing: true,
                sourceName: casterName,
                formula: '2d6',
            });
            expect(logService.addEntry.mock.calls[1][1]).toMatchObject({
                type: 'ability_use',
                characterName: casterName,
                abilityName: 'Aura of Vitality',
            });
            expect(logService.addEntry.mock.calls[1][1].description).toBe('Cleric casts Aura of Vitality on Ally1. Target heals 8 HP (rolled 2d6: 8). Concentration, up to 1 minute.');
        });

        it('log failure never breaks the heal: the heal commits and console.error catches the rejection', async () => {
            mockDefaultCombat();
            mockHealDice(8);
            const logError = new Error('log failed');
            logService.addEntry.mockRejectedValue(logError);
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            expect(result.payload.description).toContain('Target heals 8 HP');
            expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'Ally1', 8, campaignName);
            expect(consoleSpy).toHaveBeenCalledWith('[auraOfVitality] Error:', logError);
            consoleSpy.mockRestore();
        });
    });

    describe('isAuraOfVitalityActive', () => {
        it.each([
            ['the aura is on the target', [{ target: 'Ally1', effect: 'aura_of_vitality', source: casterName, duration: 'concentration' }, { target: 'Ally2', effect: 'haste', source: casterName }], true],
            ['the aura is on another target', [{ target: 'Ally2', effect: 'aura_of_vitality', source: casterName }], false],
            ['there are no target effects', [], false],
            ['targetEffects is null', null, false],
        ])('returns %s when %s', (_label, effects, expected) => {
            useRuntimeState.getRuntimeValue.mockReturnValue(effects);
            expect(isAuraOfVitalityActive('Ally1', campaignName)).toBe(expected);
        });
    });
});
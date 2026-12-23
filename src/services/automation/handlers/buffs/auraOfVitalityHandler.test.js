// @maintained-by-ai 2026-12-10
// Deterministic contract tests for auraOfVitalityHandler: every external
// boundary (runtime store, dice, healing, expirations, log, combat data,
// concentration, targetEffects registry) is mocked at module level, and the
// shared mocks get explicit deterministic defaults in beforeEach — vitest's
// clearAllMocks clears calls but NOT implementations, so without those
// defaults tests silently inherit mock state from earlier tests.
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
// Class A #1077: the default fixture authors Aura of Vitality's disk-true slot
// (public/data/2024/spells.json index "aura-of-vitality" level 3; the live
// confirm lane forwards spellSlotLevel) — the handler's slot guard refuses a
// slotless row (no fabrication tail anymore), so the neutral fixture must be
// honest. Class A #1077-fu1: the fixture ALSO authors the disk-true heal
// expression (the 2024 row's automation.healExpression "2d6") — the retired
// `|| '2d6'` tail is gone, so a row with no resolvable expression now refuses;
// the neutral fixture must not lean on a fabrication. The slotless refusal is
// pinned separately below.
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

        it('refuses a null-maxHp creature with the post-payment refusal face: paid-honest popup + exactly one aura_of_vitality_refused row, zero effect writes', async () => {
            mockCreatures([{ name: 'Ally1', type: 'npc', maxHp: null, currentHp: 30 }]);
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const result = await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
            // The runtime store carries no aura row (beforeEach default) → this
            // press is the activation cast: the honest copy names the expended slot.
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

        it('refuses a null-currentHp creature with the refusal face: popup + exactly one aura_of_vitality_refused row (unresolved_target_current_hp)', async () => {
            mockCreatures([{ name: 'Ally1', type: 'npc', maxHp: 50, currentHp: null }]);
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
            expect(row.description).toContain("could not resolve Ally1's current Hit Points");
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
        });

        // Heal-expression resolution table: every expected value is distinct
        // from a fabricated default where a specific branch is under test.
        // Class A #1077: every row authors an honest slot source (the retired
        // `|| 3` fabrication tail is gone) — the slotless refusal is pinned
        // separately right below the table. Class A #1077-fu1: the three rows
        // that pinned the `|| '2d6'` expression fabrication ("default 2d6 when
        // nothing supplies an expression", "falls back to default when all table
        // levels are above slot level", "falls back to default when spell has no
        // heal_at_slot_level") are REMOVED — that tail is gone; a row with no
        // resolvable expression now refuses, pinned by the #1077-fu1 refusal
        // test right below the table. Class C #1221 (S197 — heal-ladder
        // sibling-face completion): the row 'spell table highestBelow when no
        // exact match' (ladder {'2','4'} at slot 3 → rolled rung '2' — a
        // below-rung launders as the cast slot's expression, a value the book
        // grants no slot) is REMOVED with the retired highestBelow read; a
        // rung-less slot now resolves through the row's AUTHORED healExpression
        // (the healthy disk row authors both sources) or refuses loudly, pinned
        // by the #1221 refusal test below.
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

        // Class A #1077-fu1 (B5-13 no-fallback law — expression family): the
        // retired `|| '2d6'` tail FABRICATED Aura of Vitality's heal expression
        // onto a corrupt cast row (no heal_at_slot_level match and no
        // automation.healExpression), hardcoding the spell's printed heal into
        // the code against the data-authority law. The 2024 disk row authors
        // BOTH heal_at_slot_level and healExpression, so this face only ever
        // fired on a corrupt row. The three table rows that pinned the '2d6'
        // fabrication are removed above; this refusal pin REPLACES them
        // (strongest form): a row with no resolvable expression refuses LOUD
        // before the roll, ZERO writes, console-only per the B3-1/A5 family
        // shape (identical to the #1077 slotless refusal below).
        it('Class A #1077-fu1: refuses a row with no resolvable heal expression (never fabricated 2d6)', async () => {
            mockDefaultCombat();
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const action = {
                name: 'Aura of Vitality',
                automation: { type: 'aura_of_vitality' },
                spell: { someOtherProp: true },
                spellSlotLevel: 3,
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

        // Class C #1221 (S197 — heal-ladder sibling-face completion): the
        // retired highestBelow adjacent read laundered a below-rung as the cast
        // slot's expression. The exact read now stands alone: a ladder with no
        // rung for the slot AND no healExpression refuses LOUD before the roll,
        // ZERO writes (the #1077-fu1 guard's own face); the healthy disk row
        // authors BOTH sources, so its rung-less slots (the live lane forwards
        // the paid slot) resolve through the authored healExpression — the
        // value-neutral face the retired read also produced.
        it('Class C #1221: a ladder with no rung for the slot and no healExpression refuses (never launders a below-rung)', async () => {
            mockDefaultCombat();
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
            const action = {
                name: 'Aura of Vitality',
                automation: { type: 'aura_of_vitality' },
                spell: { heal_at_slot_level: { '2': '2d6+bonus', '4': '4d6' } },
                spellSlotLevel: 3,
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

        // No-fallback law (charter Class A — fixpass#1077, #1072-fu2
        // handler-side slot family): the retired `|| 3` tail FABRICATED Aura
        // of Vitality's slot onto a corrupt cast row (no disk
        // automation.slotLevel byte — the 2024 row authors none — and no paid
        // slot) — the fabricated 3 selected the heal_at_slot_level expression
        // that drove the heal roll. A slotless row now refuses LOUD (null,
        // console-only per the B3-1/A5 family shape) before the roll, ZERO
        // writes. This test REPLACES the retired row "defaults to slot level
        // 3 when neither slot source is given" — the pin that documented the
        // fabrication, flipped to the refusal behavior (strongest form).
        it('Class A #1077: refuses a slotless row before the roll (never fabricated slot 3)', async () => {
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
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(concentrationService.addConcentration).not.toHaveBeenCalled();
            expect(expirations.addExpiration).not.toHaveBeenCalled();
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

        it('applies healing, registers targetEffect on target and caster, arms the SP-008-family 1-minute backstop clock (te-strip leg, rounds 10, combat, NO caster anchor) and concentration', async () => {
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
            // SP-008 family (#1196/S175+S176) — pin FLIPPED to the fixed shape
            // (strongest form): the retired dead-clock pin
            // { effects: [{ type: 'remove_active_buff', buffName: 'Aura of
            // Vitality' }], rounds: undefined, expireOnCreatureName: casterName }
            // documented the PHANTOM-buffName no-op clock — the leg is DELETED
            // (no lane stamps an 'Aura of Vitality' buff row) and the clock
            // re-armed as the landed te-strip backstop. toHaveBeenCalledWith is
            // EXACT: a surviving remove_active_buff leg OR a surviving caster
            // anchor fails this pin (the #1189/#1191 rationale).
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
        });

        it('logs hp_change then ability_use with correct data on a committed heal', async () => {
            mockDefaultCombat();
            mockHealDice(8, [5, 3]);
            await applyAuraOfVitality(defaultAction, makePlayerStats(), campaignName, null, ['Ally1']);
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
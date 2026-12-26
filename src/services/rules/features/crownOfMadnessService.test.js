// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerCrownOfMadness } from './crownOfMadnessService.js';
import { executeHandler } from '../../automation/index.js';
import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

// Base lane: trigger-level behavior of triggerCrownOfMadness — the name gate
// (case-insensitive trigger; non-Crown null refusal incl. the missing-name
// crash-safety tail), target resolution (initiative-view fallback + every
// no-target face; the explicit-metaCtx passthrough is pinned by the envelope
// test's "view not consulted" assertion), the exact action envelope on the
// happy path (Humanoid monster-data mock, saveDc 15, advantage true,
// slotLevel default 2), and result/error handling. Helper-internal branches
// (non-Humanoid rejections, humanoid defaults, DC override tiers, slotLevel
// 5/3, advantage false, monster-data warning) live in
// crownOfMadnessService.helpers.test.js — not repeated here; the turn-END
// repeat-save consumer lives in crownOfMadnessService.turnEnd.test.js.
describe('crownOfMadnessService', () => {
    const campaignName = 'TestCampaign';
    const mapName = 'testMap';
    // Class A B5-13: the slot guard refuses a level-less row, so the fixture carries
    // the disk-canon level 2 (the retired `|| 2` tail fabricated it for corrupt rows).
    const baseSpell = { name: 'Crown of Madness', level: 2 };
    const baseStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence' },
        proficiency: 4,
    };

    const NO_TARGET_POPUP = {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Crown of Madness',
            description: 'No target selected for Crown of Madness.',
        },
    };
    const NO_TARGET_LOG = '[crownOfMadnessService] No target selected for Crown of Madness by Wizard. Caster has no target in initiative view.';

    let consoleError;

    beforeEach(() => {
        vi.clearAllMocks();
        consoleError = vi.spyOn(console, 'error').mockImplementation(() => { });
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    describe('spell name gate', () => {
        // The exact canonical spelling is pinned by the envelope test below
        // (baseSpell); this mixed-case row pins the case-insensitive gate AND
        // the initiative-view fallback target resolution in one execution.
        it('triggers case-insensitively, resolving the target via the initiative view', async () => {
            executeHandler.mockResolvedValue({ type: 'popup' });
            const context = { creatures: [{ name: 'Goblin' }] };
            getCombatContext.mockResolvedValue(context);
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });

            const result = await triggerCrownOfMadness(
                { name: 'CrOwN oF mAdNeSs', level: 2 },
                {},
                baseStats,
                campaignName,
                mapName,
            );

            expect(getTargetFromAttacker).toHaveBeenCalledWith(context, 'Wizard');
            expect(executeHandler).toHaveBeenCalledWith(
                expect.objectContaining({
                    automation: expect.objectContaining({ targetName: 'Goblin' }),
                }),
                baseStats,
                campaignName,
                mapName,
            );
            expect(result).toEqual({ type: 'popup' });
        });

        // Near-miss name + missing name (the `(spell.name || '')` tail must not
        // crash on a name-less row). Substring variants ('Madness', '') fail
        // the same equality check as the near-miss — not repeated.
        it.each(['Crown of Sorrow', undefined])(
            'returns null without touching the handler for a non-Crown spell (%s)',
            async (name) => {
                const result = await triggerCrownOfMadness(
                    { name, level: 1 },
                    {},
                    baseStats,
                    campaignName,
                    mapName,
                );

                expect(result).toBeNull();
                expect(executeHandler).not.toHaveBeenCalled();
            },
        );
    });

    describe('target resolution', () => {
        // One row per DISTINCT branch of resolveCrownTarget: an absent combat
        // context (the metaCtx optional chain is crash-safe too; an empty
        // creatures list rides the same falsy branch as null — not repeated)
        // vs a populated context whose initiative-view lookup yields no target.
        // Both must land on the same popup + console.error outcome with the
        // handler never invoked.
        it.each([
            ['metaCtx and combat context are both absent', undefined, null, undefined, false],
            ['the initiative view holds no target for the caster', { targetName: null }, { creatures: [{ name: 'Wizard', type: 'player' }, { name: 'Goblin', type: 'npc' }] }, null, true],
        ])('returns the no-target popup and logs when %s', async (_label, metaCtx, context, attackerTarget, viewConsulted) => {
            getCombatContext.mockResolvedValue(context);
            getTargetFromAttacker.mockReturnValue(attackerTarget);

            const result = await triggerCrownOfMadness(
                baseSpell,
                metaCtx,
                baseStats,
                campaignName,
                mapName,
            );

            expect(result).toEqual(NO_TARGET_POPUP);
            expect(consoleError).toHaveBeenCalledWith(NO_TARGET_LOG);
            expect(executeHandler).not.toHaveBeenCalled();
            expect(getTargetFromAttacker).toHaveBeenCalledTimes(viewConsulted ? 1 : 0);
        });
    });

    describe('action envelope', () => {
        it('builds the exact Crown of Madness action for an explicit meta target (initiative view not consulted) and returns the handler result unchanged', async () => {
            const expectedResult = {
                type: 'popup',
                payload: { type: 'automation_info', name: 'Crown of Madness', description: 'Crown of Madness affects target.' },
            };
            executeHandler.mockResolvedValue(expectedResult);
            getCombatContext.mockResolvedValue({
                creatures: [
                    { name: 'Wizard', type: 'player' },
                    { name: 'Goblin', type: 'npc' },
                ],
            });
            getMonsterData.mockResolvedValue({ type: 'Humanoid' });

            const result = await triggerCrownOfMadness(
                baseSpell,
                { targetName: 'Goblin' },
                baseStats,
                campaignName,
                mapName,
            );

            // the explicit meta target passes straight through — the initiative
            // view is never consulted for it
            expect(getTargetFromAttacker).not.toHaveBeenCalled();
            expect(executeHandler).toHaveBeenCalledWith(
                {
                    name: 'Crown of Madness',
                    automation: { type: 'crown_of_madness', saveDc: 15, targetName: 'Goblin', advantage: true },
                    spell: baseSpell,
                    spellSlotLevel: 2,
                },
                baseStats,
                campaignName,
                mapName,
            );
            expect(result).toBe(expectedResult);
        });

        // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
        // (the retired `|| 2` tail fabricated the disk canon for a level-less row).
        it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
            await expect(triggerCrownOfMadness(
                { name: 'Crown of Madness' },
                { targetName: 'Goblin' },
                baseStats,
                campaignName,
                mapName,
            )).rejects.toThrow('slot level is required for crown of madness');
            expect(consoleError).toHaveBeenCalledWith('[crownOfMadnessService] triggerCrownOfMadness: slot level is missing (metaCtx.slotLevel and spell.level)');
            expect(executeHandler).not.toHaveBeenCalled();
        });
    });

    describe('handler result handling', () => {
        it('returns null when the handler resolves null (no fabricated fallback)', async () => {
            executeHandler.mockResolvedValue(null);

            const result = await triggerCrownOfMadness(
                baseSpell,
                { targetName: 'Goblin' },
                baseStats,
                campaignName,
                mapName,
            );

            expect(result).toBeNull();
        });

        it('returns an error popup and logs the identical Error when the handler throws', async () => {
            const failure = new Error('Handler failed');
            executeHandler.mockRejectedValue(failure);

            const result = await triggerCrownOfMadness(
                baseSpell,
                { targetName: 'Goblin' },
                baseStats,
                campaignName,
                mapName,
            );

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Crown of Madness',
                    description: 'Failed to execute Crown of Madness.',
                },
            });
            expect(consoleError).toHaveBeenCalledWith(
                '[crownOfMadnessService] Failed to execute Crown of Madness handler:',
                failure,
            );
        });
    });
});

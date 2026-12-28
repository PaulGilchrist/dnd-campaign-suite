// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerCrownOfMadness } from './crownOfMadnessService.js';
import { executeHandler } from '../../automation/index.js';
import { getCombatContext } from '../combat/damageUtils.js';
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

// Branches of the triggerCrownOfMadness private helpers that the base lane
// crownOfMadnessService.test.js does NOT reach through the trigger: the
// non-Humanoid rejection, the Humanoid-default paths (player-type short-circuit,
// absent/null combat context, typeless or failed monster data), the self-cast
// advantage-false, the saveDc override/fallback tiers, and the metaCtx.slotLevel
// precedence. The base lane pins the happy-path envelope (name gate, target
// resolution, saveDc 15 from spellAbilities, spellSlotLevel from spell.level,
// advantage true, slot-guard throw, result/error handling) — not repeated here;
// the turn-END repeat-save consumer lives in crownOfMadnessService.turnEnd.test.js.
describe('crownOfMadnessService helper branches', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const campaignName = 'TestCampaign';
    const mapName = 'testMap';
    // Class A B5-13: the slot guard refuses a level-less row, so the fixture carries
    // the disk-canon level 2 (index "crown-of-madness" — BOTH disk rows author
    // level 2; #1264 authored the 5e row, the 2024 row is the original).
    const baseSpell = { name: 'Crown of Madness', level: 2 };
    const baseStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence' },
        proficiency: 4,
    };

    it('returns the automation_info popup naming a non-Humanoid target and skips the handler', async () => {
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'Wizard', type: 'player' },
                { name: 'Wolf', type: 'npc' },
            ],
        });
        getMonsterData.mockResolvedValue({ type: 'Beast' });

        const result = await triggerCrownOfMadness(
            baseSpell,
            { targetName: 'Wolf' },
            baseStats,
            campaignName,
            mapName,
        );

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Crown of Madness',
                description: 'No effect. Wolf is not a Humanoid.',
            },
        });
        expect(executeHandler).not.toHaveBeenCalled();
    });

    it('treats player-type creatures as Humanoid without consulting monster data', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'Wizard', type: 'player' },
                { name: 'Cleric', type: 'player' },
            ],
        });

        const result = await triggerCrownOfMadness(
            baseSpell,
            { targetName: 'Cleric' },
            baseStats,
            campaignName,
            mapName,
        );

        expect(result).toEqual({ type: 'popup' });
        expect(getMonsterData).not.toHaveBeenCalled();
        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({
                automation: expect.objectContaining({ targetName: 'Cleric' }),
            }),
            baseStats,
            campaignName,
            mapName,
        );
    });

    // One row per DISTINCT default-to-Humanoid path: the creature-absent find
    // miss, the null-context guard, and the typeless monster-data fall-through.
    // (An empty creatures list rides the same find miss as row 1 — not repeated.)
    it.each([
        ['target absent from a populated combat context', { creatures: [{ name: 'Wizard', type: 'player' }] }, 'UnknownTarget', undefined, false],
        ['combat context is null', null, 'Unknown', undefined, false],
        ['monster data resolves without a type', { creatures: [{ name: 'Mystery', type: 'npc' }] }, 'Mystery', { challenge_rating: 5 }, true],
    ])('defaults to Humanoid when %s', async (_label, context, targetName, monsterData, expectedAdvantage) => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        getCombatContext.mockResolvedValue(context);
        if (monsterData) {
            getMonsterData.mockResolvedValue(monsterData);
        }

        const result = await triggerCrownOfMadness(
            baseSpell,
            { targetName },
            baseStats,
            campaignName,
            mapName,
        );

        expect(result).toEqual({ type: 'popup' });
        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({
                automation: expect.objectContaining({
                    type: 'crown_of_madness',
                    saveDc: 15,
                    targetName,
                    advantage: expectedAdvantage,
                }),
            }),
            baseStats,
            campaignName,
            mapName,
        );
    });

    it('defaults to Humanoid and logs a warning when monster data fails to load', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        getCombatContext.mockResolvedValue({
            creatures: [{ name: 'Mystery', type: 'npc' }],
        });
        getMonsterData.mockRejectedValue(new Error('Failed to load'));
        const consoleSpy = vi.spyOn(console, 'warn');

        const result = await triggerCrownOfMadness(
            baseSpell,
            { targetName: 'Mystery' },
            baseStats,
            campaignName,
            mapName,
        );

        expect(result).toEqual({ type: 'popup' });
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('[crownOfMadnessService] Monster type unavailable, defaulting to Humanoid:'),
            expect.any(Error),
        );
        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({
                automation: expect.objectContaining({ targetName: 'Mystery', advantage: true }),
            }),
            baseStats,
            campaignName,
            mapName,
        );
        consoleSpy.mockRestore();
    });

    it('sets advantage false when the target is the caster themself', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'Wizard', type: 'player' },
                { name: 'Goblin', type: 'npc' },
            ],
        });

        await triggerCrownOfMadness(
            baseSpell,
            { targetName: 'Wizard' },
            baseStats,
            campaignName,
            mapName,
        );

        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({
                automation: expect.objectContaining({
                    targetName: 'Wizard',
                    advantage: false,
                }),
            }),
            baseStats,
            campaignName,
            mapName,
        );
    });

    // resolveCrownSaveDc tiers. The spellAbilities.saveDc tier (no override → 15)
    // is pinned by the base lane envelope test; the "spellAbilities present but
    // without saveDc" shape rides the same optional-chaining miss as the missing
    // shape below. Pinned here: the override tier (book-true) + the corrupt-row
    // refusal (Class A, gated item 2 — the retired `|| 8 + (proficiency || 2)`
    // tails FABRICATED 11/10 on rows without a cached saveDc).
    it('metaCtx.spellSaveDc overrides spellAbilities (book-true tier)', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
        getMonsterData.mockResolvedValue({ type: 'Humanoid' });

        await triggerCrownOfMadness(
            baseSpell,
            { targetName: 'Goblin', spellSaveDc: 18 },
            baseStats,
            campaignName,
            mapName,
        );

        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({
                automation: expect.objectContaining({ saveDc: 18 }),
            }),
            baseStats,
            campaignName,
            mapName,
        );
    });

    it.each([
        ['corrupt row: spellAbilities missing, proficiency 3 — the retired `8 + proficiency` rung fabricated 11', { name: 'Wizard', proficiency: 3 }],
        ['corrupt row: minimal stats — the retired `8 + 2` rung fabricated 10', {}],
    ])('%s refuses a fabricated DC (Class A, gated item 2)', async (_label, stats) => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
        getMonsterData.mockResolvedValue({ type: 'Humanoid' });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(triggerCrownOfMadness(
                baseSpell,
                { targetName: 'Goblin' },
                stats,
                campaignName,
                mapName,
            )).rejects.toThrow('spell save DC is required for crown of madness');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    // The spell.level fallback is pinned by the base lane envelope
    // (spellSlotLevel 2); pinned here: the metaCtx.slotLevel precedence.
    it('metaCtx.slotLevel wins over spell.level', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
        getMonsterData.mockResolvedValue({ type: 'Humanoid' });

        await triggerCrownOfMadness(
            { name: 'Crown of Madness', level: 3 },
            { targetName: 'Goblin', slotLevel: 5 },
            baseStats,
            campaignName,
            mapName,
        );

        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({ spellSlotLevel: 5 }),
            baseStats,
            campaignName,
            mapName,
        );
    });
});
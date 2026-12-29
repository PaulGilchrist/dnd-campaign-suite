// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:07:52
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerConfusion } from './confusionService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// This lane owns the PRODUCER only: spell-name gate, save-DC resolution chain,
// slot-level resolution, exact action envelope, delegation to executeHandler.
// The d10 confusion behavior table is owned by confusionHandler.test.js /
// confusionHandler.saveResults.test.js; turn-start delegation is owned by
// confusionTurnStartHandler.test.js (see 'confusion_turn_start' pin).
describe('confusionService', () => {
    const campaignName = 'TestCampaign';
    const mapName = 'testMap';
    const defaultPlayerStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15 },
        proficiency: 4,
    };
    let consoleSpy;

    beforeEach(() => {
        vi.resetAllMocks();
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleSpy.mockRestore();
    });

    // Seed the delegation, cast, and capture the action handed to executeHandler.
    const castAndCapture = async (spell, metaCtx, playerStats = defaultPlayerStats) => {
        executeHandler.mockReset();
        executeHandler.mockResolvedValue({ type: 'popup' });
        await triggerConfusion(spell, metaCtx, playerStats, campaignName, mapName);
        expect(executeHandler).toHaveBeenCalledTimes(1);
        return executeHandler.mock.calls[0][0];
    };

    it('returns null without delegating for non-Confusion spell names', async () => {
        const spellNames = ['Fire Bolt', 'Command', 'Hold Person', 'Dominate Monster', '', undefined];
        for (const name of spellNames) {
            const result = await triggerConfusion(
                { name, level: 4 },
                {},
                defaultPlayerStats,
                campaignName,
                mapName,
            );
            expect(result, `spell name: ${JSON.stringify(name)}`).toBeNull();
        }
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // The name gate is case-insensitive and the envelope preserves the ORIGINAL
    // spelling; every positional argument and the handler result ride through by identity.
    it('matches case-insensitively, builds the exact action envelope, and forwards arguments and result by identity', async () => {
        const sentinel = { type: 'popup', payload: { type: 'automation_info' } };
        executeHandler.mockResolvedValue(sentinel);
        const spell = { name: 'CoNfUsIoN', level: 4, school: 'Enchantment' };
        const metaCtx = { targets: ['Goblin'] };

        const result = await triggerConfusion(spell, metaCtx, defaultPlayerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        // Full envelope — no extra or missing fields; original name casing preserved.
        expect(executeHandler.mock.calls[0][0]).toEqual({
            name: 'CoNfUsIoN',
            automation: { type: 'confusion', saveDc: 15, saveType: 'WIS' },
            spell,
            spellSlotLevel: 4,
            metaCtx,
        });
        // Argument identity (not just structural equality).
        expect(executeHandler.mock.calls[0][1]).toBe(defaultPlayerStats);
        expect(executeHandler.mock.calls[0][2]).toBe(campaignName);
        expect(executeHandler.mock.calls[0][3]).toBe(mapName);
        expect(result).toBe(sentinel);
    });

    // #1002 roster transport: metaCtx.characters rides through to executeHandler's
    // 5th arg — the confusionHandler incapacitated immunity-gate input (the
    // handleStinkingCloud lane precedent, mirrored byte-shape). No roster → the
    // 5th arg stays undefined (never fabricated).
    it('threads metaCtx.characters to executeHandler as the 5th arg (cast-time immunity gate roster)', async () => {
        const roster = Object.freeze([{ name: 'Goblin', computedStats: { immunities: ['incapacitated'] } }]);
        executeHandler.mockResolvedValue({ type: 'popup' });

        await triggerConfusion({ name: 'Confusion', level: 4 }, { characters: roster }, defaultPlayerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        // Same-reference roster transport.
        expect(executeHandler.mock.calls[0][4]).toBe(roster);

        // No-roster face: undefined 5th arg, never a fabricated empty roster.
        await triggerConfusion({ name: 'Confusion', level: 4 }, {}, defaultPlayerStats, campaignName, mapName);
        expect(executeHandler).toHaveBeenCalledTimes(2);
        expect(executeHandler.mock.calls[1][4]).toBeUndefined();
    });

    it('resolves saveDc through the priority chain (mutually-distinguishable tiers)', async () => {
        const rows = [
            {
                label: 'metaCtx.spellSaveDc outranks spellAbilities.saveDc',
                spell: { name: 'Confusion', level: 4 },
                metaCtx: { spellSaveDc: 18 },
                stats: { name: 'Wizard', spellAbilities: { saveDc: 15 }, proficiency: 2 },
                expectedDc: 18,
            },
            {
                label: 'null spellSaveDc falls back to spellAbilities.saveDc',
                spell: { name: 'Confusion', level: 4 },
                metaCtx: { spellSaveDc: null },
                stats: { name: 'Wizard', spellAbilities: { saveDc: 16 }, proficiency: 2 },
                expectedDc: 16,
            },
            {
                label: 'missing spellSaveDc falls back to spellAbilities.saveDc',
                spell: { name: 'Confusion', level: 4 },
                metaCtx: {},
                stats: { name: 'Wizard', spellAbilities: { saveDc: 17 }, proficiency: 2 },
                expectedDc: 17,
            },
        ];

        for (const { label, spell, metaCtx, stats, expectedDc } of rows) {
            const action = await castAndCapture(spell, metaCtx, stats);
            expect(
                action.automation,
                label,
            ).toEqual({ type: 'confusion', saveDc: expectedDc, saveType: 'WIS' });
        }
    });

    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `8 + proficiency` fallback DROPPED the spellcasting-ability modifier —
    // a fabricated lower DC on a corrupt row (the builder caches
    // spellAbilities.saveDc for EVERY spellcaster — absence is corrupt-only;
    // charmMonsterService.resolveCharmMonsterSaveDc sibling). The builder
    // modifier=0 convention belongs to the BUILDER lane (spellCalc.js
    // computeCastingAbilityStats — the honest no-ability path, pinned
    // spellCalc.test.js pin [7]); the CAST-TIME producer refuses.
    it('refuses loudly with the exact console bytes when no DC face resolves — proficiency presence is IRRELEVANT (the old tail fabricated DCs from proficiency alone; the old guard threw only when proficiency was absent)', async () => {
        const corruptRows = [
            { label: 'null spellAbilities + proficiency 3 (the old tail fabricated 11)', stats: { name: 'Wizard', spellAbilities: null, proficiency: 3 } },
            { label: 'missing spellAbilities + proficiency 5 (the old tail fabricated 13)', stats: { name: 'Wizard', proficiency: 5 } },
            { label: 'proficiency 0 + no spellAbilities (the old tail fabricated 8)', stats: { name: 'Wizard', proficiency: 0 } },
            { label: 'missing proficiency (the old shape threw here)', stats: { name: 'Wizard' } },
            { label: 'null proficiency', stats: { name: 'Wizard', proficiency: null } },
            { label: 'undefined proficiency', stats: { name: 'Wizard', proficiency: undefined } },
        ];

        for (const { label, stats } of corruptRows) {
            await expect(
                triggerConfusion({ name: 'Confusion', level: 4 }, {}, stats, campaignName, mapName),
                label,
            ).rejects.toThrow('spell save DC is required for confusion');
        }
        expect(executeHandler).not.toHaveBeenCalled(); // refusal lands BEFORE any dispatch
        expect(consoleSpy.mock.calls).toEqual(corruptRows.map(() => [
            '[confusionService] triggerConfusion: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):',
            'Wizard',
        ]));
    });

    it('resolves spellSlotLevel: metaCtx.slotLevel outranks spell.level, else falls back to it (missing, null, undefined, or undefined metaCtx)', async () => {
        const rows = [
            { label: 'metaCtx.slotLevel outranks spell.level', metaCtx: { slotLevel: 6 }, expected: 6 },
            { label: 'empty metaCtx falls back to spell.level', metaCtx: {}, expected: 7 },
            { label: 'undefined metaCtx falls back to spell.level', metaCtx: undefined, expected: 7 },
            { label: 'null slotLevel falls back to spell.level', metaCtx: { slotLevel: null }, expected: 7 },
            { label: 'undefined slotLevel falls back to spell.level', metaCtx: { slotLevel: undefined }, expected: 7 },
        ];

        for (const { label, metaCtx, expected } of rows) {
            const action = await castAndCapture({ name: 'Confusion', level: 7 }, metaCtx);
            expect(action.spellSlotLevel, label).toBe(expected);
        }
    });

    it('returns null and logs with prefix when executeHandler rejects', async () => {
        const error = new Error('Handler failed');
        executeHandler.mockRejectedValueOnce(error);

        const result = await triggerConfusion(
            { name: 'Confusion', level: 4 },
            {},
            defaultPlayerStats,
            campaignName,
            mapName,
        );

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledWith(
            '[confusionService] Failed to execute Confusion handler:',
            error,
        );
        expect(executeHandler).toHaveBeenCalledTimes(1);
    });
});

// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerStinkingCloud } from './stinkingCloudService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// Identity: thin forwarder for the Lv3 conjuration zone spell (Stinking Cloud).
// Composes the stinking_cloud action envelope (saveType 'CON' is a constant of
// this lane), resolves saveDc (metaCtx.spellSaveDc → playerStats.
// spellAbilities.saveDc → 8 + proficiency → 8 + 2) and spellSlotLevel
// (metaCtx.slotLevel → spell.level → 3), and forwards metaCtx.characters as
// executeHandler's 5th arg — the cast-time immunity gate roster (charm-person
// transport precedent). No clock, no dice, no store writes: zone maturation is
// round-counter owned by stinkingCloudHandler/zoneDurationClock, and recurring
// turn-start CON saves ride expireStaleEffects — NOT this lane. Drift note:
// handleStinkingCloudConfirm (useAreaEffectHandlers.js) composes a
// byte-identical envelope inline; the full-envelope pin below is the drift
// detector for this producer.
describe('stinkingCloudService', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        // Explicit re-seed: vitest clearAllMocks retains implementations;
        // reset clears them, so re-arm the default dispatch outcome here.
        executeHandler.mockResolvedValue({ type: 'popup' });
    });

    const campaignName = 'test-campaign';
    const mapName = 'testMap';
    const playerStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 9 },
        proficiency: 4,
    };

    it('dispatches the exact stinking_cloud action envelope positionally, inputs untouched', async () => {
        // Frozen inputs: any mutation attempt by the service would throw (strict mode).
        // Class A #1089: the fixture carries the disk row's authored top-level
        // duration — the service threads it onto the synthesized automation
        // (the handler's validate-first guard refuses a row without one).
        const spell = Object.freeze({ name: 'Stinking Cloud', level: 3, duration: 'Concentration, up to 1 minute' });
        const metaCtx = Object.freeze({ spellSaveDc: 18 });
        const result = Object.freeze({ type: 'popup' });
        executeHandler.mockResolvedValue(result);

        const returned = await triggerStinkingCloud(spell, metaCtx, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action, forwardedStats, forwardedCampaign, forwardedMap, forwardedCharacters] = executeHandler.mock.calls[0];
        expect(action).toEqual({
            name: 'Stinking Cloud',
            automation: { type: 'stinking_cloud', saveDc: 18, saveType: 'CON', duration: 'Concentration, up to 1 minute' },
            spell,
            spellSlotLevel: 3,
        });
        // Same-reference forwarding (aliasing contract, not deep copies).
        expect(action.spell).toBe(spell);
        expect(forwardedStats).toBe(playerStats);
        expect(forwardedCampaign).toBe(campaignName);
        expect(forwardedMap).toBe(mapName);
        // No roster in metaCtx → no fabricated 5th arg.
        expect(forwardedCharacters).toBeUndefined();
        expect(returned).toBe(result);
    });

    it('threads a duration-less row honestly: automation.duration rides undefined (the handler guard owns refusal — the service never invents)', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });

        await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, {}, playerStats, campaignName, mapName);

        const [action] = executeHandler.mock.calls[0];
        expect(action.automation.duration).toBeUndefined();
    });

    it.each([
        { label: 'prefers metaCtx.spellSaveDc over playerStats', metaCtx: { spellSaveDc: 18 }, stats: playerStats, expected: 18 },
        { label: 'falls back to playerStats.spellAbilities.saveDc', metaCtx: {}, stats: playerStats, expected: 15 },
        { label: 'null metaCtx falls back to playerStats (?. guard)', metaCtx: null, stats: playerStats, expected: 15 },
        { label: 'computes 8 + proficiency when spellAbilities missing', metaCtx: {}, stats: { name: 'Wizard', proficiency: 3 }, expected: 11 },
        { label: 'defaults to 8 + 2 on empty stats', metaCtx: {}, stats: {}, expected: 10 },
    ])('saveDc resolution: $label', async ({ metaCtx, stats, expected }) => {
        await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, metaCtx, stats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action] = executeHandler.mock.calls[0];
        // Full-set automation object: type and saveType are constants of this lane.
        expect(action.automation).toEqual({ type: 'stinking_cloud', saveDc: expected, saveType: 'CON' });
    });

    it.each([
        { label: 'prefers metaCtx.slotLevel', metaCtx: { slotLevel: 6 }, spell: { name: 'Stinking Cloud', level: 3 }, expected: 6 },
        { label: 'falls back to spell.level', metaCtx: {}, spell: { name: 'Stinking Cloud', level: 5 }, expected: 5 },
    ])('spellSlotLevel resolution: $label', async ({ metaCtx, spell, expected }) => {
        await triggerStinkingCloud(spell, metaCtx, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action] = executeHandler.mock.calls[0];
        expect(action.spellSlotLevel).toBe(expected);
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 3` tail fabricated the disk canon for a corrupt row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        await expect(triggerStinkingCloud({ name: 'Stinking Cloud' }, {}, playerStats, campaignName, mapName))
            .rejects.toThrow('slot level is required for stinking cloud');
        expect(consoleSpy).toHaveBeenCalledWith('[stinkingCloudService] triggerStinkingCloud: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    it('returns the handler result by identity (pass-through, incl. null)', async () => {
        const expectedResult = {
            type: 'popup',
            payload: { type: 'automation_info', name: 'Stinking Cloud', description: '...' },
        };
        executeHandler.mockResolvedValue(expectedResult);

        const result = await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, {}, playerStats, campaignName, mapName);
        expect(result).toBe(expectedResult);

        executeHandler.mockResolvedValue(null);
        expect(await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, {}, playerStats, campaignName, mapName)).toBeNull();
    });

    it('swallows a handler rejection: logs exact bytes, returns null', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        const err = new Error('dispatch failure');
        executeHandler.mockRejectedValue(err);

        const result = await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, {}, playerStats, campaignName, mapName);

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledWith('[stinkingCloudService] Failed to execute Stinking Cloud handler:', err);
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        consoleSpy.mockRestore();
    });

    it('threads metaCtx.characters to executeHandler as the 5th arg (cast-time immunity gate roster)', async () => {
        const roster = Object.freeze([{ name: 'FixtureLandDruid', computedStats: { immunities: ['poisoned'] } }]);

        await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, { spellSaveDc: 18, characters: roster }, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        // Same-reference roster transport; the envelope itself stays key-free.
        expect(executeHandler.mock.calls[0][4]).toBe(roster);
        const [action] = executeHandler.mock.calls[0];
        expect(action).not.toHaveProperty('characters');
    });

    it('fails fast on malformed caller input: rejects with TypeError before dispatching', async () => {
        // playerStats is unguarded by contract — triggerSpells.js always
        // supplies a real sheet; a malformed call must never reach the handler.
        await expect(
            triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, {}, undefined, campaignName, mapName),
        ).rejects.toThrow(TypeError);

        expect(executeHandler).not.toHaveBeenCalled();
    });
});
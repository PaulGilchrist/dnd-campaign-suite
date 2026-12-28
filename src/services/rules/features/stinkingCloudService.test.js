// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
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
// (metaCtx.slotLevel → spell.level; both nullish = loud refusal, zero
// dispatch), and forwards metaCtx.characters as executeHandler's 5th arg —
// the cast-time immunity gate roster (charm-person transport precedent). No
// clock, no dice, no store writes: zone maturation is round-counter owned by
// stinkingCloudHandler/zoneDurationClock, and recurring turn-start CON saves
// ride expireStaleEffects — NOT this lane. Drift note:
// handleStinkingCloudConfirm (useAreaEffectHandlers.js) composes a
// byte-identical envelope inline; the full-envelope pin below is the drift
// detector for this producer.
//
// 2026-12-25 IMPROVE-AND-TRIM pass: 9→8 tests (16→11 cases). Dropped the
// pass-through identity test — the envelope pin already asserts
// returned === result by identity, and its null leg pinned nothing (a bare
// `return result` cannot wrap). The saveDc "prefers metaCtx" row and the
// slotLevel "falls back to spell.level" row left their ladders: both paths
// are already pinned by the frozen-input envelope test. The malformed-stats
// test no longer pins the TypeError class (incidental detail of which
// property access throws first) — the contract is reject + zero dispatch.
// Spy hygiene centralized in beforeEach: the slot-guard test used to leak a
// mocked console.error into later tests (no auto-restore in vitest config).
describe('stinkingCloudService', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        vi.resetAllMocks();
        // Explicit re-seed: vitest clearAllMocks retains implementations;
        // reset clears them, so re-arm the default dispatch outcome here.
        executeHandler.mockResolvedValue({ type: 'popup' });
    });

    const campaignName = 'test-campaign';
    const mapName = 'testMap';
    // Only the fields this lane reads: spellAbilities.saveDc + proficiency.
    const playerStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15 },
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
        // Handler outcome passes through by identity.
        expect(returned).toBe(result);
    });

    it('threads a duration-less row honestly: automation.duration rides undefined (the handler guard owns refusal — the service never invents)', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });

        await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, {}, playerStats, campaignName, mapName);

        const [action] = executeHandler.mock.calls[0];
        expect(action.automation.duration).toBeUndefined();
    });

    it.each([
        { label: 'falls back to playerStats.spellAbilities.saveDc', metaCtx: {}, stats: playerStats, expected: 15 },
        { label: 'null metaCtx falls back to playerStats (?. guard)', metaCtx: null, stats: playerStats, expected: 15 },
    ])('saveDc book-true ladder: $label', async ({ metaCtx, stats, expected }) => {
        await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, metaCtx, stats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action] = executeHandler.mock.calls[0];
        // Full-set automation object: type and saveType are constants of this
        // lane. (The metaCtx.spellSaveDc preference leg is pinned by the
        // envelope test above.)
        expect(action.automation).toEqual({ type: 'stinking_cloud', saveDc: expected, saveType: 'CON' });
    });

    it.each([
        { label: 'corrupt row: no cached saveDc, proficiency 3 — the retired `8 + proficiency` rung fabricated 11', metaCtx: {}, stats: { name: 'Wizard', proficiency: 3 } },
        { label: 'corrupt row: empty stats — the retired `8 + 2` rung fabricated 10', metaCtx: {}, stats: {} },
    ])('saveDc corrupt row: refuses a fabricated DC — $label (Class A, gated item 2)', async ({ metaCtx, stats }) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, metaCtx, stats, campaignName, mapName))
                .rejects.toThrow('spell save DC is required for stinking cloud');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    it('prefers metaCtx.slotLevel over spell.level', async () => {
        // (The spell.level fallback leg is pinned by the envelope test above.)
        await triggerStinkingCloud(
            { name: 'Stinking Cloud', level: 3 },
            { slotLevel: 6 },
            playerStats,
            campaignName,
            mapName,
        );

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action] = executeHandler.mock.calls[0];
        expect(action.spellSlotLevel).toBe(6);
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

    it('swallows a handler rejection: logs exact bytes, returns null', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        const err = new Error('dispatch failure');
        executeHandler.mockRejectedValue(err);

        const result = await triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, {}, playerStats, campaignName, mapName);

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledWith('[stinkingCloudService] Failed to execute Stinking Cloud handler:', err);
        expect(consoleSpy).toHaveBeenCalledTimes(1);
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

    it('fails fast on malformed caller input: rejects before dispatching', async () => {
        // playerStats is unguarded by contract — triggerSpells.js always
        // supplies a real sheet; a malformed call must never reach the
        // handler (and must never be papered over with a fabricated DC).
        await expect(
            triggerStinkingCloud({ name: 'Stinking Cloud', level: 3 }, {}, undefined, campaignName, mapName),
        ).rejects.toThrow();

        expect(executeHandler).not.toHaveBeenCalled();
    });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerSleetStorm } from './sleetStormService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// Identity: pure forwarder for the Lv3 conjuration zone spell (public/data/
// spells.json sleet-storm — concentration up to 1 minute, DEX save, NO damage
// dice on the disk row). This service composes the cast envelope, forwards
// metaCtx.characters as executeHandler's 5th arg (cast-time immunity gate
// roster; charm-person transport precedent), and dispatches. Zone maturation,
// per-turn area saves, te stamps and the round-seam repeat live in
// automation/handlers/spells/sleetStormHandler.js + expireStaleEffects.js —
// NOT this lane. No dice, no store writes, no clock ('up to 1 minute' is
// combat-scoped; the elapsed-time ladder owns it).
describe('sleetStormService', () => {
    beforeEach(() => {
        vi.restoreAllMocks(); // console spies armed inside tests
        vi.resetAllMocks();    // vitest clearAllMocks retains implementations;
        // reset clears them, so re-arm the default dispatch outcome here.
        executeHandler.mockResolvedValue({ type: 'popup' });
    });

    const campaignName = 'TestCampaign';
    const mapName = 'testMap';
    const playerStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 9 },
        proficiency: 4,
    };

    it('dispatches the exact sleet_storm envelope positionally and returns the handler result by identity', async () => {
        const spell = Object.freeze({ name: 'Sleet Storm', level: 3 });
        const metaCtx = Object.freeze({ spellSaveDc: 18 });
        const result = Object.freeze({ type: 'popup' });
        executeHandler.mockResolvedValue(result);

        const returned = await triggerSleetStorm(spell, metaCtx, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action, forwardedStats, forwardedCampaign, forwardedMap, forwardedCharacters] = executeHandler.mock.calls[0];
        // toStrictEqual: exact key set AND values — no extra envelope keys,
        // no characters leak into the action (roster rides the 5th arg only).
        expect(action).toStrictEqual({
            name: 'Sleet Storm',
            automation: { type: 'sleet_storm', saveDc: 18, saveType: 'DEX' },
            spell,
            spellSlotLevel: 3,
        });
        // Same-reference forwarding (aliasing contract, not deep copies).
        // Frozen inputs prove zero mutation of caller data: mutating a frozen
        // object throws in strict mode (ESM), failing the call itself.
        expect(action.spell).toBe(spell);
        expect(forwardedStats).toBe(playerStats);
        expect(forwardedCampaign).toBe(campaignName);
        expect(forwardedMap).toBe(mapName);
        expect(forwardedCharacters).toBeUndefined(); // metaCtx carries no roster here
        expect(returned).toBe(result);
    });

    // Ladder: metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc — the
    // retired `|| 8 + (proficiency || 2)` rung is STRUCK (Class A, gated item
    // 2): the builder caches saveDc for EVERY spellcaster, so a row without
    // one is corrupt-only → loud refusal, never a fabricated DC. One row per
    // distinct book-true rung outcome + the falsy-mechanism edge.
    it.each([
        { label: 'prefers metaCtx.spellSaveDc over playerStats', metaCtx: { spellSaveDc: 18 }, stats: playerStats, expected: 18 },
        { label: 'null metaCtx is null-safe, falls back to playerStats', metaCtx: null, stats: playerStats, expected: 15 },
        { label: 'metaCtx.spellSaveDc:0 is falsy, falls back', metaCtx: { spellSaveDc: 0 }, stats: playerStats, expected: 15 },
    ])('saveDc resolution: $label', async ({ metaCtx, stats, expected }) => {
        await triggerSleetStorm({ name: 'Sleet Storm', level: 3 }, metaCtx, stats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action] = executeHandler.mock.calls[0];
        // Full-set automation object: type and saveType are constants of this lane.
        expect(action.automation).toStrictEqual({ type: 'sleet_storm', saveDc: expected, saveType: 'DEX' });
    });

    it.each([
        { label: 'corrupt row: falsy saveDc + proficiency 5 — the retired rung fabricated 13', metaCtx: {}, stats: { spellAbilities: { saveDc: 0 }, proficiency: 5 } },
        { label: 'corrupt row: empty stats — the retired `8 + 2` rung fabricated 10', metaCtx: {}, stats: {} },
    ])('saveDc corrupt row: refuses a fabricated DC — $label (Class A, gated item 2)', async ({ metaCtx, stats }) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(triggerSleetStorm({ name: 'Sleet Storm', level: 3 }, metaCtx, stats, campaignName, mapName))
                .rejects.toThrow('spell save DC is required for sleet storm');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    it.each([
        { label: 'prefers metaCtx.slotLevel', metaCtx: { slotLevel: 5 }, spell: { name: 'Sleet Storm', level: 3 }, expected: 5 },
        { label: 'falls back to spell.level', metaCtx: {}, spell: { name: 'Sleet Storm', level: 4 }, expected: 4 },
        { label: 'slotLevel:0 passes the nullish guard but || selects spell.level', metaCtx: { slotLevel: 0 }, spell: { name: 'Sleet Storm', level: 5 }, expected: 5 },
    ])('spellSlotLevel resolution: $label', async ({ metaCtx, spell, expected }) => {
        await triggerSleetStorm(spell, metaCtx, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action] = executeHandler.mock.calls[0];
        expect(action.spellSlotLevel).toBe(expected);
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 3` tail fabricated the disk canon for a corrupt row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        await expect(triggerSleetStorm({ name: 'Sleet Storm' }, {}, playerStats, campaignName, mapName))
            .rejects.toThrow('slot level is required for sleet storm');
        expect(consoleSpy).toHaveBeenCalledWith('[sleetStormService] triggerSleetStorm: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    it('swallows a handler rejection: logs exact bytes once, returns null', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        const err = new Error('sleet dispatch failure');
        executeHandler.mockRejectedValue(err);

        const result = await triggerSleetStorm({ name: 'Sleet Storm', level: 3 }, {}, playerStats, campaignName, mapName);

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[sleetStormService] Failed to execute Sleet Storm handler:', err);
    });

    it('threads metaCtx.characters to executeHandler as the 5th arg (cast-time immunity gate roster)', async () => {
        // Roster-row shape matches sleetStormHandler.cast-immunity.test.js's
        // immuneRosterRow (computedStats.immunities) — the handler gate this
        // roster feeds (the service lane's end of the #34(iii) threading).
        const roster = Object.freeze([{ name: 'FixtureProneWarden', computedStats: { immunities: ['prone'] } }]);

        await triggerSleetStorm({ name: 'Sleet Storm', level: 3 }, { spellSaveDc: 18, characters: roster }, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        // Same-reference roster transport; the envelope itself stays key-free.
        expect(executeHandler.mock.calls[0][4]).toBe(roster);
        const [action] = executeHandler.mock.calls[0];
        expect(action).not.toHaveProperty('characters');
    });

    // Pins the absence of a playerStats fallback: a corrupt caller must fail
    // LOUDLY (raw rejection, zero dispatch), never fabricate a default DC.
    it('refuses loudly when playerStats is absent: no fabricated DC, zero dispatch', async () => {
        await expect(
            triggerSleetStorm({ name: 'Sleet Storm', level: 3 }, {}, undefined, campaignName, mapName),
        ).rejects.toThrow();

        expect(executeHandler).not.toHaveBeenCalled();
    });
});
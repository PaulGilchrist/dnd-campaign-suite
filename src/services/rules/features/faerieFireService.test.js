// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * faerieFireService lane — the ENVELOPE-COMPOSITION FORWARDER (triggerFaerieFire
 * in faerieFireService.js). Owns the entire body: the exact action envelope sent
 * to executeHandler (name, automation {type:'faerie_fire', saveDc, saveType:'DEX'},
 * spell by reference, spellSlotLevel, metaCtx shallow-clone), the two OR-chains
 * (saveDc: metaCtx.spellSaveDc > playerStats.spellAbilities.saveDc > 8+(proficiency||2);
 * slotLevel: metaCtx.slotLevel > spell.level — Class A B5-13: both-nullish is a
 * LOUD refusal, no fabricated default), argument + return pass-through, and the
 * catch→console.error→null guard.
 * Downstream is owned by the faerieFire TRIO #1907-#1909 (faerieFireHandler*.test.js;
 * canonical seam map in #1907's header). Upstream callers — triggerSpells.js
 * handleFaerieFire (spreads { ...metaCtx, spellSaveDc }) and useSimpleSpellHandlers.js
 * faerieFire entry (triggerSpell → { targets }) — mock this service, so no other
 * file exercises its internals: this is the sole lane.
 * Disk canon (re-verified 2026-12-24): spells.json both rulesets — Faerie Fire
 * level 1, concentration true, duration "up to 1 minute"; NO save field on disk,
 * so the hardcoded automation.saveType 'DEX' is the only canonical encoding of
 * the DEX save (matches RAW) — pinned by the envelope test. Turn-based: no
 * timers, no wall-clock state in this lane.
 * Quirks pinned honestly: `||` chains leak falsy 0 on every saveDc tier (DC 0
 * never reaches automation — impossible by RAW) and proficiency 0 coerces to 2
 * (8+2=10); the slot chain carries NO fabricated default — spell.level 0 flows
 * as the real level 0 (the guard is nullish `== null`, not falsy), and both
 * sources nullish is a LOUD refusal with zero dispatch.
 * The two OR-chains are parameterized tables: normal tiers and falsy edges share
 * one execution path, so each is ONE it.each (per-row names keep failure reports
 * granular). The metaCtx-normalization test also pins the guard ASYMMETRY:
 * playerStats is dereferenced UNGUARDED outside the try, so a missing stats
 * object rejects with TypeError instead of returning null like the catch path
 * (never-executed face — every caller passes playerStats).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerFaerieFire } from './faerieFireService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

describe('faerieFireService', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    const campaignName = 'TestCampaign';
    const mapName = 'testMap';
    const playerStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15, modifier: 4 },
        proficiency: 4,
    };
    // Disk canon: public/data/spells.json — Faerie Fire level 1 (both rulesets).
    const spell = () => ({ name: 'Faerie Fire', level: 1 });

    it('builds the exact envelope and forwards all four args to executeHandler once', async () => {
        const popup = { type: 'popup' };
        executeHandler.mockResolvedValue(popup);
        const s = spell();

        const result = await triggerFaerieFire(s, {}, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(executeHandler).toHaveBeenCalledWith(
            {
                name: 'Faerie Fire',
                automation: { type: 'faerie_fire', saveDc: 15, saveType: 'DEX' },
                spell: s,
                spellSlotLevel: 1,
                metaCtx: {},
            },
            playerStats,
            campaignName,
            mapName,
        );
        // spell is passed by reference, never cloned; result is identity-passthrough.
        expect(executeHandler.mock.calls[0][0].spell).toBe(s);
        expect(result).toBe(popup);
    });

    it('shallow-clones metaCtx, spreads null/undefined to {}, and rejects on missing playerStats', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        const metaCtx = { targets: ['Goblin'], heightenTarget: 'Goblin' };

        await triggerFaerieFire(spell(), metaCtx, playerStats, campaignName, mapName);
        await triggerFaerieFire(spell(), null, playerStats, campaignName, mapName);
        await triggerFaerieFire(spell(), undefined, playerStats, campaignName, mapName);

        const [cloned, nullCtx, undefCtx] =
            executeHandler.mock.calls.map(([action]) => action.metaCtx);
        expect(cloned).toEqual(metaCtx);
        expect(cloned).not.toBe(metaCtx);
        expect(nullCtx).toEqual({});
        expect(undefCtx).toEqual({});
        // Asymmetric guard (never-executed face): metaCtx is guarded via `|| {}` but
        // playerStats is dereferenced UNGUARDED at the top of the function, outside
        // the try — a missing stats object rejects with TypeError instead of
        // returning null like the catch path.
        await expect(triggerFaerieFire(spell(), {})).rejects.toThrow(TypeError);
    });

    it.each([
        { ctx: { spellSaveDc: 18 }, stats: playerStats, expected: 18, note: 'metaCtx.spellSaveDc wins over 15' },
        { ctx: {}, stats: playerStats, expected: 15, note: 'falls back to spellAbilities.saveDc' },
        { ctx: { spellSaveDc: 0 }, stats: playerStats, expected: 15, note: 'falsy 0 leaks: metaCtx tier skipped' },
    ])('resolves saveDc — $note', async ({ ctx, stats, expected }) => {
        executeHandler.mockResolvedValue({ type: 'popup' });

        await triggerFaerieFire(spell(), ctx, stats, campaignName, mapName);

        const calls = executeHandler.mock.calls;
        expect(calls[calls.length - 1][0].automation.saveDc).toBe(expected);
    });

    it.each([
        { ctx: {}, stats: { name: 'Wizard', proficiency: 3 }, note: 'corrupt row: no cached saveDc, proficiency 3 — the retired `8 + proficiency` rung fabricated 11' },
        { ctx: {}, stats: {}, note: 'corrupt row: empty stats — the retired `8 + 2` rung fabricated 10' },
        { ctx: {}, stats: { spellAbilities: { saveDc: 0 }, proficiency: 3 }, note: 'corrupt row: cached saveDc 0 — the retired rung fabricated 11' },
        { ctx: {}, stats: { proficiency: 0 }, note: 'corrupt row: proficiency 0 — the retired `|| 2` rung fabricated 10' },
    ])('resolves saveDc — $note refuses a fabricated DC (Class A, gated item 2)', async ({ ctx, stats }) => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(triggerFaerieFire(spell(), ctx, stats, campaignName, mapName))
                .rejects.toThrow('spell save DC is required for faerie fire');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    it.each([
        { ctx: { slotLevel: 5 }, s: spell(), expected: 5, note: 'metaCtx.slotLevel wins over spell.level 1' },
        { ctx: {}, s: { name: 'Faerie Fire', level: 3 }, expected: 3, note: 'upcast spell.level passes through' },
        { ctx: { slotLevel: 0 }, s: { name: 'Faerie Fire', level: 3 }, expected: 3, note: 'falsy 0 leaks to spell.level (no level-0 slots)' },
        { ctx: {}, s: { name: 'Faerie Fire', level: 0 }, expected: 0, note: 'level 0 flows as the real 0 — guard is nullish, not falsy; no fabricated default' },
    ])('resolves spellSlotLevel — $note', async ({ ctx, s, expected }) => {
        executeHandler.mockResolvedValue({ type: 'popup' });

        await triggerFaerieFire(s, ctx, playerStats, campaignName, mapName);

        const calls = executeHandler.mock.calls;
        expect(calls[calls.length - 1][0].spellSlotLevel).toBe(expected);
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 1` tail fabricated a slot level for a corrupt row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(triggerFaerieFire({ name: 'Faerie Fire' }, {}, playerStats, campaignName, mapName))
            .rejects.toThrow('slot level is required for faerie fire');
        expect(consoleSpy).toHaveBeenCalledWith('[faerieFireService] triggerFaerieFire: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
        consoleSpy.mockRestore();
    });

    it('returns null and logs exact-prefixed error with the identical Error when executeHandler throws', async () => {
        const err = new Error('Handler failed');
        executeHandler.mockRejectedValue(err);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await triggerFaerieFire(spell(), {}, playerStats, campaignName, mapName);

        expect(result).toBeNull(); // null-return on throw is load-bearing: triggerSpells.js handleFaerieFire skips the popup on falsy result
        expect(consoleSpy).toHaveBeenCalledWith(
            '[faerieFireService] Failed to execute Faerie Fire handler:',
            err,
        );
        consoleSpy.mockRestore();
    });
});
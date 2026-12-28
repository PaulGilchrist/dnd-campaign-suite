// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// suggestionService lane — lv2 Enchantment mind-affecting forwarder (single-target Suggestion).
// triggerSuggestion is the cast seam invoked LIVE by triggerSpells.js handleSuggestion, which
// spreads { ...metaCtx, spellSaveDc } — so the metaCtx.spellSaveDc tier is the LIVE path and the
// card-saveDc / 8+(prof||2) tiers are defensive-only. The result is swallowed at that seam, but
// the by-reference return contract is pinned here for direct callers. triggerSuggestion is the
// module's ONLY export.
//
// TWIN DISCRIMINATION: massSuggestionService.js is a SEPARATE service for lv6 'Mass Suggestion'
// (automation.type 'mass_suggestion'); the gate here is strict lowercase EXACT equality
// (`=== 'suggestion'`), so neither captures the other's bytes. DC COERCION: this copy uses the
// `||`-COERCION form — 0/NaN/falsy coerce DOWN at every tier and a missing proficiency silently
// floors at 8+2=10 (no throw, no log; zero-guard honest pin). The twin uses an `== null`-throw
// form that honors 0 and passes NaN through — the tier values below are mutually
// distinguishable from the twin's behavior.
//
// NO-CLOCK: the service stamps NO duration/round/expiry keys (scan in T2); expiry,
// concentration tracking, saves and the campaign log are owned downstream by
// automation/handlers/spells/suggestionHandler.js. Disk canon (both rulesets, read
// programmatically in T2): exactly one 'Suggestion' row each — lv2 Enchantment, WIS save,
// concentration true in BOTH, automation.type 'suggestion' held by exactly that one row.
// The ONLY collaborator is executeHandler (mocked); zero store writes, zero dice.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';
import { triggerSuggestion } from './suggestionService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

const campaignName = 'TestCampaign';
const mapName = 'testMap';
const SPELL = { name: 'Suggestion', level: 2 };
const card = { name: 'Wizard', spellAbilities: { saveDc: 15 }, proficiency: 4 };

const diskRows = (arr) => arr.filter(s => (s.name || '').toLowerCase() === 'suggestion');
const automationRows = (arr) => arr.filter(s => (s.automation || {}).type === 'suggestion');

describe('triggerSuggestion', () => {
    let consoleSpy;

    beforeEach(() => {
        vi.resetAllMocks(); // reset drops factory impls — re-seed explicitly
        executeHandler.mockResolvedValue({ type: 'popup' });
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleSpy.mockRestore();
    });

    // Roster transport (B2-4): the cast flow feeds metaCtx.characters (the App roster) down;
    // this pin owns the service face — same-reference forward as executeHandler's 5th arg
    // (the handler charm-immunity gate input), and undefined (never a fabricated empty
    // roster) when the cast flow supplies none.
    it('forwards metaCtx.characters to executeHandler as the 5th arg; undefined when no roster', async () => {
        const roster = [{ name: 'Bard' }, { name: 'Goblin', computedStats: { immunities: ['charmed'] } }];

        await triggerSuggestion(SPELL, { characters: roster }, card, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        // Same-reference roster transport.
        expect(executeHandler.mock.calls[0][4]).toBe(roster);

        // No-roster face: undefined 5th arg, never a fabricated empty roster.
        await triggerSuggestion(SPELL, {}, card, campaignName, mapName);
        expect(executeHandler).toHaveBeenCalledTimes(2);
        expect(executeHandler.mock.calls[1][4]).toBeUndefined();
    });

    // T1 name gate: strict lowercase EXACT equality. Refuses the lv6 mass twin and real-disk
    // near-misses (each name verified present on the 5e disk — never invented), a missing name
    // via the `|| ''` fallback, and byte-drift probes (plural/padded/truncated — gate is exact
    // equality, not includes/trim): silent null, zero dispatch, zero log.
    it('refuses the mass twin, real disk near-misses, a missing name and byte-drift names with zero dispatch', async () => {
        const diskNames = spells5e.map(s => s.name);
        const nearMiss = ['Mass Suggestion', 'Command', 'Hold Monster', 'Fire Bolt'];
        for (const name of nearMiss) {
            expect(diskNames).toContain(name); // REAL-name gate — names come from disk
            expect(await triggerSuggestion({ name, level: 2 }, {}, card, campaignName, mapName)).toBeNull();
        }
        expect(await triggerSuggestion({ level: 2 }, {}, card, campaignName, mapName)).toBeNull();
        for (const name of ['Suggestions', ' suggestion', 'Suggest']) {
            expect(await triggerSuggestion({ name, level: 2 }, {}, card, campaignName, mapName)).toBeNull();
        }
        expect(executeHandler).toHaveBeenCalledTimes(0);
        expect(consoleSpy).toHaveBeenCalledTimes(0); // refusals are silent-null, not the catch path
    });

    // T2 golden envelope from the REAL disk row: exact key-set, exact automation (saveDc 15 from
    // the card tier), by-reference spell forward, positional 4-arity, case-insensitive gate with
    // case-PRESERVING passthrough bytes. Plus disk canon parity BOTH rulesets: exactly ONE
    // 'Suggestion' row and exactly ONE automation.type 'suggestion' holder each, lv2
    // Enchantment, WIS, concentration TRUE in both, automation.duration identical between
    // rulesets. Input purity: metaCtx unmutated. NO-CLOCK scan: service-stamped keys carry no
    // duration/round/expiry bytes.
    it('stamps the exact envelope from disk, forwards by-reference and positionally; disk parity both rulesets', async () => {
        const diskRow = diskRows(spells5e)[0];

        const metaCtx = { slotLevel: 3 };
        await triggerSuggestion(diskRow, metaCtx, card, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action, statsArg, campaignArg, mapArg] = executeHandler.mock.calls[0];
        expect(Object.keys(action)).toEqual(['name', 'automation', 'spell', 'spellSlotLevel']);
        expect(action.name).toBe('Suggestion');
        expect(action.automation).toEqual({ type: 'suggestion', saveDc: 15, saveType: 'WIS' });
        expect(action.spell).toBe(diskRow); // by-reference spell forward pin
        expect(action.spellSlotLevel).toBe(3);
        expect(statsArg).toBe(card);
        expect(campaignArg).toBe(campaignName);
        expect(mapArg).toBe(mapName);
        expect(metaCtx).toEqual({ slotLevel: 3 }); // input-purity: unmutated

        // case-insensitive gate, case-preserving passthrough ('Suggestion' canonical is the
        // main body above — these probe the case-folding)
        for (const name of ['SUGGESTION', 'SuGgEsTiOn']) {
            executeHandler.mockClear();
            const spell = { name, level: 2 };
            await triggerSuggestion(spell, {}, card, campaignName, mapName);
            expect(executeHandler).toHaveBeenCalledTimes(1);
            const fwd = executeHandler.mock.calls[0][0];
            expect(fwd.name).toBe(name);
            expect(fwd.automation).toEqual({ type: 'suggestion', saveDc: 15, saveType: 'WIS' });
            expect(fwd.spell).toBe(spell);
        }

        // disk canon parity, both rulesets, read programmatically
        for (const arr of [spells5e, spells2024]) {
            const rows = diskRows(arr);
            expect(rows.length).toBe(1);
            expect(rows[0].level).toBe(2);
            expect(rows[0].school).toBe('Enchantment');
            expect(rows[0].concentration).toBe(true); // TRUE in BOTH rulesets
            expect(rows[0].dc.dc_type).toBe('WIS');
            expect(rows[0].automation.type).toBe('suggestion');
            expect(rows[0].automation.saveType).toBe('WIS');
            expect(rows[0].automation.duration).toBe('Concentration, up to 8 hours'); // byte-identical across rulesets
            expect(automationRows(arr).length).toBe(1); // type held by exactly one row, not shared
        }
        // no-clock purity: SERVICE-stamped keys carry no duration/round/expiry bytes
        expect(JSON.stringify({ name: action.name, automation: action.automation, spellSlotLevel: action.spellSlotLevel }))
            .not.toMatch(/duration|minute|round|expir/i);
        expect(consoleSpy).toHaveBeenCalledTimes(0);
    });

    // T3 DC chain — '||'-COERCION form (discriminated from the twin's == null-THROW form,
    // massSuggestionService.js which honors 0 and passes NaN). Mutually-distinguishable
    // tiers: metaCtx(18) > card(15) — the retired `|| 8 + (proficiency || 2)`
    // rung is STRUCK (Class A, gated item 2): the builder caches saveDc for
    // EVERY spellcaster, so a row without one is corrupt-only → loud refusal,
    // never a fabricated DC. 0 and NaN are coerced DOWN at the live rungs; the
    // metaCtx tier is the LIVE path (caller passes a resolved number, see
    // header); the card tier is defensive-only.
    it('coerces saveDc through the book-true ||-tiers: 0/NaN drop down, absent drops to the card tier', async () => {
        const tiers = [
            [{ spellSaveDc: 18 }, card, 18], // LIVE tier (triggerSpells spreads the resolved number)
            [{ spellSaveDc: 0 }, card, 15], // 0 COERCED (twin HONORS 0 — this is the discriminator)
            [{ spellSaveDc: NaN }, card, 15], // NaN coerced (twin passes NaN through)
            [{}, card, 15], // spellSaveDc absent drops a tier
        ];
        for (const [metaCtx, stats, expectedDc] of tiers) {
            executeHandler.mockClear();
            await triggerSuggestion(SPELL, metaCtx, stats, campaignName, mapName);
            expect(executeHandler).toHaveBeenCalledTimes(1);
            expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'suggestion', saveDc: expectedDc, saveType: 'WIS' });
        }
        expect(consoleSpy).toHaveBeenCalledTimes(0); // book-true tiers fire no log
    });

    it('refuses a fabricated DC on a corrupt row — the retired `|| 8 + (proficiency || 2)` rung is struck (Class A, gated item 2)', async () => {
        const tiers = [
            [{}, { spellAbilities: { saveDc: 0 }, proficiency: 4 }], // card 0 — the retired rung fabricated 12
            [{}, { proficiency: 4 }], // absent spellAbilities — the retired rung fabricated 12
            [{}, { proficiency: 0 }], // prof||2 — the retired rung fabricated 10
            [{}, {}], // missing proficiency — the retired rung fabricated 10
        ];
        for (const [metaCtx, stats] of tiers) {
            executeHandler.mockClear();
            await expect(triggerSuggestion(SPELL, metaCtx, stats, campaignName, mapName))
                .rejects.toThrow('spell save DC is required for suggestion');
            expect(executeHandler).not.toHaveBeenCalled();
        }
        expect(consoleSpy).toHaveBeenCalled();
    });

    // T4 slot level: metaCtx slotLevel 0 is swallowed into a REAL spell.level (`||`
    // coercion); spell.level 0 flows as the real level 0; a non-2 level proves no fabricated
    // default (the retired `|| 2` stays gone); metaCtx undefined tolerated via `?.`. Both
    // sources nullish -> LOUD refusal (exact log + throw), zero dispatch.
    it('composes spellSlotLevel metaCtx > spell.level with no fabricated default; refuses loudly when absent everywhere', async () => {
        const rows = [
            [{ slotLevel: 5 }, SPELL, 5], // metaCtx priority
            [{ slotLevel: 0 }, SPELL, 2], // :0 swallowed into spell.level
            [{}, { name: 'Suggestion', level: 0 }, 0], // spell.level 0 flows as the real level
            [{}, { name: 'Suggestion', level: 2 }, 2], // spell.level fallback
            [{}, { name: 'Suggestion', level: 7 }, 7], // not a hardcoded default
            [undefined, SPELL, 2], // metaCtx undefined
        ];
        for (const [metaCtx, spell, expected] of rows) {
            executeHandler.mockClear();
            await triggerSuggestion(spell, metaCtx, card, campaignName, mapName);
            expect(executeHandler).toHaveBeenCalledTimes(1);
            expect(executeHandler.mock.calls[0][0].spellSlotLevel).toBe(expected);
        }
        expect(consoleSpy).toHaveBeenCalledTimes(0);

        // refusal face: no slotLevel anywhere
        executeHandler.mockClear();
        consoleSpy.mockClear();
        await expect(triggerSuggestion({ name: 'Suggestion' }, {}, card, campaignName, mapName))
            .rejects.toThrow('slot level is required for suggestion');
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[suggestionService] triggerSuggestion: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // T5 forwarder purity: executeHandler result returned BY REFERENCE (object and null);
    // resolve(null) is NOT the catch path.
    it('returns the executeHandler result by reference', async () => {
        const sentinel = { type: 'popup', payload: { type: 'automation_info', name: 'Suggestion' } };
        executeHandler.mockResolvedValue(sentinel);
        expect(await triggerSuggestion(SPELL, {}, card, campaignName, mapName)).toBe(sentinel);

        executeHandler.mockResolvedValue(null);
        expect(await triggerSuggestion(SPELL, {}, card, campaignName, mapName)).toBeNull();
        expect(consoleSpy).toHaveBeenCalledTimes(0);
    });

    // T6 catch lane (the ONLY try): rejection swallowed to null, logged EXACTLY once with the
    // full interpolated prefix (name bytes preserved, colon terminator) and the IDENTICAL Error
    // instance.
    it('returns null and logs the exact prefix with the identical error when executeHandler rejects', async () => {
        const err = new Error('Handler failed');
        executeHandler.mockRejectedValue(err);

        const result = await triggerSuggestion(SPELL, {}, card, campaignName, mapName);

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy.mock.calls[0]).toEqual(['[suggestionService] Failed to execute Suggestion handler:', err]);
        expect(consoleSpy.mock.calls[0][1]).toBe(err);

        // name interpolation preserves RAW bytes (gate lowercases, log does not)
        consoleSpy.mockClear();
        executeHandler.mockRejectedValue(err);
        await triggerSuggestion({ name: 'SUGGESTION', level: 2 }, {}, card, campaignName, mapName);
        expect(consoleSpy.mock.calls[0][0]).toBe('[suggestionService] Failed to execute SUGGESTION handler:');
    });

    // T7 unguarded-deref-outside-try: spell.name and the playerStats derefs sit OUTSIDE the try
    // (which wraps ONLY executeHandler) — null spell/playerStats reject with a native TypeError,
    // console untouched (proves NOT the gate, NOT the catch-swallow), zero dispatch.
    it('rejects with native TypeError (console untouched) when spell or playerStats is null', async () => {
        await expect(triggerSuggestion(null, {}, card, campaignName, mapName)).rejects.toBeInstanceOf(TypeError);
        await expect(triggerSuggestion(SPELL, {}, null, campaignName, mapName)).rejects.toBeInstanceOf(TypeError);
        expect(consoleSpy).toHaveBeenCalledTimes(0);
        expect(executeHandler).toHaveBeenCalledTimes(0);
    });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:59:53
/**
 * removeCurseService lane — FORWARDER CONTRACT (thin wrapper, 33 lines).
 *
 * This lane produces ZERO numbers, ZERO store writes, ZERO log entries. The
 * real curse-removal work (cursed-buff filter, 'Cursed' condition strip,
 * attunement clear, log bytes) is owned VERBATIM by
 * automation/handlers/spells/removeCurseHandler.test.js; the host's
 * popup-payload propagation is owned by
 * spells/spellCastService/execution/triggerSpells.removeCurse.test.js. This
 * file pins only the two forwarders' own contracts:
 *
 *  - triggerRemoveCurse: name gate `(spell.name || '').toLowerCase() ===
 *    'remove curse'` (casefold-exact; trailing space NOT trimmed), the exact
 *    3-key envelope { name: 'Remove Curse' (canonical literal regardless of
 *    input case), automation: { type: 'remove_curse', range: <VALIDATED> },
 *    spell }, verbatim (action, playerStats, campaignName, mapName)
 *    forwarding, result-identity passthrough, and rejection → console.error +
 *    null. Class A #1110 (S35): the range face is VALIDATE-FIRST — the retired
 *    `spell.range || 'Touch'` fold is DELETED; a corrupt/missing range refuses
 *    loudly (console.error + logFeatureRefusal row + refusal popup in the
 *    handler's envelope shape) with executeHandler NEVER called and zero
 *    writes (owner lineage #1092 S16: the row is the sole author).
 *  - confirmRemoveCurse: unconditional 5-arg passthrough to
 *    applyRemoveCurseEffect (NO name gate), result-identity passthrough
 *    (the showPopupIfPayload consumer breaks on a wrap), rejection →
 *    console.error + null.
 *
 * `metaCtx` is received but NEVER referenced (dormant param — envelope
 * attaches no metaCtx key; the exact 3-key toEqual proves the drop). Harmless:
 * neither handler entry reads it.
 *
 * Disk parity (pinned below): BOTH rulesets' 'Remove Curse' rows carry
 * range 'Touch' and automation.type 'remove_curse', and the description ends
 * CURSES + attunement only — NO 'blessing' clause exists, so curse-only
 * stripping (handler lane) is the correct behavior; no blessing-selection
 * quirk class applies to this lane.
 *
 * Mock boundary: vi.mock of the automation barrel is correct (the barrel
 * re-exports 200+ handlers; this lane's contract IS the exact call tuple into
 * its two dependencies). The logService mock joins it with Class A #1110 —
 * the refuse face writes ONE logFeatureRefusal row (refuse-must-log law), so
 * the refusal pins assert the row shape. No store fakes needed — the lane
 * touches no store. Zero-dice: this service never rolls. No timers: zero
 * Date/timer bytes in source (disk duration Instantaneous both rulesets).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerRemoveCurse, confirmRemoveCurse } from './removeCurseService.js';
import { executeHandler, applyRemoveCurseEffect } from '../../automation/index.js';
import { addEntry } from '../../ui/logService.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
    applyRemoveCurseEffect: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'TestCampaign';
const mapName = 'testMap';
const playerStats = { name: 'Ranger', proficiency: 4 };

// Exact envelope the handler consumes — 3 keys, nothing more:
const envelope = (spell, range = 'Touch') => ({
    name: 'Remove Curse',
    automation: { type: 'remove_curse', range },
    spell,
});

describe('removeCurseService', () => {
    let errorSpy;
    beforeEach(() => {
        vi.resetAllMocks();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('disk parity (both rulesets) — why the literals', () => {
        it.each([
            ['5e', spells5e],
            ['2024', spells2024],
        ])('%s spells.json: Remove Curse row matches the hardcoded gate/envelope literals', (_label, list) => {
            const rc = list.find(s => s.name === 'Remove Curse');
            expect(rc, 'Remove Curse row must exist on disk').toBeDefined();
            expect(rc.range).toBe('Touch'); // the row AUTHORS 'Touch' — the service validates-first (Class A #1110: no hardcoded default)
            expect(rc.automation.type).toBe('remove_curse'); // envelope type literal
            // Rules verdict, verbatim: disk text ends CURSES + attunement only —
            // NO 'blessing' clause, so curse-only stripping is the correct behavior.
            const text = rc.description.join(' ');
            expect(/all curses affecting one creature or object end/i.test(text)).toBe(true);
            expect(/attunement/i.test(text)).toBe(true);
            expect(/blessing/i.test(text)).toBe(false);
        });
    });

    // One case per DISTINCT gate-loosening mode — the gate is a single
    // casefolded exact comparison, so only these four inputs discriminate:
    // a different spell, an includes/startsWith loosening, a trim()
    // loosening, and the `|| ''` null-safety leg. Bless / Lesser
    // Restoration / null / '' all hit the identical compare and are dropped.
    describe('triggerRemoveCurse — name gate (lowercase-exact)', () => {
        it.each([
            ['confusable twin Bestow Curse', 'Bestow Curse'],
            ['plural — catches includes/startsWith loosening', 'remove curses'],
            ['trailing space — catches a trim() loosening', 'Remove Curse '],
            ['missing name (undefined) — the (name || "") leg', undefined],
        ])('name %s → null, zero writes', async (_label, name) => {
            const result = await triggerRemoveCurse({ name, level: 3 }, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled(); // silent gate: no log row (refuse-must-log law applies to refusals, not to non-matches)
        });
    });

    describe('triggerRemoveCurse — envelope + passthrough', () => {
        it('happy: lowercase input folds gate; exact 3-key envelope with canonical name (metaCtx dropped); arg + result identities; input pure', async () => {
            const sentinel = { type: 'popup', payload: { type: 'automation_info', targets: [{ name: 'Goblin', hasCurse: true }] } };
            executeHandler.mockResolvedValue(sentinel);
            // Class A #1110 fixture migration: the disk row authors range 'Touch'
            // — the service validates-first (the retired `|| 'Touch'` fold is
            // DELETED), so the healthy fixture carries the disk shape.
            const spell = { name: 'remove curse', level: 3, range: 'Touch' }; // lowercase folds into canonical-name literal
            const spellPurity = JSON.parse(JSON.stringify(spell));

            const result = await triggerRemoveCurse(spell, { targetName: 'Goblin', spellSaveDc: 15, slotLevel: 3 }, playerStats, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, stats, campaign, map] = executeHandler.mock.calls[0];
            expect(action).toEqual(envelope(spell)); // exactly 3 keys — no metaCtx re-attached
            expect(action.name).toBe('Remove Curse'); // canonical literal despite lowercase input
            expect(action.spell).toBe(spell);
            expect(stats).toBe(playerStats);
            expect(campaign).toBe(campaignName);
            expect(map).toBe(mapName);
            expect(result).toBe(sentinel); // result identity is production-consumed (showPopupIfPayload)
            expect(spell).toEqual(spellPurity); // envelope wraps, never mutates the input
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('non-falsy range passes through verbatim (no casefold)', async () => {
            executeHandler.mockResolvedValue({ type: 'popup' });

            await triggerRemoveCurse({ name: 'Remove Curse', level: 3, range: 'Self' }, {}, playerStats, campaignName, mapName);

            expect(executeHandler.mock.calls[0][0]).toEqual(envelope(expect.anything(), 'Self'));
        });

        // Class A #1110 (S35 — the #1092 range-guard fleet twin): the retired
        // `|| 'Touch'` fold is DELETED — a falsy/missing range REFUSES loudly
        // (console.error + refusal popup in the handler's envelope shape, NO
        // row — Class C W13-A alignment, owner ruling 2026-12-29;
        // refusalLog.js:7-8 keeps developer data-hole guards console-only);
        // executeHandler is NEVER called and zero writes land (the row
        // is the sole author — owner lineage #1092 S16: a book-true default is
        // still a fabrication).
        it.each([
            ['falsy range ""', { name: 'Remove Curse', level: 3, range: '' }],
            ['missing range', { name: 'Remove Curse', level: 3 }],
        ])('a %s refuses with zero writes', async (_label, spell) => {
            const result = await triggerRemoveCurse(spell, {}, playerStats, campaignName, mapName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Remove Curse',
                    description: "Remove Curse refused: the spell row's range could not be resolved. Nothing spent.",
                },
            });
            expect(executeHandler).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(
                '[removeCurseService] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
                spell,
            );
            // W13-A: console-only — NO remove_curse_refused row (the
            // 'range_missing' machine token retired with the row).
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('executeHandler rejection: identical Error + exact prefix logged, null returned', async () => {
            const err = new Error('Handler failed');
            executeHandler.mockRejectedValue(err);

            // Class A #1110 fixture migration: the disk row authors range 'Touch'
            // (the service validates-first before the envelope).
            const result = await triggerRemoveCurse({ name: 'Remove Curse', level: 3, range: 'Touch' }, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(errorSpy).toHaveBeenCalledWith('[removeCurse] Failed to execute Remove Curse handler:', err);
        });
    });

    describe('confirmRemoveCurse — passthrough to applyRemoveCurseEffect (live UX lane)', () => {
        it('exact 5-arg identities (no name gate — lowercase action forwards), result identity survives for showPopupIfPayload', async () => {
            // caller-built shape, useSimpleSpellHandlers.js:313 (applySpell passes
            // mapName=null and name=pending.spellName). Lowercase name proves
            // confirm has NO name gate — unconditional passthrough.
            const action = { name: 'remove curse', spell: { name: 'remove curse', level: 3 }, automation: { type: 'remove_curse', range: 'Touch' } };
            const result = { targetName: 'Goblin' };
            const sentinel = { type: 'popup', payload: { type: 'automation_info', name: 'remove curse', description: 'Goblin: Curse (removed 1 cursed effect(s))' } };
            applyRemoveCurseEffect.mockResolvedValue(sentinel);

            const applied = await confirmRemoveCurse(action, playerStats, campaignName, mapName, result);

            expect(applyRemoveCurseEffect).toHaveBeenCalledTimes(1);
            const [a, stats, campaign, map, res] = applyRemoveCurseEffect.mock.calls[0];
            expect(a).toBe(action);
            expect(stats).toBe(playerStats);
            expect(campaign).toBe(campaignName);
            expect(map).toBe(mapName);
            expect(res).toBe(result);
            expect(applied).toBe(sentinel); // identity survives — popup.payload consumer would break on a wrap
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('applyRemoveCurseEffect rejection: identical Error + exact prefix logged, null returned', async () => {
            const err = new Error('Store write failed');
            applyRemoveCurseEffect.mockRejectedValue(err);

            const result = await confirmRemoveCurse(envelope({ name: 'Remove Curse', level: 3 }), playerStats, campaignName, mapName, { targetName: 'Goblin' });

            expect(result).toBeNull();
            expect(errorSpy).toHaveBeenCalledWith('[removeCurse] Failed to apply Remove Curse effect:', err);
        });
    });
});
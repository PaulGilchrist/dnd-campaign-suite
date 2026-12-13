// @maintained-by-ai 2026-12-12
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
 *    input case), automation: { type: 'remove_curse', range: spell.range ||
 *    'Touch' }, spell }, verbatim (action, playerStats, campaignName,
 *    mapName) forwarding, result-identity passthrough, and rejection →
 *    console.error + null.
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
 * its two dependencies). No store/log fakes needed — the lane touches neither.
 * Zero-dice: this service never rolls. No timers: zero Date/timer bytes in
 * source (disk duration Instantaneous both rulesets).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerRemoveCurse, confirmRemoveCurse } from './removeCurseService.js';
import { executeHandler, applyRemoveCurseEffect } from '../../automation/index.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
    applyRemoveCurseEffect: vi.fn(),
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
            expect(rc.range).toBe('Touch'); // hardcoded 'Touch' default = disk parity
            expect(rc.automation.type).toBe('remove_curse'); // envelope type literal
            // Rules verdict, verbatim: disk text ends CURSES + attunement only —
            // NO 'blessing' clause, so curse-only stripping is the correct behavior.
            const text = rc.description.join(' ');
            expect(/all curses affecting one creature or object end/i.test(text)).toBe(true);
            expect(/attunement/i.test(text)).toBe(true);
            expect(/blessing/i.test(text)).toBe(false);
        });
    });

    describe('triggerRemoveCurse — name gate (lowercase-exact)', () => {
        it.each([
            ['confusable twin Bestow Curse', 'Bestow Curse'],
            ['blessing-family Bless', 'Bless'],
            ['near-miss Lesser Restoration', 'Lesser Restoration'],
            ['plural of the gate name', 'remove curses'],
            ['trailing space not trimmed (exact-match quirk)', 'Remove Curse '],
            ['missing name (undefined)', undefined],
            ['null name', null],
            ['empty name', ''],
        ])('name %s → null, handler untouched', async (_label, name) => {
            const result = await triggerRemoveCurse({ name, level: 3 }, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
        });
    });

    describe('triggerRemoveCurse — envelope + passthrough', () => {
        it('happy: lowercase input folds gate; exact 3-key envelope with canonical name (metaCtx dropped); arg + result identities; input pure', async () => {
            const sentinel = { type: 'popup', payload: { type: 'automation_info', targets: [{ name: 'Goblin', hasCurse: true }] } };
            executeHandler.mockResolvedValue(sentinel);
            const spell = { name: 'remove curse', level: 3 }; // lowercase folds into canonical-name literal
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

        it.each([
            ['non-falsy range passes through verbatim (no casefold)', 'Self', 'Self'],
            ['falsy range "" folds to Touch (|| not ??)', '', 'Touch'],
        ])('range coercion: %s → %s', async (_label, range, expected) => {
            executeHandler.mockResolvedValue({ type: 'popup' });

            await triggerRemoveCurse({ name: 'Remove Curse', level: 3, range }, {}, playerStats, campaignName, mapName);

            expect(executeHandler.mock.calls[0][0]).toEqual(envelope(expect.anything(), expected));
        });

        it('executeHandler rejection: identical Error + exact prefix logged, null returned', async () => {
            const err = new Error('Handler failed');
            executeHandler.mockRejectedValue(err);

            const result = await triggerRemoveCurse({ name: 'Remove Curse', level: 3 }, {}, playerStats, campaignName, mapName);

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
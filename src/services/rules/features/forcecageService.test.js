// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * forcecageService lane — the ENVELOPE-BUILDING FORWARDER (forcecageService.js).
 * Sole export triggerForcecage; production callers re-gate the same lowercase
 * exact name upstream and pass metaCtx VERBATIM (triggerSpells.js handleForcecage;
 * useAreaEffectHandlers.js confirm lane, which DELEGATES here per
 * bug-5e-forcecage-stamps-2024-concentration-envelope). The END-TO-END per-ruleset
 * envelope bytes (5e/2024 hosts, the #1365 regression lane) live in
 * useAreaEffectHandlers.forcecage-envelope.test.js — the real service runs there
 * but ONLY through the confirm lane. This file owns the service INTERNALS not
 * otherwise exercised: the disk-canon pin, the name gate, the slotLevel chain +
 * missing-slot guard, the range fallback, the rules-absent/null-playerStats
 * branch arms, and handler-result/error handling. Campaign is an opaque
 * forwarded token (executeHandler mocked; zero network, zero store).
 *
 * #1365: the disk rows DIVERGE by ruleset — 5e Forcecage is NON-concentrated
 * ('1 hour', concentration false) and 2024 IS ('Concentration, up to 1 hour',
 * true) — so the envelope branches on `playerStats?.rules === '2024'`,
 * defaulting to 5e (rulesFactory.js:27 `|| '5e'`). The disk-canon test below
 * pins the disk rows byte-equal, so the AUTO literals stay disk-honest.
 * Duration policy: both texts are hour-scale ⇒ the handler's {600,'rest'} clock;
 * a new initiative roll NEVER clears the cage (owner ruling W18=A).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerForcecage } from './forcecageService.js';
import { executeHandler } from '../../automation/index.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

const campaignName = 'test-campaign';
const mapName = 'testMap';
// No `rules` field: also serves as the rules-absent arm (defaults to 5e per
// rulesFactory.js:27 / rules-helpers.js:10 idiom).
const playerStats = {
    name: 'Wizard',
    spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Charisma', toHit: 9 },
    proficiency: 4,
};
const stats2024 = { ...playerStats, rules: '2024' };

// The SERVICE envelope's automation literal (forcecageService.js synthesizes
// it — saveDc 'ability' + saveAbility 'CHA' are HARDCODED there, never read
// from disk; forcecageHandler's resolveForcecageDc overrides saveDc whenever
// playerStats.spellAbilities.saveDc exists, so the player-lane DC resolves
// book-true — aligning the literal with the disk 'spell_save_dc' token is a
// filed owner follow-on). The ruleset-DIVERGENT fields (duration /
// concentration / ruleset) stay byte-identical to their disk rows
// (cross-checked in the disk-canon test below).
const AUTO = {
    '5e': {
        type: 'forcecage',
        saveDc: 'ability',
        saveAbility: 'CHA',
        duration: '1 hour',
        concentration: false,
        ruleset: '5e',
        range: '100 feet',
    },
    '2024': {
        type: 'forcecage',
        saveDc: 'ability',
        saveAbility: 'CHA',
        duration: 'Concentration, up to 1 hour',
        concentration: true,
        ruleset: '2024',
        range: '100 feet',
    },
};

const envelope = (spellSlotLevel, spell, metaCtx, ruleset = '5e', range = '100 feet') => ({
    name: 'Forcecage',
    automation: { ...AUTO[ruleset], range },
    spell,
    spellSlotLevel,
    metaCtx,
});

const findSpell = (data, name) => (data.spells || data).find(s => s.name === name);

describe('forcecageService', () => {
    let consoleSpy;

    beforeEach(() => {
        vi.resetAllMocks();
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleSpy.mockRestore();
    });

    describe('disk canon — the Forcecage disk rows diverge by edition; the saveDc face is the book-true caster-DC token (S138 #1233)', () => {
        it.each([
            ['5e', spells5e, { duration: '1 hour', concentration: false, ruleset: '5e' }],
            ['2024', spells2024, { duration: 'Concentration, up to 1 hour', concentration: true, ruleset: '2024' }],
        ])('%s: level 7, 100 feet, saveDc "spell_save_dc" with NO fixed saveAbility (divergent edition fields — unity would be the #1365 bug)', (_label, data, expectAuto) => {
            const fc = findSpell(data, 'Forcecage');
            expect(fc.level).toBe(7);
            expect(fc.range).toBe('100 feet');
            // Full automation shape pinned in one equality: S138 #1233 flipped
            // saveDc to the caster's spell-save-DC token in BOTH editions (the
            // old fixed 'CHA' fit only Bard/Warlock); S213 #1240 added the
            // book-true target saveType 'CHA' (consumer-dead — the service
            // synthesizes the envelope and never reads spell.automation).
            expect(fc.automation).toEqual({
                type: 'forcecage',
                saveDc: 'spell_save_dc',
                saveType: 'CHA',
                duration: expectAuto.duration,
                concentration: expectAuto.concentration,
                ruleset: expectAuto.ruleset,
                range: '100 feet',
            });
        });
    });

    describe('name gate closed — null returned, handler untouched, nothing logged', () => {
        it.each([
            { desc: 'real near-miss spell name (Wall of Force)', spell: { name: 'Wall of Force', level: 5 } },
            { desc: 'trailing space not trimmed (exact match only)', spell: { name: 'Forcecage ', level: 7 } },
            { desc: 'missing name (|| "" guard, no deref crash)', spell: { level: 7 } },
        ])('$desc', async ({ spell }) => {
            const result = await triggerForcecage(spell, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).not.toHaveBeenCalled();
        });
    });

    describe('triggerForcecage', () => {
        it('happy path (2024 host): lowercase name folds the gate, exact envelope bytes, identity forwarding, result passthrough', async () => {
            const sentinel = { type: 'popup', payload: { type: 'automation_info', name: 'Forcecage' } };
            executeHandler.mockResolvedValue(sentinel);
            const spell = { name: 'forcecage', level: 7, range: '100 feet', school: 'Evocation' };
            const metaCtx = { slotLevel: 7, creatures: ['Goblin'] };

            const result = await triggerForcecage(spell, metaCtx, stats2024, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, stats, campaign, map] = executeHandler.mock.calls[0];
            expect(action).toEqual(envelope(7, spell, metaCtx, '2024'));
            // Forwarded by identity, never cloned
            expect(action.spell).toBe(spell);
            expect(action.metaCtx).toBe(metaCtx);
            expect(stats).toBe(stats2024);
            expect(campaign).toBe(campaignName);
            expect(map).toBe(mapName);
            expect(result).toBe(sentinel);
            expect(consoleSpy).not.toHaveBeenCalled();
        });

        // Explicit '5e'/'2024' hosts are pinned end-to-end by
        // useAreaEffectHandlers.forcecage-envelope.test.js; here the two arms
        // the confirm lane can never produce are pinned: rules-absent and null.
        it.each([
            ['rules-absent host defaults to the 5e branch (rulesFactory.js:27 `|| \x275e\x27`)', playerStats],
            ['null playerStats: optional-chain branch falls to 5e, null still forwarded untouched', null],
        ])('ruleset branch (%s)', async (_desc, stats) => {
            executeHandler.mockResolvedValue({ type: 'popup' });

            await triggerForcecage({ name: 'Forcecage', level: 7, range: '100 feet' }, {}, stats, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, forwarded] = executeHandler.mock.calls[0];
            expect(action.automation).toEqual(AUTO['5e']);
            expect(forwarded).toBe(stats);
        });

        it.each([
            { desc: 'metaCtx.slotLevel beats spell.level', spell: { name: 'Forcecage', level: 7, range: '100 feet' }, metaCtx: { slotLevel: 9 }, slot: 9 },
            { desc: 'falsy slotLevel 0 AND level 0 are both real zeros — slot 0 flows (no fabricated default)', spell: { name: 'Forcecage', level: 0 }, metaCtx: { slotLevel: 0 }, slot: 0 },
            { desc: 'null metaCtx via optional chain, metaCtx byte stays null', spell: { name: 'Forcecage', level: 7 }, metaCtx: null, slot: 7 },
            { desc: 'missing range falls back to the book 100 feet (spell.range || literal)', spell: { name: 'Forcecage', level: 7 }, metaCtx: { slotLevel: 7 }, slot: 7 },
        ])('envelope chain: $desc', async ({ spell, metaCtx, slot }) => {
            executeHandler.mockResolvedValue({ type: 'popup' });

            await triggerForcecage(spell, metaCtx, playerStats, campaignName, mapName);

            const [action] = executeHandler.mock.calls[0];
            expect(action).toEqual(envelope(slot, spell, metaCtx));
        });

        it('slot level missing on BOTH metaCtx and spell: loud guard throws, nothing forwarded, nothing returned', async () => {
            await expect(
                triggerForcecage({ name: 'Forcecage', range: '100 feet' }, {}, playerStats, campaignName, mapName),
            ).rejects.toThrow('slot level is required for forcecage');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy.mock.calls[0][0]).toContain('slot level is missing');
        });

        it('handler rejection: the identical Error logged after the exact prefix, null returned', async () => {
            executeHandler.mockRejectedValue(new Error('Handler failed'));

            const result = await triggerForcecage({ name: 'Forcecage', level: 7 }, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            // exactly one log: the EXACT rejected Error object after the prefix
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            const [msg, err] = consoleSpy.mock.calls[0];
            expect(msg).toBe('[forcecage] Failed to execute handler:');
            expect(err).toBeInstanceOf(Error);
            expect(err.message).toBe('Handler failed');
        });

        it('null spell rejects — the gate deref at L4 is OUTSIDE the try (catch guards executeHandler only)', async () => {
            await expect(
                triggerForcecage(null, {}, playerStats, campaignName, mapName),
            ).rejects.toThrow(TypeError);
            expect(executeHandler).not.toHaveBeenCalled();
        });
    });
});
// @maintained-by-ai 2026-12-11
/**
 * forcecageService lane — the ENVELOPE-BUILDING FORWARDER (forcecageService.js).
 * Sole export triggerForcecage; production callers re-gate the same lowercase
 * exact name upstream and pass metaCtx VERBATIM (triggerSpells.js handleForcecage;
 * useAreaEffectHandlers.js confirm lane, which DELEGATES here per
 * bug-5e-forcecage-stamps-2024-concentration-envelope). Defense-in-depth re-gate
 * inside this service is pinned here anyway. Downstream owned by
 * forcecageHandler.test.js; the END-TO-END per-ruleset envelope bytes (the
 * #1365 regression lane) live in
 * useAreaEffectHandlers.forcecage-envelope.test.js — this file owns the service
 * INTERNALS not otherwise exercised: the name gate, the slotLevel/range chain,
 * the rules-absent and null-playerStats branch arms, identity forwarding, and
 * handler-result/error handling. Campaign is an opaque forwarded token
 * (executeHandler mocked; zero network, zero store) — lockdown honored live.
 *
 * #1365 (fixed 2026-10-22): the disk rows DIVERGE by ruleset — 5e Forcecage is
 * NON-concentrated ('1 hour', concentration false, spells.json:4352-4354) and
 * 2024 IS ('Concentration, up to 1 hour', true, 2024/spells.json:5866-5868) —
 * so the envelope must branch on `playerStats?.rules === '2024'`, defaulting to
 * 5e (rulesFactory.js:27 `|| '5e'`). The AUTO literals below are pinned
 * byte-equal to their disk rows by the disk-canon test, so the branch tests
 * transitively pin disk honesty. Duration policy: both texts are hour-scale ⇒
 * the handler's {600,'rest'} clock ('rest' rung of the universal ladder);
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

// Per-ruleset divergent automation fields, each byte-identical to its disk row
// (cross-checked against spells5e/spells2024 in the disk-canon test below):
//   5e   public/data/spells.json          Forcecage.automation (:4348-4356)
//   2024 public/data/2024/spells.json    Forcecage.automation (:5862-5870)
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

    describe('disk canon — the AUTO literals are pinned to the disk rows', () => {
        it.each([
            ['5e', spells5e, { duration: '1 hour', concentration: false, ruleset: '5e' }],
            ['2024', spells2024, { duration: 'Concentration, up to 1 hour', concentration: true, ruleset: '2024' }],
        ])('%s: level 7, CHA, 100 feet, automation byte-equal to AUTO (divergent by ruleset — unity would be the #1365 bug)', (_label, data, expectAuto) => {
            const fc = findSpell(data, 'Forcecage');
            expect(fc.level).toBe(7);
            expect(fc.range).toBe('100 feet');
            expect(fc.automation.type).toBe('forcecage');
            expect(fc.automation.saveDc).toBe('ability');
            expect(fc.automation.saveAbility).toBe('CHA');
            expect(fc.automation.duration).toBe(expectAuto.duration);
            expect(fc.automation.concentration).toBe(expectAuto.concentration);
            expect(fc.automation.ruleset).toBe(expectAuto.ruleset);
            expect(AUTO[expectAuto.ruleset]).toEqual(fc.automation);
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

        // The 2024 arm is the happy path above; these pin the 5e-defaulting arms.
        it.each([
            ['5e explicit host is disk-honest: concentration FALSE, duration 1 hour (#1365 defect pin)', { ...playerStats, rules: '5e' }],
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
            { desc: 'falsy slotLevel 0 AND level 0 fall through the || chain to defaults 7 / 100 feet (:0-chain, RAW-impossible)', spell: { name: 'Forcecage', level: 0 }, metaCtx: { slotLevel: 0 }, slot: 7 },
            { desc: 'null metaCtx via optional chain, metaCtx byte stays null', spell: { name: 'Forcecage', level: 7 }, metaCtx: null, slot: 7 },
        ])('envelope chain: $desc', async ({ spell, metaCtx, slot }) => {
            executeHandler.mockResolvedValue({ type: 'popup' });

            await triggerForcecage(spell, metaCtx, playerStats, campaignName, mapName);

            const [action] = executeHandler.mock.calls[0];
            expect(action).toEqual(envelope(slot, spell, metaCtx));
        });

        it.each([
            { desc: 'resolving a value passes it through untouched, unlogged', outcome: () => executeHandler.mockResolvedValue({ type: 'popup' }), expectResult: { type: 'popup' } },
            { desc: 'resolving null passes null through, unlogged', outcome: () => executeHandler.mockResolvedValue(null), expectResult: null },
            { desc: 'rejection: identical Error logged with exact prefix, null returned', rejects: true, outcome: () => executeHandler.mockRejectedValue(new Error('Handler failed')), expectResult: null },
        ])('handler result: $desc', async ({ outcome, expectResult, rejects = false }) => {
            await outcome();

            const result = await triggerForcecage({ name: 'Forcecage', level: 7 }, {}, playerStats, campaignName, mapName);

            expect(result).toEqual(expectResult);
            if (rejects) {
                // exactly one log: the EXACT rejected Error object after the prefix
                expect(consoleSpy).toHaveBeenCalledTimes(1);
                const [msg, err] = consoleSpy.mock.calls[0];
                expect(msg).toBe('[forcecage] Failed to execute handler:');
                expect(err).toBeInstanceOf(Error);
                expect(err.message).toBe('Handler failed');
            } else {
                expect(consoleSpy).not.toHaveBeenCalled();
            }
        });

        it('null spell rejects — the gate deref at L4 is OUTSIDE the try (catch guards executeHandler only)', async () => {
            await expect(
                triggerForcecage(null, {}, playerStats, campaignName, mapName),
            ).rejects.toThrow(TypeError);
            expect(executeHandler).not.toHaveBeenCalled();
        });
    });
});
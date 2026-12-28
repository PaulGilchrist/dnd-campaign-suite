// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * imprisonmentService lane — ENVELOPE-BUILDING FORWARDER + NUMERIC-DC PRODUCER.
 * Sole export triggerImprisonment; sole production caller spellCastService/
 * execution/triggerSpells.js handleImprisonment, which re-gates the same
 * lowercase exact name upstream and spreads { ...metaCtx, spellSaveDc } —
 * spellSaveDc may be undefined there, so the '||' DC-chain tiers are live
 * paths. Every other test mention of this module vi.mock's it (aoeSpells,
 * aoeHealingSpecial, spellCastService.featureTriggers, the three
 * spellCastService.noformula-* files) — this is the sole lane exercising its
 * internals.
 * Downstream owned elsewhere (cite-skip): automationRouter routes type
 * 'imprisonment' save-style, save.js consumes the envelope and stamps duration
 * 'Until dispelled' itself, imprisonmentHandler writes/removes the te.
 * triggerImprisonment performs ZERO store writes and ZERO expiry/round/
 * Date.now bytes — no-clock clean; lv9 'Until dispelled' stays a flag, never
 * a countdown.
 * Ruleset parity (both disks read 2026-12-24): level 9, abjuration,
 * concentration FALSE, duration 'Until dispelled', save WIS both rulesets.
 * saveType 'WIS' matches disk. automation.type 'imprisonment' is stamped by
 * NO other producer — the lowercase exact name gate is the sole discriminator.
 * DC chain: metaCtx.spellSaveDc || playerStats.spellAbilities.saveDc ||
 * 8 + (proficiency || 2). QUIRKS pinned: the '||' chain swallows 0 values
 * (0th-level Imprisonment is RAW-impossible); spell.name and playerStats
 * derefs sit OUTSIDE the try — null spell, or null playerStats when the chain
 * reaches them, rejects TypeError unlogged; a truthy metaCtx.spellSaveDc
 * short-circuits the chain and rescues null playerStats.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerImprisonment } from './imprisonmentService.js';
import { executeHandler } from '../../automation/index.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

const campaignName = 'TestCampaign';
const mapName = 'testMap';
const playerStats = {
    name: 'Wizard',
    spellAbilities: { saveDc: 17, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 11 },
    proficiency: 6,
};

// Exact 5-key envelope — the byte-pin the chain tests compare the service against.
const envelope = (name, saveDc, spellSlotLevel, spell, metaCtx) => ({
    name,
    automation: {
        type: 'imprisonment',
        saveDc,
        saveType: 'WIS',
        options: ['Burial', 'Chaining', 'Hedged Prison', 'Minimus Containment', 'Slumber'],
    },
    spell,
    spellSlotLevel,
    metaCtx,
});

const findSpell = (data, name) => (data.spells || data).find(s => s.name === name);

describe('imprisonmentService', () => {
    let consoleSpy;

    beforeEach(() => {
        vi.resetAllMocks();
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleSpy.mockRestore();
    });

    // Data-drift guard: the service hardcodes lv9/Abjuration/WIS/no-concentration
    // assumptions — the disks must keep matching them in BOTH rulesets.
    describe('disk canon (both rulesets) — why the literals', () => {
        it.each([
            ['5e', spells5e],
            ['2024', spells2024],
        ])('%s: lv9 abjuration, WIS save, no concentration, until dispelled', (_label, data) => {
            const imp = findSpell(data, 'Imprisonment');
            expect(imp.level).toBe(9);
            expect(imp.school).toBe('Abjuration');
            expect(imp.concentration).toBe(false);
            expect(imp.duration).toBe('Until dispelled');
            expect(imp.dc.dc_type).toBe('WIS');
        });
    });

    describe('name gate closed — null, handler untouched, nothing logged', () => {
        it.each([
            { desc: 'real near-miss spell name Forcecage', spell: { name: 'Forcecage', level: 7 } },
            { desc: 'prefix near-miss imprison', spell: { name: 'imprison', level: 9 } },
            { desc: 'trailing space not trimmed (exact match only)', spell: { name: 'Imprisonment ', level: 9 } },
            { desc: 'missing name', spell: {} },
        ])('$desc', async ({ spell }) => {
            const result = await triggerImprisonment(spell, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).not.toHaveBeenCalled();
        });
    });

    describe('envelope chain — exact bytes, identities, tiers mutually distinguishable', () => {
        it.each([
            { desc: 'metaCtx.spellSaveDc 20 beats stats 17; disk-case name passthrough', spell: { name: 'Imprisonment', level: 9 }, metaCtx: { spellSaveDc: 20, slotLevel: 8 }, stats: playerStats, dc: 20, slot: 8 },
            { desc: 'lowercase gate fold, name byte stays lowercase; stats tier 17; spell.level fallback slot', spell: { name: 'imprisonment', level: 9 }, metaCtx: {}, stats: playerStats, dc: 17, slot: 9 },
            { desc: ':0-chain: spellSaveDc 0 swallowed to stats tier 17; slotLevel 0 AND spell.level 0 are both real zeros — slot 0 flows (no fabricated default)', spell: { name: 'Imprisonment', level: 0 }, metaCtx: { spellSaveDc: 0, slotLevel: 0 }, stats: playerStats, dc: 17, slot: 0 },
            { desc: 'null metaCtx via optional chain, metaCtx byte stays null', spell: { name: 'Imprisonment', level: 9 }, metaCtx: null, stats: playerStats, dc: 17, slot: 9 },
            { desc: 'null playerStats rescued by truthy spellSaveDc short-circuit (chain never dereferences it)', spell: { name: 'Imprisonment', level: 9 }, metaCtx: { spellSaveDc: 20 }, stats: null, dc: 20, slot: 9 },
        ])('envelope chain: $desc', async ({ spell, metaCtx, stats, dc, slot }) => {
            const sentinel = { type: 'popup', payload: { type: 'automation_info' } };
            executeHandler.mockResolvedValue(sentinel);

            const result = await triggerImprisonment(spell, metaCtx, stats, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, argStats, argCampaign, argMap] = executeHandler.mock.calls[0];
            expect(action).toEqual(envelope(spell.name, dc, slot, spell, metaCtx));
            // forwarder contract: spell and metaCtx pass through BY REFERENCE, not cloned
            expect(action.spell).toBe(spell);
            expect(action.metaCtx).toBe(metaCtx);
            expect(argStats).toBe(stats);
            expect(argCampaign).toBe(campaignName);
            expect(argMap).toBe(mapName);
            expect(result).toBe(sentinel);
        });

        // Class A (gated item 2 — spell-save-DC formula family): the retired
        // `|| 8 + (proficiency || 2)` rung FABRICATED a DC on a corrupt row —
        // the builder caches spellAbilities.saveDc for EVERY spellcaster, so
        // absence (or a corrupt 0) is corrupt-only → loud refusal, ZERO dispatch.
        it.each([
            { desc: 'corrupt row: no cached saveDc, proficiency 5 — the retired `8 + proficiency` rung fabricated 13', stats: { name: 'Wizard', proficiency: 5 } },
            { desc: 'corrupt row: missing proficiency — the retired `8 + 2` rung fabricated 10', stats: { name: 'Wizard' } },
        ])('envelope chain: $desc refuses a fabricated DC (Class A, gated item 2)', async ({ stats }) => {
            executeHandler.mockResolvedValue({ type: 'popup', payload: { type: 'automation_info' } });
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await expect(triggerImprisonment({ name: 'Imprisonment', level: 9 }, {}, stats, campaignName, mapName))
                    .rejects.toThrow('spell save DC is required for imprisonment');
                expect(executeHandler).not.toHaveBeenCalled();
                expect(errorSpy).toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        it('executeHandler resolving null passes through null without logging', async () => {
            executeHandler.mockResolvedValue(null);

            const result = await triggerImprisonment({ name: 'Imprisonment', level: 9 }, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).toHaveBeenCalledTimes(1);
            expect(consoleSpy).not.toHaveBeenCalled();
        });

        // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
        // (the retired `|| 9` tail fabricated the disk canon for a level-less row).
        it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
            await expect(triggerImprisonment({ name: 'Imprisonment' }, {}, playerStats, campaignName, mapName))
                .rejects.toThrow('slot level is required for imprisonment');
            expect(consoleSpy).toHaveBeenCalledWith('[imprisonmentService] triggerImprisonment: slot level is missing (metaCtx.slotLevel and spell.level)');
            expect(executeHandler).not.toHaveBeenCalled();
        });

        it('executeHandler rejection: identical Error + exact prefix logged, null returned', async () => {
            const err = new Error('Handler failed');
            executeHandler.mockRejectedValue(err);

            const result = await triggerImprisonment({ name: 'Imprisonment', level: 9 }, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(consoleSpy).toHaveBeenCalledWith('[imprisonmentService] Failed to execute Imprisonment handler:', err);
            expect(consoleSpy).toHaveBeenCalledTimes(1);
        });
    });

    // Quirk pins: derefs outside the try — these inputs REJECT (loud TypeError),
    // never fail-open to a silent null. A regression to silent-null is a fail-open bug.
    describe('unguarded derefs outside the try — golden TypeErrors', () => {
        it.each([
            { desc: 'null spell rejects at the name-gate deref', spell: null, metaCtx: {}, stats: playerStats },
            { desc: 'null playerStats rejects when the DC chain reaches it', spell: { name: 'Imprisonment', level: 9 }, metaCtx: {}, stats: null },
        ])('$desc', async ({ spell, metaCtx, stats }) => {
            await expect(triggerImprisonment(spell, metaCtx, stats, campaignName, mapName))
                .rejects.toThrow(TypeError);
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).not.toHaveBeenCalled();
        });
    });
});

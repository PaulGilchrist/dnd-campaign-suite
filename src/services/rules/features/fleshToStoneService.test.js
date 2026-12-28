// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// Flesh to Stone CAST-lane constructor contract (triggerFleshToStone).
// Owner boundary: this file pins ONLY the action envelope this service builds
// and hands to executeHandler (dispatch: automation/index.js:539
// flesh_to_stone → fleshToStoneHandler.handle). Downstream lanes are owned
// elsewhere and cite-skipped: handler prompt/te/tracking writes →
// automation/handlers/spells/fleshToStoneHandler.test.js; recurring-save
// clears → components/initiative/saveResultHandlers.test.jsx; rest purge →
// clearAllExpirationEffects_rest_cleanup.test.js (the purge consumes
// `_fleshToStone_*` tracking keys WRITTEN by fleshToStoneHandler.js:177-178,
// NOT by this service: triggerFleshToStone performs ZERO store writes).
// SaveAttackAoeModal staged-petrify picker runs the REAL
// cockatricePetrifyService ladder (SaveAttackAoeModal.staged-petrify.test.jsx)
// — different service, no import of triggerFleshToStone. Sole production
// caller: spellCastService/execution/triggerSpells.js:87 handleFleshToStone
// (re-gates name.toLowerCase() === 'flesh to stone' upstream and always
// spreads { ...metaCtx, spellSaveDc } — the caller-side inject + routing is
// pinned in spellCastService.noformula-services.test.js with this service
// MOCKED; the defense-in-depth re-gate and the DC/slot derivation inside the
// service are pinned here). No clocks here: petrification ladder ("3
// successes / 3 failures", targetEffectDefinitions.js) is turn-seam owned,
// never wall-clock.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerFleshToStone } from './fleshToStoneService.js';
import { executeHandler } from '../../automation/index.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

const campaignName = 'test-campaign'; // lockdown convention (matches sibling routing tests)
const mapName = 'testMap';
const playerStats = {
    name: 'Wizard',
    spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 9 },
    proficiency: 4,
};

// Exact envelope the handler consumes (fleshToStoneHandler.test.js:60 shape).
const envelope = (saveDc, spellSlotLevel, spell) => ({
    name: 'Flesh to Stone',
    automation: { type: 'flesh_to_stone', saveDc, saveType: 'CON', saveAbility: 'CON' },
    spell,
    spellSlotLevel,
});

describe('fleshToStoneService', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    describe('disk canon (both rulesets)', () => {
        it.each([
            ['5e', spells5e],
            ['2024', spells2024],
        ])('%s spells.json Flesh to Stone: level 6, CON save face, spell_save_dc token, no fixed saveAbility (S138 #1233)', (_label, data) => {
            const list = data.spells || data;
            const fts = list.find(s => s.name === 'Flesh to Stone');
            expect(fts.level).toBe(6);
            expect(fts.dc.dc_type).toBe('CON');
            expect(fts.dc.dc_success).toBe('none');
            // S138 #1233 Class B flip (both editions) — the automation saveDc
            // face: the book's general rule (PHB'14 p.205 / PHB'24) grants the
            // CASTER's spellcasting ability to the DC (5e Warlock/CHA +
            // Wizard/INT; 2024 Druid/WIS + Sorcerer/CHA + Wizard/INT — CON is
            // no caster's), so the row carries the canonical 'spell_save_dc'
            // token with NO fixed saveAbility (an old 'CON' fabricated
            // 8+CON+prof). The save FACE stays CON — the spell text: "must
            // make a Constitution saving throw" (2024: "The target makes a
            // Constitution saving throw"). toEqual pins the EXACT key set — a
            // returning saveAbility fails here.
            expect(fts.automation).toEqual({ type: 'flesh_to_stone', saveType: 'CON', saveDc: 'spell_save_dc' });
        });
    });

    describe('triggerFleshToStone', () => {
        const sentinel = { type: 'popup', payload: { type: 'automation_info' } };

        // One table pins the whole constructor: the name gate (row 1 folds the
        // lowercase production name), the DC derivation chain, the slot
        // derivation chain, exact envelope bytes (no extra/leaked keys), and
        // identity passthrough of spell/stats/campaign/map + the handler result.
        it.each([
            { desc: 'happy path — lowercase name folds the gate; metaCtx DC + slotLevel win', spell: { name: 'flesh to stone', level: 6, school: 'Transmutation' }, metaCtx: { spellSaveDc: 18, slotLevel: 7 }, stats: playerStats, dc: 18, slot: 7 },
            { desc: 'saveDc falls back to spellAbilities.saveDc when metaCtx carries none', spell: { name: 'Flesh to Stone', level: 6 }, metaCtx: {}, stats: playerStats, dc: 15, slot: 6 },
            { desc: 'null metaCtx survives the optional chain', spell: { name: 'Flesh to Stone', level: 6 }, metaCtx: null, stats: playerStats, dc: 15, slot: 6 },
            { desc: 'metaCtx.slotLevel beats spell.level', spell: { name: 'Flesh to Stone', level: 3 }, metaCtx: { slotLevel: 7 }, stats: playerStats, dc: 15, slot: 7 },
            { desc: 'level 0 flows as the real level 0 (no fabricated default)', spell: { name: 'Flesh to Stone', level: 0 }, metaCtx: {}, stats: playerStats, dc: 15, slot: 0 },
        ])('envelope + passthrough: $desc', async ({ spell, metaCtx, stats, dc, slot }) => {
            executeHandler.mockResolvedValue(sentinel);

            const result = await triggerFleshToStone(spell, metaCtx, stats, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, argStats, campaign, map] = executeHandler.mock.calls[0];
            expect(action).toStrictEqual(envelope(dc, slot, spell)); // exact — no extra/leaked keys (e.g. metaCtx)
            expect(action.spell).toBe(spell); // the caller's object, not a copy
            expect(argStats).toBe(stats);
            expect(campaign).toBe(campaignName);
            expect(map).toBe(mapName);
            expect(result).toBe(sentinel);
        });

        // Class A (gated item 2 — spell-save-DC formula family): the retired
        // `|| 8 + (proficiency || 2)` rung FABRICATED a DC on a corrupt row —
        // the builder caches spellAbilities.saveDc for EVERY spellcaster, so
        // absence (or a corrupt 0) is corrupt-only → loud refusal, ZERO dispatch.
        it.each([
            { desc: 'corrupt row: no cached saveDc, proficiency 3 — the retired `8 + proficiency` rung fabricated 11', stats: { name: 'Wizard', proficiency: 3 } },
            { desc: 'corrupt row: empty stats — the retired `8 + 2` rung fabricated 10', stats: {} },
        ])('saveDc $desc refuses a fabricated DC (Class A, gated item 2)', async ({ stats }) => {
            executeHandler.mockResolvedValue(sentinel);
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await expect(triggerFleshToStone({ name: 'Flesh to Stone', level: 6 }, {}, stats, campaignName, mapName))
                    .rejects.toThrow('spell save DC is required for flesh to stone');
                expect(executeHandler).not.toHaveBeenCalled();
                expect(consoleSpy).toHaveBeenCalled();
            } finally {
                consoleSpy.mockRestore();
            }
        });

        // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero
        // dispatch (the retired `|| 6` tail fabricated the disk canon for a
        // corrupt row).
        it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            await expect(triggerFleshToStone({ name: 'Flesh to Stone', level: null }, {}, playerStats, campaignName, mapName))
                .rejects.toThrow('slot level is required for flesh to stone');
            expect(consoleSpy).toHaveBeenCalledWith('[fleshToStoneService] triggerFleshToStone: slot level is missing (metaCtx.slotLevel and spell.level)');
            expect(executeHandler).not.toHaveBeenCalled();
            consoleSpy.mockRestore();
        });

        // Defense-in-depth name gate (the sole caller re-gates upstream at
        // triggerSpells.js:88). One mismatched REAL spell name + one missing
        // name cover both branches of the predicate.
        it.each([
            { desc: 'real near-miss spell (Hold Monster)', spell: { name: 'Hold Monster', level: 5 } },
            { desc: 'missing name', spell: { level: 6 } },
        ])('gate closed for $desc: null, handler untouched', async ({ spell }) => {
            const result = await triggerFleshToStone(spell, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
        });

        it('executeHandler resolving null passes through null without logging', async () => {
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            executeHandler.mockResolvedValue(null);

            const result = await triggerFleshToStone({ name: 'Flesh to Stone', level: 6 }, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).toHaveBeenCalledTimes(1);
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        });

        it('executeHandler rejection: identical Error + exact prefix logged, null returned', async () => {
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const err = new Error('Handler failed');
            executeHandler.mockRejectedValue(err);

            const result = await triggerFleshToStone({ name: 'Flesh to Stone', level: 6 }, {}, playerStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(spy).toHaveBeenCalledWith('[fleshToStoneService] Failed to execute Flesh to Stone handler:', err);
            spy.mockRestore();
        });
    });
});

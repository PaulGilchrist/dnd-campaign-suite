// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * powerWordStunService lane — ZERO-STORE ENVELOPE FORWARDER (powerWordStunService.js).
 * Sole export triggerPowerWordStun; sole production caller triggerSpells.js
 * handlePowerWordStun re-gates the same lowercase name and spreads
 * { ...metaCtx, spellSaveDc } (spellSaveDc may be falsy there, so the '||' DC-chain
 * tiers are live), consuming result truthiness into { automationPopup }. Every sibling
 * lane vi.mock's this module (noformula-services pins only the triggerSpells wiring),
 * so this is the sole internals lane. The 150-HP threshold bands are handler-owned —
 * pinned in powerWordStunHandler.handle.test.js, not re-owned here.
 * DISK CANON (verified 2026-12-24, both rulesets): lv8 Enchantment, no concentration,
 * 'Instantaneous', CON save (2024 stamps dc.dc_type 'CON'; 5e spells it in prose only),
 * NO 'automation' block (this service is the sole producer of automation.type
 * 'power_word_stun'), and '150 Hit Points or fewer' text — no '60 hit points' byte
 * exists on disk. The hardcoded saveType 'CON' matches both disks. Real near-miss
 * names backing the gate rows: Power Word Kill (lv9 both disks), Power Word Heal (lv9),
 * Power Word Fortify (lv7) — all 2024.
 * PINNED BEHAVIOR: exact-lowercase name gate (case-folded match, name byte stays
 * exact; near-miss and falsy names return null with the handler untouched); 4-key
 * envelope { name, automation{type,saveDc,saveType}, spell, spellSlotLevel } — no
 * metaCtx byte; DC tiers metaCtx.spellSaveDc > stats.spellAbilities.saveDc >
 * 8+(proficiency||2); slot tier metaCtx.slotLevel > spell.level with the Class A
 * B5-13 guard — both nullish ⇒ loud console.error + throw, zero dispatch (the retired
 * '|| 8' tail fabricated the disk canon for a level-less row); ':0'-chains swallow 0
 * to the next tier (quirk pinned); handler result passes through verbatim (null
 * included), rejection logs the exact prefix once and returns null. Unguarded derefs
 * OUTSIDE the try reject TypeError (null spell at the gate, null playerStats at the
 * DC chain) — but a truthy metaCtx.spellSaveDc short-circuits '||' and rescues null
 * playerStats (mutually-distinguishable reject-vs-forward pair). NO-CLOCK: zero
 * rounds/expiry/Date.now and no runtime-store import — the executeHandler mock is the
 * single honest seam, not over-mocking.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerPowerWordStun } from './powerWordStunService.js';
import { executeHandler } from '../../automation/index.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

const campaignName = 'test-campaign'; // lockdown: never 'TestCampaign'
const mapName = 'testMap';
const baseStats = {
    name: 'Wizard',
    spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 9 },
    proficiency: 4,
};

// Exact 4-key envelope — the ONLY shape this lane may hand the router.
const envelope = (name, saveDc, spellSlotLevel, spell) => ({
    name,
    automation: { type: 'power_word_stun', saveDc, saveType: 'CON' },
    spell,
    spellSlotLevel,
});

const findSpell = (data, name) => data.find(s => s.name === name);
const descOf = s => (s.description || []).join(' ');

describe('powerWordStunService', () => {
    let consoleSpy;

    beforeEach(() => {
        vi.resetAllMocks();
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleSpy.mockRestore();
    });

    describe('disk canon (both rulesets) — why the hardcoded bytes', () => {
        it.each([
            { label: '5e', data: spells5e },
            { label: '2024', data: spells2024 },
        ])('$label: lv8 Enchantment, CON, no concentration, Instantaneous, 150 threshold text, no automation block', ({ label, data }) => {
            const pws = findSpell(data, 'Power Word Stun');
            expect([pws.level, pws.school, pws.concentration, pws.duration]).toEqual([8, 'Enchantment', false, 'Instantaneous']);
            // Threshold text is 150 on both disks (the handler owns the bands; only the disk canon lives here).
            expect(descOf(pws)).toMatch(/150 Hit Points or fewer/i);
            // CON parity: 2024 stamps dc_type, 5e spells it in prose — service hardcodes 'CON' to match.
            if (label === '2024') {
                expect(pws.dc).toEqual({ dc_type: 'CON', dc_success: 'none' });
            } else {
                expect(pws.dc).toBeUndefined();
                expect(descOf(pws)).toMatch(/constitution saving throw/i);
            }
            // Neither disk carries automation — this service is the sole producer of the type.
            expect(pws.automation).toBeUndefined();
        });
    });

    describe('name gate closed — null, handler untouched, nothing logged', () => {
        it.each([
            { desc: 'real DISK near-miss Power Word Kill', spell: { name: 'Power Word Kill', level: 9 } },
            { desc: 'suffix near-miss Power Word Stunned (kills startsWith/includes gates)', spell: { name: 'Power Word Stunned', level: 8 } },
            { desc: 'trailing space not trimmed (exact match)', spell: { name: 'Power Word Stun ', level: 8 } },
        ])('$desc', async ({ spell }) => {
            const result = await triggerPowerWordStun(spell, {}, baseStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).not.toHaveBeenCalled();
        });

        it('falsy name triple (empty/null/missing) all hit the "|| \'\\"" guard and return null', async () => {
            for (const spell of [{ name: '', level: 8 }, { name: null, level: 8 }, { level: 8 }]) {
                const result = await triggerPowerWordStun(spell, {}, baseStats, campaignName, mapName);
                expect(result).toBeNull();
            }
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).not.toHaveBeenCalled();
        });
    });

    describe('envelope chain — exact 4-key shape, identities, DC/slot tiers mutually distinguishable', () => {
        it.each([
            { desc: 'metaCtx.spellSaveDc 20 beats stats 15; metaCtx.slotLevel 9 beats spell.level 8', spell: { name: 'Power Word Stun', level: 8 }, metaCtx: { spellSaveDc: 20, slotLevel: 9 }, stats: baseStats, dc: 20, slot: 9 },
            { desc: 'mixed-case gate fold, name byte stays exact; null metaCtx via optional chain; stats tier 15; spell.level slot fallback', spell: { name: 'PoWeR wOrD StUn', level: 8 }, metaCtx: null, stats: baseStats, dc: 15, slot: 8 },
            { desc: ':0-chain: spellSaveDc 0 swallowed to stats tier, slotLevel 0 swallowed to spell.level 7', spell: { name: 'Power Word Stun', level: 7 }, metaCtx: { spellSaveDc: 0, slotLevel: 0 }, stats: baseStats, dc: 15, slot: 7 },
        ])('envelope: $desc', async ({ spell, metaCtx, stats, dc, slot }) => {
            const sentinel = { type: 'popup', payload: { type: 'automation_info', name: 'Power Word Stun' } };
            executeHandler.mockResolvedValue(sentinel);

            const result = await triggerPowerWordStun(spell, metaCtx, stats, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, argStats, argCampaign, argMap] = executeHandler.mock.calls[0];
            expect(action).toEqual(envelope(spell.name, dc, slot, spell));
            // toEqual ignores undefined-valued keys — the key list catches a metaCtx-byte leak.
            expect(Object.keys(action)).toEqual(['name', 'automation', 'spell', 'spellSlotLevel']);
            expect(action.spell).toBe(spell);
            expect(argStats).toBe(stats);
            expect(argCampaign).toBe(campaignName);
            expect(argMap).toBe(mapName);
            expect(result).toBe(sentinel);
            expect(consoleSpy).not.toHaveBeenCalled();
        });

        // Class A (gated item 2 — spell-save-DC formula family): the retired
        // `|| 8 + (proficiency || 2)` rung FABRICATED a DC on a corrupt row —
        // the builder caches spellAbilities.saveDc for EVERY spellcaster, so
        // absence (or a corrupt 0) is corrupt-only → loud refusal, ZERO dispatch.
        it.each([
            { desc: 'corrupt row: no cached saveDc, proficiency 3 — the retired `8 + proficiency` rung fabricated 11', stats: { name: 'Wizard', proficiency: 3 } },
            { desc: 'corrupt row: missing proficiency — the retired `8 + 2` rung fabricated 10', stats: { name: 'Wizard' } },
        ])('envelope: $desc refuses a fabricated DC (Class A, gated item 2)', async ({ stats }) => {
            executeHandler.mockResolvedValue({ type: 'popup', payload: { type: 'automation_info', name: 'Power Word Stun' } });
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await expect(triggerPowerWordStun({ name: 'Power Word Stun', level: 8 }, {}, stats, campaignName, mapName))
                    .rejects.toThrow('spell save DC is required for power word stun');
                expect(executeHandler).not.toHaveBeenCalled();
                expect(errorSpy).toHaveBeenCalled();
            } finally {
                errorSpy.mockRestore();
            }
        });

        // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
        // (the retired `|| 8` tail fabricated the disk canon for a level-less row).
        it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
            await expect(triggerPowerWordStun({ name: 'Power Word Stun' }, {}, baseStats, campaignName, mapName))
                .rejects.toThrow('slot level is required for power word stun');
            expect(consoleSpy).toHaveBeenCalledWith('[powerWordStunService] triggerPowerWordStun: slot level is missing (metaCtx.slotLevel and spell.level)');
            expect(executeHandler).not.toHaveBeenCalled();
        });
    });

    describe('handler pass-through contract (caller truthiness feeds automationPopup)', () => {
        it('executeHandler resolving null passes through null without logging', async () => {
            executeHandler.mockResolvedValue(null);

            const result = await triggerPowerWordStun({ name: 'Power Word Stun', level: 8 }, {}, baseStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(executeHandler).toHaveBeenCalledTimes(1);
            expect(consoleSpy).not.toHaveBeenCalled();
        });

        it('executeHandler rejection: identical Error + exact prefix logged once, null returned', async () => {
            const err = new Error('Handler failed');
            executeHandler.mockRejectedValue(err);

            const result = await triggerPowerWordStun({ name: 'Power Word Stun', level: 8 }, {}, baseStats, campaignName, mapName);

            expect(result).toBeNull();
            expect(consoleSpy).toHaveBeenCalledWith('[powerWordStunService] Failed to execute Power Word Stun handler:', err);
            expect(consoleSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('unguarded derefs outside the try — golden TypeErrors', () => {
        it.each([
            { desc: 'null spell rejects at the gate deref', spell: null, stats: baseStats },
            { desc: 'null playerStats rejects when the DC chain reaches it', spell: { name: 'Power Word Stun', level: 8 }, stats: null },
        ])('$desc — catch guards executeHandler only, unlogged', async ({ spell, stats }) => {
            await expect(triggerPowerWordStun(spell, {}, stats, campaignName, mapName))
                .rejects.toThrow(TypeError);
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).not.toHaveBeenCalled();
        });

        it('null playerStats RESCUED by truthy metaCtx.spellSaveDc short-circuit — forwards, never throws', async () => {
            const sentinel = { type: 'popup' };
            executeHandler.mockResolvedValue(sentinel);
            const spell = { name: 'Power Word Stun', level: 8 };

            const result = await triggerPowerWordStun(spell, { spellSaveDc: 20 }, null, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, argStats] = executeHandler.mock.calls[0];
            expect(action).toEqual(envelope('Power Word Stun', 20, 8, spell));
            expect(argStats).toBeNull();
            expect(result).toBe(sentinel);
        });
    });
});

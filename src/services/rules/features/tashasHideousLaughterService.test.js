// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// tashasHideousLaughterService lane — Enchantment MODAL-FRONT (Tasha's Hideous Laughter, disk level 1).
// Single export: triggerTashasHideousLaughter(spell, metaCtx, playerStats, campaignName, _mapName) —
// _mapName is inert (never read; the envelope carries no map key, pinned by the key-set array below).
// Sole production caller: triggerSpells.js handleTashasHideousLaughter, which owns the name gate
// (case-folded exact literal), merges the caller-computed spellSaveDc AND the #35 roster
// (metaCtx.characters) into metaCtx, and wraps the envelope as { handled:true, result:{
// automationPopup } } — all caller-side behavior is pinned in
// triggerSpells.tasha.test.js (service mocked there). This file owns ONLY the stamped envelope bytes.
//
// Downstream lanes are sibling-owned, not re-pinned here: handler te stamp + prone/incapacitated
// conditions (tashasLaughterHandler.test.js), modal consumers — saveType/saveDc, spellSlotLevel →
// maxTargets, metamagicHeighten (TashasLaughterModal.*.test.jsx; useSpellCastExecutor maps
// 'tashasLaughter' → 'tashasLaughterModal'), expiration sweep (clearExpirationEffects.test.js), and
// the disk rows in BOTH rulesets — canonical straight-apostrophe "Tasha's Hideous Laughter",
// dc_type WIS (the saveType:'WIS' below is disk-faithful), level 1 (5e pinned by
// spells5eSrdAudit.test.js; the legacy bare 'Hideous Laughter' twin is retired from disk, so only
// the canonical name ever reaches the service).
//
// The function's entire logic is two || coercion ladders (saveDc = metaCtx.spellSaveDc || card
// saveDc || 8 + (proficiency || 2); spellSlotLevel = metaCtx.slotLevel || spell.level — Class A
// B5-13: both-nullish refuses loudly, no `|| 1` fabrication) plus
// the #35 characters passthrough (metaCtx.characters || null — the roster-miss-not-immune
// degradation rides with it). At the
// caller boundary the top tier always wins (a resolved spellSaveDc is always merged in), so lower
// tiers are defensive — each distinct tier plus the no-throw floor is pinned exactly once below;
// falsy re-variants of a pinned tier path are deliberately not re-pinned. The name echo (no gate
// here — gate owner is triggerSpells.js) rides the envelope's toEqual, no separate test.
// metamagicHeighten is the
// sole NON-coerced field (false survives; its undefined default presence is pinned by the envelope
// key-set). Defensive-only input shapes are intentionally NOT pinned (0/false coercion flavors,
// undefined metaCtx/spell/playerStats throw pins): the sole caller structurally guarantees them.
//
// Zero-store/zero-dice/zero-log/zero-clock copy: the source has NO imports at all, so no store
// fakes, dice stubs, or log-byte pins apply; no mocks in this file. Input purity pinned via cloneDeep.

import { describe, it, expect, vi } from 'vitest';
import { cloneDeep } from 'lodash';
import { triggerTashasHideousLaughter } from './tashasHideousLaughterService.js';

describe('tashasHideousLaughterService', () => {
    const campaignName = 'TestCampaign';
    const mapName = 'testMap';
    const playerStats = {
        name: 'Wizard',
        spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 9 },
        proficiency: 4,
    };

    describe('full-set envelope bytes', () => {
        it('stamps the exact envelope key-sets and byte values, leaving every input pristine', async () => {
            // Synthetic level 2 (disk row is level 1) so the spellSlotLevel echo is distinguishable
            // from the `|| 1` default.
            const spell = { name: "Tasha's Hideous Laughter", level: 2, school: 'Enchantment' };
            const metaCtx = { spellSaveDc: 17 };
            const inputs = { spell, metaCtx, playerStats };
            const pristine = cloneDeep(inputs);

            const result = await triggerTashasHideousLaughter(spell, metaCtx, playerStats, campaignName, mapName);

            // toEqual ignores undefined-valued keys, so the exact key-set arrays below pin
            // metamagicHeighten's presence-with-undefined and the inert mapName passthrough.
            // characters is null here: this call supplies no roster on metaCtx (the #35
            // roster-transport face is pinned in its own describe below).
            expect(result).toEqual({
                type: 'modal',
                modalName: 'tashasLaughter',
                payload: {
                    action: { name: "Tasha's Hideous Laughter", automation: { type: 'tashas_laughter' } },
                    playerStats,
                    campaignName,
                    saveType: 'WIS',
                    saveDc: 17,
                    characters: null,
                    spellSlotLevel: 2,
                    metamagicHeighten: undefined,
                },
            });
            expect(Object.keys(result)).toEqual(['type', 'modalName', 'payload']);
            expect(Object.keys(result.payload)).toEqual([
                'action', 'playerStats', 'campaignName', 'saveType', 'saveDc', 'characters', 'spellSlotLevel', 'metamagicHeighten',
            ]);
            expect(Object.keys(result.payload.action)).toEqual(['name', 'automation']);
            expect(result.payload.playerStats).toBe(playerStats);
            expect(spell).toEqual(pristine.spell);
            expect(metaCtx).toEqual(pristine.metaCtx);
            expect(playerStats).toEqual(pristine.playerStats);
        });
    });

    describe('#35 roster transport (the modal inline condition-immunity gate input)', () => {
        it('a roster supplied on metaCtx rides the payload BY REFERENCE (the #1002 idiom — never cloned, never stamped back)', async () => {
            const roster = [{ name: 'RosterEscort', rules: '2024', immunities: ['prone'] }];
            const metaCtx = { spellSaveDc: 17, characters: roster };
            const pristine = cloneDeep(metaCtx);

            const result = await triggerTashasHideousLaughter(
                { name: "Tasha's Hideous Laughter", level: 1 }, metaCtx, playerStats, campaignName, mapName,
            );

            expect(result.payload.characters).toBe(roster); // same reference — the modal's gate consults the PLAYER face
            expect(metaCtx).toEqual(pristine); // caller purity: the service never mutates the caller's metaCtx
        });
    });

    describe('saveDc ladder (the live tiers are book-true; a corrupt row refuses loudly — Class A, gated item 2)', () => {
        it.each([
            // [metaCtx, stats, expected, why]
            [{ spellSaveDc: 18 }, playerStats, 18, 'LIVE tier: caller-computed spellSaveDc beats the card DC'],
            [{}, playerStats, 15, 'defensive card tier: spellAbilities.saveDc'],
        ])('saveDc tier: metaCtx=%j stats=%j → %i (%s)', async (metaCtx, stats, expected) => {
            const result = await triggerTashasHideousLaughter(
                { name: "Tasha's Hideous Laughter", level: 1 }, metaCtx, stats, campaignName, mapName,
            );
            expect(result.payload.saveDc).toBe(expected);
        });

        it.each([
            // [metaCtx, stats, why] — the retired `|| 8 + (proficiency || 2)` rung
            // FABRICATED a DC on a corrupt row; the builder caches saveDc for
            // EVERY spellcaster, so absence (or a corrupt 0) is corrupt-only.
            [{}, { name: 'Wizard', proficiency: 3 }, 'no card DC — the retired `8 + proficiency` rung fabricated 11'],
            [{}, { name: 'Wizard' }, 'missing proficiency — the retired `8 + 2` rung fabricated 10'],
        ])('saveDc corrupt row: metaCtx=%j stats=%j refuses a fabricated DC (%s)', async (metaCtx, stats) => {
            await expect(triggerTashasHideousLaughter(
                { name: "Tasha's Hideous Laughter", level: 1 }, metaCtx, stats, campaignName, mapName,
            )).rejects.toThrow("spell save DC is required for Tasha's Hideous Laughter");
        });
    });

    describe('spellSlotLevel ladder (Class A B5-13: both-nullish refuses; modal scales maxTargets from it)', () => {
        it.each([
            // [metaCtx, spellLevel, expected, why]
            [{ slotLevel: 5 }, 3, 5, 'metaCtx.slotLevel beats spell.level'],
            [{}, 3, 3, 'falls back to spell.level'],
            [{}, 0, 0, 'spell.level 0 flows as the real level 0 (no fabricated default)'],
        ])('metaCtx=%j spell.level=%s → spellSlotLevel=%i (%s)', async (metaCtx, level, expected) => {
            const result = await triggerTashasHideousLaughter(
                { name: "Tasha's Hideous Laughter", level }, metaCtx, playerStats, campaignName, mapName,
            );
            expect(result.payload.spellSlotLevel).toBe(expected);
        });

        // Class A B5-13 slot guard: both sources nullish -> LOUD refusal (the retired
        // `|| 1` tail fabricated a slot level for a corrupt row; the modal would scale
        // maxTargets from it).
        it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            await expect(triggerTashasHideousLaughter(
                { name: "Tasha's Hideous Laughter" }, {}, playerStats, campaignName, mapName,
            )).rejects.toThrow("slot level is required for Tasha's Hideous Laughter");
            expect(consoleSpy).toHaveBeenCalledWith('[tashasHideousLaughterService] triggerTashasHideousLaughter: slot level is missing (metaCtx.slotLevel and spell.level)');
        });
    });

    describe('metamagicHeighten passthrough (the sole non-||-coerced field)', () => {
        it('passes false through untouched (its undefined default presence is pinned by the envelope test)', async () => {
            const result = await triggerTashasHideousLaughter(
                { name: "Tasha's Hideous Laughter", level: 1 },
                { metamagicHeighten: false },
                playerStats,
                campaignName,
                mapName,
            );

            expect(result.payload.metamagicHeighten).toBe(false);
        });
    });
});
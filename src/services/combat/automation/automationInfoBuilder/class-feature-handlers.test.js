// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// ── class-feature-handlers unit lane (#2096 — hidden module) ──────────────
// Aggregated internally by misc.js into the facade DISPATCH (#2093 family
// map; ~250 types, zero collisions). THIS lane invokes these four handlers
// directly — facade delegation for every registered type is already pinned
// generically in automationInfoBuilder.test.js, so nothing is re-routed
// through buildAttackInfo here. Successor sibling hidden-modules core-handlers
// #2101/#2102 cover the co-resident coreHandlers map — distinct maps, distinct
// types; do not blur the lanes.
//
// S45 dead-builder removal (fixpass#1130, Class E — 2026-12-22): the
// 'arcane_ward' and 'projected_ward' builder entries were DELETED from
// class-feature-handlers.js (production-unreachable — the collector's
// SPECIAL_AUTOMATIONS intercept owns both ward row families before
// buildAttackInfo; the arcane_ward builder was keyed on a direct type no disk
// row carries). Their describes below were deleted WITH the faces — the live
// ward rows stay pinned by the automationCollector.coverage/types lanes
// (the SPECIAL_AUTOMATIONS homes), and the misc.test.js liveness floor counts
// the post-deletion map size. Evidence: the deletion comment in
// class-feature-handlers.js + the fixpass#1130 report.
//
// Disciplines:
//   • Exact toEqual full-envelopes (toMatchObject banned class).
//   • Hardcoded-field-probes: custom values cannot be shadowed by defaults.
//   • Verbatim disk where feature-sourced: telekinetic_shove automation copied
//     verbatim from public/data/2024/feats.json [63].benefits[2]; animal_aspect
//     and arcane_ward_bonus_action verbatim from
//     public/data/2024/classes.json.
//   • Synthetic fixtures are labeled machinery-tests-only, not content.
//   • Every branch of a filter/ternary is proven discriminating — the legacy
//     "casting_time '1 bonus action' → bonus_action" row folded: it passed
//     with the whole derivation block deleted (identical fallback default).
//
// Consumers (distinct modules, not overlap): execution lanes live in
// services/automation/handlers/feats/telekineticShoveHandler.js,
// …/class-wizard/arcaneWardHandler.js, and …/class-other/giantAncestryHandler.js
// (clouds_jaunt). Collector lanes for passive-rule arcane_ward /
// projected_ward rows: automationCollector.* (#2082). No clocks here; all
// handlers are pure (feature, playerStats) → envelope.
//
// clouds_jaunt has NO disk-sourced automation of this type (races.json ships
// Cloud's Jaunt as type 'teleport') — only custom user-created features reach
// this handler, so its fixtures are synthetic shape tests of the machinery.
import { describe, it, expect, vi } from 'vitest'
import { classFeatureHandlers } from './class-feature-handlers.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

// ── telekinetic_shove ────────────────────────────────────────────────

describe('classFeatureHandlers – telekinetic_shove', () => {
    it('builds the full envelope from verbatim feats.json Telekinetic automation', () => {
        // Verbatim: public/data/2024/feats.json [63].benefits[2].automation
        const auto = {
            type: 'telekinetic_shove',
            saveType: 'STR',
            saveDc: 'ability',
            saveAbility: 'INT',
            range: '30',
            pushDistance: 5,
            action: 'bonus_action',
            casting_time: '1 bonus action'
        }
        const result = classFeatureHandlers.telekinetic_shove(
            makeFeature(auto, 'Telekinetic Shove'), BASE_STATS)
        // saveDc "ability": 8 + INT mod (1) + proficiency (3) = 12
        expect(result).toEqual({
            type: 'telekinetic_shove',
            name: 'Telekinetic Shove',
            saveType: 'STR',
            saveDc: 12,
            saveAbility: 'INT',
            range: '30',
            pushDistance: 5,
            action: 'bonus_action',
            casting_time: '1 bonus action',
            hasAutomation: true
        })
    })

    // The 'ability' leg (8 + mod + prof) is pinned by the verbatim envelope
    // test above (saveDc 12) and FT-094 below (saveDc 13) — the former
    // duplicate row here was REMOVED as redundant (same execution path +
    // calc). These rows pin the else-leg declared-value contract (fixpass#629).
    it.each([
        ['explicit numeric passes through', { saveDc: 15 }, 15],
        // fixpass#629 cluster contract: declared numeric 0 rides through
        // (the #495 buildSaveDc contract — the old `|| 10` collapsed it);
        // MUTANT: reverting the else-leg reddens this + the null pin below.
        ['declared numeric 0 rides through (#495)', { saveDc: 0 }, 0],
        ['missing saveDc renders null — no fabricated DC (fixpass#629)', {}, null]
    ])('saveDc declared-value contract: %s', (_label, automation, expectedDc) => {
        // pushDistance: 5 + saveType/range/casting_time mirror the disk row
        // (fixpass#1226/#1229 — the builder's honest-null guards console.error a
        // row that authors none; these are saveDc-derivation machinery probes,
        // not face probes).
        const result = classFeatureHandlers.telekinetic_shove(
            makeFeature({ type: 'telekinetic_shove', pushDistance: 5, saveType: 'STR', range: '30', casting_time: '1 bonus action', ...automation }), BASE_STATS)
        expect(result.saveDc).toBe(expectedDc)
    })

    it('FT-094: ASI chosen for the Telekinesis feat overrides static saveAbility', () => {
        const feature = makeFeature({
            type: 'telekinetic_shove',
            saveDc: 'ability',
            saveAbility: 'INT',
            // pushDistance + saveType/range/casting_time mirror the disk row
            // (fixpass#1226/#1229 — machinery probe; the honest-null guards
            // console.error rows that author none).
            pushDistance: 5,
            saveType: 'STR',
            range: '30',
            casting_time: '1 bonus action'
        })
        const stats = {
            ...BASE_STATS,
            featAbilityChoices: { 'Telekinesis-0': { assignment: 'CHA' } }
        }
        const result = classFeatureHandlers.telekinetic_shove(feature, stats)
        expect(result.saveAbility).toBe('CHA')
        // 8 + CHA mod (2) + prof (3) = 13, not the INT-based 12
        expect(result.saveDc).toBe(13)
    })

    it.each([
        ['casting_time 1 action derives action', { casting_time: '1 action' }, 'action'],
        ['explicit action beats casting_time', { action: 'action', casting_time: '1 bonus action' }, 'action'],
        ['unmatched casting_time falls back to bonus_action', { casting_time: '1 reaction' }, 'bonus_action']
    ])('action derivation: %s', (_label, automation, expectedAction) => {
        // pushDistance: 5 + saveType/range mirror the disk row (fixpass#1226/
        // #1229 — machinery probe, not a face probe; the honest-null guards
        // console.error rows that author none; casting_time rides each probe's
        // automation).
        const result = classFeatureHandlers.telekinetic_shove(
            makeFeature({ type: 'telekinetic_shove', pushDistance: 5, saveType: 'STR', range: '30', ...automation }), BASE_STATS)
        expect(result.action).toBe(expectedAction)
    })

    // fixpass#1226 face (b2) — B5-13 / charter Class A: the old `|| 5` tail
    // FABRICATED a 5 ft push distance for a row that authored no valid
    // pushDistance. Census: the sole disk producer (2024/feats.json
    // Telekinesis benefits[2].automation, pushDistance: 5 — the feat's book
    // distance "or be moved 5 feet toward or away from you") authors the
    // field, so the tail was corrupt-only. The builder is a pure collector
    // (no popup face): honest null + loud console.error (the starry/reaction
    // builder-guard family idiom); the apply-side refusal is
    // telekineticShoveHandler's guard (same fixpass, face (b1)).
    it.each([
        ['missing', {}, undefined],
        ['zero', { pushDistance: 0 }, 0],
        ['non-numeric', { pushDistance: '5 ft' }, '5 ft']
    ])('corrupt row — pushDistance %s → honest null + loud console.error, never a fabricated 5 (B5-13 / fixpass#1226 face (b2))', (_label, autoOverrides, echoed) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        // saveType/range/casting_time mirror the disk row (fixpass#1229 — the
        // face-(f3) guards console.error rows that author none; this probe pins
        // the pushDistance face only).
        const result = classFeatureHandlers.telekinetic_shove(
            makeFeature({ type: 'telekinetic_shove', saveType: 'STR', range: '30', casting_time: '1 bonus action', ...autoOverrides }, 'Telekinetic Shove'), BASE_STATS)
        expect(result.pushDistance).toBe(null)
        expect(errorSpy).toHaveBeenCalledWith(
            '[classFeatureHandlers] Builder: telekinetic_shove feature "Telekinetic Shove" authors no valid automation.pushDistance — passing the honest null through, refusing to fabricate a 5 ft distance:',
            echoed)
        errorSpy.mockRestore()
    })

    // fixpass#1229 face (f3) — B5-13 / charter Class A: the builder's
    // `|| 'STR'` / `|| '30'` / `|| '1 bonus action'` tails FABRICATED
    // save-type / range / casting-time faces for a corrupt row. Census: the
    // sole disk producer (2024/feats.json Telekinesis benefits[2].automation —
    // saveType "STR" :3154, range "30" :3157, casting_time "1 bonus action"
    // :3160) authors all three, so the tails were corrupt-only → honest null +
    // loud console.error (the resolveValidatedShoveStringFaces helper; the
    // apply-side refusal is telekineticShoveHandler's guard, face (f1)). Each
    // probe declares the OTHER faces valid so exactly one guard fires; the
    // empty-string row proves the trim() leg (a bare typeof check would pass '').
    it.each([
        ['saveType missing', { saveType: undefined }, 'saveType', 'a save type', undefined],
        ['saveType empty string', { saveType: '' }, 'saveType', 'a save type', ''],
        ['range missing', { range: undefined }, 'range', 'a range', undefined],
        ['casting_time missing', { casting_time: undefined }, 'casting_time', 'a casting time', undefined]
    ])('corrupt row — %s → honest null + loud console.error, never fabricated (B5-13 / fixpass#1229 face (f3))', (_label, autoOverrides, field, fieldLabel, echoed) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        const result = classFeatureHandlers.telekinetic_shove(
            makeFeature({ type: 'telekinetic_shove', pushDistance: 5, saveType: 'STR', range: '30', casting_time: '1 bonus action', ...autoOverrides }, 'Telekinetic Shove'), BASE_STATS)
        expect(result[field]).toBe(null)
        expect(errorSpy).toHaveBeenCalledWith(
            `[classFeatureHandlers] Builder: telekinetic_shove feature "Telekinetic Shove" authors no valid automation.${field} — passing the honest null through, refusing to fabricate ${fieldLabel}:`,
            echoed)
        errorSpy.mockRestore()
    })
})

// ── arcane_ward ── REMOVED with the builder entry (S45 dead-builder
// removal, fixpass#1130 — the collector's SPECIAL_AUTOMATIONS intercept owns
// the passive_rule+effect 'arcane_ward' rows before buildAttackInfo; the
// builder was keyed on a direct type no disk row carries). Live row shapes:
// automationCollector.coverage.test.js / automationCollector.types.test.js.

// ── arcane_ward_bonus_action ─────────────────────────────────────────

describe('classFeatureHandlers – arcane_ward_bonus_action', () => {
    it.each([
        ['verbatim classes.json casting_time',
            { casting_time: '1 bonus action' }, 'Arcane Ward - Bonus Action Restore',
            { type: 'arcane_ward_bonus_action', name: 'Arcane Ward - Bonus Action Restore', action: 'bonus_action', casting_time: '1 bonus action', hasAutomation: true }],
        ['custom casting_time passes through',
            { casting_time: '1 reaction' }, 'Test Feature',
            { type: 'arcane_ward_bonus_action', name: 'Test Feature', action: 'bonus_action', casting_time: '1 reaction', hasAutomation: true }]
    ])('envelope: %s', (_label, automation, name, expected) => {
        // Row 1 verbatim from public/data/2024/classes.json Wizard lv3.
        // action is hardcoded bonus_action — custom casting_time cannot change it.
        const result = classFeatureHandlers.arcane_ward_bonus_action(
            makeFeature({ type: 'arcane_ward_bonus_action', ...automation }, name),
            BASE_STATS)
        expect(result).toEqual(expected)
    })

    // fixpass#1229 face (f3) — B5-13 / charter Class A: the `|| '1 bonus
    // action'` tail FABRICATED a casting time for a corrupt row. Census: the
    // sole disk producer (2024/classes.json Wizard lv3 "Arcane Ward - Bonus
    // Action Restore", :13293) authors casting_time: "1 bonus action", so the
    // tail was corrupt-only → honest null + loud console.error (this family's
    // builder-guard idiom). The empty-string row proves the trim() leg of the
    // inline guard — a typeof-only simplification would pass '' silently
    // (same probe discipline as the telekinetic_shove string-face guard
    // above; the missing row alone cannot discriminate it).
    it.each([
        ['missing', {}, undefined],
        ['empty string', { casting_time: '' }, '']
    ])('corrupt row — casting_time %s → honest null + loud console.error, never fabricated (B5-13 / fixpass#1229 face (f3))', (_label, autoOverrides, echoed) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        const result = classFeatureHandlers.arcane_ward_bonus_action(
            makeFeature({ type: 'arcane_ward_bonus_action', ...autoOverrides }, 'Test Feature'),
            BASE_STATS)
        expect(result.casting_time).toBe(null)
        expect(errorSpy).toHaveBeenCalledWith(
            '[classFeatureHandlers] Builder: arcane_ward_bonus_action feature "Test Feature" authors no valid automation.casting_time — passing the honest null through, refusing to fabricate a casting time:',
            echoed)
        errorSpy.mockRestore()
    })
})

// ── projected_ward ── REMOVED with the builder entry (S45 dead-builder
// removal, fixpass#1130 — the collector intercepts EVERY projected_ward row
// via SPECIAL_AUTOMATIONS before buildAttackInfo; the live reaction lane runs
// collector → CharReactions → HANDLER_MAP['projected_ward'] runtime handler).
// Live row shapes: automationCollector.coverage.test.js /
// automationCollector.types.test.js.

// ── animal_aspect ────────────────────────────────────────────────────

describe('classFeatureHandlers – animal_aspect', () => {
    it.each([
        ['verbatim classes.json Aspect of the Wilds',
            { options: ['Owl', 'Panther', 'Salmon'], casting_time: 'passive' },
            { type: 'animal_aspect', name: 'Aspect of the Wilds', options: ['Owl', 'Panther', 'Salmon'], casting_time: 'passive', hasAutomation: true }],
        ['missing fields default to empty (synthetic custom-feature shape)',
            {},
            { type: 'animal_aspect', name: 'Test Feature', options: [], casting_time: '', hasAutomation: true }]
    ])('envelope: %s', (_label, automation, expected) => {
        // Row 1 verbatim from public/data/2024/classes.json Druid lv6.
        const result = classFeatureHandlers.animal_aspect(
            makeFeature({ type: 'animal_aspect', ...automation }, expected.name), BASE_STATS)
        expect(result).toEqual(expected)
    })
})

// ── clouds_jaunt (custom-feature lane — synthetic fixtures) ─────────

describe('classFeatureHandlers – clouds_jaunt', () => {
    it.each([
        ['defaults with automation passthrough',
            { type: 'clouds_jaunt' },
            { type: 'clouds_jaunt', name: 'Test Feature', distance: '30 ft', range: '30_ft', uses: null, recharge: 'long_rest', casting_time: '1 bonus action', automation: { type: 'clouds_jaunt' }, hasAutomation: true }],
        ['custom distance/range/uses/recharge/casting_time pass through',
            { type: 'clouds_jaunt', distance: '60 ft', range: '60_ft', uses: 3, recharge: 'short_rest', casting_time: '1 action' },
            { type: 'clouds_jaunt', name: 'Test Feature', distance: '60 ft', range: '60_ft', uses: 3, recharge: 'short_rest', casting_time: '1 action', automation: { type: 'clouds_jaunt', distance: '60 ft', range: '60_ft', uses: 3, recharge: 'short_rest', casting_time: '1 action' }, hasAutomation: true }]
    ])('envelope: %s', (_label, automation, expected) => {
        // Synthetic fixtures: no disk data ships type 'clouds_jaunt'
        // (races.json Cloud's Jaunt is type 'teleport') — custom-created
        // features only; these rows test envelope machinery, not content.
        const result = classFeatureHandlers.clouds_jaunt(
            makeFeature(automation), BASE_STATS)
        expect(result).toEqual(expected)
    })
})

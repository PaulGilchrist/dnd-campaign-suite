// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-004: Commanding Presence reaction row never rendered — DISPATCH had no
// combat_superiority_commanding_presence_reaction entry, so the collector's
// `if (!info) continue` dropped the feature before it reached automation.reactions.
// The router already mapped the type to reactions; only the builder was missing.
// Envelope values anchored to the public/data/2024/maneuvers.json disk row
// (WIS save, disadvantage_next_attack until_end_of_next_turn, 30_ft). saveAbility
// is B2-7 CONVERTED (owner ruling 2026-12-20): the row authors the 2024 class-data
// shape ["STR", "DEX"] (classes.json Combat Superiority — the disk maneuver row
// authors NO saveAbility; the DC ability comes from the class feature), and the
// builder resolves it to the higher modifier via the canonical combat_superiority
// helpers — BASE_STATS STR +4 beats DEX +2, so the envelope rides 'STR'. The
// retired 'CHA' lane constant contradicted the data.
// Routing breadth lives in automationCollector.types.test.js, but that matrix has no
// row for this type — test 3 pins this lane's bucket exclusivity end-to-end.
import { describe, it, expect } from 'vitest'
import { combatSuperiorityHandlers } from './combatSuperiority.js'
import { collectAutomationFromFeatures } from '../automationCollector.js'
import { BASE_STATS } from '../automationInfoBuilder.test-utils.js'

const FEATURE_NAME = 'Commanding Presence (Reaction)'
const MINIMAL_NAME = 'X (Reaction)'
const DESCRIPTION = 'When a creature you can see within 30 feet makes an ability check, you can expend one superiority die...'

// Automation shape as authored from the disk row (plus the dispatch type).
const AUTO = {
    type: 'combat_superiority_commanding_presence_reaction',
    maneuverName: 'Commanding Presence',
    reactionSaveType: 'WIS',
    reactionEffect: 'disadvantage_next_attack',
    reactionDuration: 'until_end_of_next_turn',
    reactionRange: '30_ft',
    saveAbility: ['STR', 'DEX'],
}

// Builder output is exactly these 11 keys — the collector pushes the info
// verbatim, so the same envelope re-anchors the routed row. saveAbility is the
// RESOLVED pick (B2-7): BASE_STATS STR +4 > DEX +2 → 'STR'.
const FULL_ENVELOPE = {
    type: 'combat_superiority_commanding_presence_reaction',
    name: FEATURE_NAME,
    description: DESCRIPTION,
    maneuverName: 'Commanding Presence',
    reactionSaveType: 'WIS',
    reactionEffect: 'disadvantage_next_attack',
    reactionDuration: 'until_end_of_next_turn',
    reactionRange: '30_ft',
    saveDc: 'ability',
    saveAbility: 'STR',
    hasAutomation: true,
}

function builder(feature) {
    return combatSuperiorityHandlers.combat_superiority_commanding_presence_reaction(feature, BASE_STATS)
}

describe('MN-004 combat_superiority_commanding_presence_reaction builder', () => {
    it('builds the exact disk-row envelope and a baked numeric saveDc never survives', () => {
        // MN-020: saveDc is hardcoded to the 'ability' token — collect-time numeric DCs
        // bake before ability .bonus folds, so even a poisoned input DC must not pass.
        const feature = { name: FEATURE_NAME, description: DESCRIPTION, automation: { ...AUTO, saveDc: 19 } }
        expect(builder(feature)).toEqual(FULL_ENVELOPE)
    })

    it('custom rows read every reaction field from automation; a minimal row rides undefined with no fabricated defaults', () => {
        const custom = builder({
            name: 'Maneuver X (Reaction)',
            description: 'custom desc',
            automation: {
                ...AUTO,
                maneuverName: 'Maneuver X',
                reactionSaveType: 'INT',
                reactionEffect: 'frightened',
                reactionDuration: '1_minute',
                reactionRange: '60_ft',
                saveAbility: 'WIS',
            },
        })
        expect(custom).toEqual({
            ...FULL_ENVELOPE,
            name: 'Maneuver X (Reaction)',
            description: 'custom desc',
            maneuverName: 'Maneuver X',
            reactionSaveType: 'INT',
            reactionEffect: 'frightened',
            reactionDuration: '1_minute',
            reactionRange: '60_ft',
            // B2-7: a row authoring a single-ability set resolves to that member
            // (pickBestSaveAbility over ['WIS'] — the modifier is moot for one).
            saveAbility: 'WIS',
        })

        // Minimal automation — the BATCH 4 (owner ruling 2026-12-19) verdicts on
        // one face: maneuverName rides VERBATIM (the retired `|| feature.name`
        // fallback fabricated the display name "… (Reaction)", which is not a
        // maneuvers.json row name — the dispatcher refuses a missing name before
        // any pay), reactionEffect has NO builder default (#802, no-fallback law:
        // a missing token rides through as exactly undefined to the W16(a) guard,
        // pinned in commandingPresenceReaction.mn004.test.js), and the sibling
        // reaction fields keep their rules-defined constants (2024 PHB Commanding
        // Presence: WIS save / 30_ft / until_end_of_next_turn — STAY+documented).
        // B2-7: saveAbility rides the EXISTING resolveSaveAbility default (['STR'] —
        // the one canonical shape shared with the combat_superiority handler, not a
        // new fallback) resolved against BASE_STATS → 'STR' (STR +4).
        const minimal = builder({ name: MINIMAL_NAME, automation: { type: AUTO.type } })
        expect(minimal).toEqual({
            ...FULL_ENVELOPE,
            reactionEffect: undefined,
            name: MINIMAL_NAME,
            description: '',
            maneuverName: undefined,
        })
        expect('reactionEffect' in minimal).toBe(true)
        expect(minimal.reactionEffect).toBeUndefined()
        expect('maneuverName' in minimal).toBe(true)
        expect(minimal.maneuverName).toBeUndefined()
    })

    it('collector keeps the row, routes it into automation.reactions and nowhere else, envelope intact', () => {
        const automation = collectAutomationFromFeatures(
            [{ name: FEATURE_NAME, description: DESCRIPTION, automation: AUTO }],
            BASE_STATS,
        )
        // Bucket exclusivity derived from the collector's ACTUAL result keys —
        // a future bucket that starts receiving this row fails here instead of
        // slipping past a hand-enumerated list.
        const bucketsCarryingRow = Object.entries(automation)
            .filter(([, rows]) => rows.some(r => r.type === AUTO.type))
            .map(([bucket]) => bucket)
        expect(bucketsCarryingRow).toEqual(['reactions'])
        // Same envelope as the direct builder call — the collector stamps nothing.
        expect(automation.reactions).toEqual([FULL_ENVELOPE])
    })
})

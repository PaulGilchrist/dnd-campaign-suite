// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// S252 F1 census — the combat_superiority_declaration row lane (the
// MN-002 family pattern: #2082 grant_attack, #2083 movement/skill_check —
// inherit for the next row type). The 2014 Lunging Attack declaration row
// (maneuvers.js synthesis shape) must survive the collector (`if (!info)
// continue` — the builder-gap family), land in specialActions (the router),
// and render CLICKABLE (INTERACTIVE_HANDLER_TYPES — the inert-<b>-text family).
// Fixture mirrors the maneuvers.js synthesis shape for the disk row
// (public/data/maneuvers.json Lunging Attack — S252 F1 migration:
// trigger melee_weapon_attack_declaration + declarationReachFeet 5).
//
// ── Combat-superiority collector family lane map (S252 F1 seat) ──
// • Producer synthesis (processManeuvers → feature row): maneuvers.test.js.
// • Builder envelope + route placement + interactive gate: THIS file (there
//   is no separate builder-unit file for the declaration handler — the
//   collector's exact-envelope pin IS the builder-seam pin here).
// • Executor gates (declareManeuverForAttack stamp/spend/consume + corrupt
//   row): maneuverDeclaration.test.js. Interactive-negative siblings
//   (bonus_action/reaction rows) live in the movement/grantAttack collector
//   files — do not duplicate them here.
import { describe, it, expect } from 'vitest'
import { collectAutomationFromFeatures } from './automationCollector.js'
import { isInteractiveAutomation } from './automationService.js'
import { makePlayerStats } from './automationService.test-utils.js'

const ps = makePlayerStats()

const lungingDeclaration = {
    name: 'Lunging Attack',
    description: 'When you make a melee weapon attack on your turn, you can expend one superiority die to increase your reach for that attack by 5 feet.',
    automation: {
        type: 'combat_superiority_declaration',
        maneuverName: 'Lunging Attack',
        trigger: 'melee_weapon_attack_declaration',
        declarationReachFeet: 5,
        dieExpression: 'superiority_die',
        hasAutomation: true,
    },
    hasAutomation: true,
}

describe('collectAutomationFromFeatures – combat_superiority_declaration row (S252 F1)', () => {
    it('collects the declaration row into specialActions with the exact builder envelope and renders it clickable', () => {
        const result = collectAutomationFromFeatures([lungingDeclaration], ps)
        // The MN-002 regression: the row used to be dropped entirely (empty
        // here) when the builder/router/interactive gates were missing;
        // routing is observed at the bucket level — routeAutomation runs
        // inside the collector, no direct re-invocation needed.
        expect(result.actions).toHaveLength(0)
        expect(result.specialActions).toEqual([{
            type: 'combat_superiority_declaration',
            name: 'Lunging Attack',
            description: 'When you make a melee weapon attack on your turn, you can expend one superiority die to increase your reach for that attack by 5 feet.',
            maneuverName: 'Lunging Attack',
            trigger: 'melee_weapon_attack_declaration',
            declarationReachFeet: 5,
            hasAutomation: true,
        }])
        // The merged Special Actions row carries the envelope as its
        // .automation — mergeAutomationSpecialActions (rules-helpers.js) wraps
        // each collected row as { name, description, automation: sa, ... };
        // handleCombatSuperiorityDeclaration reads action.automation.maneuverName
        // off it, and isInteractiveAutomation gates the clickable render.
        const mergedRow = { name: 'Lunging Attack', automation: result.specialActions[0] }
        expect(isInteractiveAutomation(mergedRow)).toBe(true)
    })

    // BATCH 4 no-fallback discipline pinned at the builder seam
    // (combatSuperiority.js:150-154): maneuverName rides VERBATIM — a
    // `|| feature.name` tail would fabricate a display name here (the mn004
    // reactionEffect twin pins the same law for the reaction handler). The
    // row still collects; the press-time dispatcher
    // (dispatchers.js handleCombatSuperiorityDeclaration) refuses a nameless
    // row before any pay — the collector never silently repairs it.
    it('keeps a missing maneuverName undefined — no feature.name fabrication', () => {
        const result = collectAutomationFromFeatures([{
            name: 'Lunging Attack',
            description: 'Corrupt row face — no maneuverName on the automation.',
            automation: {
                type: 'combat_superiority_declaration',
                trigger: 'melee_weapon_attack_declaration',
                declarationReachFeet: 5,
                hasAutomation: true,
            },
            hasAutomation: true,
        }], ps)
        expect(result.specialActions).toHaveLength(1)
        expect(result.specialActions[0].maneuverName).toBeUndefined()
        // The rest of the row rides intact — only the fabricated-name face is refused.
        expect(result.specialActions[0].trigger).toBe('melee_weapon_attack_declaration')
    })
})

// S252 F1 census — the combat_superiority_declaration row lane (the
// MN-002 family pattern: #2082 grant_attack, #2083 movement/skill_check —
// inherit for the next row type). The 2014 Lunging Attack declaration row
// (maneuvers.js synthesis shape) must survive the collector (`if (!info)
// continue` — the builder-gap family), land in specialActions (the router),
// and render CLICKABLE (INTERACTIVE_HANDLER_TYPES — the inert-<b>-text family).
// Fixture mirrors the maneuvers.js synthesis shape for the disk row
// (public/data/maneuvers.json Lunging Attack — S252 F1 migration:
// trigger melee_weapon_attack_declaration + declarationReachFeet 5).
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
        // .automation; handleCombatSuperiorityDeclaration reads
        // action.automation.maneuverName off it.
        const mergedRow = { name: 'Lunging Attack', automation: result.specialActions[0] }
        expect(isInteractiveAutomation(mergedRow)).toBe(true)
    })
})

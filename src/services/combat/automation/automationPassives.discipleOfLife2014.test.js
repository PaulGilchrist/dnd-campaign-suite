// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 18:06:22
// Lane: 2014 Disciple of Life — the bonus_healing consumption of the 2014
// Life-domain disk row (fixpass#1091 / S15; discovery #1084).
//
// Ticket contract: the 2014 PHB Life Domain feature "Disciple of Life"
// (level 1) — "Whenever you use a spell of 1st level or higher to restore hit
// points to a creature, the creature regains additional hit points equal to
// 2 + the spell's level" — is authored in public/data/classes.json
// (Cleric > subclasses 'Life' > class_levels[1] > features) carrying the SAME
// bonus_healing envelope the 2024 Life Domain major row carries
// (public/data/2024/classes.json majors — read-only reference; parity pinned
// below). Pre-fix the 2014 row was description-only, so a 2014 Life Domain
// cleric's healing spells received the bonus NOWHERE: the spell lane
// (spellCastService/execution/index.js resolveGenericHeal) fires the bonus
// ONLY off the collected passives, and the 2014 row never carried the
// mechanic. Book: 2014 PHB, Cleric, Life Domain.
//
// Real-lane proof — ZERO mocks, every module under test is the production
// module fed by the actual disk bytes:
//   classRules.getClass + getFeatures (character/classRules.js — the 2014
//   subclass-feature collection leg; the wizard persists disk subclass names
//   verbatim, WizardStepSubclass.jsx option value={sub.name}, so 'Life' is the
//   stored shape getClass resolves) → collectAutomationFromFeatures
//   (automationCollector.js; routePassiveRule lands passive_rule/bonus_healing
//   in passives AND specialActions) → resolveHealingBonusesWithDetails
//   (automationPassives.js healingPassiveContribution — the SAME resolver the
//   spell lane calls with the real slotLevel).
// Cited, never re-driven here: the spell-lane hub seam (resolveGenericHeal's
// call into the resolver — index.genericHealFortified.test.js owns it and
// mocks the oracle) and the feature-heal strip gate (healingHandler.js
// SPELL_ONLY_HEALING_BONUS_NAME — same 'Disciple of Life' name, so the 2014
// row stays spell-scoped exactly like the 2024 row; healingHandler.*.test.js).
// Family map: automationPassives.test.js (base lane) and
// automationPassives.fortifiedHealth.test.js (sibling resolver lane) — cited.
// Pure: no timers, no store writes, no network, no wall-clock.
import { describe, it, expect } from 'vitest'
import classes5e from '../../../../public/data/classes.json'
import classes2024 from '../../../../public/data/2024/classes.json'
import classRules from '../../character/classRules.js'
import { collectAutomationFromFeatures } from './automationCollector.js'
import { resolveHealingBonusesWithDetails } from './automationPassives.js'

// The envelope the 2024 Life Domain row carries (2024/classes.json majors,
// 'Life Domain' > 'Disciple of Life') — the 2014 row must mirror it exactly.
const ENVELOPE_VERBATIM = {
  type: 'passive_rule',
  effect: 'bonus_healing',
  bonusExpression: '2 + spell_slot_level',
  casting_time: 'passive',
}

const findDoL2014 = () => classes5e
  .find(c => c.name === 'Cleric')
  ?.subclasses?.find(s => s.name === 'Life')
  ?.class_levels?.flatMap(cl => cl.features ?? [])
  .find(f => f.name === 'Disciple of Life')

const findDoL2024 = () => classes2024
  .find(c => c.name === 'Cleric')
  ?.majors?.find(m => m.name === 'Life Domain')
  ?.features?.find(f => f.name === 'Disciple of Life')

// The REAL 2014 lane: disk Cleric + 'Life' subclass resolved through the
// production getClass, features through the production 5e getFeatures,
// automation through the production collector (the rules.js:497-513 allFeatures
// flatten + collect idiom).
const collectedLifeDomainCleric = (level = 1) => {
  const playerStats = {
    name: 'TestLifeCleric',
    rules: '5e',
    level,
    class: classRules.getClass(classes5e, { class: { name: 'Cleric', subclass: { name: 'Life' } } }),
  }
  const features = classRules.getFeatures(playerStats)
  const allFeatures = [
    ...features.actions,
    ...features.bonusActions,
    ...features.reactions,
    ...features.specialActions,
    ...features.characterAdvancement,
  ]
  playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats)
  return playerStats
}

describe('2014 Disciple of Life — disk row', () => {
  it('carries the bonus_healing envelope verbatim, mirroring the 2024 Life Domain row', () => {
    const dol2014 = findDoL2014()
    expect(dol2014, 'public/data/classes.json Cleric/Life/Disciple of Life row exists').toBeDefined()
    expect(dol2014.automation).toEqual(ENVELOPE_VERBATIM)
    // Cross-disk parity: the 2014 mirror matches the 2024 author byte-for-byte
    // (key order excluded) — drift on either side fails here.
    expect(findDoL2024()?.automation).toEqual(dol2014.automation)
  })
})

describe('2014 Disciple of Life — 5e collection lane', () => {
  it('a level-1 Life Domain cleric collects the DoL passive into passives AND specialActions', () => {
    const playerStats = collectedLifeDomainCleric(1)
    const dolPassives = playerStats.automation.passives.filter(p => p.name === 'Disciple of Life')
    expect(dolPassives).toHaveLength(1)
    expect(dolPassives[0].type).toBe('passive_rule')
    expect(dolPassives[0].effect).toBe('bonus_healing')
    expect(dolPassives[0].bonusExpression).toBe('2 + spell_slot_level')
    // routePassiveRule's bonus_healing leg double-pushes (automationRouter.js
    // :105-108) — the specialActions mirror is part of the contract.
    expect(playerStats.automation.specialActions.some(p => p.name === 'Disciple of Life')).toBe(true)
    // No stray bonus_healing contributor: DoL is the ONLY one at level 1.
    expect(playerStats.automation.passives.filter(p => p.effect === 'bonus_healing')).toHaveLength(1)
  })
})

describe('2014 Disciple of Life — spell-lane bonus resolution', () => {
  // The mirror pin: the resolver the spell lane calls (resolveGenericHeal →
  // resolveHealingBonusesWithDetails with the REAL slotLevel) applies 2 + slot
  // level from the 2014 disk row's expression. Exact totals/details — any
  // stray contributor or a fabricated slot level changes the numbers. Three
  // cases span the legal slot range (1 minimum, mid, 9 maximum); the resolver
  // is pure arithmetic, so intermediate slot levels are the same execution
  // path and add no confidence.
  it.each([
    [1, 3],
    [5, 7],
    [9, 11],
  ])('a 2014 Life Domain cleric casting at slot level %i heals +2+%i = %i', (slotLevel, expected) => {
    const playerStats = collectedLifeDomainCleric(1)
    const { totalBonus, details } = resolveHealingBonusesWithDetails(playerStats, { slotLevel })
    expect(totalBonus).toBe(expected)
    expect(details).toEqual([{ name: 'Disciple of Life', amount: expected }])
  })
})
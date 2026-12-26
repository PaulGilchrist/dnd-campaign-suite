// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ── MODIFIERS LANE: automationService-local evasion + save-proficiency rows ──
// AUDIT 2026-12-25: all 7 tests KEPT — every arm guards a distinct code path
// (empty/null input shapes, !feature?.automation, !auto continue, full stamp
// bytes, auto_reroll dominance, primary→fallback→exhausted chain, dedup) and
// this file is the ONLY real-transform owner repo-wide (siblings mock both
// functions; cla396 delegates here; core.test pins identity only). Stale
// line-number citations replaced with stable function names.
// Family split (automationService.*):
//   • THIS FILE — the ONLY owner of the transform bytes of the two local entry
//     points defined in automationService.js (not re-exports):
//       1. getEvasionEffects — evasion-row stamp: DEX default, saveType
//          uppercase, shareable/shareRange coerced, automation-array
//          flattening (exact-byte pins), plus #979 null-entry tolerance.
//       2. getAllSaveProficiencies — save-row collection: null→all-six quirk,
//          auto_reroll all-saves grant, save_proficiency primary→fallback
//          chain with class-save guard, save-name normalization, Set
//          dedup/order, plus null-entry tolerance.
//   • automationService.core.test.js — facade-surface pin exports the two
//     keys BY IDENTITY (wiring only; no transform coverage overlaps).
//   • rules.cla396-saveProficiencies.test.js — rules-root WIRING lane runs the
//     real getAllSaveProficiencies for one Iron Mind grant and explicitly
//     delegates transform bytes here (cite, never re-run).
//   • All other rules.* lanes mock both functions (vi.fn(() => [])) — no
//     transform coverage overlaps there.
// NO-CLOCK: pure static aggregation, zero timers, zero network, deterministic.
import { describe, it, expect } from 'vitest'

import {
  getEvasionEffects,
  getAllSaveProficiencies,
} from './automationService.js'
import { makeFeature, makePlayerStats } from './automationService.test-utils.js'

const ALL_SAVES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']

// ── getEvasionEffects (automationService.js) ──────────────────────────
describe('getEvasionEffects', () => {
  it('returns [] for null/undefined/empty input and for features without evasion automation', () => {
    expect(getEvasionEffects(null)).toEqual([])
    expect(getEvasionEffects(undefined)).toEqual([])
    expect(getEvasionEffects([])).toEqual([])
    expect(getEvasionEffects([
      { name: 'Passive', damageBonus: 2 },                          // no automation key
      makeFeature({ type: 'damage_bonus' }, 'Damage'),               // non-evasion type
    ])).toEqual([])
  })

  it('stamps every evasion row exactly — defaults, uppercase saveType, shareable/shareRange pass-through, array flattening, non-evasion skipped', () => {
    expect(getEvasionEffects([
      makeFeature({ type: 'evasion' }, 'Uncanny Dodge'),
      makeFeature({ type: 'passive_rule' }, 'Not Evasion'),
      makeFeature({ type: 'evasion', saveType: 'wisdom', shareable: true, shareRange: 30 }, 'Group Evasion'),
      makeFeature([
        { type: 'evasion', saveType: 'CON' },
        { type: 'damage_bonus' },
        { type: 'evasion', shareable: true, shareRange: 30 },
      ], 'Double Evasion'),
    ])).toEqual([
      { source: 'Uncanny Dodge', saveType: 'DEX', shareable: false, shareRange: 0 },
      { source: 'Group Evasion', saveType: 'WISDOM', shareable: true, shareRange: 30 },
      { source: 'Double Evasion', saveType: 'CON', shareable: false, shareRange: 0 },
      { source: 'Double Evasion', saveType: 'DEX', shareable: true, shareRange: 30 },
    ])
  })

  // #979: sparse automation arrays — the executor tolerates null entries
  // (src/services/automation/index.js executeHandler's actionable filter) and
  // isInteractiveAutomation guards the same shape. getEvasionEffects skips
  // null halves silently: no throw, non-matching subset returned.
  it('skips null automation entries silently — [null] alone and mixed [valid, null, valid] arms (#979)', () => {
    expect(getEvasionEffects([{ name: 'Sparse', automation: [null] }])).toEqual([])
    expect(getEvasionEffects([
      makeFeature({ type: 'evasion' }, 'Uncanny Dodge'),
      { name: 'Sparse', automation: [null] },
      null,
    ])).toEqual([
      { source: 'Uncanny Dodge', saveType: 'DEX', shareable: false, shareRange: 0 },
    ])
    expect(getEvasionEffects([
      makeFeature([
        { type: 'evasion' },
        null,
        { type: 'evasion', saveType: 'CON', shareable: true, shareRange: 30 },
      ], 'Mixed Evasion'),
    ])).toEqual([
      { source: 'Mixed Evasion', saveType: 'DEX', shareable: false, shareRange: 0 },
      { source: 'Mixed Evasion', saveType: 'CON', shareable: true, shareRange: 30 },
    ])
  })
})

// ── getAllSaveProficiencies (automationService.js) ────────────────────
describe('getAllSaveProficiencies', () => {
  it('grants all six saves when features is null/undefined, none when the list is empty', () => {
    expect(getAllSaveProficiencies(null)).toEqual(ALL_SAVES)
    expect(getAllSaveProficiencies(undefined)).toEqual(ALL_SAVES)
    expect(getAllSaveProficiencies([])).toEqual([])
  })

  it('auto_reroll granting saves: saving_throw grants all six in canonical order, other targets grant none, and reroll-all dominates combined rows', () => {
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'auto_reroll', target: 'saving_throw' }, 'Reroll All Saves'),
    ])).toEqual(ALL_SAVES)
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'auto_reroll', target: 'd20' }, 'Reroll D20'),
    ])).toEqual([])
    // reroll-all already owns all six — a co-resident save_proficiency adds nothing
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'auto_reroll', target: 'saving_throw' }, 'Reroll All'),
      makeFeature({ type: 'save_proficiency', saveType: 'Wisdom', fallbackTypes: ['Charisma'] }, 'Iron Mind'),
    ], makePlayerStats({ class: { name: 'Ranger', saving_throw_proficiencies: ['Dexterity'] } }))).toEqual(ALL_SAVES)
  })

  it('save_proficiency rows: case-normalized primary, fallback chain when class saves block, nothing when exhausted, combined+deduped across features', () => {
    // primary free → normalized grant, fallbacks unused
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'save_proficiency', saveType: 'wisdom', fallbackTypes: ['Intelligence', 'Charisma'] }, 'Iron Mind'),
    ])).toEqual(['Wisdom'])
    // no primary saveType → nothing granted
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'save_proficiency', fallbackTypes: ['Wisdom'] }, 'No Primary'),
    ])).toEqual([])
    // primary blocked by a class save → first unproficient fallback in order
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'save_proficiency', saveType: 'Wisdom', fallbackTypes: ['Intelligence', 'Charisma'] }, 'Iron Mind'),
    ], makePlayerStats({ class: { name: 'Ranger', saving_throw_proficiencies: ['Dexterity', 'Wisdom'] } }))).toEqual(['Intelligence'])
    // every option already proficient → nothing added
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'save_proficiency', saveType: 'Wisdom', fallbackTypes: ['Charisma'] }, 'No Fallback Left'),
    ], makePlayerStats({ class: { name: 'Paladin', saving_throw_proficiencies: ['Wisdom', 'Charisma'] } }))).toEqual([])
    // multiple features combine in order, deduped case-insensitively
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'save_proficiency', saveType: 'Wisdom' }, 'Iron Mind'),
      makeFeature({ type: 'save_proficiency', saveType: 'Charisma' }, 'Charm Mind'),
      makeFeature({ type: 'save_proficiency', saveType: 'wisdom' }, 'Second Iron Mind'),
    ])).toEqual(['Wisdom', 'Charisma'])
  })

  // Triage head #2 (#578 wave): sparse automation arrays — mirrors the #979
  // getEvasionEffects tolerance above. A sparse `automation: [null]` must not
  // TypeError here (the executor tolerates null entries and getEvasionEffects
  // skips them); valid halves still process. Deliberately unpinned before this
  // regression (pinning the crash would cement the bug).
  it('skips null automation entries silently — [null] alone and mixed [valid, null, valid] arms', () => {
    expect(getAllSaveProficiencies([{ name: 'Sparse', automation: [null] }])).toEqual([])
    expect(getAllSaveProficiencies([
      makeFeature({ type: 'auto_reroll', target: 'saving_throw' }, 'Reroll All Saves'),
      { name: 'Sparse', automation: [null] },
      null,
    ])).toEqual(ALL_SAVES)
    expect(getAllSaveProficiencies([
      makeFeature([
        { type: 'save_proficiency', saveType: 'wisdom' },
        null,
        { type: 'save_proficiency', saveType: 'Charisma', fallbackTypes: ['Intelligence'] },
      ], 'Mixed Saves'),
    ])).toEqual(['Wisdom', 'Charisma'])
  })
})

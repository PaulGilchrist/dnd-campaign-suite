// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-023 Avatar of Battle — disk-row-to-halving application lane.
// Ticket contract: the 'Avatar of Battle' feature's verbatim automation envelope
// (damageTypes B/P/S) halves matching damage at the compute seam
// (computeDamageAfterResistances, applyDamage.js).
// Byte-source: public/data/classes.json subclasses/class_levels/features (5e War
// Domain lv17) and public/data/2024/classes.json majors/features (2024 lv17) —
// exactly one hit per disk, pinned verbatim below (BY NAME #977). This is the
// ONLY test that loads the disk row, so a damageTypes regression (drop/rename/
// reorder in classes.json) fails CLA-023 here, not only in generic lanes.
// Re-driving the arithmetic against DISK-fed resistances is deliberate; the
// generic arithmetic itself (throw-guards, floor, case-fold, immunity-beats-
// resistance, multi-type scan) is owned by combat/applyDamage.helpers.test.js
// and is NOT re-driven here. Producer emit (getDamageResistances ungated) ->
// automationPassives.stormbornResistance.test.js; 2024 flattener envelope ->
// automationInfoBuilder/core-handlers.test.js ('resistance' handler case).
// The 5e prose qualifier 'from nonmagical weapons' (CLA-023) is NOW MODELED —
// owner ruling 2026-12-14 option C: a GM-advisory per-character runtime flag
// ('magicalWeaponAttacks' on the ATTACKER's store, the wrathOfTheSeaActive
// gate idiom) suppresses the 5e nonmagical-only halving at hit-resolution; the
// 2024 row stays ungated (the holder's `rules` provenance is the discriminator
// — the two disk rows carry identical automation envelopes). Gate: applyDamage.js
// suppressDeclaredMagicalWeaponResistances. Damage-seam regression faces ->
// applyDamage.cla023MagicalWeapons.test.js; GM declaration surface ->
// CreatureCard.magicalWeapons.test.jsx. Default-off keeps the ungated halving
// pinned below byte-identical (the opt-in law): the flag only ever REMOVES
// halving, never adds it.
// This pass: arithmetic table consolidated 5 -> 2 cases. The three B/P/S halving
// rows exercised ONE symmetric branch (applyDamage.js:60 resistances.some match ->
// floor) — they collapse into a single loop over the disk row's damageTypes, same
// per-type assertions in one test (self-maintaining if the disk array changes). The
// zero-damage row is dropped: 0 -> 0 is indistinguishable from passthrough and the
// pure-arithmetic seam has no zero-specific path to throw on (throw-guards and the
// multi-type scan are owned by applyDamage.helpers.test.js).
// Pure predicates: zero mocks, no timers, no network, no store (#791).
import { describe, it, expect } from 'vitest'
import classes5e from '../../../public/data/classes.json'
import classes2024 from '../../../public/data/2024/classes.json'
import { computeDamageAfterResistances } from './combat/applyDamage.js'

// Single canonical finder: collects every feature object with the exact name byte
// and an automation envelope, at any nesting (subclasses vs majors differ per disk).
function findAutomationByName(tree, name) {
  const hits = []
  ;(function walk(node) {
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (node && typeof node === 'object') {
      if (node.name === name && node.automation) hits.push(node.automation)
      Object.values(node).forEach(walk)
    }
  })(tree)
  return hits
}

const ENVELOPE_VERBATIM = {
  type: 'resistance',
  damageTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
  casting_time: 'passive',
}

describe('CLA-023 Avatar of Battle — disk row drives halving', () => {
  it.each([
    ['5e public/data/classes.json', classes5e],
    ['2024 public/data/2024/classes.json', classes2024],
  ])('%s carries exactly one Avatar of Battle row with the verbatim resistance envelope', (_label, disk) => {
    const envelopes = findAutomationByName(disk, 'Avatar of Battle')
    expect(envelopes).toHaveLength(1)
    expect(envelopes[0]).toEqual(ENVELOPE_VERBATIM)
  })

  // Resistances fed verbatim from the 5e disk row — the byte source the ticket owns.
  const resistances = findAutomationByName(classes5e, 'Avatar of Battle')[0].damageTypes

  it('every physical damage type on the disk row halves through the seam', () => {
    for (const dt of resistances) {
      expect(computeDamageAfterResistances(20, [dt], resistances, [])).toBe(10)
    }
  })

  it('non-matching type passes through untouched', () => {
    expect(computeDamageAfterResistances(20, ['Fire'], resistances, [])).toBe(20)
  })
})

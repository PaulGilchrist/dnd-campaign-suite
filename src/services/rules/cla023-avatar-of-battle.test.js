// @maintained-by-ai 2026-12-11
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
// This pass: 2 tests kept, arithmetic table 10 -> 5 rows. Dropped as owned by
// applyDamage.helpers.test.js: odd-floor, mixed first-match, lowercase incoming,
// Force/Radiant passthrough (same no-match branch as Fire). Zero-damage row
// renamed honestly: 0 -> 0 cannot distinguish halved from passthrough — it is a
// crash-guard (function must not throw on zero), not a halving proof.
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

  it.each([
    ['Bludgeoning halved', 20, ['Bludgeoning'], 10],
    ['Piercing halved', 20, ['Piercing'], 10],
    ['Slashing halved', 20, ['Slashing'], 10],
    ['non-matching type passes through untouched', 20, ['Fire'], 20],
    // 0 -> 0 holds with or without halving; this row guards against a future
    // throw/guard regression on zero damage, not against halving itself.
    ['zero damage resolves without error', 0, ['Bludgeoning'], 0],
  ])('%s: %i %j resolves to %i', (_label, rawDamage, damageTypes, expected) => {
    expect(computeDamageAfterResistances(rawDamage, damageTypes, resistances, [])).toBe(expected)
  })
})

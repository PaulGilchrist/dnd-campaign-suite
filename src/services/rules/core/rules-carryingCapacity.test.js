// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Carrying-capacity law lane for the fixed rules.js:395-405 facade + rules-core.js:21-23
// bundle wiring (#1251). Pre-fix the facade delegated to abilityCalc.getHitPoints on
// BOTH ternary branches, so every persisted character carried carryingCapacity === HP
// (disk evidence: HexWarlock.json computedStats carryingCapacity 73 === hitPoints 73 at
// STR totalScore 8 — RAW is 8 x 15 = 120 lb; #1348 regression anchor below).
//
// LAW bytes (public/data/ability-scores.json, Strength entry, imported not retyped #1362):
//   "Carrying Capacity. Your carrying capacity is your Strength score multiplied by 15."
//   "Push, Drag, or Lift. ... up to twice your carrying capacity (or 30 times your
//    Strength score)." — the push arm has no function API anywhere in the codebase
//    (grep-zero getPush/getMaxDuration), so it is located-but-unimplemented; the test
//    below pins the law-text presence only, never fabricated behavior.
//   "For each size category above Medium, double the creature's carrying capacity ...
//    For a Tiny creature, halve these weights." — carried by playerStats.sizeMultiplier
//    (core/carryingCapacity.js:7-8).
// 2024: no public/data/2024/ability-scores.json exists on disk; 2024 races.json cites
// the same capacity law only via Goliath Powerful Build ("count as one size larger when
// determining your carrying capacity", :668). House convention: BOTH abilityCalc rulesets
// re-export the identical carryingCapacity.js helper (identity-pinned at
// abilityCalc2024.test.js:341-346), so one shared implementation serves both branches.
//
// Coverage split: the direct-module formula lives in carryingCapacity.test.js, the
// re-export rows in abilityCalc.test.js / abilityCalc2024.test.js, and the mocked
// facade arg-routing in rules.test.js. THIS file owns the mockless facade lane: real
// module graph + disk law bytes + the bundle identity rules-core.test.js delegates here.
// No vi.mock: honest real-module graph through the facade.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import rules from '../rules.js';
import { getCarryingCapacity as getCarryingCapacity5e } from './abilityCalc.js';
import { getCarryingCapacity as getCarryingCapacity2024 } from './abilityCalc2024.js';

// Disk law: extract the multiplier from the actual 5e rules text, never retype it.
const abilityScoresDisk = JSON.parse(readFileSync(
  resolve(process.cwd(), 'public/data/ability-scores.json'), 'utf8'));
const strLaw = abilityScoresDisk.find((a) => a.full_name === 'Strength').description;
const LAW_MULTIPLIER = Number(
  (strLaw.match(/carrying capacity is your Strength score multiplied by (\d+)/i) || [])[1]);

function facadeCapacity(ruleset, strScore, sizeMultiplier) {
  return rules.getCarryingCapacity({
    rules: ruleset,
    abilities: [{ name: 'Strength', totalScore: strScore }],
    sizeMultiplier,
  });
}

describe('rules.getCarryingCapacity law table (facade -> real carryingCapacity.js)', () => {
  it('law multiplier 15 and the push arm are pinned by public/data/ability-scores.json bytes', () => {
    // Every expected value below derives from LAW_MULTIPLIER, so this disk pin is the
    // only assert that would fail if the JSON law bytes themselves were corrupted.
    expect(LAW_MULTIPLIER).toBe(15);
    expect(strLaw).toMatch(/Push, Drag, or Lift/i); // push arm located, unimplemented API
  });

  it('facade law table: STR x 15 (and x sizeMultiplier) through the real graph, both rulesets', () => {
    for (const ruleset of ['5e', '2024']) {
      // #1348 anchor: STR 8 -> 120 lb, NOT the pre-fix HP number (73 on HexWarlock).
      expect(facadeCapacity(ruleset, 8)).toBe(8 * LAW_MULTIPLIER);
      expect(facadeCapacity(ruleset, 20)).toBe(20 * LAW_MULTIPLIER); // high-end falsifier
    }
    // sizeMultiplier arms (shared implementation; one row per ruleset suffices):
    expect(facadeCapacity('5e', 15, 2)).toBe(450); // Powerful Build: one size larger doubles
    expect(facadeCapacity('2024', 10, 0.5)).toBe(75); // Tiny halves
  });

  it('facade bundle forwards the real shared re-export identity on both rulesets', () => {
    expect(rules.getSubModules({ rules: '5e' }, {}).abilityCalc.getCarryingCapacity)
      .toBe(getCarryingCapacity5e);
    expect(rules.getSubModules({ rules: '2024' }, {}).abilityCalc.getCarryingCapacity)
      .toBe(getCarryingCapacity2024);
  });
});

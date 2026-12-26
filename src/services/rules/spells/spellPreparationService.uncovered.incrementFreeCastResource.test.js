// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// ---------------------------------------------------------------------------
// spellPreparationService.uncovered.incrementFreeCastResource.test.js —
// incrementFreeCastResource (cast-cancel RESTORE lane): the uses_expression +
// usesMax SHARED branch of adjustActionFreeCastCounters under
// FREE_CAST_RESTORE_OPS, and nothing else. Three behavioral laws:
//   1) level-match below cap refunds exactly count+1 — cap source is usesMax
//      NOT uses; Number() coercion; falsy '' refunds as zero; no :0 swallow.
//   2) matched entry at/above cap, null/absent (?? usesMax coalesces to full),
//      or junk text ('two' -> NaN) writes NOTHING — and a matched deny still
//      BREAKS (a trailing latch that would refund survives untouched).
//   3) a non-matching pooled entry does not stop the scan: level mismatch
//      returns 'next' (counter never read), spell mismatch returns
//      'fallthrough' — either way a trailing recharge row refunds 0->1.
// CROSS-FILE DEDUP (do not re-pin here; owners per the sibling header map):
//   incrementFreeCastResource.test.js -> arcanum / favored-enemy / NR /
//     Bewitching / signature ledgers, recharge-row table, and the
//     featureLevel-null spell-match +1 (fey 'Summon Fey' 0->1)
//   shadowArts / shadowTouched .test.js -> per-spell restore lanes
//   arity-unify.test.js -> STATIC lock: every get/setRuntimeValue call site in
//     the source carries campaignName (subsumes runtime arity pins)
//   uncovered.prepareSpellCast.test.js -> CONSUME-side loop arms of the SAME
//     shared loop function (break law, case-exact type filter)
// Disk law: fixtures are real public/data rows (drift-throw), except the two
// DERIVED bytes no disk row carries today — spell 'level 1' + usesMax (zero
// rows match /level \d+/; cla229 precedent) — and the verbatim HexWarlock
// runtime instance row (test-campaign/HexWarlock.json:1367). NO-CLOCK
// (event-driven rollback seam). Campaign lockdown 'test-campaign'. MOCKS: the
// 5 boundary modules are import-side-effect isolation only (none is invoked on
// this call graph); the pure collaborators stay REAL.
// ---------------------------------------------------------------------------

import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn();
  return { setRuntimeValue, getRuntimeValue };
});
vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));
vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  addConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));
vi.mock('../../../services/ui/storage.js', () => ({ default: { set: vi.fn() } }));
vi.mock('../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve({})) }));

import { incrementFreeCastResource } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const PLAYER = 'TestWizard';
const CAMPAIGN = 'test-campaign';
const CLS2024 = 'public/data/2024/classes.json';
const FEATS2024 = 'public/data/2024/feats.json';

// Real-disk feature loader (sibling idiom): drift-throw, never fabricate bytes.
function diskFeature(file, autoPred) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  let found = null;
  const walk = (o) => {
    if (found || !o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o.automation && autoPred(o.automation)) { found = o; return; }
    Object.values(o).forEach(walk);
  };
  walk(data);
  if (!found) throw new Error(`disk drift: no matching automation row in ${file}`);
  return { name: found.name, ...JSON.parse(JSON.stringify(found.automation)) };
}

const feyEntry = diskFeature(CLS2024,
  a => a.type === 'fey_reinforcements' && a.spell === 'Summon Fey' && a.usesMax === 1);
const paladinEntry = diskFeature(CLS2024,
  a => a.type === 'free_spell' && a.spell === 'Divine Smite' && a.uses === 1 && a.recharge === 'long_rest');
const level1Disk = diskFeature(FEATS2024,
  a => a.type === 'free_spell' && a.spell === '' && a.uses === 1 && a.uses_expression === '1' && a.recharge === 'long_rest');

// The level-match arm has NO disk row, so the entry carries the two derived
// bytes the magic-initiate lane produces at runtime: spell 'level 1' (the
// parseFeatureSpellLevel shape) + usesMax as the cap source.
const LEVEL_KEY = '_Level_1_Spell_freeCastCount';
const structLevelEntry = { ...level1Disk, spell: 'level 1', usesMax: 2 };
// Verbatim runtime row frozen in public/campaigns/test-campaign/HexWarlock.json
// (:1367, magic initiate collector): recharge arm, no uses_expression/usesMax.
const TRAIL_KEY = '_Level_1_Spell_[Instance_1]_freeCastCount';
const trailingInstanceEntry = { type: 'free_spell', spell: 'Burning Hands', name: 'Level 1 Spell [Instance 1]', uses: 1, recharge: 'long_rest' };
const PALADIN_KEY = "_Paladin's_Smite_freeCastCount";

// `key in store` keeps explicit-null distinct from absent inbound (both
// coalesce identically in the source; the distinction is only in the byte).
function seed(store) {
  getRuntimeValue.mockImplementation((_player, key) => (key in store ? store[key] : undefined));
}

function makePlayerStats(entries) {
  return {
    name: PLAYER,
    class: { name: 'Wizard' },
    spellAbilities: {},
    automation: { actions: entries, bonusActions: [], specialActions: [], passives: [] },
  };
}

function cast(spellName, spellLevel, entries, store) {
  vi.clearAllMocks();
  seed(store || {});
  const stats = makePlayerStats(entries);
  const snapshot = JSON.stringify(stats);
  incrementFreeCastResource(PLAYER, spellName, spellLevel, stats, CAMPAIGN);
  expect(JSON.stringify(stats)).toBe(snapshot); // the restore lane never mutates the caster
}

describe('incrementFreeCastResource — uses_expression shared-branch restore arms', () => {
  it('level-match below cap refunds exactly count+1 — cap source is usesMax not uses, Number() coercion, falsy empty text refunds as zero, no :0 swallow', () => {
    // [stored, written]: 1->2 kills the uses-as-max mutant (the disk row carries
    // uses:1); '1'->2 Number-coerces to a NUMBER; ''->1 falsy text is NOT
    // swallowed by ??; 0->1 no :0-swallow.
    for (const [stored, next] of [[1, 2], ['1', 2], ['', 1], [0, 1]]) {
      cast('Burning Hands', 1, [structLevelEntry], { [LEVEL_KEY]: stored });
      expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, LEVEL_KEY, next, CAMPAIGN]]);
    }
  });

  it('matched entry at/above cap, null/absent (coalesce to full), or junk text writes NOTHING — and a matched deny still BREAKS (trailing latch survives)', () => {
    for (const stored of [2, null]) {
      cast('Burning Hands', 1, [structLevelEntry], { [LEVEL_KEY]: stored });
      expect(setRuntimeValue).not.toHaveBeenCalled();
    }
    cast('Burning Hands', 1, [structLevelEntry], {}); // absent -> ?? usesMax -> full -> deny
    expect(setRuntimeValue).not.toHaveBeenCalled();
    cast('Burning Hands', 1, [structLevelEntry], { [LEVEL_KEY]: 'two' }); // NaN: strict count<max denies
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // break-vs-continue: the trailing entry WOULD refund 0->1 if the scan reached it.
    cast('Burning Hands', 1, [structLevelEntry, trailingInstanceEntry], { [LEVEL_KEY]: 2, [TRAIL_KEY]: 0 });
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('scan continues past a non-matching pooled entry — level mismatch (next, counter never read) and spell mismatch (fallthrough) both let a trailing recharge row refund 0->1', () => {
    cast('Burning Hands', 5, [structLevelEntry, trailingInstanceEntry], { [TRAIL_KEY]: 0 });
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, TRAIL_KEY, 1, CAMPAIGN]]);
    expect(getRuntimeValue).not.toHaveBeenCalledWith(PLAYER, LEVEL_KEY, CAMPAIGN); // 'next' short-circuits before the read
    // fey pooled entry, null featureLevel, spell mismatch -> fallthrough -> the
    // real-disk Paladin's Smite recharge row is what the scan refunds.
    cast('Divine Smite', 2, [feyEntry, paladinEntry], { [PALADIN_KEY]: 0 });
    expect(setRuntimeValue.mock.calls).toEqual([[PLAYER, PALADIN_KEY, 1, CAMPAIGN]]);
  });
});
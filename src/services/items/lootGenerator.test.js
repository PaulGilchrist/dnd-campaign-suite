// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Pure-helper lane (lootGenerator family map #1161/#1162): owns ONLY the pure exports —
// normalizeCurrency, formatCurrencyString, parseCurrencyFromLootText,
// parsePureCurrencyLine, calculateEncounterXp, resolveLootEncounterName, plus the
// NO_LOOT_SENTINEL / GENERIC_LOOT_ENCOUNTER_NAME constants.
// The combatSummary→suggestions
// bridge is owned by lootFromCombatSummary.test.js; generation internals (CR tiers, RNG, gems,
// magic items) by lootSuggestions.test.js; the Clear-Combat gate by autoRewardService.test.js
// — cited here, never re-driven.
// The rounding table below is CANONICAL: #1163 deleted lootGenerator-private.test.js as fully
// redundant, its 7 rounding legs certified covered by these rows — half-up 0.005,
// fp-reconstitute 2.55, four-denom 1234.56, zero-fill 100, digit-9 999.99, and honest
// negative/NaN/±Inf coercion #959. Preserve rows verbatim.
// Zero-RNG BY CONSTRUCTION: pure arithmetic, no dice (diceRoller CANON #1072 has nothing to
// pin here), no wall-clock (#app MANDATORY), no store/network reads (runtime tuples #932/#1019
// and store-faithful #1137/#1091 are sibling lanes).
//
// 2026-12-11 trim (fewest tests, same behavioral coverage) — removed legs already pinned
// by stronger rows elsewhere in this file or by parsePureCurrencyLine (the shared detector
// that OWNS item-residue rejection):
//   formatCurrencyString "mixed signs"      — full-join row pins +1 singular, all-negative
//                                            row pins -1 plural; no interaction between denoms.
//   calculateEncounterXp "missing qty"      — same `|| 1` branch as the qty:0 row, and the
//                                            mixed-roster row covers a missing qty/xp end-to-end.
//   parseCurrencyFromLootText round-trip    — every face re-parsed shapes already in the
//                                            positive table (full join, platinum-only,
//                                            zero-omitted) or the thousands-separator row.
//   parseCurrencyFromLootText zero-credit   — sentinel/item-residue/parens/pouch/magic-item
//   table + and-joined row                    all pinned by parsePureCurrencyLine's null table
//                                            (and-join by its positive row) and end-to-end by
//                                            the mixed-block row; '' + null + undefined
//                                            consolidated into one falsy it.each.
//   resolveLootEncounterName 2 its → 1      — stamped + fallback family in one test.

import { describe, it, expect } from 'vitest';

import {
  normalizeCurrency,
  formatCurrencyString,
  parseCurrencyFromLootText,
  parsePureCurrencyLine,
  calculateEncounterXp,
  NO_LOOT_SENTINEL,
  GENERIC_LOOT_ENCOUNTER_NAME,
  resolveLootEncounterName,
} from './lootGenerator.js';

describe('normalizeCurrency — canonical rounding table (#1163)', () => {
  it.each([
    ['zero: all denominations 0', 0, { pp: 0, gp: 0, sp: 0, cp: 0 }],
    ['fp-reconstitute: 2.55 survives Math.round', 2.55, { pp: 0, gp: 2, sp: 5, cp: 5 }],
    ['four denominations: 1234.56', 1234.56, { pp: 123, gp: 4, sp: 5, cp: 6 }],
    ['odd CP remainder below 1 gp', 0.07, { pp: 0, gp: 0, sp: 0, cp: 7 }],
    ['sub-1-cp rounds down', 0.004, { pp: 0, gp: 0, sp: 0, cp: 0 }],
    ['exact half rounds up: 0.005 gp -> 1 cp', 0.005, { pp: 0, gp: 0, sp: 0, cp: 1 }],
    ['zero-fill at 100 GP boundary', 100, { pp: 10, gp: 0, sp: 0, cp: 0 }],
    ['carry at 10 GP boundary', 10, { pp: 1, gp: 0, sp: 0, cp: 0 }],
    ['digit-9 across all denominations', 999.99, { pp: 99, gp: 9, sp: 9, cp: 9 }],
    ['negative input stays negative (honest #959)', -5.25, { pp: -1, gp: -6, sp: -3, cp: -5 }],
    ['NaN propagates to all denominations', NaN, { pp: NaN, gp: NaN, sp: NaN, cp: NaN }],
    ['+Infinity: pp Infinity, rest NaN', Infinity, { pp: Infinity, gp: NaN, sp: NaN, cp: NaN }],
    ['-Infinity: pp -Infinity, rest NaN', -Infinity, { pp: -Infinity, gp: NaN, sp: NaN, cp: NaN }],
  ])('%s', (_name, input, expected) => {
    expect(normalizeCurrency(input)).toEqual(expected);
  });
});

describe('formatCurrencyString — faces', () => {
  it.each([
    ['all-zero falls back to the sentinel', { pp: 0, gp: 0, sp: 0, cp: 0 }, '0 platinum pieces'],
    ['missing properties count as zero', {}, '0 platinum pieces'],
    ['full join: pp singular, rest plural', { pp: 1, gp: 3, sp: 2, cp: 5 }, '1 platinum piece, 3 gold pieces, 2 silver coins, 5 copper coins'],
    ['gold singular', { pp: 0, gp: 1, sp: 0, cp: 0 }, '1 gold piece'],
    ['silver singular noun is "coin"', { pp: 0, gp: 0, sp: 1, cp: 0 }, '1 silver coin'],
    ['copper singular noun is "coin"', { pp: 0, gp: 0, sp: 0, cp: 1 }, '1 copper coin'],
    ['zero denominations omitted', { pp: 0, gp: 5, sp: 0, cp: 3 }, '5 gold pieces, 3 copper coins'],
    ['negatives included in output, -1 takes plural (honest)', { pp: -1, gp: -2, sp: -3, cp: -4 }, '-1 platinum pieces, -2 gold pieces, -3 silver coins, -4 copper coins'],
  ])('%s', (_name, currency, expected) => {
    expect(formatCurrencyString(currency)).toBe(expected);
  });
});

describe('calculateEncounterXp', () => {
  it('falsy and length-less rosters sum to 0; array-like string throws (coercion honest #959)', () => {
    for (const roster of [null, undefined, [], 42, { name: 'Goblin' }]) {
      expect(calculateEncounterXp(roster)).toBe(0);
    }
    expect(() => calculateEncounterXp('goblins')).toThrow(TypeError);
  });

  it.each([
    ['xp x qty', [{ name: 'Goblin', xp: 50, qty: 2 }], 100],
    ['qty 0 coerced to 1 via || (0 monsters still counts 1)', [{ name: 'A', xp: 50, qty: 0 }], 50],
    ['missing xp defaults to 0', [{ name: 'Unknown' }], 0],
    ['mixed rosters with and without xp/qty', [
      { name: 'Goblin', xp: 50, qty: 2 },
      { name: 'Skeleton' },
      { name: 'Orc', xp: 200 },
    ], 300],
    ['negative xp subtracts (no validation, honest)', [
      { name: 'Friendly NPC', xp: -50 },
      { name: 'Hostile NPC', xp: 100 },
    ], 50],
    ['negative qty subtracts (honest)', [{ name: 'Negative', xp: 50, qty: -2 }], -100],
  ])('%s', (_name, monsters, expected) => {
    expect(calculateEncounterXp(monsters)).toBe(expected);
  });
});

describe('parseCurrencyFromLootText — pure-currency-line parser', () => {
  it.each([
    ['generator faces: platinum-only line', '70 platinum pieces', { pp: 70, gp: 0, sp: 0, cp: 0 }],
    ['generator full join, all four denominations', '1 platinum piece, 3 gold pieces, 2 silver coins, 5 copper coins', { pp: 1, gp: 3, sp: 2, cp: 5 }],
    ['zero denominations omitted', '5 gold pieces, 3 copper coins', { pp: 0, gp: 5, sp: 0, cp: 3 }],
    ['abbreviations', '50 pp, 12 gp', { pp: 50, gp: 12, sp: 0, cp: 0 }],
    ['thousands separators', '1,000 gp', { pp: 0, gp: 1000, sp: 0, cp: 0 }],
    ['singular gold piece', '1 gold piece', { pp: 0, gp: 1, sp: 0, cp: 0 }],
  ])('%s', (_name, text, expected) => {
    expect(parseCurrencyFromLootText(text)).toEqual(expected);
  });

  it('sums multiple currency lines in one loot session', () => {
    expect(parseCurrencyFromLootText('70 platinum pieces\n25 gold pieces\n10 silver coins')).toEqual({ pp: 70, gp: 25, sp: 10, cp: 0 });
  });

  it('credits only the pure currency lines of a mixed loot block', () => {
    const text = [
      '70 platinum pieces, 3 gold pieces',
      'Pearl, 100 gp',
      '"Shield +1" (Rare, Shield)',
      'Scale Mail (15 gp)',
      '50 sp',
    ].join('\n');
    expect(parseCurrencyFromLootText(text)).toEqual({ pp: 70, gp: 3, sp: 50, cp: 0 });
  });

  it.each([
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
  ])('%s input resolves to the zero ledger', (_name, text) => {
    expect(parseCurrencyFromLootText(text)).toEqual({ pp: 0, gp: 0, sp: 0, cp: 0 });
  });
});

// 2026-10-29-AC: shared pure-currency detector behind both the deposit parser
// and the manual-award loot-row gate (currency-only = no duplicate 'loot' row).
// This table OWNS the item-residue rejection contract for both consumers.
describe('parsePureCurrencyLine — single-line cash detector', () => {
  it.each([
    ['generator platinum line', '70 platinum pieces', [['pp', 70]]],
    ['abbreviations with commas', '50 pp, 12 gp', [['pp', 50], ['gp', 12]]],
    ['and-joined', '10 gp and 5 sp', [['gp', 10], ['sp', 5]]],
  ])('%s → amounts', (_name, line, expected) => {
    expect(parsePureCurrencyLine(line)).toEqual(expected);
  });

  it.each([
    ['empty', ''],
    ['whitespace', '   '],
    ['no-loot sentinel', NO_LOOT_SENTINEL],
    ['item-value residue', 'Pearl, 100 gp'],
    ['parens cost residue', 'Scale Mail (15 gp)'],
    ['pouch phrasing', 'a pouch of 25 gp'],
    ['magic item line', '"Shield +1" (Rare, Shield)'],
    ['null', null],
  ])('%s → null (stays an item line)', (_name, line) => {
    expect(parsePureCurrencyLine(line)).toBeNull();
  });
});

// Loot-ledger name law (backlog 2026-12-06 BK): the ONE reader both award
// lanes use to resolve their rows' encounterName from the board's saved-
// encounter stamp — absent stamp (quick spawn, rebuilt/cleared board) keeps
// the generic label, never a fabricated name.
describe('resolveLootEncounterName — board stamp is the single name source', () => {
  it('a stamped board names the award rows; an absent or empty stamp falls back to the generic label', () => {
    expect(resolveLootEncounterName({ round: 1, creatures: [], encounterName: 'Crag Mole Lair' }))
      .toBe('Crag Mole Lair');

    for (const summary of [undefined, null, { round: 1, creatures: [] }, { round: 1, creatures: [], encounterName: '' }]) {
      expect(resolveLootEncounterName(summary)).toBe(GENERIC_LOOT_ENCOUNTER_NAME);
    }
    expect(GENERIC_LOOT_ENCOUNTER_NAME).toBe('Combat');
  });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * LANE (family seam map in 2024-immunities.test.js header): getRace only —
 * species lookup + merge. This file owns: custom-race fallback, playerSummary
 * override precedence, subrace JSON join (enrich vs raw-preserve), race-level
 * ability_bonuses abbreviation conversion, clone independence from the JSON
 * store. Aspect extraction lives in siblings (2024-traits / -senses /
 * -resistances / -immunities / -racial-bonus); index dispatch in
 * index.test.js. Do not re-pin their behavior here.
 *
 * CONSUMERS (liveness): rulesFactory.js:104 and rules.js:450 assign the
 * result to playerStats.race, which feeds the aspect lanes above — so exact
 * merged shapes are the contract.
 *
 * RETIRED (#2036, 2026-11-29): getRace's selectedLineage lineage branch was
 * deleted as dead code — fresh census re-confirmed ZERO "sub_traits" rows
 * under public/data (both races.json trees, any nesting) and
 * public/campaigns, and no runtime producer injects sub_traits. No test in
 * this lane ever pinned the branch, so no assertions were retired with it.
 * Real lineage handling lives in the getTraits/getSenses lanes via runtime
 * selection (the getTraits sub_traits merge is a separate branch, still
 * owned by 2024-traits.test.js).
 *
 * DISK ANCHOR: public/data/2024/races.json — subraces exist (Dragonborn >
 * Gold Dragonborn pinned verbatim, full string). No 2024 disk race carries
 * ability_bonuses (2024 retired Racial Ability Score Improvements), so the
 * conversion fixture is labeled synthetic legacy-shape; it uses the REAL
 * utils mapping — the previous identity mock made every ability assertion
 * vacuous. getRace never calls getRuntimeValue, so no mocks are needed at
 * all: fully deterministic.
 */
import { describe, it, expect } from 'vitest';
import raceRules from './2024.js';

// public/data/2024/races.json — Dragonborn > Gold Dragonborn, verbatim.
const GOLD_DRAGONBORN = {
  name: 'Gold Dragonborn',
  description: 'Gold Dragonborn embody nobility and inner fire, inheriting a powerful flame breath and the disciplined, honorable nature of gold dragons.',
  damage_resistance: 'Fire'
};

describe('raceRules 2024 - getRace', () => {
  it('returns playerSummary.race unchanged when race is not in allRaces (custom race)', () => {
    const playerSummary = { race: { name: 'Custom Race' } };
    expect(raceRules.getRace([], playerSummary)).toEqual({ name: 'Custom Race' });
    expect(raceRules.getRace([{ name: 'Human' }], playerSummary)).toEqual({ name: 'Custom Race' });
  });

  // B7-B #28 regression (both Object.assign sites in getRace): the merge
  // SOURCES are deep-cloned, so nested fields of the returned race are
  // INDEPENDENT of both the JSON store AND the caller's playerSummary.race —
  // the pre-fix shallow assign copied traits/subrace by REFERENCE and consumer
  // mutation wrote through to the source records. Every mutation leg below is
  // a pre-fix discriminator (the shallow-assign shape poisons the held refs).
  it('merges playerSummary fields over a deep clone of the JSON race, sharing no references with either source', () => {
    const jsonRace = { name: 'Human', size: 'Medium', speed: 30, traits: [{ name: 'Size' }] };
    const playerSummary = { race: { name: 'Human', customProp: 'sheet', traits: [{ name: 'Languages' }] } };

    const result = raceRules.getRace([jsonRace], playerSummary);
    // exact set: sheet overrides on conflict, JSON-only fields survive,
    // no fabricated keys (no subrace/ability_bonuses appear)
    expect(result).toEqual({ name: 'Human', size: 'Medium', speed: 30, traits: [{ name: 'Languages' }], customProp: 'sheet' });

    // Site 1 — the race-level whole-key replacement: result.traits is the
    // sheet's list by VALUE, and the returned race is independent of BOTH
    // the JSON store and the caller's playerSummary.race.
    result.traits.push({ name: 'extra' });
    expect(playerSummary.race.traits).toEqual([{ name: 'Languages' }]);
    expect(jsonRace).toEqual({ name: 'Human', size: 'Medium', speed: 30, traits: [{ name: 'Size' }] });
  });

  it('joins the subrace from JSON onto race.subrace with sheet fields winning, fully independent of both sources (disk-anchored)', () => {
    const allRaces = [{ name: 'Dragonborn', subraces: [GOLD_DRAGONBORN] }];
    const sheetSubrace = { name: 'Gold Dragonborn', traits: [{ name: 'Draconic Ancestry' }], customProp: 'sheet' };
    const result = raceRules.getRace(allRaces, {
      race: { name: 'Dragonborn', subrace: sheetSubrace }
    });
    // Site 2 — sheet subrace fields win the join, JSON-only fields survive
    expect(result.subrace).toEqual({ ...GOLD_DRAGONBORN, ...sheetSubrace });

    // the joined subrace is a fresh clone — mutating it must poison neither
    // the sheet subrace record nor the JSON subrace row
    result.subrace.traits.push({ name: 'extra' });
    result.subrace.damage_resistance = 'Cold';
    expect(sheetSubrace.traits).toEqual([{ name: 'Draconic Ancestry' }]);
    expect(allRaces[0].subraces[0]).toEqual(GOLD_DRAGONBORN);
  });

  it('preserves subrace exactly as the sheet supplied it when there is nothing to join', () => {
    const allRaces = [{ name: 'Dragonborn', subraces: [GOLD_DRAGONBORN] }];
    // name mismatch: no JSON enrichment, raw sheet subrace survives
    expect(raceRules.getRace(allRaces, { race: { name: 'Dragonborn', subrace: { name: 'Custom Subrace' } } }).subrace)
      .toEqual({ name: 'Custom Subrace' });
    // null subrace: copied through as null, join skipped, no crash
    expect(raceRules.getRace(allRaces, { race: { name: 'Dragonborn', subrace: null } }).subrace).toBeNull();
  });

  it('converts race-level ability_bonuses abbreviations to long names via the real utils map, mutating clones only (synthetic legacy shape — no 2024 disk race has ability_bonuses)', () => {
    const legacyRace = {
      name: 'Legacy Human',
      ability_bonuses: [{ ability_score: 'STR', bonus: 2 }, { ability_score: 'DEX', bonus: 1 }]
    };
    const result = raceRules.getRace([legacyRace], { race: { name: 'Legacy Human' } });
    expect(result.ability_bonuses).toEqual([
      { ability_score: 'Strength', bonus: 2 },
      { ability_score: 'Dexterity', bonus: 1 }
    ]);
    // conversion rewrites items in place — the JSON store must keep raw abbreviations
    expect(legacyRace.ability_bonuses).toEqual([
      { ability_score: 'STR', bonus: 2 },
      { ability_score: 'DEX', bonus: 1 }
    ]);
  });
});

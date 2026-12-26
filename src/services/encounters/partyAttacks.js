// Party attack total for the Encounter Builder's action-economy readout —
// the GM-side counterpart of monsterAttackCount.js. Every character can take
// the Attack action (a universal rule, never a fabrication), so the base is
// 1 per character; Extra Attack rides the CANONICAL table reader
// (services/character/extraAttacks.js — the same source the character sheet's
// "Extra Attacks" display consumes), resolved against the ruleset-correct
// class table (5e nests extra_attacks under class_specific; 2024 carries it
// top-level — getExtraAttacks reads both, plus the flat lv5 rule for the 5e
// classes whose table has no column).
//
// Class tables load through the shared cached dataLoader (loadClassData) —
// one fetch per ruleset present in the party, deduped app-wide. A character
// whose rules field or class name cannot resolve is a genuine data fault:
// loud console.error, base-1 contribution, never a guessed extra. (A class
// entry with NO class object at all is the builder's name/level stub shape —
// the party summary renders those as name+level only; they contribute the
// universal base with nothing to look up.)

import { loadClassData } from '../ui/dataLoader.js';
import { getExtraAttacks } from '../character/extraAttacks.js';

const VALID_RULESETS = ['5e', '2024'];

// Extra Attack count for one character. `classTables` maps ruleset → class
// table (only the rulesets present in the party are loaded).
function resolveExtraAttacks(character, classTables) {
  const className = character?.class?.name;
  if (!className) {
    // Name/level stub shape (the builder's party summary renders these as
    // name+level only) — no class authored, no class feature to resolve; the
    // universal base-1 Attack action stands on its own, silently.
    return 0;
  }
  const rules = character?.rules;
  if (!VALID_RULESETS.includes(rules)) {
    console.error(
      `[partyAttacks] character "${character?.name}" (class "${className}") has no valid rules field ` +
      `(got ${JSON.stringify(rules)}) — counting the base Attack action only, no Extra Attack lookup`
    );
    return 0;
  }
  const table = classTables[rules];
  // Validate-first at the use site: loadClassData's contract is an array,
  // but a non-array crossing the fetch boundary must refuse loudly, never
  // crash the lookup chain.
  if (!Array.isArray(table)) {
    console.error(
      `[partyAttacks] the ${rules} class table is not an array — refusing the Extra Attack ` +
      `lookup for "${character?.name}"`
    );
    return 0;
  }
  const classDef = table.find((c) => c.name === className);
  if (!classDef) {
    console.error(
      `[partyAttacks] class "${className}" not found in the ${rules} class table — ` +
      `counting the base Attack action only for "${character?.name}"`
    );
    return 0;
  }
  const levelRow = (classDef.class_levels || []).find((cl) => cl && cl.level === character.level);
  // getExtraAttacks is the canonical reader: table value wins, the flat lv5
  // rule covers the 5e classes whose table carries no column, and a missing
  // level row (e.g. the 2024 Paladin's table stops at 19) falls through to it.
  return getExtraAttacks({
    class: { name: classDef.name, class_levels: levelRow ? [levelRow] : [] },
    level: character.level,
  });
}

/**
 * Total weapon attacks the party makes per round with the Attack action:
 * Σ (1 base + Extra Attack) across the characters. Class tables are fetched
 * through the shared cache — safe to call on every party change.
 */
export async function getPartyAttackTotal(characters) {
  const party = characters || [];
  const classTables = {};
  for (const rules of VALID_RULESETS) {
    if (party.some((c) => c?.rules === rules)) {
      classTables[rules] = await loadClassData(rules);
    }
  }
  let total = 0;
  for (const character of party) {
    total += 1 + resolveExtraAttacks(character, classTables);
  }
  return total;
}

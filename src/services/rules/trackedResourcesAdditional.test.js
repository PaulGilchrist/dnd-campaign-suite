// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:27:56
// Last-write note 2026-12-29 (LEVEL-face no-fallback fix — resolveArcaneWardMax):
// added the corrupt-level ward refusal pin; the @maintained-by-ai marker above
// is preserved untouched.
// Last-write note 2026-12-29 (MAX-HP-face no-fallback fix — addCoreResources
// hitPoints `|| 0` retired): the favoredEnemy schema test's silence assertion
// now needs a hydrated fixture — both ranger arms carry an explicit finite
// hitPoints (the corrupt face is pinned by the base lane's dedicated test);
// the @maintained-by-ai marker above is preserved untouched.
// ADDITIONAL-resource lane for src/services/rules/trackedResources.js.
// The registry golden + two-way Venn + core/martial/divine ladders live in
// trackedResources.test.js (base lane); subclass-keyed seeds (_Star_Map,
// _Steps_of_the_Fey, tireless, naturesVeil, stonecunning, stonesEndurance,
// stormsThunder, preserveLife) and the extra applyServerOverride arms live in
// trackedResourcesSubclass.test.js; non-owner ABSENT censuses + the
// handler-owned latch classification live in trackedResourcesOwnership.test.js.
// This file owns the remaining seed lanes: adrenalineRush, darkOnesLuck,
// gloriousDefense, naturalRecovery, arcaneWard, mysticArcanum PRESENCE
// (absence half is base), healinglight, favoredEnemy, moonlightStep,
// cosmicomen, featsOfChaos — table-driven rows — plus one consolidated disk
// law census, the invocation contract and the purity census. Compute is
// invoked by rulesFactory.js and seeded once per character load via
// App.jsx applyServerOverride -> trackedResourcesToStoreEntries. NO CLOCK:
// 0 Date.now/setTimeout/setInterval in the module; every per-day/rearm
// semantic is seam-owned by restRules-constants.js.
//
// 2026-12-12 maintain pass (17 -> 14 its, rows trimmed/strengthened):
//   REMOVED tranceOfOrder lane — trackedResourcesOwnership.test.js (c) owns
//     the strictly stronger form (grant-present fixture, all four latch keys,
//     registry absence); the LONG_REST registration coherence leg now lives in
//     restRules-longRest.test.js.
//   CONSOLIDATED the three per-feature disk law censuses (darkOnesLuck,
//     naturalRecovery, cosmicOmen) into one byte-exact census test.
//   REMOVED non-owner ABSENT rows already pinned by the Ownership 40-key
//     census (healinglight non-warlock; favoredEnemy Fighter + Cleric gate
//     arms — the Cleric arm was also an internal duplicate of the Fighter
//     arm, same isRanger gate, zero unique mutants).
//   REMOVED the arcaneWard twin `not.toBe` line — subsumed by the purity
//     test's identity-set census over the same arcane_ward fixture lane.
//   REMOVED the invocation test's arcaneRecoveryLevels mapping assertion —
//     the base 'feature-driven seeds' table pins that mapping exactly; the
//     contract test keeps the unique assertions (call count + playerStats
//     identity: the ONLY pin that compute hands the FULL playerStats to the
//     real getClassFeatures, which mock-based tests cannot see).
//   STRENGTHENED gate arms so every lane table kills its own gate mutants
//     (a dropped isWarlock/isDruid predicate previously escaped all files
//     unless the fixture happened to carry the identity name):
//     darkOnes 'non-warlock major Fiend -> ABSENT' kills a dropped isWarlock
//     (would seed 5e's 1); moonlight 'wizard major Moon -> ABSENT' and
//     cosmicOmen 'wizard major Stars -> ABSENT' kill dropped isDruid (the
//     sibling _Star_Map wizard-gate row guards the SHARED predicate today,
//     not each key's own seed arm).
//
// 2026-12-25 maintain pass (14 its; rows tightened, unique-mutant rows added):
//   REMOVED the two 5e 'Fiend Patron' darkOnes rows — dead name combos (the
//     5e disk subclass name is 'Fiend', pinned by the subclass-lane census);
//     5e CHA is dead (constant 1), so their CHA 0/-2 variants kill no mutant
//     the 'Fiend' major/subclass + 2024 'Fiend Patron' rows don't already kill.
//   REMOVED naturalRecovery lv20 — an even level seeds identically under ceil
//     and floor; every rounding mutant dies at the odd-level rows (lv3/lv5/lv7).
//   REMOVED the mysticArcanum null/undefined row — subsumed by the partial
//     row (missing levels default 0 kills the || 0 drop); the row's own label
//     conceded the ?? mutant does not flip.
//   ADDED 3 unique-mutant rows: darkOnes 2024 + gloriousDefense no-CHA-entry
//     (the run2#2945 malformed-shape NaN class — the only two `|| 0` guard
//     sites in this file's lanes lacking a missing-entry pin) and
//     healinglight isWarlock gate (wizard-Celestial arm; no sibling census
//     computes a non-warlock Celestial bucket).
//   CONSOLIDATED healinglight's separate absent-row loop into its main table
//     (expectPool ABSENT — same assertions, one harness).
//
// Disk-quoted max formulas (public/data, both rulesets where present; the
// consolidated census test below pins the cited bytes):
//   darkOnesLuckUses  fix#346 (#1532): RULESET-SPLIT per disk BY-name rows.
//     2024 'Fiend Patron' lv6: "Uses = Charisma modifier (minimum once)" ->
//     max(1, CHA) in 2024 ONLY. 5e 'Fiend' lv6: "Once you use this feature,
//     you can't use it again until you finish a short or long rest" -> 5e
//     seeds exactly 1 (old both-rulesets CHA-scaling was the DRIFT).
//   arcaneWard*Hp     "hit point maximum equal to twice your wizard level +
//     your Intelligence modifier" -> 2*level + INT, negative INT NOT clamped.
//   healinglightPool  "Pool of d6s (number = 1 + Warlock level)" -> 1 + level,
//     level missing -> 1.
//   gloriousDefense   "The bonus equals your Charisma modifier (minimum of
//     +1)" -> Math.max(CHA, 1), paladin-gated.
//   naturalRecovery   fix#134 (#1532): 5e "half your druid level (rounded
//     up)" -> CEIL (lv5=3); 2024 "equal to or less than half your Druid
//     level" (no round-up clause) -> FLOOR (lv7=3). Below the per-edition
//     grant level (5e lv2, 2024 lv6) -> key ABSENT.
//   moonlightStep     2024 "Uses equal to Wisdom modifier"; 1-floor via
//     wisGatedPool.
//   cosmicomen        level>=6 Stars gate. #1532-b "cap 1" claim
//     DISPROVEN-BYTE-CITED: 2024 'Cosmic Omen' says "a number of times equal
//     to your Wisdom modifier (minimum of once)" + automation uses_expression
//     "WIS modifier_min_1" (owner ruling 2026-12-14) -> max(WIS,1) IS the
//     disk law; the one-per-LR law rides the DIFFERENT key cosmicOmenEffect
//     (restRules-longRest.js).
//   adrenalineRush    UA Thief-style: uses = proficiency bonus, gated on
//     automation.specialActions effect 'bonus_action_dash'.
//   featsOfChaos      one use until slot-cast or Long Rest -> cap 1; seeded
//     for 2024 Wild Magic Sorcery subclass OR any feats_of_chaos automation
//     entry (automation-driven, class NOT gated — row pinned).
//   favoredEnemy      exact-level class_levels row wins, else floor 1;
//     Ranger-gated (fix#346, warPriest idiom fix#336S).
//
// Kill-matrix (analytic declaration; every mutation flips >=1 row):
//   drop 'bonus_action_dash' match or proficiency formula -> adrenaline rows;
//   drop major-vs-subclass patron identity arm in matchesPatron -> darkOnes
//   identity rows; drop Math.max(1,CHA) floor -> CHA 0/-2 rows; drop
//   isWarlock gate -> non-warlock-major-Fiend row; remove passive_rule
//   alternate match arm -> arcaneWard row 2; clamp negative INT -> INT -2
//   row; add class gate -> non-wizard-with-passive quirk row; drop arcanum
//   presence gate or || 0 per-level default -> arcanum partial row;
//   drop || 0 malformed-shape guard -> darkOnes-2024 / gloriousDefense
//   no-CHA-entry rows; drop healinglight isWarlock gate -> wizard-Celestial
//   row; heal 1+level gate mutants -> healinglight rows; floor vs ceil at odd
//   levels -> naturalRecovery lv5/lv7 rows; level>=6 gate flips -> cosmicomen
//   lv6/lv5 rows; drop isDruid -> moonlight/cosmicomen wizard-major rows;
//   exact-level row lookup -> favoredEnemy level-3-row miss; wisGatedPool
//   1-floor -> moonlight/cosmicomen WIS-missing rows; 2024-only vs
//   automation-independent arms -> featsOfChaos rows; getClassFeatures
//   arg/order -> invocation contract; shared-reference pools -> purity
//   identity set census; mutating playerStats -> frozen-input arms.
//
// Mock census: trackedResources.js imports exactly 1 of 1 exports from
// ../character/classFeatures.js (getClassFeatures) — mocked completely,
// 1 of 1. Unit under test (trackedResources.js) is NEVER mocked.
// No dead module mocks. Campaign lockdown N/A: no campaign strings here.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import classes2024 from '../../../public/data/2024/classes.json';
import classes5e from '../../../public/data/classes.json';

vi.mock('../character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(),
}));

import { getClassFeatures } from '../character/classFeatures.js';
import { computeTrackedResources } from './trackedResources.js';

function basePlayerStats(extra = {}) {
  return {
    level: 5,
    rules: '5e',
    class: { name: 'Wizard', class_levels: [], major: {}, subclass: {} },
    abilities: [],
    feats: [],
    ...extra,
  };
}

// Row runner: assertion keyed by label so a failure names the row and key.
// improve ghost-keys (owned-only pass): rows may expect the ABSENT sentinel —
// the non-owner `: 0` ghost seed was retired, the key must not be created.
const ABSENT = Symbol('ABSENT');
function expectPool(stats, keys, expected, label) {
  const result = computeTrackedResources(stats);
  const actual = {};
  const expectedPool = {};
  const single = typeof expected === 'object' && expected !== null && 'current' in expected;
  for (const key of keys) {
    const want = single ? expected : expected[key];
    if (want === ABSENT || expected === ABSENT) {
      expect(result, `${label}:${key}`).not.toHaveProperty(key);
      continue;
    }
    actual[key] = result[key];
    expectedPool[key] = single ? expected : want;
  }
  expect({ [label]: actual }).toEqual({ [label]: expectedPool });
  return result;
}

const warlock = (extra = {}) => ({ name: 'Warlock', class_levels: [], major: {}, subclass: {}, ...extra });
const druid = (extra = {}) => ({ name: 'Druid', class_levels: [], major: {}, subclass: {}, ...extra });

describe('computeTrackedResources — additional seed lanes', () => {
  beforeEach(() => vi.clearAllMocks());

  // tranceOfOrderUses (CLA-364 BUG-A, handler-owned null-as-available latch)
  // is NOT retested here: trackedResourcesOwnership.test.js (c) owns the
  // strictly stronger form — grant-present fixture, all four latch keys,
  // registry absence (the LONG_REST registration coherence leg now lives in
  // restRules-longRest.test.js).

  // resolveAdrenalineRushMax — gated on specialActions.effect === 'bonus_action_dash'.
  // improve ghost-keys: the dash grant is the OWNERSHIP — miss arms now
  // carry no row at all (ABSENT), the owner keeps its proficiency value
  // (and the prof-missing data-hole row keeps {0,0}).
  it('adrenalineRushUses: proficiency value when dash present, ABSENT on every miss arm', () => {
    const rows = [
      ['dash + prof 4', basePlayerStats({ automation: { specialActions: [{ effect: 'bonus_action_dash' }] }, proficiency: 4 }), { current: 4, max: 4 }],
      ['dash + prof undefined -> 0', basePlayerStats({ automation: { specialActions: [{ effect: 'bonus_action_dash' }] } }), { current: 0, max: 0 }],
      ['other special action effect', basePlayerStats({ automation: { specialActions: [{ effect: 'other_effect' }] }, proficiency: 4 }), ABSENT],
      ['specialActions missing', basePlayerStats({ automation: {} }), ABSENT],
      ['automation missing', basePlayerStats(), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['adrenalineRushUses'], expected, label);
  });

  // addFiendBlessing — matchesPatron reads major.name OR subclass.name. fix#346
  // (#1532): seed shape per disk BY-name rows — 5e seeds exactly 1 ("Once
  // you use this feature, you can't use it again until you finish a short or
  // long rest"), 2024 scales max(1, CHA) ("Uses = Charisma modifier
  // (minimum once)"). Old 5e rows pinned max(1,CHA) on BOTH rulesets —
  // flipped honestly (5e CHA 3 -> 1, was 3; 5e CHA 2 -> 1, was 2).
  it('darkOnesLuckUses: Fiend identity via major/subclass, 5e seeds 1 verbatim, 2024 max(1,CHA), warlock gate', () => {
    const rows = [
      ['5e major Fiend CHA 3 -> 1 (flipped from 3: 5e disk = exactly one per rest)', basePlayerStats({ class: warlock({ major: { name: 'Fiend' } }), abilities: [{ name: 'Charisma', bonus: 3 }] }), { current: 1, max: 1 }],
      ['5e subclass Fiend CHA 2 -> 1 (flipped from 2)', basePlayerStats({ class: warlock({ subclass: { name: 'Fiend' } }), abilities: [{ name: 'Charisma', bonus: 2 }] }), { current: 1, max: 1 }],
      ['2024 major Fiend Patron CHA 3 -> 3 (disk: Uses = Charisma modifier)', basePlayerStats({ rules: '2024', class: warlock({ major: { name: 'Fiend Patron' } }), abilities: [{ name: 'Charisma', bonus: 3 }] }), { current: 3, max: 3 }],
      ['2024 subclass Fiend Patron CHA -2 -> floor 1 (minimum once)', basePlayerStats({ rules: '2024', class: warlock({ subclass: { name: 'Fiend Patron' } }), abilities: [{ name: 'Charisma', bonus: -2 }] }), { current: 1, max: 1 }],
      // GUARD ARM: 2024 CHA entry missing -> the || 0 guard floors to 1
      // (run2#2945 malformed-shape NaN class; the CHA 3/-2 rows pass even
      // with the guard dropped, so this is the unique killer at :428).
      ['2024 major Fiend no CHA entry -> floor 1 (|| 0 guard)', basePlayerStats({ rules: '2024', class: warlock({ major: { name: 'Fiend Patron' } }) }), { current: 1, max: 1 }],
      ['non-Fiend warlock CHA 5 -> ABSENT (owned-only pass)', basePlayerStats({ class: warlock({ major: { name: 'Archfey' } }), abilities: [{ name: 'Charisma', bonus: 5 }] }), ABSENT],
      // GATE ARM: the identity name alone must NOT own the key — a dropped
      // isWarlock predicate would seed 5e's 1 here (Ownership census covers
      // the plain no-identity non-warlock arm).
      ['non-warlock major Fiend CHA 5 -> ABSENT (isWarlock gate)', basePlayerStats({ class: { name: 'Wizard', class_levels: [], major: { name: 'Fiend' }, subclass: {} }, abilities: [{ name: 'Charisma', bonus: 5 }] }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['darkOnesLuckUses'], expected, label);
  });

  // Disk law census — byte-exact justifications for the ruleset-split rows
  // above and for naturalRecovery (ceil/floor) + cosmicOmen (WIS-modifier
  // uses) further down. The module never reads classes.json (fixtures are
  // synthetic), so these bytes are the ONLY tie between the seed formulas
  // and the canonical disk law: a disk edit that contradicts a formula fails
  // here and forces re-adjudication (Data Authority mandate).
  it('disk law census: darkOnesLuck ruleset-split, naturalRecovery rounding-split, cosmicOmen WIS-modifier uses — quoted byte-exact', () => {
    // darkOnesLuck: 5e carries NO CHA pool; 2024 scales by CHA.
    const fiend5e = classes5e.find((c) => c.name === 'Warlock').subclasses.find((s) => s.name === 'Fiend')
      .class_levels.find((cl) => cl.level === 6).features.find((f) => f.name === "Dark One's Own Luck");
    expect(fiend5e.description).toContain('Once you use this feature, you can\'t use it again until you finish a short or long rest.');
    expect(fiend5e.description).not.toMatch(/[Cc]harisma modifier/);
    const fiend2024 = classes2024.find((c) => c.name === 'Warlock').majors.find((m) => m.name === 'Fiend Patron')
      .features.find((f) => f.name === "Dark One's Own Luck");
    expect(fiend2024.level).toBe(6);
    expect(fiend2024.description).toContain('Uses = Charisma modifier (minimum once). Regain on Long Rest.');

    // naturalRecovery: 5e says rounded-UP (ceil); 2024 omits the clause (floor).
    const nr5e = classes5e.find((c) => c.name === 'Druid').subclasses.find((s) => s.name === 'Land')
      .class_levels.find((cl) => cl.level === 2).features.find((f) => f.name === 'Natural Recovery');
    expect(nr5e.description).toContain('equal to or less than half your druid level (rounded up)');
    expect(nr5e.description).not.toContain('rounded down');
    const nr2024 = classes2024.find((c) => c.name === 'Druid').majors.find((m) => m.name === 'Circle of the Land')
      .features.find((f) => f.name === 'Natural Recovery');
    expect(nr2024.level).toBe(6);
    expect(nr2024.description).toContain('combined levels equal to or less than half your Druid level');
    expect(nr2024.description).not.toContain('rounded up');

    // cosmicOmen: uses = WIS modifier min once; one-omen-per-LR rides the
    // cosmicOmenEffect roll (restRules lane), NOT this seed.
    const stars = classes2024.find((c) => c.name === 'Druid').majors.find((m) => m.name === 'Circle of the Stars');
    const omen = stars.features.find((f) => f.name === 'Cosmic Omen');
    expect(omen.level).toBe(6);
    expect(omen.automation).toMatchObject({ type: 'cosmic_omen', uses_expression: 'WIS modifier_min_1', recharge: 'long_rest' });
    expect(omen.description).toContain('You can use this Reaction a number of times equal to your Wisdom modifier (minimum of once), and you regain all expended uses when you finish a Long Rest.');
    expect(omen.description).toContain('Whenever you finish a Long Rest, you can consult your Star Map for omens and roll a die.');
  });

  // addPaladinDivineResources — paladin gate + max(CHA, 1) ("minimum of +1", disk).
  it('gloriousDefenseUses: max(CHA,1) paladin, floor 1 at CHA 0, non-paladin ABSENT', () => {
    const rows = [
      ['paladin CHA 3', basePlayerStats({ class: { name: 'Paladin' }, abilities: [{ name: 'Charisma', bonus: 3 }] }), { current: 3, max: 3 }],
      ['paladin CHA 0 -> floor 1', basePlayerStats({ class: { name: 'Paladin' }, abilities: [{ name: 'Charisma', bonus: 0 }] }), { current: 1, max: 1 }],
      // GUARD ARM: CHA entry missing -> the || 0 guard floors to 1
      // (run2#2945 malformed-shape NaN class; the CHA 3/0 rows pass even
      // with the guard dropped, so this is the unique killer at :537).
      ['paladin no CHA entry -> floor 1 (|| 0 guard)', basePlayerStats({ class: { name: 'Paladin' } }), { current: 1, max: 1 }],
      ['non-paladin CHA 5 -> ABSENT (owned-only pass)', basePlayerStats({ class: { name: 'Cleric' }, abilities: [{ name: 'Charisma', bonus: 5 }] }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['gloriousDefenseUses'], expected, label);
  });

  // addDruidPrimalResources — fix#134 (#1532): 5e disk "half your druid level
  // (rounded up)" -> ceil; 2024 disk "equal to or less than half your Druid
  // level" (no round-up clause) -> floor. Below the edition grant level ->
  // ABSENT (5e row lv2, 2024 row lv6). Pre-fix capture: lv5 5e seeded 2 (floor).
  it('naturalRecoverySlots: 5e ceil(level/2) lv>=2, 2024 floor(level/2) lv>=6, non-druid ABSENT', () => {
    const rows = [
      ['druid lv5 5e = 3 (ceil; pre-fix floor captured 2)', basePlayerStats({ class: druid(), level: 5 }), { current: 3, max: 3 }],
      ['druid lv7 5e = 4 (ceil, was floor-3 pre-fix)', basePlayerStats({ class: druid(), level: 7 }), { current: 4, max: 4 }],
      ['druid lv2 5e = 1 (grant level, ceil(1))', basePlayerStats({ class: druid(), level: 2 }), { current: 1, max: 1 }],
      ['druid lv3 5e = 2 (ceil(1.5))', basePlayerStats({ class: druid(), level: 3 }), { current: 2, max: 2 }],
      ['druid lv1 5e -> ABSENT (disk grants lv2; owned-only pass)', basePlayerStats({ class: druid(), level: 1 }), ABSENT],
      ['druid lv7 2024 = 3 (floor: lv7 half=3.5, combined <= half)', basePlayerStats({ rules: '2024', class: druid(), level: 7 }), { current: 3, max: 3 }],
      ['druid lv6 2024 = 3 (grant level)', basePlayerStats({ rules: '2024', class: druid(), level: 6 }), { current: 3, max: 3 }],
      ['druid lv5 2024 -> ABSENT (below 2024 disk lv6 row)', basePlayerStats({ rules: '2024', class: druid(), level: 5 }), ABSENT],
      ['non-druid lv7 -> ABSENT', basePlayerStats({ level: 7 }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['naturalRecoverySlots'], expected, label);
  });

  // resolveArcaneWardMax — both passive shapes, formula 2*level + INT with
  // negative INT unclamped, no class gate (quirk pinned). Twin distinctness
  // (arcaneWardMax not === arcaneWardHp) is owned by the purity test's
  // identity-set census below, over this same arcane_ward fixture lane.
  it('arcaneWardHp/arcaneWardMax: 2*level+INT, passive_rule alt arm, corrupt-INT seeds-nothing/negative, class-ungated quirk', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const rows = [
      ['passive arcane_ward lv6 INT+3 = 15', basePlayerStats({ class: { name: 'Wizard' }, abilities: [{ name: 'Intelligence', bonus: 3 }], automation: { passives: [{ type: 'arcane_ward' }] }, level: 6 }), { arcaneWardMax: { current: 15, max: 15 }, arcaneWardHp: { current: 15, max: 15 } }],
      ['passive_rule effect arcane_ward lv8 INT+4 = 20', basePlayerStats({ class: { name: 'Wizard' }, abilities: [{ name: 'Intelligence', bonus: 4 }], automation: { passives: [{ type: 'passive_rule', effect: 'arcane_ward' }] }, level: 8 }), { arcaneWardMax: { current: 20, max: 20 }, arcaneWardHp: { current: 20, max: 20 } }],
      // Class A flip (modifier-laundering family): the arcane_ward passive IS the ownership,
      // so a MISSING Intelligence row on a holder is a CORRUPT face — the retired `|| 0` tail
      // FABRICATED a 0 INT term (wardMax 12). Validate-first now refuses LOUDLY and seeds
      // NOTHING (ABSENT): the corrupt face never seeds a fabricated max.
      ['no Intelligence entry on a holder -> CORRUPT: loud refusal, seeds NOTHING (never a fabricated 12)', basePlayerStats({ class: { name: 'Wizard' }, abilities: [{ name: 'Charisma', bonus: 2 }], automation: { passives: [{ type: 'arcane_ward' }] }, level: 6 }), ABSENT],
      ['INT -2 lv6 = 10 (negative not clamped)', basePlayerStats({ class: { name: 'Wizard' }, abilities: [{ name: 'Intelligence', bonus: -2 }], automation: { passives: [{ type: 'arcane_ward' }] }, level: 6 }), { arcaneWardMax: { current: 10, max: 10 }, arcaneWardHp: { current: 10, max: 10 } }],
      ['non-wizard WITH passive lv6 INT+3 = 15 (class-ungated quirk)', basePlayerStats({ class: { name: 'Cleric' }, abilities: [{ name: 'Intelligence', bonus: 3 }], automation: { passives: [{ type: 'arcane_ward' }] }, level: 6 }), { arcaneWardMax: { current: 15, max: 15 }, arcaneWardHp: { current: 15, max: 15 } }],
      ['other passive -> ABSENT (owned-only pass: the arcane_ward passive IS the ownership)', basePlayerStats({ abilities: [{ name: 'Intelligence', bonus: 5 }], automation: { passives: [{ type: 'other_passive' }] } }), ABSENT],
      ['passives missing -> ABSENT', basePlayerStats({ automation: {} }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['arcaneWardMax', 'arcaneWardHp'], expected, label);
    // Class A flip: the corrupt-INT row refuses LOUDLY (the finite rows + the
    // ownership-ABSENT rows stay console-silent for the ward face).
    expect(errSpy.mock.calls.some(c => String(c[0]).includes('resolveArcaneWardMax'))).toBe(true);
    errSpy.mockRestore();
  });

  // Class A (no-fallback law) — the LEVEL face of resolveArcaneWardMax (the
  // INT face is pinned by the corrupt-INT row in the table above; this is the
  // `(2 * level) + intMod` sibling — the landed LEVEL-face idiom is
  // summonSpiritHandler.js:650 / attackRollBonuses.js:333). The UPLOAD lane
  // persists characters with no level validation, so a corrupt level on an
  // arcane_ward holder is reachable: the retired face seeded
  // `(2 * undefined) + INT` = NaN into the load-time arcaneWardMax/
  // arcaneWardHp pool. Validate-first refuses LOUDLY and seeds NOTHING
  // (ABSENT — the corrupt face never seeds a fabricated max), while the
  // sibling core faces in the same call still seed.
  it('arcaneWardHp/arcaneWardMax: corrupt level (undefined/"3"/NaN) on a holder refuses loudly and seeds NOTHING; finite level rides unchanged', () => {
    getClassFeatures.mockReturnValue(undefined);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const holder = (level) => basePlayerStats({
        class: { name: 'Wizard' },
        abilities: [{ name: 'Intelligence', bonus: 3 }],
        automation: { passives: [{ type: 'arcane_ward' }] },
        hitPoints: 30,
        level,
      });
      for (const [label, level] of [['undefined', undefined], ['non-numeric "3"', '3'], ['NaN', NaN]]) {
        errSpy.mockClear();
        const result = computeTrackedResources(holder(level));
        // Loud refusal naming the ward face + the corrupt raw level.
        const loud = errSpy.mock.calls.filter(c => String(c[0]).includes('[trackedResources] resolveArcaneWardMax: refusing to seed the arcane ward — the character level'));
        expect(loud, label).toHaveLength(1);
        // Honest refusal: both ward keys ABSENT — never a NaN/fabricated max.
        expect(result, label).not.toHaveProperty('arcaneWardMax');
        expect(result, label).not.toHaveProperty('arcaneWardHp');
        // The sibling core faces in the same call still seed normally.
        expect(result.hitPoints, label).toEqual({ current: 30, max: 30 });
        expect(result.spell_slots_level_1, label).toEqual({ current: 0, max: 0 });
      }

      // Happy path unchanged: a finite level folds the formula (2*6 + 3 = 15)
      // silently — the rules-true face is byte-identical to the pre-fix fold.
      errSpy.mockClear();
      const ok = computeTrackedResources(holder(6));
      expect(errSpy).not.toHaveBeenCalled();
      expect(ok.arcaneWardMax).toEqual({ current: 15, max: 15 });
      expect(ok.arcaneWardHp).toEqual({ current: 15, max: 15 });
    } finally {
      errSpy.mockRestore();
    }
  });

  // PRESENCE half only (the absence-gate lives in the base lane's
  // 'mysticArcanum keys appear ONLY when BOTH' test, never retyped here).
  // arcanumPool defaults missing levels to 0 (the partial row is the killer
  // of a dropped `|| 0` default; the old null/undefined row was subsumed).
  it('mysticArcanumLevel6-9 presence: all four levels when granted; missing levels default 0', () => {
    const stats = (mock) => {
      getClassFeatures.mockReturnValue(mock);
      return basePlayerStats({ class: warlock() });
    };
    const full = stats({ arcanumLevels: { level6: 1, level7: 1, level8: 1, level9: 1 } });
    expectPool(full, ['mysticArcanumLevel6', 'mysticArcanumLevel7', 'mysticArcanumLevel8', 'mysticArcanumLevel9'], {
      mysticArcanumLevel6: { current: 1, max: 1 },
      mysticArcanumLevel7: { current: 1, max: 1 },
      mysticArcanumLevel8: { current: 1, max: 1 },
      mysticArcanumLevel9: { current: 1, max: 1 },
    }, 'all four levels = 1');
    expectPool(stats({ arcanumLevels: { level6: 1, level7: 0 } }), ['mysticArcanumLevel6', 'mysticArcanumLevel7', 'mysticArcanumLevel8', 'mysticArcanumLevel9'], {
      mysticArcanumLevel6: { current: 1, max: 1 },
      mysticArcanumLevel7: { current: 0, max: 0 },
      mysticArcanumLevel8: { current: 0, max: 0 },
      mysticArcanumLevel9: { current: 0, max: 0 },
    }, 'missing levels default 0');
  });

  // addPatronPoolResources — "Pool of d6s (number = 1 + Warlock level)" (disk).
  // improve tracked-resource-ghost-keys: gate flipped from `: 0` seed to
  // owned-only (CLA-364 idiom) — non-owners now carry NO key at all.
  it('healinglightPool: 1+level Celestial via major or subclass, level-missing -> 1, Fiend/off-class ABSENT', () => {
    const rows = [
      ['major Celestial lv5 = 6', basePlayerStats({ class: warlock({ major: { name: 'Celestial Patron' } }), level: 5 }), { current: 6, max: 6 }],
      ['subclass Celestial lv3 = 4', basePlayerStats({ class: warlock({ subclass: { name: 'Celestial Patron' } }), level: 3 }), { current: 4, max: 4 }],
      ['major Celestial level undefined = 1', basePlayerStats({ class: warlock({ major: { name: 'Celestial Patron' } }), level: undefined }), { current: 1, max: 1 }],
      // GATE ARMS (ABSENT = the key is never seeded for a non-owner; was
      // present-at-0 before the owned-only pass). The Fiend-patron arm kills
      // a dropped patron check; the wizard-Celestial arm kills a dropped
      // isWarlock gate (no sibling census computes a non-warlock Celestial
      // bucket). The plain non-warlock ABSENT arm is owned by the
      // trackedResourcesOwnership non-owner census, not re-pinned here.
      ['Fiend warlock -> key ABSENT', basePlayerStats({ class: warlock({ major: { name: 'Fiend' } }) }), ABSENT],
      ['GATE ARM: wizard major Celestial Patron -> ABSENT (isWarlock gate)', basePlayerStats({ class: { name: 'Wizard', class_levels: [], major: { name: 'Celestial Patron' }, subclass: {} }, level: 5 }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['healinglightPool'], expected, label);
  });

  // addRangerPrimalResources — exact-level class_levels row wins; floor 1
  // otherwise. fix#346 (#1532): Ranger-gated (was the reported QUIRK — every
  // class seeded >= 1). Gate mirrors the warPriest idiom of fix#336S. Plain
  // non-Ranger ABSENT arms live in the trackedResourcesOwnership census; the
  // data-bearing non-Ranger arm in the table is the unique one here.
  it('favoredEnemyUses: Ranger gate (warPriest idiom), exact-level row value, floor 1 on 0/miss', () => {
    const ranger = (classLevels) => basePlayerStats({ class: { name: 'Ranger', class_levels: classLevels, major: {}, subclass: {} } });
    const rows = [
      ['ranger lv5 row favored_enemy 2', ranger([{ level: 5, favored_enemy: 2 }]), { current: 2, max: 2 }],
      ['ranger lv5 row favored_enemy 0 -> floor 1', ranger([{ level: 5, favored_enemy: 0 }]), { current: 1, max: 1 }],
      ['ranger lv5 char, level-3 row only -> exact-match miss, floor 1', basePlayerStats({ level: 5, class: { name: 'Ranger', class_levels: [{ level: 3, favored_enemy: 2 }], major: {}, subclass: {} } }), { current: 1, max: 1 }],
      // GATE ARM: the unique one here — a class carrying a favored_enemy
      // data row must STILL miss (the gate is the class, not the data).
      // Plain non-Ranger ABSENT arms (Fighter/Cleric) are owned by the
      // trackedResourcesOwnership non-owner census; a dropped isRanger gate
      // would seed the floor-1 pool there.
      ['GATE ARM: Wizard with a favored_enemy-bearing row -> ABSENT', basePlayerStats({ class: { name: 'Wizard', class_levels: [{ level: 5, favored_enemy: 4 }], major: {}, subclass: {} } }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['favoredEnemyUses'], expected, label);
  });

  // gated.md item 8 twin (favored_enemy schema-aware gate): the seed read was
  // ruleset-BLIND (`?.favored_enemy || 0`). Mirrors the landed CharClassFeatures
  // display gate for the SAME pool — 2024 absence = corrupt row → loud console.error
  // + honest floor; 5e absence = rule-true → silent floor (KEEP-WITH-EVIDENCE, the
  // 5e rows above are byte-identical to the pre-fix face — do NOT convert loud).
  it('favoredEnemyUses: 2024 schema-aware gate — authored rides silent, absent refuses LOUD + honest floor, 5e stays silent', () => {
    // hitPoints: finite — a hydrated character always carries the
    // rules-engine stamp, so the hitPoints face stays silent and this test's
    // console assertions pin ONLY the favored_enemy face (the corrupt-max-HP
    // refusal is pinned by the base lane's dedicated test).
    const ranger2024 = (classLevels) => basePlayerStats({ name: 'TestRanger', rules: '2024', class: { name: 'Ranger', class_levels: classLevels, major: {}, subclass: {} }, hitPoints: 35 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // authored face rides SILENTLY — the pool is the column value.
      expectPool(ranger2024([{ level: 5, favored_enemy: 3 }]), ['favoredEnemyUses'], { current: 3, max: 3 }, '2024 authored');
      expect(errSpy.mock.calls.filter(c => String(c[0]).includes('favored_enemy'))).toEqual([]);

      // absent face = CORRUPT row: honest floor {1,1} + ONE loud refusal naming
      // the character identity (name, level) — never a silent fabricated 0.
      expectPool(ranger2024([{ level: 5 }]), ['favoredEnemyUses'], { current: 1, max: 1 }, '2024 absent');
      const loud = errSpy.mock.calls.filter(c => String(c[0]).includes('Ranger favored_enemy is missing'));
      expect(loud.length).toBe(1);
      expect(loud[0].slice(1)).toEqual(['TestRanger', 5]);

      // 5e absence is RULE-TRUE (the 2014 Favored Enemy grants no use-count) —
      // the honest floor rides SILENTLY (a future no-fallback sweep must NOT
      // convert this face loud; the table above already pins the 5e bytes).
      errSpy.mockClear();
      const ranger5e = basePlayerStats({ name: 'TestRanger', class: { name: 'Ranger', class_levels: [{ level: 5 }], major: {}, subclass: {} }, hitPoints: 35 });
      expectPool(ranger5e, ['favoredEnemyUses'], { current: 1, max: 1 }, '5e absent');
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  // moonlightStep + wisGatedPool — Moon circle (major OR subclass),
  // max(WIS,1); off-circle/off-class characters carry NO key.
  it('moonlightStepUses: max(WIS,1) Moon druid, WIS-missing/-negative floor 1, gated-out ABSENT', () => {
    const rows = [
      ['major Moon WIS 3', basePlayerStats({ class: druid({ major: { name: 'Circle of the Moon' } }), abilities: [{ name: 'Wisdom', bonus: 3 }] }), { current: 3, max: 3 }],
      ['subclass Moon WIS 2', basePlayerStats({ class: druid({ subclass: { name: 'Circle of the Moon' } }), abilities: [{ name: 'Wisdom', bonus: 2 }] }), { current: 2, max: 2 }],
      ['Moon, WIS entry without bonus -> 1', basePlayerStats({ class: druid({ major: { name: 'Circle of the Moon' } }), abilities: [{ name: 'Wisdom' }] }), { current: 1, max: 1 }],
      ['Moon WIS -1 -> floor 1', basePlayerStats({ class: druid({ major: { name: 'Circle of the Moon' } }), abilities: [{ name: 'Wisdom', bonus: -1 }] }), { current: 1, max: 1 }],
      ['Land druid WIS 5 -> ABSENT (owned-only pass)', basePlayerStats({ class: druid({ major: { name: 'Circle of the Land' } }), abilities: [{ name: 'Wisdom', bonus: 5 }] }), ABSENT],
      // GATE ARM: the circle name alone must NOT own the key — a dropped
      // isDruid predicate would seed max(WIS,1) here (the plain non-druid
      // ABSENT arm is owned by the trackedResourcesOwnership census).
      ['wizard major Circle of the Moon WIS 5 -> ABSENT (isDruid gate)', basePlayerStats({ class: { name: 'Wizard', class_levels: [], major: { name: 'Circle of the Moon' }, subclass: {} }, abilities: [{ name: 'Wisdom', bonus: 5 }] }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['moonlightStepUses'], expected, label);
  });

  // cosmicOmen — same wisGatedPool helper, level>=6 gate (#1515 family;
  // the _Star_Map level>=3 gate is subclass-lane-owned, not here).
  // fix#134 (#1532-b): the "cap should be 1" claim is DISPROVEN-BYTE-CITED
  // in the consolidated census test above — disk law for cosmicOmenUses is
  // max(WIS,1); the ONE-per-LR law rides the DIFFERENT key cosmicOmenEffect
  // (restRules-longRest.js resetStarMapOnLongRest). Consumers honor the
  // seed max: cosmicOmenHandler.js :11-31 + TrackedResourceInput.jsx :13.
  it('cosmicOmenUses: max(WIS,1) Stars druid at lv6 boundary, ABSENT below gate / off-circle / off-class', () => {
    const rows = [
      ['major Stars lv8 WIS 3', basePlayerStats({ class: druid({ major: { name: 'Circle of the Stars' } }), abilities: [{ name: 'Wisdom', bonus: 3 }], level: 8 }), { current: 3, max: 3 }],
      ['subclass Stars lv6 WIS 2 (gate boundary)', basePlayerStats({ class: druid({ subclass: { name: 'Circle of the Stars' } }), abilities: [{ name: 'Wisdom', bonus: 2 }], level: 6 }), { current: 2, max: 2 }],
      ['Stars lv8 WIS +5 -> 5 (disk: "times equal to your Wisdom modifier"; cap-1 would under-seed)', basePlayerStats({ class: druid({ major: { name: 'Circle of the Stars' } }), abilities: [{ name: 'Wisdom', bonus: 5 }], level: 8 }), { current: 5, max: 5 }],
      ['Stars lv5 -> ABSENT (below gate; owned-only pass)', basePlayerStats({ class: druid({ major: { name: 'Circle of the Stars' } }), abilities: [{ name: 'Wisdom', bonus: 5 }], level: 5 }), ABSENT],
      ['Moon lv10 -> ABSENT', basePlayerStats({ class: druid({ major: { name: 'Circle of the Moon' } }), abilities: [{ name: 'Wisdom', bonus: 5 }], level: 10 }), ABSENT],
      ['Stars lv8 WIS no bonus -> 1', basePlayerStats({ class: druid({ major: { name: 'Circle of the Stars' } }), abilities: [{ name: 'Wisdom' }], level: 8 }), { current: 1, max: 1 }],
      // GATE ARM: the circle name alone must NOT own the key — a dropped
      // isDruid predicate would seed max(WIS,1) here (the sibling _Star_Map
      // wizard-gate row guards the SHARED isStarsCircle predicate today, not
      // this key's own seed arm).
      ['wizard major Circle of the Stars lv8 WIS 5 -> ABSENT (isDruid gate)', basePlayerStats({ class: { name: 'Wizard', class_levels: [], major: { name: 'Circle of the Stars' }, subclass: {} }, abilities: [{ name: 'Wisdom', bonus: 5 }], level: 8 }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['cosmicOmenUses'], expected, label);
  });

  // addFeatsOfChaosResources — 1 + 0/1 caps ("one use", disk). Seeded by
  // (2024 AND subclass name) OR automation on specialActions/passives —
  // class is NOT gated (row pins it; the old "non-sorcerer -> 0" title was
  // behavior-misleading).
  it('featsOfChaosUses: 2024-subclass arm, 5e subclass alone -> 0, automation arms, cap 1', () => {
    const wild = (rules, subclassName, automation) => basePlayerStats({ rules, class: { name: 'Sorcerer', subclass: { name: subclassName }, class_levels: [], major: {} }, automation });
    const rows = [
      ['2024 Wild Magic, no automation -> 1', wild('2024', 'Wild Magic Sorcery'), { current: 1, max: 1 }],
      ['5e Wild Magic + specialActions -> 1', wild('5e', 'Wild Magic Sorcery', { specialActions: [{ type: 'feats_of_chaos' }] }), { current: 1, max: 1 }],
      ['5e Wild Magic, no automation -> ABSENT (5e needs automation; owned-only pass)', wild('5e', 'Wild Magic Sorcery'), ABSENT],
      ['specialActions alone, other subclass -> 1', wild('5e', 'Other Magic', { specialActions: [{ type: 'feats_of_chaos' }] }), { current: 1, max: 1 }],
      ['passives alone -> 1', wild('5e', 'Other Magic', { passives: [{ type: 'feats_of_chaos' }] }), { current: 1, max: 1 }],
      ['QUIRK: non-sorcerer with automation -> 1 (class-ungated)', basePlayerStats({ automation: { passives: [{ type: 'feats_of_chaos' }] } }), { current: 1, max: 1 }],
      ['Storm Sorcery, no automation -> ABSENT', wild('5e', 'Storm Sorcery'), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPool(stats, ['featsOfChaosUses'], expected, label);
  });

  it('invocation contract: getClassFeatures called exactly once per compute, with the playerStats identity', () => {
    getClassFeatures.mockReturnValue({ arcaneRecoveryLevels: 3 });
    const stats = basePlayerStats();
    computeTrackedResources(stats);
    // The ONLY pin that compute hands the FULL playerStats object to the
    // real getClassFeatures (mock-based lane tests cannot see the arg
    // shape); the call count catches a refactor that re-invokes the disk
    // read per adder. The feature->pool mapping itself is pinned by the
    // base lane's 'feature-driven seeds' table, not re-asserted here.
    expect(getClassFeatures).toHaveBeenCalledTimes(1);
    expect(getClassFeatures).toHaveBeenCalledWith(stats);
  });

  it('purity: frozen input survives compute; every seeded pool is a distinct fresh object', () => {
    getClassFeatures.mockReturnValue({ arcanumLevels: { level6: 1, level7: 1, level8: 1, level9: 1 }, maxSorceryPoints: 6 });
    const stats = basePlayerStats({
      class: warlock({ major: { name: 'Fiend' }, subclass: { name: 'Fiend' } }),
      abilities: [{ name: 'Intelligence', bonus: 2 }, { name: 'Charisma', bonus: 4 }],
      automation: { passives: [{ type: 'arcane_ward' }] },
      proficiency: 3,
    });
    Object.freeze(stats);
    Object.freeze(stats.class);
    Object.freeze(stats.abilities);
    const result = computeTrackedResources(stats);
    const pools = Object.values(result);
    expect(pools.filter((p) => !p || typeof p !== 'object')).toEqual([]);
    // No shared references anywhere: twins (arcaneWardHp/Max, keystone
    // focus/ki) are separate objects, so a later consume can split them.
    expect(new Set(pools).size).toBe(pools.length);
    // fix#346: fixture is rules '5e' — Dark One's seed is exactly 1 (was
    // max(1,CHA)=4 under the old both-rulesets shape; flipped honestly).
    expect(result.darkOnesLuckUses).toEqual({ current: 1, max: 1 });
    expect(result.arcaneWardMax).toEqual({ current: 12, max: 12 });
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SUBCLASS/ANCESTRY-KEYED seed lane for src/services/rules/trackedResources.js.
// Owns the 8 subclass/ancestry-keyed seed adders + the applyServerOverride
// EXTRA arms (computed-not-in-registry override, falsy-0 registry add, null-
// for-new-key, registry-gap non-re-addability, input-immutability purity,
// non-object fresh copy).
// 2026-12-25 maintain pass (7 -> 7 its, trims only): entry-level copy-
//   strategy identity asserts (untouched-shared / touched-fresh toBe) and the
//   subsumed sorceryPoints toBeUndefined REMOVED — the behavioral contract is
//   input-immutability + distinct output, which the snapshot/not.toBe asserts
//   pin; entry reference sharing would break a legitimate deep-copy refactor
//   with zero behavior change. Junk-input loop collapsed 4 -> 2 variants
//   (null kills the falsy guard, 42 the typeof arm; 'not an object' and
//   undefined exercise the same two arms).
// Lane split (siblings — nothing here is re-pinned there and vice versa):
//   trackedResources.test.js        -> registry golden, two-way Venn, core/
//     feature/martial ladders, override MERGE CONTRACT (registry-key override,
//     null-preserve-existing, falsy-0-apply, registry adds, unknown ignore)
//   trackedResourcesAdditional...   -> remaining seed lanes + disk law census
//   trackedResourcesOwnership...    -> non-owner ABSENT census (40 keys on a
//     real-disk Fighter bucket), latch classification
//   restRules lanes                 -> re-arm seams (LONG_REST_RESOURCES)
// PRESERVED-CITED-BY: naturesVeilHandler.test.js:9 cites this file for the
//   tireless/naturesVeil max DEFINITION — the Ranger ladder pins max(WIS,1)
//   at the disk lv10/lv14 rows.
//
// Seed formulas (disk-cited; the census test below pins the bytes):
//   _Star_Map_freeCastCount      isDruid + 'Circle of the Stars' + lv>=3,
//                                max(WIS,1) — 2024 'Star Map' uses_expression
//                                'WIS modifier_min_1'
//   _Steps_of_the_Fey_freeCast   isWarlock + 'Archfey Patron' + 2024 + lv>=3
//                                + bonusActions type 'steps_of_the_fey',
//                                max(CHA,1) — 'CHA modifier_min_1'
//   tirelessUses                 Ranger lv>=10, max(WIS,1), 2024-only
//   naturesVeilUses              Ranger lv>=14, max(WIS,1), 2024-only
//   stonecunningUses             race trait 'Stonecunning' + automation,
//                                uses = proficiency ('proficiency_bonus')
//   stonesEnduranceUses          subrace trait "Stone's Endurance" (Goliath
//                                'Stone Giant'), uses = proficiency
//   stormsThunderUses            subrace trait "Storm's Thunder" (Goliath
//                                'Storm Giant'), uses = proficiency
//   preserveLifePool             isCleric + 'Life Domain', 5 * level (both
//                                rulesets; no lv gate — channel cost gated in
//                                handler). Level-undefined -> 0 (|| 0).
// GATE-LEAK AUDIT of the 8 adders: ALL gated (class/race/trait/automation).
//   Zero non-owner-class seed leaks. Non-owner fixtures assert ABSENT
//   (owned-only pass — no `: 0` ghosts; the non-owner census itself is owned
//   by trackedResourcesOwnership.test.js, not re-pinned here).
// VENN GAP (reported, not invented away): _Star_Map_freeCastCount is computed
//   but NOT in ALL_TRACKED_RESOURCES (the registry-absent fact is pinned by
//   the base lane's golden) — consequence pinned here: applyServerOverride can
//   OVERRIDE it when present but CANNOT re-add it once absent.
// RULESET GATES: tireless/naturesVeil are 2024-only (5e disk Ranger has NO
//   Tireless/Nature's Veil rows at any level). 5e subclass names ('Moon',
//   'The Archfey', 'Life') never match the 2024-major-name gates (drift
//   reported; the census pins the 5e disk names). preserveLifePool has NO
//   ruleset gate — the 'Life Domain' NAME is the only gate, so its 5e
//   near-miss row is load-bearing (kills adding 'Life' to the name list).
// MOCK CENSUS: 0 module mocks. getClassFeatures (the module's sole import)
//   runs REAL — a pure in-memory class-rules dispatch; this lane's keys never
//   read its output, so mocking would be over-mocking. Unit under test never
//   mocked. No dead-module mocks. NO CLOCK: 0 Date.now/setTimeout/
//   setInterval in the module; re-arm seams are restRules-owned, not here.
//
// Kill-matrix (every mutation flips >=1 row):
//   drop isDruid/isWarlock/isCleric/isRanger gates -> gate rows; drop lv>=3/
//   >=10/>=14 gates -> boundary rows (lv2/lv9/lv13); drop matchesPatron
//   major-or-subclass arm -> subclass rows; drop automation/bonusActions/type
//   gates -> no-automation/other-type rows; remove Math.max(...,1) floor or
//   change floor to 0 -> WIS/CHA 0 rows; drop || 0 -> no-entry/no-bonus rows;
//   drop proficiency || 0 -> prof-undefined row; swap fromSubrace flag ->
//   trait-placement row; drop trait automation truthiness -> automation:false
//   row; loosen exact-name match -> lowercase row; 5*level formula -> lv5/lv8
//   values; drop is2024 -> 5e rows; drop override-arm registry check ->
//   _Star_Map override row; drop new-key truthiness arm -> naturesVeilUses:0
//   row; drop non-object guard -> junk rows; drop shallow-copy freshness ->
//   input-immutability snapshot assert.

import { describe, it, expect } from 'vitest';

import classes2024 from '../../../public/data/2024/classes.json';
import classes5e from '../../../public/data/classes.json';
import races2024 from '../../../public/data/2024/races.json';

import { computeTrackedResources, applyServerOverride } from './trackedResources.js';

// ── disk row extractors (existence-census-first; drift throws, never fabricate) ──

const major2024 = (className, majorName) => {
  const hit = (classes2024.find((c) => c.name === className)?.majors || [])
    .find((m) => m.name === majorName);
  if (!hit) throw new Error(`disk drift: 2024 ${className} major '${majorName}' missing from classes.json`);
  return hit;
};
const rangerFeat2024 = (level, featName) => {
  const cl = (classes2024.find((c) => c.name === 'Ranger').class_levels || []).find((x) => x.level === level);
  const feat = (cl?.features || []).find((f) => f.name === featName);
  if (!feat) throw new Error(`disk drift: 2024 Ranger lv${level} '${featName}' missing`);
  return feat;
};
const traitOf = (raceName, traitName, subraceName) => {
  const race = races2024.find((r) => r.name === raceName);
  const list = subraceName
    ? (race?.subraces || []).find((s) => s.name === subraceName)?.traits || []
    : race?.traits || [];
  const hit = list.find((t) => t.name === traitName);
  if (!hit) throw new Error(`disk drift: ${raceName}${subraceName ? '/' + subraceName : ''} trait '${traitName}' missing from 2024 races.json`);
  return hit;
};

// Disk literals — extracted, never retyped.
const STARS = major2024('Druid', 'Circle of the Stars');
const MOON = major2024('Druid', 'Circle of the Moon');
const ARCHFEY = major2024('Warlock', 'Archfey Patron');
const CELESTIAL = major2024('Warlock', 'Celestial Patron');
const LIFE = major2024('Cleric', 'Life Domain');
const WAR = major2024('Cleric', 'War Domain');
const tirelessDisk = rangerFeat2024(10, 'Tireless');
const veilDisk = rangerFeat2024(14, "Nature's Veil");
const stonecunningDisk = traitOf('Dwarf', 'Stonecunning');
const goliathSub = (subName) => {
  const sub = (races2024.find((r) => r.name === 'Goliath')?.subraces || []).find((s) => s.name === subName);
  if (!sub) throw new Error(`disk drift: Goliath subrace '${subName}' missing from 2024 races.json`);
  return sub;
};
const stonesEnduranceDisk = traitOf('Goliath', "Stone's Endurance", 'Stone Giant');
const stormsThunderDisk = traitOf('Goliath', "Storm's Thunder", 'Storm Giant');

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

const cls = (name, majorName, extra = {}) => ({
  name,
  class_levels: [],
  major: majorName ? { name: majorName } : {},
  subclass: {},
  ...extra,
});
const diskAbilities = (name, bonus) => [{ name, bonus }];
const stepsAutomation = { bonusActions: [{ type: ARCHFEY.features.find((f) => /steps/i.test(f.name)).automation.type }] };

// Row runner (canonical form, siblings): failure names the row.
// improve ghost-keys (owned-only pass): a value of ABSENT asserts the key is
// NOT created — the non-owner `: 0` ghost seeds were retired.
const ABSENT = Symbol('ABSENT');
function expectPools(stats, keys, expected, label) {
  const result = computeTrackedResources(stats);
  const single = typeof expected === 'object' && expected !== null && 'current' in expected;
  for (const key of keys) {
    const want = single || expected === ABSENT ? expected : expected[key];
    if (want === ABSENT) {
      expect(result, `${label}:${key}`).not.toHaveProperty(key);
    }
  }
  const actual = {};
  const wantMap = {};
  for (const key of keys) {
    const exp = single || expected === ABSENT ? expected : expected[key];
    if (exp === ABSENT) continue;
    actual[key] = result[key];
    wantMap[key] = exp;
  }
  expect({ [label]: actual }).toEqual({ [label]: wantMap });
  return result;
}

// ── disk census: formula sources + name-space drift, byte-exact ──

describe('disk census (both rulesets, existence-first)', () => {
  it('every gate name + seed formula traced to disk bytes; 5e name-space drift quantified', () => {
    // 2024 grant structure: uses/level/formula per disk row.
    const starMap = STARS.features.find((f) => f.name === 'Star Map');
    expect([starMap.level, starMap.automation.type, starMap.automation.uses_expression])
      .toEqual([3, 'free_spell', 'WIS modifier_min_1']); // -> max(WIS,1), lv>=3
    const steps = ARCHFEY.features.find((f) => f.name === 'Steps of the Fey');
    expect([steps.level, steps.automation.type, steps.automation.uses_expression])
      .toEqual([3, 'steps_of_the_fey', 'CHA modifier_min_1']);
    const preserve = LIFE.features.find((f) => /preserve life/i.test(f.name));
    expect([preserve.automation.poolExpression, preserve.automation.resourceKey])
      .toEqual(['5 * cleric_level', 'preserveLifePool']);
    expect([tirelessDisk.level, tirelessDisk.automation.resourceKey, tirelessDisk.description.includes('minimum once')])
      .toEqual([10, 'tirelessUses', true]);
    expect([veilDisk.level, veilDisk.automation.resourceKey])
      .toEqual([14, 'naturesVeilUses']);
    expect([stonecunningDisk.automation.type, stonecunningDisk.automation.uses])
      .toEqual(['stonecunning', 'proficiency_bonus']);
    expect([stonesEnduranceDisk.automation.type, stonesEnduranceDisk.automation.uses, stormsThunderDisk.automation.type, stormsThunderDisk.automation.uses])
      .toEqual(['stones_endurance', 'proficiency_bonus', 'storms_thunder', 'proficiency_bonus']);

    // Disk-owner census: giant traits live on GOLIATH subraces, not Hill Dwarf
    // (old suite titles said Hill Dwarf — never retyped here).
    const dwarf = races2024.find((r) => r.name === 'Dwarf');
    expect((dwarf.subraces || []).every((s) => !(s.traits || []).some((t) => /endurance|thunder/i.test(t.name)))).toBe(true);

    // 5e name-space drift (reported): module literals are 2024-major names;
    // 5e disk subclass names never match, and 5e disk Ranger lacks the
    // Tireless/Nature's Veil rows the lv-gates key on.
    const namesIn = (cls5Name) => classes5e.find((c) => c.name === cls5Name).subclasses.map((s) => s.name);
    expect(namesIn('Druid')).toEqual(['Land', 'Moon']);
    expect(namesIn('Warlock')).toEqual(['Fiend', 'The Archfey', 'The Great Old One']);
    expect(namesIn('Cleric')).toEqual(['Life', 'Knowledge', 'Light', 'Nature', 'Tempest', 'Trickery', 'War']);
    const r5lv = classes5e.find((c) => c.name === 'Ranger').class_levels;
    expect(r5lv.find((cl) => cl.level === 10).features.map((f) => f.name)).toEqual(['Hide in Plain Sight', 'Natural Explorer']);
    expect(r5lv.find((cl) => cl.level === 14).features.map((f) => f.name)).toEqual(['Favored Enemy', 'Vanish']);
  });
});

// ── subclass-gated seed tables ──

describe('subclass-gated seeds', () => {
  it('_Star_Map_freeCastCount — Stars lv>=3 gate, max(WIS,1), isDruid gate', () => {
    const druid = (majorName, level, abilities = [], viaSubclass = false) => basePlayerStats({
      rules: '2024',
      level,
      class: cls('Druid', viaSubclass ? undefined : majorName, viaSubclass ? { subclass: { name: majorName } } : {}),
      abilities,
    });
    const rows = [
      ['major Stars lv5 WIS+3', druid(STARS.name, 5, diskAbilities('Wisdom', 3)), { current: 3, max: 3 }],
      ['subclass Stars lv3 boundary WIS+2', druid(STARS.name, 3, diskAbilities('Wisdom', 2), true), { current: 2, max: 2 }],
      ['Stars lv2 -> ABSENT (below disk lv3 grant; owned-only pass)', druid(STARS.name, 2, diskAbilities('Wisdom', 5)), ABSENT],
      ['Moon lv5 WIS+5 -> ABSENT', druid(MOON.name, 5, diskAbilities('Wisdom', 5)), ABSENT],
      ['GATE: wizard major Stars -> ABSENT (isDruid gate)', basePlayerStats({ rules: '2024', level: 5, class: cls('Wizard', STARS.name), abilities: diskAbilities('Wisdom', 5) }), ABSENT],
      ['WIS entry without bonus -> floor 1', druid(STARS.name, 5, [{ name: 'Wisdom' }]), { current: 1, max: 1 }],
      ['WIS -1 -> floor 1', druid(STARS.name, 5, diskAbilities('Wisdom', -1)), { current: 1, max: 1 }],
      ['no abilities at all -> floor 1', druid(STARS.name, 5), { current: 1, max: 1 }],
    ];
    for (const [label, stats, expected] of rows) expectPools(stats, ['_Star_Map_freeCastCount'], expected, label);
  });

  it('_Steps_of_the_Fey_freeCastCount — warlock+Archfey+2024+lv>=3+automation gate, max(CHA,1) per disk BY-name row', () => {
    const war = (majorName, level, automation, abilities = [], viaSubclass = false) => basePlayerStats({
      rules: '2024',
      level,
      class: cls('Warlock', viaSubclass ? undefined : majorName, viaSubclass ? { subclass: { name: majorName } } : {}),
      automation,
      abilities,
    });
    const rows = [
      ['major Archfey lv5 CHA+3', war(ARCHFEY.name, 5, stepsAutomation, diskAbilities('Charisma', 3)), { current: 3, max: 3 }],
      // Disk floor is lv3 (the grant level); the rec's lv6 floor is REFUTED at
      // bytes (steps.level === 3, census test above) — the lv3/lv5 seed rows
      // below are the pins.
      ['subclass Archfey lv2 -> ABSENT (below disk lv3 grant; owned-only pass)', war(ARCHFEY.name, 2, stepsAutomation, diskAbilities('Charisma', 2), true), ABSENT],
      ['subclass Archfey lv3 boundary -> seeds (disk BY-name grant level)', war(ARCHFEY.name, 3, stepsAutomation, diskAbilities('Charisma', 2), true), { current: 2, max: 2 }],
      ['Archfey, no bonusActions -> ABSENT (owned-only pass)', war(ARCHFEY.name, 5, undefined), ABSENT],
      ['Archfey, other bonusAction type -> ABSENT', war(ARCHFEY.name, 5, { bonusActions: [{ type: 'misty_step' }] }, diskAbilities('Charisma', 5)), ABSENT],
      ['Celestial Patron + steps automation -> ABSENT (patron gate)', war(CELESTIAL.name, 5, stepsAutomation, diskAbilities('Charisma', 5)), ABSENT],
      ['GATE: wizard Archfey + automation -> ABSENT (isWarlock gate)', basePlayerStats({ rules: '2024', level: 5, class: cls('Wizard', ARCHFEY.name), automation: stepsAutomation, abilities: diskAbilities('Charisma', 5) }), ABSENT],
      ['CHA 0 -> floor 1', war(ARCHFEY.name, 5, stepsAutomation, diskAbilities('Charisma', 0)), { current: 1, max: 1 }],
      ['CHA entry without bonus -> floor 1', war(ARCHFEY.name, 5, stepsAutomation, [{ name: 'Charisma' }]), { current: 1, max: 1 }],
      // fix#346: 5e RULESET gate — 5e/classes.json carries NO 'Steps of the
      // Fey' row at any level (sole file hit repo-wide is 2024/classes.json);
      // disk-absent = no-resource-in-that-edition, same ruling as the
      // tireless/naturesVeil fix#134 idiom.
      ['RULESET-GATED: 5e major Archfey + automation -> ABSENT (no 5e disk row)', basePlayerStats({ rules: '5e', level: 5, class: cls('Warlock', ARCHFEY.name), automation: stepsAutomation, abilities: diskAbilities('Charisma', 5) }), ABSENT],
    ];
    for (const [label, stats, expected] of rows) expectPools(stats, ['_Steps_of_the_Fey_freeCastCount'], expected, label);
  });

  it('Ranger ladder — tireless lv>=10 / naturesVeil lv>=14, gate-separated, max(WIS,1), class-gated, RULESET-GATED 2024-only', () => {
    const ranger = (level, abilities, rules = '2024') => basePlayerStats({ rules, level, class: cls('Ranger', undefined), abilities });
    const both = ['tirelessUses', 'naturesVeilUses'];
    const rows = [
      ['lv10 tireless live, veil ABSENT (gate separation)', ranger(10, diskAbilities('Wisdom', 3)), { tirelessUses: { current: 3, max: 3 }, naturesVeilUses: ABSENT }],
      ['lv9 tireless boundary miss -> both ABSENT', ranger(9, diskAbilities('Wisdom', 3)), { tirelessUses: ABSENT, naturesVeilUses: ABSENT }],
      ['lv13 veil miss, tireless live', ranger(13, diskAbilities('Wisdom', 5)), { tirelessUses: { current: 5, max: 5 }, naturesVeilUses: ABSENT }],
      ['lv14 both live WIS+4', ranger(14, diskAbilities('Wisdom', 4)), { tirelessUses: { current: 4, max: 4 }, naturesVeilUses: { current: 4, max: 4 } }],
      ['lv12 WIS 0 -> floor 1', ranger(12, diskAbilities('Wisdom', 0)), { tirelessUses: { current: 1, max: 1 }, naturesVeilUses: ABSENT }],
      ['lv10 no Wisdom entry -> floor 1', ranger(10, []), { tirelessUses: { current: 1, max: 1 }, naturesVeilUses: ABSENT }],
      ['GATE: druid lv15 WIS+5 -> both ABSENT (isRanger gate)', basePlayerStats({ rules: '2024', level: 15, class: cls('Druid', MOON.name), abilities: diskAbilities('Wisdom', 5) }), { tirelessUses: ABSENT, naturesVeilUses: ABSENT }],
      // fix#134: disk census — 5e Ranger lv10 rows are 'Hide in Plain
      // Sight'/'Natural Explorer', lv14 rows 'Favored Enemy'/'Vanish'
      // (census test above, bytes). No Tireless/Veil rows in the 5e disk at
      // ANY level -> no key at all. Pre-fix capture: lv15 WIS+2 seeded
      // {2,2} (drift row, flipped here).
      ['RULESET-GATED: 5e ranger lv15 -> both ABSENT (was drift {2,2}; 5e disk has no rows)', ranger(15, diskAbilities('Wisdom', 2), '5e'), { tirelessUses: ABSENT, naturesVeilUses: ABSENT }],
    ];
    for (const [label, stats, expected] of rows) expectPools(stats, both, expected, label);
  });

  it('preserveLifePool — cleric+Life Domain 5*level; non-owner gate arms ABSENT; 5e near-miss absent', () => {
    const cle = (majorName, level, viaSubclass = false, rules = '2024') => basePlayerStats({
      rules,
      level,
      class: cls('Cleric', viaSubclass ? undefined : majorName, viaSubclass ? { subclass: { name: majorName } } : {}),
    });
    const rows = [
      ['major Life lv5 -> 25 (disk 5*cleric_level)', cle(LIFE.name, 5), { current: 25, max: 25 }],
      ['subclass Life lv8 -> 40', cle(LIFE.name, 8, true), { current: 40, max: 40 }],
      // Owner with level undefined still seeds {0,0}: ownership decides presence.
      ['level undefined -> 0 (|| 0, owner keeps key)', cle(LIFE.name, undefined), { current: 0, max: 0 }],
      ['lv1 -> 5 (no lv gate; channel cost gated in handler)', cle(LIFE.name, 1), { current: 5, max: 5 }],
    ];
    for (const [label, stats, expected] of rows) expectPools(stats, ['preserveLifePool'], expected, label);
    // Non-owner arms: flipped from present-at-0 to ABSENT. The 5e near-miss
    // arm is LOAD-BEARING: this lane has no ruleset gate, so the 'Life Domain'
    // name is the only gate — it kills adding the 5e disk name 'Life'.
    const absentRows = [
      ['major War lv10 -> key ABSENT (was {0,0})', cle(WAR.name, 10)],
      ['GATE: druid major Life Domain -> key ABSENT (was {0,0}, isCleric gate)', basePlayerStats({ rules: '2024', level: 5, class: cls('Druid', LIFE.name) })],
      ['5e near-miss disk name Life -> key ABSENT (gates are 2024 names; drift reported)', basePlayerStats({ rules: '5e', level: 8, class: cls('Cleric', 'Life') })],
    ];
    for (const [label, stats] of absentRows) {
      expect(computeTrackedResources(stats), label).not.toHaveProperty('preserveLifePool');
    }
  });

  it('ancestral trait gates — disk trait bytes, subrace placement flag, automation truthiness, proficiency formula, exact-name match (miss arms ABSENT, owned-only pass)', () => {
    const rows = [
      ['Dwarf Stonecunning (disk) prof 4', basePlayerStats({ race: { name: 'Dwarf', traits: [stonecunningDisk] }, proficiency: 4 }), { stonecunningUses: { current: 4, max: 4 } }],
      ['Stonecunning automation:false / missing -> ABSENT', basePlayerStats({ race: { name: 'Dwarf', traits: [{ name: stonecunningDisk.name, automation: false }, { name: stonecunningDisk.name }] }, proficiency: 4 }), { stonecunningUses: ABSENT }],
      ['lowercase near-miss stonecunning -> ABSENT (exact match)', basePlayerStats({ race: { name: 'Dwarf', traits: [{ name: stonecunningDisk.name.toLowerCase(), automation: stonecunningDisk.automation }] }, proficiency: 4 }), { stonecunningUses: ABSENT }],
      ['Stone Giant (disk) prof 3 — endurance live, thunder ABSENT (cross-key separation)', basePlayerStats({ race: { name: 'Goliath', traits: [], subrace: { name: 'Stone Giant', traits: goliathSub('Stone Giant').traits } }, proficiency: 3 }), { stonesEnduranceUses: { current: 3, max: 3 }, stormsThunderUses: ABSENT }],
      ['Storm Giant (disk) prof 3 — thunder live, endurance ABSENT', basePlayerStats({ race: { name: 'Goliath', traits: [], subrace: { name: 'Storm Giant', traits: goliathSub('Storm Giant').traits } }, proficiency: 3 }), { stonesEnduranceUses: ABSENT, stormsThunderUses: { current: 3, max: 3 } }],
      ["placement: Stone's Endurance on race.traits (not subrace) -> ABSENT (fromSubrace flag)", basePlayerStats({ race: { name: 'Goliath', traits: [{ name: stonesEnduranceDisk.name, automation: stonesEnduranceDisk.automation }] }, proficiency: 3 }), { stonesEnduranceUses: ABSENT }],
      ['subrace missing -> both ABSENT (no crash, no seed)', basePlayerStats({ race: { name: 'Goliath', traits: [] }, proficiency: 3 }), { stonesEnduranceUses: ABSENT, stormsThunderUses: ABSENT }],
      ['race missing -> all ABSENT', basePlayerStats(), { stonecunningUses: ABSENT, stonesEnduranceUses: ABSENT, stormsThunderUses: ABSENT }],
      ['trait present, proficiency undefined -> 0 (|| 0, owner keeps key)', basePlayerStats({ race: { name: 'Dwarf', traits: [stonecunningDisk] } }), { stonecunningUses: { current: 0, max: 0 } }],
    ];
    for (const [label, stats, expected] of rows) expectPools(stats, Object.keys(expected), expected, label);
  });
});

// ── applyServerOverride extra arms — registry-add half, NOT the computed-key
//    merge contract (base lane owns registry-key override / null-preserve /
//    falsy-0-apply / registry adds / unknown ignore). ──

describe('applyServerOverride extra arms', () => {
  it('computed-not-in-registry key overrides (max preserved), falsy-0 registry add, null-for-new-key stays absent, registry-gap key not re-addable, input-immutability purity, non-object fresh copies', () => {
    const computed = {
      hitPoints: { current: 20, max: 20 },
      _Star_Map_freeCastCount: { current: 3, max: 3 },
    };
    const snapshot = JSON.parse(JSON.stringify(computed));
    const result = applyServerOverride(computed, {
      _Star_Map_freeCastCount: 7,   // computed key NOT in registry: override arm, max preserved
      naturesVeilUses: 0,           // registry, computed-absent -> 0 IS added {0,0} (pool-0 vs absent)
      sorceryPoints: null,          // null for new tracked key -> stays absent
    });
    expect(result).toEqual({
      hitPoints: { current: 20, max: 20 },
      _Star_Map_freeCastCount: { current: 7, max: 3 },
      naturesVeilUses: { current: 0, max: 0 },
    });
    // (sorceryPoints absent-from-result is proven by the full-set toEqual above.)
    // The registry gap has an owner-side consequence: _Star_Map free-cast can be
    // OVERRIDDEN but never RE-ADDED once absent from computed.
    expect(applyServerOverride({}, { _Star_Map_freeCastCount: 5 })).toEqual({});

    // Purity: input never mutated; output is a distinct object. (Entry-level
    // reference sharing is an implementation detail — not pinned; a deep-copy
    // refactor must not fail this lane.)
    expect(computed).toEqual(snapshot);
    expect(result).not.toBe(computed);

    // Non-object serverData: fresh copy of computed, no throw. Two variants
    // cover both guard arms: null the falsy guard, 42 the typeof arm.
    for (const junk of [null, 42]) {
      const out = applyServerOverride(computed, junk);
      expect(out).toEqual(computed);
      expect(out).not.toBe(computed);
    }
  });
});
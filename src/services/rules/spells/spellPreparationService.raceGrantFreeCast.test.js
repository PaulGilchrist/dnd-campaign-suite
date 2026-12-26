// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S293 — race-grant spell free-cast usage limits [S128 sub-fleet 2, the cast-lane seam].
// S313 — race-grant free casts with a book-stated CAST LEVEL resolve AT that level
//        (PHB 2014 p.42 Tiefling Infernal Legacy: hellish rebuke "as a 2nd-level
//        spell" — the S313 census found it as the ONLY level-stated face in either
//        edition; see the S313 describe block below).
//
// The book-true gap this file pins: races grant SPELLS with book-stated free-cast
// usage limits ("you can cast it once without a spell slot, and you regain the
// ability to do so when you finish a Long Rest" — PHB 2024 Elf Elven Lineage +
// Tiefling Fiendish Legacy; "a number of times equal to your Proficiency Bonus"
// — PHB 2024 Gnome Forest Gnome; "once with this trait ... when you finish a long
// rest" — PHB 2014 Drow Magic / Infernal Legacy + EEPCC Earth Genasi Merge with
// Stone). The FREE_CAST_CHECKS race-grant channel authorizes the free-cast leg
// while the per-spell latch (CLA-308 key shape) holds uses; a spent latch falls
// through to slot payment (NO NARROWING — the book still allows casting with a
// slot); the Long Rest re-arms the latch (restRules-longRest.raceGrant test).
//
// Disk faces (data-driven — drift-throw if the rows move):
//   • 2024 public/data/2024/races.json automation.options: `levelNSpellFreeCast`
//     usage specs beside each `levelNSpell` grant.
//   • 5e public/data/races.json traits' `spells` rows: `free_cast` usage specs
//     (+ the S313 optional `cast_level` face on the Infernal Legacy Hellish
//     Rebuke row).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn(() => null);
  const clearRuntimeState = vi.fn();
  return { setRuntimeValue, getRuntimeValue, clearRuntimeState };
});

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  addConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

import { isFreeCastAuthorized, prepareSpellCast, incrementFreeCastResource, collectRaceGrantFreeCastSpecs, raceFreeCastLatchKey } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'RaceGrantHero';

// ---- disk bytes (drift-throw if the rows move) -------------------------------------
const races2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/races.json'), 'utf8'));
const races5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/races.json'), 'utf8'));
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const spells5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/spells.json'), 'utf8'));

const elfTrait2024 = races2024.find(r => r.name === 'Elf').traits.find(t => t.automation?.type === 'elfish_lineage');
const gnomeTrait2024 = races2024.find(r => r.name === 'Gnome').traits.find(t => t.automation?.type === 'gnomish_lineage');
const tieflingTrait2024 = races2024.find(r => r.name === 'Tiefling').traits.find(t => t.automation?.type === 'fiendish_legacy');
if (!elfTrait2024 || !gnomeTrait2024 || !tieflingTrait2024) {
  throw new Error('disk drift: 2024 races.json lineage automation rows absent');
}
const drowOption2024 = elfTrait2024.automation.options.find(o => o.name === 'Drow');
const forestGnomeOption2024 = gnomeTrait2024.automation.options.find(o => o.name === 'Forest Gnome');
if (drowOption2024?.level3SpellFreeCast?.uses !== 1 || drowOption2024?.level5SpellFreeCast?.uses !== 1) {
  throw new Error('disk drift: Drow level3/5SpellFreeCast uses bytes changed — re-read races.json');
}
if (forestGnomeOption2024?.level1SpellFreeCast?.uses !== 'proficiency_bonus') {
  throw new Error('disk drift: Forest Gnome level1SpellFreeCast proficiency_bonus face changed — re-read races.json');
}

const tieflingTrait5e = races5e.find(r => r.name === 'Tiefling').traits.find(t => t.name === 'Infernal Legacy');
const drowTrait5e = races5e.find(r => r.name === 'Elf').subraces.find(s => s.name === 'Dark Elf').racial_traits.find(t => t.name === 'Drow Magic');
const earthGenasiTrait5e = races5e.find(r => r.name === 'Genasi').subraces.find(s => s.name === 'Earth Genasi').racial_traits.find(t => t.name === 'Merge With Stone');
if (!tieflingTrait5e || !drowTrait5e || !earthGenasiTrait5e) {
  throw new Error('disk drift: 5e races.json spell-grant traits absent');
}
const infernalLegacyRows5e = tieflingTrait5e.spells;
if (infernalLegacyRows5e.find(r => r.name === 'Hellish Rebuke')?.free_cast?.uses !== 1) {
  throw new Error('disk drift: 5e Infernal Legacy Hellish Rebuke free_cast bytes changed — re-read races.json');
}
// S313 drift guard: the PHB 2014 p.42 book-stated cast level on the free
// instance ("as a 2nd-level spell") — the ONLY level-stated face in either
// edition (census below).
if (infernalLegacyRows5e.find(r => r.name === 'Hellish Rebuke')?.free_cast?.cast_level !== 2) {
  throw new Error('disk drift: 5e Infernal Legacy Hellish Rebuke cast_level bytes changed — re-read races.json (S313: PHB 2014 p.42 "as a 2nd-level spell")');
}
const infernalOption2024 = tieflingTrait2024.automation.options.find(o => o.name === 'Infernal');
if (!infernalOption2024) {
  throw new Error('disk drift: 2024 Fiendish Legacy Infernal option absent — re-read races.json');
}

function diskSpell2024(name) {
  const row = spells2024.find(s => s.name === name);
  if (!row) throw new Error(`disk drift: 2024 spells.json '${name}' row absent`);
  return row;
}
function diskSpell5e(name) {
  const row = spells5e.find(s => s.name === name);
  if (!row) throw new Error(`disk drift: 5e spells.json '${name}' row absent`);
  return row;
}

// ---- fixtures -------------------------------------------------------------------------
// A 2024 character: the collector routes the disk trait's automation into
// playerStats.automation.specialActions (automationRouter.js:285-286) — the
// { type, name, options } shape the cast seam scans.
function make2024Stats({ raceName, subraceName, trait, level = 5, proficiency = 3, rows = [] }) {
  return {
    name: CASTER,
    rules: '2024',
    level,
    proficiency,
    race: { name: raceName, subrace: { name: subraceName } },
    class: { name: 'Barbarian' },
    abilities: [],
    spellAbilities: { spellCastingAbility: 'Charisma', spells: rows },
    automation: {
      actions: [],
      bonusActions: [],
      specialActions: [{ type: trait.automation.type, name: trait.name, options: trait.automation.options }],
      passives: [],
    },
  };
}

// A 5e character: race.traits + subrace.racial_traits ride the disk-joined race
// shape (spellCalc.js applyRaceSpellTraits reads the same faces).
function make5eStats({ raceName, subrace, traits = [], level = 5, rows = [] }) {
  return {
    name: CASTER,
    rules: '5e',
    level,
    proficiency: 3,
    race: subrace ? { name: raceName, subrace } : { name: raceName, traits },
    class: { name: 'Barbarian' },
    abilities: [],
    spellAbilities: { spellCastingAbility: 'Charisma', spells: rows },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
  };
}

const drowStats = (overrides = {}) => make2024Stats({
  raceName: 'Elf',
  subraceName: 'Drow',
  trait: elfTrait2024,
  rows: [
    { ...diskSpell2024('Faerie Fire'), prepared: 'Always', _raceFreeCastGrant: true },
    { ...diskSpell2024('Darkness'), prepared: 'Always', _raceFreeCastGrant: true },
  ],
  ...overrides,
});

const forestGnomeStats = (overrides = {}) => make2024Stats({
  raceName: 'Gnome',
  subraceName: 'Forest Gnome',
  trait: gnomeTrait2024,
  rows: [{ ...diskSpell2024('Speak with Animals'), prepared: 'Always', _raceFreeCastGrant: true }],
  ...overrides,
});

const infernalTieflingStats = (overrides = {}) => make2024Stats({
  raceName: 'Tiefling',
  subraceName: 'Infernal',
  trait: tieflingTrait2024,
  rows: [
    { ...diskSpell2024('Hellish Rebuke'), prepared: 'Always', _raceFreeCastGrant: true },
    { ...diskSpell2024('Darkness'), prepared: 'Always', _raceFreeCastGrant: true },
  ],
  ...overrides,
});

const tiefling5eStats = (overrides = {}) => make5eStats({
  raceName: 'Tiefling',
  level: 5,
  traits: races5e.find(r => r.name === 'Tiefling').traits,
  rows: [
    { ...diskSpell5e('Hellish Rebuke'), prepared: 'Always' },
    { ...diskSpell5e('Darkness'), prepared: 'Always' },
  ],
  ...overrides,
});

const darkElf5eStats = (overrides = {}) => make5eStats({
  raceName: 'Elf',
  subrace: { name: 'Dark Elf', racial_traits: races5e.find(r => r.name === 'Elf').subraces.find(s => s.name === 'Dark Elf').racial_traits },
  rows: [
    { ...diskSpell5e('Faerie Fire'), prepared: 'Always' },
    { ...diskSpell5e('Darkness'), prepared: 'Always' },
  ],
  ...overrides,
});

const earthGenasi5eStats = (overrides = {}) => make5eStats({
  raceName: 'Genasi',
  subrace: { name: 'Earth Genasi', racial_traits: races5e.find(r => r.name === 'Genasi').subraces.find(s => s.name === 'Earth Genasi').racial_traits },
  rows: [{ ...diskSpell5e('Pass Without Trace'), prepared: 'Always' }],
  ...overrides,
});

// S313 fixture: a 5e character carrying ONE custom spell-grant trait (the
// validator-bar / census-contradiction fixtures mutate the disk shape
// in-memory; the disk census pins stay honest).
function customTrait5eStats(spellRows) {
  return make5eStats({
    raceName: 'Tiefling',
    level: 5,
    traits: [{ name: 'Infernal Legacy', spells: spellRows }],
    rows: spellRows.map(r => ({ ...diskSpell5e(r.name), prepared: 'Always' })),
  });
}

// Seed a spent counter; every absent key reads back null, never undefined
// (real store semantics — getRuntimeValue answers null for absent keys).
function seedRuntime(map) {
  getRuntimeValue.mockImplementation((_characterKey, key) => (key in map ? map[key] : null));
}

const raceReads = () => getRuntimeValue.mock.calls.filter(c => String(c[1]).includes('_freeCastCount'));

beforeEach(() => {
  vi.clearAllMocks();
  getRuntimeValue.mockReturnValue(null);
});

describe('S293 disk census — the book-stated usage limits, byte-exact', () => {
  it('2024: every limited ladder face carries its usage spec; cantrips carry none', () => {
    for (const option of elfTrait2024.automation.options) {
      expect(option.level3SpellFreeCast, `${option.name} level3`).toEqual({ uses: 1, recharge: 'long_rest' });
      expect(option.level5SpellFreeCast, `${option.name} level5`).toEqual({ uses: 1, recharge: 'long_rest' });
      // the level-1 cantrip grant carries NO usage spec — capless (Beguiling precedent)
      expect(option.cantripFreeCast, `${option.name} cantrip`).toBeUndefined();
    }
    expect(forestGnomeOption2024.level1Spell).toBe('Speak with Animals');
    expect(forestGnomeOption2024.level1SpellFreeCast).toEqual({ uses: 'proficiency_bonus', recharge: 'long_rest' });
    // the fabricated ladder is GONE (S128 prerequisite — the 2024 PHB Gnomish
    // Lineage has no level-3/5 table; Call Lightning is not a Gnome spell)
    expect(forestGnomeOption2024.level3Spell).toBeUndefined();
    expect(forestGnomeOption2024.level5Spell).toBeUndefined();
    const rockGnome = gnomeTrait2024.automation.options.find(o => o.name === 'Rock Gnome');
    expect(rockGnome.level3Spell).toBeUndefined();
    expect(rockGnome.level5Spell).toBeUndefined();
    for (const option of tieflingTrait2024.automation.options) {
      expect(option.level3SpellFreeCast, `${option.name} level3`).toEqual({ uses: 1, recharge: 'long_rest' });
      expect(option.level5SpellFreeCast, `${option.name} level5`).toEqual({ uses: 1, recharge: 'long_rest' });
    }
  });

  it('5e: every limited spells row carries free_cast; cantrip rows carry none', () => {
    for (const trait of [drowTrait5e, tieflingTrait5e, earthGenasiTrait5e]) {
      for (const row of trait.spells) {
        if (row.min_character_level == null && row.name !== 'Pass Without Trace') {
          // cantrip rows (Dancing Lights / Thaumaturgy / Minor Illusion) — no limit
          expect(row.free_cast, `${trait.name}/${row.name}`).toBeUndefined();
        } else if (trait.name === 'Infernal Legacy' && row.name === 'Hellish Rebuke') {
          // S313: the PHB 2014 p.42 book-stated cast level — the free instance
          // fires "as a 2nd-level spell"; the ONLY level-stated face in either
          // edition (census: Drow Magic / Merge With Stone name no level).
          expect(row.free_cast, `${trait.name}/${row.name}`).toEqual({ uses: 1, recharge: 'long_rest', cast_level: 2 });
        } else {
          expect(row.free_cast, `${trait.name}/${row.name}`).toEqual({ uses: 1, recharge: 'long_rest' });
        }
      }
    }
  });
});

describe('S293 collectRaceGrantFreeCastSpecs — the resolver', () => {
  it('2024: resolves the chosen lineage and pairs each levelNSpell with its FreeCast spec', () => {
    const specs = collectRaceGrantFreeCastSpecs(drowStats(), CAMPAIGN);
    expect(specs).toEqual([
      { featureName: 'Elfish Lineage', spellName: 'Faerie Fire', spec: { uses: 1, recharge: 'long_rest' }, minCharacterLevel: 3 },
      { featureName: 'Elfish Lineage', spellName: 'Darkness', spec: { uses: 1, recharge: 'long_rest' }, minCharacterLevel: 5 },
    ]);
  });

  it('5e: reads the race traits free_cast rows through the canonical reader', () => {
    const specs = collectRaceGrantFreeCastSpecs(tiefling5eStats(), CAMPAIGN);
    expect(specs).toEqual([
      // S313: the reader passes the PHB 2014 p.42 book-stated cast level
      // through as the canonical camelCase `castLevel` face.
      { featureName: 'Infernal Legacy', spellName: 'Hellish Rebuke', spec: { uses: 1, recharge: 'long_rest', castLevel: 2 }, minCharacterLevel: 3 },
      { featureName: 'Infernal Legacy', spellName: 'Darkness', spec: { uses: 1, recharge: 'long_rest' }, minCharacterLevel: 5 },
    ]);
  });

  it('a malformed usage spec is LOUD and refuses the spell free-cast leg (no fabricated count)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stats = drowStats();
    stats.automation.specialActions[0].options = [
      { ...drowOption2024, level3SpellFreeCast: { uses: 'three', recharge: 'long_rest' } },
    ];
    // the malformed Faerie Fire spec is refused; the VALID Darkness spec survives
    const specs = collectRaceGrantFreeCastSpecs(stats, CAMPAIGN);
    expect(specs).toEqual([
      { featureName: 'Elfish Lineage', spellName: 'Darkness', spec: { uses: 1, recharge: 'long_rest' }, minCharacterLevel: 5 },
    ]);
    expect(isFreeCastAuthorized(CASTER, 'Faerie Fire', 1, stats, CAMPAIGN)).toBe(false);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('malformed level3SpellFreeCast'), expect.anything());
    errSpy.mockRestore();
  });
});

describe('S293 FREE_CAST_CHECKS race-grant channel — authorization', () => {
  it('2024 Drow: fresh latch authorizes both ladder spells at their gate levels', () => {
    const stats = drowStats();
    expect(isFreeCastAuthorized(CASTER, 'Faerie Fire', 1, stats, CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, stats, CAMPAIGN)).toBe(true);
    // exactly one case-exact latch read per cast, never a slot read
    expect(raceReads()).toEqual([
      [CASTER, '_Elfish_Lineage_Faerie_Fire_freeCastCount', CAMPAIGN],
      [CASTER, '_Elfish_Lineage_Darkness_freeCastCount', CAMPAIGN],
    ]);
  });

  it('a spent latch refuses its own spell only — per-spell independence (CLA-308 identity)', () => {
    seedRuntime({ '_Elfish_Lineage_Faerie_Fire_freeCastCount': 0 });
    const stats = drowStats();
    expect(isFreeCastAuthorized(CASTER, 'Faerie Fire', 1, stats, CAMPAIGN)).toBe(false);
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, stats, CAMPAIGN)).toBe(true);
  });

  it('PB/LR face: Forest Gnome Speak with Animals holds proficiency-bonus uses', () => {
    const stats = forestGnomeStats({ proficiency: 3 });
    expect(isFreeCastAuthorized(CASTER, 'Speak with Animals', 1, stats, CAMPAIGN)).toBe(true);
    seedRuntime({ '_Gnomish_Lineage_Speak_with_Animals_freeCastCount': 2 });
    expect(isFreeCastAuthorized(CASTER, 'Speak with Animals', 1, stats, CAMPAIGN)).toBe(true);
    seedRuntime({ '_Gnomish_Lineage_Speak_with_Animals_freeCastCount': 0 });
    expect(isFreeCastAuthorized(CASTER, 'Speak with Animals', 1, stats, CAMPAIGN)).toBe(false);
  });

  it('the level gate holds below the disk key — a lv2 Drow has no Faerie Fire free cast', () => {
    const stats = drowStats({ level: 2 });
    expect(isFreeCastAuthorized(CASTER, 'Faerie Fire', 1, stats, CAMPAIGN)).toBe(false);
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, stats, CAMPAIGN)).toBe(false);
  });

  it('CLA-312: an escalated upcast past the base level never rides the free cast', () => {
    const stats = drowStats();
    // Faerie Fire base level 1 — cast at level 3 pays a slot instead
    expect(isFreeCastAuthorized(CASTER, 'Faerie Fire', 3, stats, CAMPAIGN)).toBe(false);
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, stats, CAMPAIGN)).toBe(true);
  });

  it('unlimited siblings stay capless — the capless Minor Illusion is never race-channel authorized', () => {
    const stats = forestGnomeStats();
    stats.spellAbilities.spells.push({ ...diskSpell2024('Minor Illusion'), prepared: 'Always' });
    expect(isFreeCastAuthorized(CASTER, 'Minor Illusion', 0, stats, CAMPAIGN)).toBe(false);
    expect(raceReads()).toEqual([]);
  });

  it('5e faces: Tiefling Infernal Legacy + Dark Elf Drow Magic + Earth Genasi Merge With Stone', () => {
    expect(isFreeCastAuthorized(CASTER, 'Hellish Rebuke', 1, tiefling5eStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, tiefling5eStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Faerie Fire', 1, darkElf5eStats(), CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Pass Without Trace', 2, earthGenasi5eStats(), CAMPAIGN)).toBe(true);
    // the 5e Tiefling Thaumaturgy cantrip row carries no free_cast — capless
    expect(isFreeCastAuthorized(CASTER, 'Thaumaturgy', 0, tiefling5eStats(), CAMPAIGN)).toBe(false);
  });

  it('2024 Tiefling: the Infernal subrace resolves the legacy options directly', () => {
    const stats = infernalTieflingStats();
    expect(isFreeCastAuthorized(CASTER, 'Hellish Rebuke', 1, stats, CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, stats, CAMPAIGN)).toBe(true);
    expect(raceReads()).toEqual([
      [CASTER, '_Fiendish_Legacy_Hellish_Rebuke_freeCastCount', CAMPAIGN],
      [CASTER, '_Fiendish_Legacy_Darkness_freeCastCount', CAMPAIGN],
    ]);
  });

  it('2024 Tiefling resolves the sheet-chooser legacy selection when no subrace is set', () => {
    seedRuntime({});
    getRuntimeValue.mockImplementation((_characterKey, key) =>
      key === '_fiendishLegacySelection' ? 'Infernal' : null);
    const stats = make2024Stats({
      raceName: 'Tiefling',
      subraceName: '',
      trait: tieflingTrait2024,
      rows: [{ ...diskSpell2024('Hellish Rebuke'), prepared: 'Always', _raceFreeCastGrant: true }],
    });
    expect(isFreeCastAuthorized(CASTER, 'Hellish Rebuke', 1, stats, CAMPAIGN)).toBe(true);
  });
});

describe('S293 consume + restore legs — latch, log, rollback', () => {
  it('prepareSpellCast free cast decrements the latch + writes ONE ability_use row (feature name + remaining)', async () => {
    const stats = drowStats();
    const spell = { ...diskSpell2024('Faerie Fire') };
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: true,
    });
    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, '_Elfish_Lineage_Faerie_Fire_freeCastCount', 0, CAMPAIGN],
    ]);
    const uses = addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use');
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatchObject({
      characterName: CASTER,
      abilityName: 'Elfish Lineage',
      spellName: 'Faerie Fire',
    });
    expect(uses[0].note).toContain('0 free casts of Faerie Fire remaining until your next Long Rest');
  });

  it('NO NARROWING: a spent latch leaves the slot cast byte-identical — the slot pays, no free-cast log', async () => {
    seedRuntime({ '_Elfish_Lineage_Faerie_Fire_freeCastCount': 0, 'spell_slots_level_1': 2 });
    const stats = drowStats();
    stats.spellAbilities.spell_slots_level_1 = 2;
    const spell = { ...diskSpell2024('Faerie Fire') };
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: false, // the channel denied — the caller's live re-query agrees
    });
    expect(result.freeCastUsed).toBe(false);
    expect(result.slotConsumed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, 'spell_slots_level_1', 1, CAMPAIGN],
    ]);
    const uses = addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use');
    expect(uses).toHaveLength(0); // a paid cast writes no free-cast enforcement row
  });

  it('PB/LR consume: the latch counts down from the proficiency bonus', async () => {
    const stats = forestGnomeStats({ proficiency: 2 });
    const spell = { ...diskSpell2024('Speak with Animals') };
    // fresh (null) = max 2 → first cast writes 1 …
    await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: true,
    });
    expect(setRuntimeValue.mock.calls.map(c => [c[1], c[2]])).toEqual([
      ['_Gnomish_Lineage_Speak_with_Animals_freeCastCount', 1],
    ]);
    // … the seeded 1 counts down to 0 on the second cast
    vi.clearAllMocks();
    seedRuntime({ '_Gnomish_Lineage_Speak_with_Animals_freeCastCount': 1 });
    await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: true,
    });
    expect(setRuntimeValue.mock.calls.map(c => [c[1], c[2]])).toEqual([
      ['_Gnomish_Lineage_Speak_with_Animals_freeCastCount', 0],
    ]);
  });

  it('incrementFreeCastResource rolls the latch back, capped at the disk grant', () => {
    seedRuntime({ '_Elfish_Lineage_Faerie_Fire_freeCastCount': 0 });
    incrementFreeCastResource(CASTER, 'Faerie Fire', 1, drowStats(), CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, '_Elfish_Lineage_Faerie_Fire_freeCastCount', 1, CAMPAIGN],
    ]);
    // at-cap: a fresh latch (null) writes NOTHING (the restore-merge face)
    vi.clearAllMocks();
    getRuntimeValue.mockImplementation(() => null);
    incrementFreeCastResource(CASTER, 'Faerie Fire', 1, drowStats(), CAMPAIGN);
    expect(setRuntimeValue.mock.calls).toEqual([]);
  });
});

describe('S313 race-grant free-cast cast level — the book-stated instance level', () => {
  // PHB 2014 p.42 Tiefling Infernal Legacy: "you can cast the hellish rebuke
  // spell as a 2nd-level spell once with this trait" — the free instance is
  // FIXED at 2nd level (the catalog row's base level is 1st). The S313 census
  // found this as the ONLY level-stated free-cast face in either edition —
  // Drow Magic / Merge With Stone / every 2024 lineage text names no level
  // ("of the appropriate level"), so those faces stay byte-identical to S293.

  it('5e Tiefling: the authorized free Hellish Rebuke resolves at the stamped 2nd level via the upcast machinery', async () => {
    const stats = tiefling5eStats();
    const spell = { ...diskSpell5e('Hellish Rebuke') };
    expect(isFreeCastAuthorized(CASTER, 'Hellish Rebuke', 1, stats, CAMPAIGN)).toBe(true);
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: true,
    });
    // the CLA-312 upcast stamp shape — the instance resolves at the book level,
    // the catalog base kept as provenance (the execution hub reads spell.level)
    expect(result.modifiedSpell).toStrictEqual({ ...spell, level: 2, baseLevel: 1 });
    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, '_Infernal_Legacy_Hellish_Rebuke_freeCastCount', 0, CAMPAIGN],
    ]);
    const uses = addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use');
    expect(uses).toHaveLength(1);
    expect(uses[0].abilityName).toBe('Infernal Legacy');
    expect(uses[0].spellName).toBe('Hellish Rebuke');
  });

  it('NO NARROWING: a face WITHOUT the qualification is byte-identical to S293 — no level stamp at all', async () => {
    const stats = drowStats();
    const spell = { ...diskSpell2024('Faerie Fire') };
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: true,
    });
    // the S293 landing shape: no level/baseLevel keys (the resolver returns
    // null for a face without the qualification)
    expect(result.modifiedSpell).toStrictEqual({ ...spell });
    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
  });

  it('an explicit upcast past the grant\'s level never rides — the paid leg stays byte-identical (CLA-312 extended)', async () => {
    seedRuntime({ 'spell_slots_level_3': 1 });
    const stats = tiefling5eStats();
    stats.spellAbilities.spell_slots_level_3 = 1;
    const spell = { ...diskSpell5e('Hellish Rebuke') };
    // 3 > castLevel 2 — the race channel refuses; the cast pays the slot
    expect(isFreeCastAuthorized(CASTER, 'Hellish Rebuke', 3, stats, CAMPAIGN)).toBe(false);
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: true,
      upcastLevel: 3,
      freeCastAuthorized: false,
    });
    expect(result.freeCastUsed).toBe(false);
    expect(result.slotConsumed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, 'spell_slots_level_3', 0, CAMPAIGN],
    ]);
    expect(result.modifiedSpell).toStrictEqual({ ...spell, level: 3, baseLevel: 1 });
  });

  it('an explicit upcast AT the grant\'s level rides the free instance — the book\'s casting is free once', async () => {
    const stats = tiefling5eStats();
    const spell = { ...diskSpell5e('Hellish Rebuke') };
    // 2 ≤ castLevel 2 — selecting the grant's own level IS the granted casting
    expect(isFreeCastAuthorized(CASTER, 'Hellish Rebuke', 2, stats, CAMPAIGN)).toBe(true);
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: true,
      upcastLevel: 2,
      freeCastAuthorized: true,
    });
    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, '_Infernal_Legacy_Hellish_Rebuke_freeCastCount', 0, CAMPAIGN],
    ]);
    expect(result.modifiedSpell).toStrictEqual({ ...spell, level: 2, baseLevel: 1 });
  });

  it('a spent latch refuses the cast and never stamps — the paid leg untouched', async () => {
    seedRuntime({ '_Infernal_Legacy_Hellish_Rebuke_freeCastCount': 0, 'spell_slots_level_1': 1 });
    const stats = tiefling5eStats();
    stats.spellAbilities.spell_slots_level_1 = 1;
    expect(isFreeCastAuthorized(CASTER, 'Hellish Rebuke', 1, stats, CAMPAIGN)).toBe(false);
    const result = await prepareSpellCast({ ...diskSpell5e('Hellish Rebuke') }, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: false,
    });
    expect(result.freeCastUsed).toBe(false);
    expect(result.slotConsumed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, 'spell_slots_level_1', 0, CAMPAIGN],
    ]);
    expect(result.modifiedSpell).toStrictEqual({ ...diskSpell5e('Hellish Rebuke') });
  });

  it('the stamped level rides the damage ladder through the existing resolver (2024 sibling mechanism)', async () => {
    // Mechanism pin: the 2024 Hellish Rebuke row carries the full slot ladder
    // (2d10 at 1st … 3d10 at 2nd — 2024 spells.json), so a stamped 2nd-level
    // instance resolves at the 2nd rung. NO 2024 book face states a level
    // (census) — this exercises the sibling validator shape on a mutated
    // option, not a disk face.
    const stats = infernalTieflingStats();
    stats.automation.specialActions[0].options = [
      { ...infernalOption2024, level3SpellFreeCast: { uses: 1, recharge: 'long_rest', castLevel: 2 } },
    ];
    const spell = { ...diskSpell2024('Hellish Rebuke') };
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: false,
      freeCastAuthorized: true,
    });
    expect(result.modifiedSpell).toStrictEqual({ ...spell, level: 2, baseLevel: 1 });
    const { resolveSpellDamageWithTypes } = await import('../core/spellDamageUtils.js');
    expect(resolveSpellDamageWithTypes(result.modifiedSpell, result.modifiedSpell.level).formula).toBe('3d10');
  });

  it('a malformed cast_level is LOUD and refuses the row (the S293 validator bar, extended — 5e)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stats = customTrait5eStats([
      { name: 'Hellish Rebuke', min_character_level: 3, free_cast: { uses: 1, recharge: 'long_rest', cast_level: 'two' } },
    ]);
    expect(collectRaceGrantFreeCastSpecs(stats, CAMPAIGN)).toEqual([]);
    expect(isFreeCastAuthorized(CASTER, 'Hellish Rebuke', 1, stats, CAMPAIGN)).toBe(false);
    // the reader's row-refusal idiom is a single-argument message (the
    // malformed free_cast face above it matches)
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('malformed cast_level'));
    errSpy.mockRestore();
  });

  it('the 2024 sibling validator: castLevel carries the same bar (no 2024 book face exists — mechanism-only)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stats = drowStats();
    stats.automation.specialActions[0].options = [
      { ...drowOption2024, level3SpellFreeCast: { uses: 1, recharge: 'long_rest', castLevel: 'two' } },
    ];
    expect(collectRaceGrantFreeCastSpecs(stats, CAMPAIGN)).toEqual([
      { featureName: 'Elfish Lineage', spellName: 'Darkness', spec: { uses: 1, recharge: 'long_rest' }, minCharacterLevel: 5 },
    ]);
    expect(isFreeCastAuthorized(CASTER, 'Faerie Fire', 1, stats, CAMPAIGN)).toBe(false);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('malformed level3SpellFreeCast'), expect.anything());
    errSpy.mockRestore();
  });

  it('a contradictory cast_level below the spell\'s own level never authorizes the free leg (fail-safe toward consumption)', () => {
    // Darkness is a 2nd-level spell — cast_level: 1 on its free face is
    // impossible; the level gate refuses the free leg at any legal selection.
    const stats = customTrait5eStats([
      { name: 'Darkness', min_character_level: 5, free_cast: { uses: 1, recharge: 'long_rest', cast_level: 1 } },
    ]);
    expect(isFreeCastAuthorized(CASTER, 'Darkness', 2, stats, CAMPAIGN)).toBe(false);
  });

  it('a degenerate downcast selection can never resolve below the spell\'s own row — LOUD refusal', async () => {
    // Caller-contract defense: the stamp lane refuses a contradictory cast
    // level below the spell's own level (no-fallback law — never silently
    // resolve below the row) even on a degenerate downcast selection.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stats = customTrait5eStats([
      { name: 'Darkness', min_character_level: 5, free_cast: { uses: 1, recharge: 'long_rest', cast_level: 1 } },
    ]);
    const spell = { ...diskSpell5e('Darkness') };
    const result = await prepareSpellCast(spell, {}, {
      playerName: CASTER,
      playerStats: stats,
      campaignName: CAMPAIGN,
      isUpcast: true,
      upcastLevel: 1,
      freeCastAuthorized: true,
    });
    expect(result.freeCastUsed).toBe(true);
    expect(result.modifiedSpell).toStrictEqual({ ...spell });
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, '_Infernal_Legacy_Darkness_freeCastCount', 0, CAMPAIGN],
    ]);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('below'), expect.anything());
    errSpy.mockRestore();
  });
});

describe('S293 raceFreeCastLatchKey — the CLA-308 key shape', () => {
  it('feature + spell names normalize to the per-spell counter key', () => {
    expect(raceFreeCastLatchKey('Drow Magic', 'Faerie Fire')).toBe('_Drow_Magic_Faerie_Fire_freeCastCount');
    expect(raceFreeCastLatchKey('Elfish Lineage', 'Pass Without Trace')).toBe('_Elfish_Lineage_Pass_Without_Trace_freeCastCount');
  });
});
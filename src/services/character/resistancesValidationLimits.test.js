// @maintained-by-ai 2026-11-27
// TRIO lane (see resistancesValidation.test.js header seam map): race-side resistance extraction
// (5e + 2024) via getResistanceLimits — the CANONICAL home for race extraction — plus the
// race-switch subrace seam ({ name: '' } must never reach the
// extractors as an object; bug-wizard-race-switch-subracename-toLowerCase-crash). Class-side immunity extraction + level gates live in
// resistancesValidationImmunities.test.js; message contract in resistancesValidation.test.js.
// Liveness verdict (#2050, verified): getResistanceLimits has ZERO direct importers outside the
// module, but it IS live production code through getPreSelectedResistances + validateResistances
// (src/hooks/wizard/useWizardResistances.js preSelect + validateFn), so the extraction battery
// stays here — API-contract pins are compact; no wrapper re-proofing (#1916 not applicable).
// Disk anchors verified verbatim against public/data/races.json + public/data/2024/races.json:
//   5e trait descriptions are STRINGS on disk ("You have resistance to fire damage." /
//   "…resistance against poison damage."). BATCH 4 (2026-12-19) removed the 5e base-trait
//   loop ENTIRELY — the empty 'Damage Resistance' no-op plus the Hellish Resistance /
//   Dwarven Resilience prose special cases (the disk rows carry the structured fields) —
//   so base-trait prose extracts nothing by construction; the verbatim disk-anchor row
//   below still proves it (its untyped base prose contributes nothing; the grant is the
//   subrace field).
//   extract5eRaceResistances carries NO array-`description` tolerance: #177(a) owner ruling
//   (SESSION 10) migrated the disk's sole array row (Forest Gnome 'Natural Illusionist') to
//   string, and the no-legacy law then deleted both Array.isArray joins — the canonical shape
//   is string; the Forest Gnome deletion-chain pin below proves the wizard lane no longer throws.
//   FLAG (comment context flipped by owner rulings 2026-12-18 + 2026-12-19
//   Q9 + BATCH 4): disk stores race/subrace resistance types in a structured
//   damage_resistance field — BOTH extractors NOW READ it at race AND subrace
//   level (canonical grant lane; siblings: race-rules/5e.js + race-rules/2024.js
//   getResistances + raceBuffService.addDamageResistance), so verbatim
//   Dwarf/Dragonborn/Genasi/Tiefling data grants its recorded types (pinned
//   below). The old prose tokenizers/special cases are REMOVED with each
//   ruling: the 5e Dragonborn subrace-DESCRIPTION special case (2026-12-18 —
//   dead on disk), the 2024 addResistanceMatch tokenizer + Dragonborn-
//   DESCRIPTION special case + Dwarf prose special case (Q9 — dead on disk /
//   redundant dual readers), and — BATCH 4 — the 5e race-level Hellish
//   Resistance / Dwarven Resilience prose special cases (redundant dual
//   readers; the disk rows carry the fields) + the 2024 Aasimar
//   Celestial-Resistance name-gated reader (the Aasimar disk row now carries
//   damage_resistance ["Necrotic","Radiant"] — PHB 2024 p.186; its
//   sole-reader status ended).
//   'resistance to …' prose in a fixture below is SYNTHETIC (marked inline) EXCEPT the 5e
//   Genasi rows — Genasi subrace racial_traits carry the resistance prose VERBATIM on disk
//   (fixpass#57: Water Genasi "Water Walk" coordinates TWO types in ONE "resistance to …
//   damage" clause, which the old /resistance to (\w+) damage/ adjacency matched ZERO times,
//   dropping BOTH types; Fire/Air pin the single-type byte-identical path).
// No spies (module-level vi.fn mocks only) → no restoreAllMocks needed (#2020); no timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as dataLoader from '../ui/dataLoader.js';

vi.mock('../ui/dataLoader.js', () => ({
  loadWildMagicSurgeTable: vi.fn(async () => []),
  fetchClassData: vi.fn(),
  fetchRaceData: vi.fn(),
}));

import { getResistanceLimits } from './resistancesValidation.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

const emptyClassData = () => ({ class_levels: [] });

const baseArgs = (overrides = {}) => ({
  rules: '5e',
  race: { name: 'Human' },
  class: { name: 'Wizard' },
  level: 1,
  ...overrides,
});

function mockRace(raceData) {
  vi.mocked(dataLoader.fetchRaceData).mockResolvedValue(raceData);
  vi.mocked(dataLoader.fetchClassData).mockResolvedValue(emptyClassData());
}

// Race lane: assert the exact resistance set; class side must contribute nothing
// (emptyClassData keeps immunities [] so any immunity here is a lane bleed / bug).
function expectRaceResistances(result, expected) {
  expect(result.resistances.sort()).toEqual([...expected].sort());
  expect(result.immunities).toEqual([]);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('getResistanceLimits — API contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      rules: '5e',
      details: 'In 5e rules, resistances come from your race (Human) and class (Wizard) features',
    },
    {
      rules: '2024',
      details: 'In 2024 rules, resistances and immunities come from your race (Human) and class (Wizard) features',
    },
  ])('returns { resistances, immunities, details } with exact $rules details string', async ({ rules, details }) => {
    mockRace({ name: 'Human', traits: [] });

    const result = await getResistanceLimits(baseArgs({ rules }));

    expect(result).toEqual({ resistances: [], immunities: [], details });
    // Ordered census: exactly one fetch per side, ruleset-routed, nothing extra.
    expect(dataLoader.fetchRaceData.mock.calls).toEqual([['Human', rules]]);
    expect(dataLoader.fetchClassData.mock.calls).toEqual([['Wizard', rules]]);
  });

  it('defaults missing level to 1 (level-1 immunity included, level-5 excluded)', async () => {
    // The ONLY pin for getResistanceLimits' `formData.level || 1` input normalization —
    // the Immunities lane gates with an explicit level only.
    // SYNTHETIC class prose (disk sweep: zero real class damage immunities — Immunities lane).
    mockRace({ name: 'Human', traits: [] });
    vi.mocked(dataLoader.fetchClassData).mockResolvedValue({
      class_levels: [
        { level: 1, features: [{ name: 'Early Immunity', description: 'You gain Immunity to Fire damage.' }] },
        { level: 5, features: [{ name: 'Late Immunity', description: 'You gain Immunity to Cold damage.' }] },
      ],
    });

    const result = await getResistanceLimits({
      rules: '5e',
      race: { name: 'Human' },
      class: { name: 'Fighter' },
    });

    expect(result.resistances).toEqual([]);
    expect(result.immunities).toEqual(['Fire']);
  });

  it('skips dataLoader entirely when race and class names are absent', async () => {
    const result = await getResistanceLimits({ rules: '5e' });

    expect(result.resistances).toEqual([]);
    expect(result.immunities).toEqual([]);
    expect(dataLoader.fetchRaceData).not.toHaveBeenCalled();
    expect(dataLoader.fetchClassData).not.toHaveBeenCalled();
  });
});

describe('getResistanceLimits — 5e race extraction (canonical)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      name: 'null raceData tolerated',
      race: { name: 'Tiefling' },
      raceData: null,
      expected: [],
    },
    {
      name: 'structured race-level damage_resistance — disk verbatim Tiefling (BATCH 4: the field is the canonical grant; the Hellish Resistance prose special case is REMOVED — redundant dual reader)',
      race: { name: 'Tiefling' },
      raceData: {
        name: 'Tiefling',
        damage_resistance: 'Fire',
        traits: [{ name: 'Hellish Resistance', description: 'You have resistance to fire damage.' }],
      },
      expected: ['Fire'],
    },
    {
      name: 'structured race-level damage_resistance — disk verbatim Dwarf (BATCH 4: advantage + resistance prose stays on disk but grants nothing; the field is the carrier)',
      race: { name: 'Dwarf' },
      raceData: {
        name: 'Dwarf',
        damage_resistance: 'Poison',
        traits: [{ name: 'Dwarven Resilience', description: 'You have advantage on saving throws against poison, and you have resistance against poison damage.' }],
      },
      expected: ['Poison'],
    },
    {
      name: '5e race prose ALONE is not a grant face — the structured field is canonical (SYNTHETIC prose-only shape; the disk Tiefling row carries BOTH faces — BATCH 4 retired the prose special cases; mutant: re-adding one turns this RED)',
      race: { name: 'Tiefling' },
      raceData: {
        name: 'Tiefling',
        traits: [{ name: 'Hellish Resistance', description: 'You have resistance to fire damage.' }],
      },
      expected: [],
    },
    {
      name: 'subrace racial_traits — Stout Halfling Stout Resilience disk verbatim',
      race: { name: 'Halfling', subrace: { name: 'Stout Halfling' } },
      raceData: {
        name: 'Halfling',
        traits: [],
        subraces: [{
          name: 'Stout Halfling',
          description: "As a stout halfling, you're hardier than average and have some resistance to poison.",
          racial_traits: [{ name: 'Stout Resilience', description: 'You have advantage on saving throws against poison, and you have resistance against poison damage.' }],
        }],
      },
      expected: ['Poison'],
    },
    {
      name: 'Water Genasi "Water Walk" — coordinated "and" clause grants BOTH types (disk verbatim, fixpass#57)',
      race: { name: 'Genasi', subrace: { name: 'Water Genasi' } },
      raceData: {
        name: 'Genasi',
        traits: [],
        subraces: [{
          name: 'Water Genasi',
          racial_traits: [{
            index: 'water-walk',
            name: 'Water Walk',
            description: 'You can swim at the end of your movement to enter water without the first 5 feet of it counting as difficult terrain. Additionally, you have resistance to acid and cold damage.',
          }],
        }],
      },
      expected: ['Acid', 'Cold'],
    },
    {
      name: 'Fire Genasi "Fire Walk" — single-type disk verbatim stays byte-identical (fixpass#57)',
      race: { name: 'Genasi', subrace: { name: 'Fire Genasi' } },
      raceData: {
        name: 'Genasi',
        traits: [],
        subraces: [{
          name: 'Fire Genasi',
          racial_traits: [{
            index: 'fire-walk',
            name: 'Fire Walk',
            description: 'You can create or extinguish a flame no larger than 10 feet in any dimension as a bonus action. Additionally, you have resistance to fire damage.',
          }],
        }],
      },
      expected: ['Fire'],
    },
    {
      name: 'Air Genasi "Air Walk" — single-type disk verbatim stays byte-identical (fixpass#57)',
      race: { name: 'Genasi', subrace: { name: 'Air Genasi' } },
      raceData: {
        name: 'Genasi',
        traits: [],
        subraces: [{
          name: 'Air Genasi',
          racial_traits: [{
            index: 'air-walk',
            name: 'Air Walk',
            description: 'You can create a gentle breeze as a bonus action. Additionally, you have resistance to lightning damage.',
          }],
        }],
      },
      expected: ['Lightning'],
    },
    {
      name: "'the' guard drops an untyped 'resistance to the …' clause (SYNTHETIC prose; idiom element — the old adjacency regex granted the literal 'The' here)",
      race: { name: 'Genasi', subrace: { name: 'Water Genasi' } },
      raceData: {
        name: 'Genasi',
        traits: [],
        subraces: [{
          name: 'Water Genasi',
          racial_traits: [{
            name: 'Synthetic Untyped Resistance',
            description: 'You have resistance to the damage type of your choice.',
          }],
        }],
      },
      expected: [],
    },
    {
      name: 'subrace racial_traits generic "resistance to X damage" prose (SYNTHETIC; the disk face keeps the type in the structured damage_resistance field — see the disk-anchor rows below)',
      race: { name: 'Dragonborn', subrace: { name: 'Gold Dragonborn' } },
      raceData: {
        name: 'Dragonborn',
        traits: [],
        subraces: [{
          name: 'Gold Dragonborn',
          racial_traits: [{ name: 'Damage Resistance', description: 'You have resistance to fire damage.' }],
        }],
      },
      expected: ['Fire'],
    },
    {
      name: 'subrace DESCRIPTION prose is not a grant face — Dragonborn description special case removed (SYNTHETIC prose; recorded types live in the structured field, next row)',
      race: { name: 'Dragonborn', subrace: { name: 'Gold Dragonborn' } },
      raceData: {
        name: 'Dragonborn',
        traits: [],
        subraces: [
          { name: 'Gold Dragonborn', description: 'You have resistance to fire damage.' },
          { name: 'Silver Dragonborn', description: 'You have resistance to cold damage.' },
        ],
      },
      expected: [],
    },
    {
      name: 'disk anchor: Gold Dragonborn verbatim subrace data grants the recorded structured type — owner ruling 2026-12-18 (the base-trait "Damage Resistance" no-op still extracts nothing: its prose is untyped)',
      race: { name: 'Dragonborn', subrace: { name: 'Gold Dragonborn' } },
      raceData: {
        name: 'Dragonborn',
        traits: [{ name: 'Damage Resistance', description: 'You have resistance to the damage type associated with your draconic ancestry.' }],
        subraces: [{
          name: 'Gold Dragonborn',
          description: 'Gold Dragonborn embody nobility and inner fire, inheriting a powerful flame breath and the disciplined, honorable nature of gold dragons.',
          damage_resistance: 'Fire',
        }],
      },
      expected: ['Fire'],
    },
    {
      name: 'disk anchor: Earth Genasi verbatim subrace data grants the THREE structured physical types — backlog fixpass#58 face (racial_traits carry NO resistance prose; the structured field is the only record)',
      race: { name: 'Genasi', subrace: { name: 'Earth Genasi' } },
      raceData: {
        name: 'Genasi',
        traits: [],
        subraces: [{
          name: 'Earth Genasi',
          damage_resistance: ['Bludgeoning', 'Piercing', 'Slashing'],
          racial_traits: [
            { index: 'earth-walk', name: 'Earth Walk', description: 'You can move across difficult terrain made of earth or stone without expending extra movement.' },
            { index: 'merge-with-stone', name: 'Merge With Stone', description: 'You can cast the pass without trace spell once with this trait, requiring no material components, and you regain the ability to cast it this way when you finish a long rest.' },
          ],
        }],
      },
      expected: ['Bludgeoning', 'Piercing', 'Slashing'],
    },
    {
      name: 'disk anchor: Fire Genasi carries BOTH faces (Water Walk-style prose AND the structured field) — the Set dedups to one Fire (verbatim shape, races.json)',
      race: { name: 'Genasi', subrace: { name: 'Fire Genasi' } },
      raceData: {
        name: 'Genasi',
        traits: [],
        subraces: [{
          name: 'Fire Genasi',
          damage_resistance: 'Fire',
          racial_traits: [{
            index: 'fire-walk',
            name: 'Fire Walk',
            description: 'You can create or extinguish a flame no larger than 10 feet in any dimension as a bonus action. Additionally, you have resistance to fire damage.',
          }],
        }],
      },
      expected: ['Fire'],
    },
  ])('$name', async ({ race, raceData, expected }) => {
    mockRace(raceData);

    const result = await getResistanceLimits(baseArgs({ race }));

    expectRaceResistances(result, expected);
  });

  // PP177 deletion chain (#177(a) owner ruling, SESSION 10): the wizard resistance lane
  // (useWizardResistances.js:2 + quickBuildService.js:37 → getResistanceLimits →
  // extract5eRaceResistances, no try/catch anywhere) threw `desc.matchAll is not a function`
  // at the subrace matchAll while Forest Gnome 'Natural Illusionist' was an array on disk —
  // a 5e Gnome→Forest Gnome character broke the whole lane. The row migrated to string and
  // the Array.isArray joins were deleted (no-legacy); this pin flows the disk-verbatim
  // post-migration Gnome data through BOTH former join sites (base traits + subrace
  // racial_traits) and proves the chain no longer throws.
  it('PP177 deletion chain: Forest Gnome disk-verbatim data extracts nothing and never throws', async () => {
    mockRace({
      name: 'Gnome',
      traits: [
        { index: 'darkvision', name: 'Darkvision', description: 'You have superior vision in dark and dim conditions. You can see in dim light within 60 feet of you as if it were bright light, and in darkness as if it were dim light. You cannot discern color in darkness, only shades of gray.' },
        { index: 'gnome-cunning', name: 'Gnome Cunning', description: 'You have advantage on all Intelligence, Wisdom, and Charisma saving throws against magic.' },
      ],
      subraces: [{
        index: 'forest-gnome',
        name: 'Forest Gnome',
        description: 'As a forest gnome, you have a natural knack for illusion and inherent quickness and stealth.',
        racial_traits: [
          { index: 'natural-illusionist', name: 'Natural Illusionist', description: 'You know the minor illusion cantrip. Intelligence is your spellcasting ability for it.' },
          { index: 'speak-with-small-beasts', name: 'Speak with Small Beasts', description: 'Through sounds and gestures, you can communicate simple ideas with Small or smaller beasts. Forest gnomes love animals and often keep squirrels, badgers, rabbits, moles, woodpeckers, and other creatures as beloved pets.' },
        ],
      }],
    });

    const result = await getResistanceLimits(baseArgs({ race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } }));

    // Forest Gnome grants no resistances; the pin IS the no-throw proof (a throw rejects
    // the promise and fails this row).
    expectRaceResistances(result, []);
  });
});

describe('getResistanceLimits — race-switch seam (subrace never resolves as a non-string)', () => {
  // Regression (bug-wizard-race-switch-subracename-toLowerCase-crash): the wizard's
  // canonical shape is race.subrace = { name: string } —WizardStepRace resets it to
  // { name: '' } the instant you switch races. The old dual-read
  // `subrace?.name || subrace` handed the raw object to extract5eRaceResistances,
  // whose `sr.index === subraceName.toLowerCase()` threw mid-Array.find and silently
  // killed the whole 5e limits collector for that recompute (live: Human → Dwarf).
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Disk anchor public/data/races.json: the Dwarf row carries the structured
  // damage_resistance "Poison" (BATCH 4 canonical race grant) AND the poison
  // prose verbatim; subraces carry name + index ('hill-dwarf'), racial_traits
  // never repeat a resistance.
  const dwarfRaceData = () => ({
    name: 'Dwarf',
    damage_resistance: 'Poison',
    traits: [{ name: 'Dwarven Resilience', description: 'You have advantage on saving throws against poison, and you have resistance against poison damage.' }],
    subraces: [
      { name: 'Hill Dwarf', index: 'hill-dwarf', racial_traits: [{ name: 'Dwarven Toughness', description: 'Your hit point maximum increases by 1.' }] },
      { name: 'Mountain Dwarf', index: 'mountain-dwarf', racial_traits: [] },
    ],
  });

  it('5e: a fresh switch to a subrace-bearing race (subrace { name: "" }) resolves and still collects the base grant', async () => {
    mockRace(dwarfRaceData());

    const result = await getResistanceLimits(baseArgs({ race: { name: 'Dwarf', subrace: { name: '' } } }));

    expectRaceResistances(result, ['Poison']);
    // A settled subrace name ({ name: 'Hill Dwarf' }, racial_traits grant nothing) is the
    // Stout-Halfling-resolved-subrace shape minus the grant — same completed path, no re-proof.
  });

  // Disk anchor public/data/2024/races.json: the 2024 Dwarf records "Poison"
  // in the race-level structured damage_resistance field — the Q9 canonical
  // read (the Dwarven Resilience prose special case is REMOVED as a redundant
  // dual reader) — and ALSO carries the capital-R trait prose 'You have
  // Resistance to Poison damage.' The fixture is verbatim on both faces.
  // This twin is ALSO the canonical 2024 Dwarven Resilience extraction pin (the weaker
  // subrace-less table row was consolidated into it).
  const dwarfRaceData2024 = () => ({
    name: 'Dwarf',
    traits: [{ name: 'Dwarven Resilience', description: 'You have Resistance to Poison damage. You also have Advantage on saving throws you make to avoid or end the Poisoned condition.' }],
    damage_resistance: 'Poison',
    subraces: [{ name: 'Hill Dwarf', traits: [] }],
  });

  it('2024 twin: the same fresh-switch shape resolves without throwing', async () => {
    mockRace(dwarfRaceData2024());

    const result = await getResistanceLimits(baseArgs({ rules: '2024', race: { name: 'Dwarf', subrace: { name: '' } } }));

    expectRaceResistances(result, ['Poison']);
  });
});

describe('getResistanceLimits — 2024 race extraction (canonical, #2049)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      name: 'null raceData with traits:null tolerated',
      race: { name: 'Aasimar' },
      raceData: { name: 'Aasimar', traits: null },
      expected: [],
    },
    {
      name: 'Celestial Resistance — post-migration disk verbatim, exact two-type set (BATCH 4: the Aasimar row now carries damage_resistance ["Necrotic","Radiant"] — PHB 2024 p.186; the name-gated prose reader is REMOVED, its sole-reader status ended)',
      race: { name: 'Aasimar' },
      raceData: {
        name: 'Aasimar',
        damage_resistance: ['Necrotic', 'Radiant'],
        traits: [{ name: 'Celestial Resistance', description: 'You have Resistance to Necrotic damage and Radiant damage.' }],
      },
      expected: ['Necrotic', 'Radiant'],
    },
    {
      name: 'Aasimar prose ALONE is not a grant face — the name-gated reader is REMOVED (SYNTHETIC pre-migration shape; the disk row now carries the structured field — BATCH 4; mutant: re-adding the name-gate turns this RED)',
      race: { name: 'Aasimar' },
      raceData: {
        name: 'Aasimar',
        traits: [{ name: 'Celestial Resistance', description: 'You have Resistance to Necrotic damage and Radiant damage.' }],
      },
      expected: [],
    },
    {
      name: 'subrace traits prose is not a grant face (SYNTHETIC; addResistanceMatch tokenizer REMOVED by owner ruling 2026-12-19 Q9 — dead on disk, the recorded type lives ONLY in the structured damage_resistance field)',
      race: { name: 'Tiefling', subrace: { name: 'Abyssal' } },
      raceData: {
        name: 'Tiefling',
        traits: [],
        subraces: [{
          name: 'Abyssal',
          traits: [{ description: 'You have Resistance to Poison damage.' }],
        }],
      },
      expected: [],
    },
    {
      name: 'subrace DESCRIPTION prose is not a grant face — Dragonborn description special case REMOVED (dead on disk: 2024 Dragonborn subrace descriptions are flavor; the ancestry type lives in the structured field — mirrors the 5e lane removed-special-case row; decoy subrace ignored)',
      race: { name: 'Dragonborn', subrace: { name: 'Gold Dragonborn' } },
      raceData: {
        name: 'Dragonborn',
        traits: [],
        subraces: [
          { name: 'Gold Dragonborn', description: 'You have Resistance to Fire damage.' },
          { name: 'Silver Dragonborn', description: 'You have Resistance to Cold damage.' },
        ],
      },
      expected: [],
    },
    {
      name: 'disk anchor: Abyssal verbatim subrace data grants the recorded structured type — owner ruling 2026-12-19 Q9 (the 2024 lane now reads damage_resistance; siblings: raceBuffService.addDamageResistance + race-rules/2024.js getResistances); ruling 5.5(1): the subrace name IS the book\'s legacy label',
      race: { name: 'Tiefling', subrace: { name: 'Abyssal' } },
      raceData: {
        name: 'Tiefling',
        traits: [],
        subraces: [{
          name: 'Abyssal',
          description: 'The entropy of the Abyss, the chaos of Pandemonium, and the despair of Carceri call to tieflings who have the abyssal legacy.',
          damage_resistance: 'Poison',
        }],
      },
      expected: ['Poison'],
    },
    {
      name: 'disk anchor: 2024 Dwarf verbatim race data grants the recorded race-level structured type — owner ruling 2026-12-19 Q9 race-level face (the Dwarven Resilience prose special case is REMOVED — the field is the canonical reader)',
      race: { name: 'Dwarf' },
      raceData: {
        name: 'Dwarf',
        traits: [{ name: 'Dwarven Resilience', description: 'You have Resistance to Poison damage. You also have Advantage on saving throws you make to avoid or end the Poisoned condition.' }],
        damage_resistance: 'Poison',
        subraces: [{ name: 'Hill Dwarf', traits: [] }],
      },
      expected: ['Poison'],
    },
    {
      name: 'disk anchor: Gold Dragonborn verbatim 2024 subrace data grants the recorded structured ancestry type (flavor description + untyped base-trait prose; the type lives ONLY in the structured field — mirrors the 5e Gold anchor)',
      race: { name: 'Dragonborn', subrace: { name: 'Gold Dragonborn' } },
      raceData: {
        name: 'Dragonborn',
        traits: [{ name: 'Damage Resistance', description: 'You have Resistance to the damage type determined by your Draconic Ancestry trait.' }],
        subraces: [{
          name: 'Gold Dragonborn',
          description: 'Gold Dragonborn embody nobility and inner fire, inheriting a powerful flame breath and the disciplined, honorable nature of gold dragons.',
          damage_resistance: 'Fire',
        }],
      },
      expected: ['Fire'],
    },
  ])('$name', async ({ race, raceData, expected }) => {
    mockRace(raceData);

    const result = await getResistanceLimits(baseArgs({ rules: '2024', race }));

    expectRaceResistances(result, expected);
  });
});

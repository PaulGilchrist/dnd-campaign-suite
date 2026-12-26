// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// TRIO lane (see resistancesValidation.test.js header seam map): class-side immunity
// extraction + level gates — extractClassImmunities via getResistanceLimits.
// Seam: the fetchClassData(className, ruleset) argument census lives in the Limits
// lane's API-contract test; container routing is pinned OBSERVABLY here by the decoy
// fixtures (the wrong-ruleset container carries Cold — reading it would be visible).
// Disk anchors (re-verified verbatim 2026-12-24 against public/data/classes.json +
// public/data/2024/classes.json): ZERO real class features grant a valid damage
// immunity. The only "Immunity to" prose on disk is condition immunity or flavor:
//   flavor — lowercase, filter-rejected: 5e Monk Ki Empowered Strikes lv6, Druid Moon
//     Primal Strike lv6, Ranger Beast Master Exceptional Training lv7 ("…immunity to
//     nonmagical attacks and damage.");
//   condition immunity — filter-rejected: 2024 Berserker Mindless Rage, 5e Paladin
//     Aura of Courage lv10, 2024 Paladin Oath of Devotion Aura of Devotion.
// So every POSITIVE-immunity fixture below is SYNTHETIC, and the valid-type filter is
// pinned per container lane with MIXED condition+damage descriptions — one row proves
// keep-valid AND drop-condition for that lane's code copy (the matcher is triplicated
// in the source: base / majors / subclasses).
// Divergence note: engine immunity thresholds elsewhere in the app (Monk>9/Paladin>2)
// are a different lane — this validation lane's gates are plain feature.level <= level.
// Dead code flags (report-only, #1916 family): (1) the named "Mindless Rage" branch in
// extractClassImmunities is an empty no-op block; (2) the base lane's Array.isArray
// description join (resistancesValidation.js:189) is dead on disk — 0/854 class
// features carry an array description, the race-side sibling's Array.isArray joins were
// REMOVED by owner ruling #177(a) + the no-legacy law, and the majors/subclasses lanes
// never had a join (they would TypeError on an array description).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as dataLoader from '../ui/dataLoader.js';

vi.mock('../ui/dataLoader.js', () => ({
  loadWildMagicSurgeTable: vi.fn(async () => []),
  fetchClassData: vi.fn(),
  fetchRaceData: vi.fn(),
}));

import { getResistanceLimits } from './resistancesValidation.js';

// ── Fixtures / helpers ───────────────────────────────────────────────────────

const emptyRaceData = () => ({ name: 'Human', traits: [] });

const baseArgs = (overrides = {}) => ({
  rules: '5e',
  race: { name: 'Human' },
  class: { name: 'Fighter' },
  level: 1,
  ...overrides,
});

function mockClassData(classData) {
  vi.mocked(dataLoader.fetchRaceData).mockResolvedValue(emptyRaceData());
  vi.mocked(dataLoader.fetchClassData).mockResolvedValue(classData);
}

// Synthetic base class_levels with one damage-immunity feature at featureLevel.
const baseClassAt = (featureLevel, description) => ({
  class_levels: [
    { level: 1, features: [] },
    { level: featureLevel, features: [{ name: 'Damage Immunity', description }] },
  ],
});

// Subclass-container fixture: correct container for the ruleset plus, when decoy is set,
// the WRONG ruleset's container carrying a DIFFERENT damage type (Cold) so that reading
// the wrong container is observable, not masked by matching types.
const subclassFixture = ({ rules, featureLevel, description, decoy }) => ({
  class_levels: [{ level: 1, features: [] }],
  ...(rules === '5e'
    ? {
        subclasses: [
          {
            name: 'Test Subclass',
            class_levels: [
              { level: featureLevel, features: [{ name: 'Subclass Feature', description }] },
            ],
          },
        ],
        ...(decoy
          ? {
              majors: [
                { name: 'Decoy Major', features: [{ level: 1, name: 'Decoy Feature', description: 'You gain Immunity to Cold damage.' }] },
              ],
            }
          : {}),
      }
    : {
        majors: [
          { name: 'Path of the Test', features: [{ level: featureLevel, name: 'Major Feature', description }] },
        ],
        ...(decoy
          ? {
              subclasses: [
                { name: 'Decoy Subclass', class_levels: [{ level: 1, features: [{ name: 'Decoy Feature', description: 'You gain Immunity to Cold damage.' }] }] },
              ],
            }
          : {}),
      }),
});

// Race fixture is traitless: the race side (Limits lane) must contribute nothing here.
function expectImmunityLimits(result, expected) {
  expect(result.resistances).toEqual([]);
  expect(result.immunities.sort()).toEqual([...expected].sort());
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('resistancesValidation getResistanceLimits - class immunities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      name: 'includes feature exactly at character level (boundary)',
      level: 10,
      classData: baseClassAt(10, 'You gain Immunity to Fire damage.'),
      expected: ['Fire'],
    },
    {
      name: 'excludes feature one level above character level (boundary)',
      level: 9,
      classData: baseClassAt(10, 'You gain Immunity to Fire damage.'),
      expected: [],
    },
    {
      name: 'extracts multiple damage immunities from one feature',
      level: 1,
      classData: baseClassAt(1, 'You gain Immunity to Fire damage and Immunity to Cold damage.'),
      expected: ['Fire', 'Cold'],
    },
    {
      name: 'keeps valid damage types, drops condition names in same description',
      level: 1,
      classData: baseClassAt(1, 'You gain Immunity to Charmed and Immunity to Fire.'),
      expected: ['Fire'],
    },
    {
      // The dominant production path: every disk feature prose runs through the
      // null-match guard. Removing the `if (desc.match(...))` guard TypeErrors on
      // null — silent here unless a row exercises this path.
      name: 'feature prose without Immunity-to grants nothing (null-match guard)',
      level: 1,
      classData: baseClassAt(1, 'You gain Extra Attack, letting you attack twice when you take the Attack action.'),
      expected: [],
    },
  ])('base class_levels: $name', async ({ level, classData, expected }) => {
    mockClassData(classData);

    const result = await getResistanceLimits(baseArgs({ level }));

    expectImmunityLimits(result, expected);
  });

  it.each([
    {
      name: '5e extracts subclasses feature at gate, drops the condition word, ignores majors decoy',
      rules: '5e',
      fixture: { rules: '5e', featureLevel: 7, description: 'You gain Immunity to Charmed and Immunity to Lightning damage.', decoy: true },
      level: 7,
      expected: ['Lightning'],
    },
    {
      name: '5e excludes subclasses feature one level above character level (boundary)',
      rules: '5e',
      fixture: { rules: '5e', featureLevel: 8, description: 'You gain Immunity to Fire damage.', decoy: false },
      level: 7,
      expected: [],
    },
    {
      name: '2024 extracts majors feature at gate, drops the condition word, ignores subclasses decoy',
      rules: '2024',
      fixture: { rules: '2024', featureLevel: 3, description: 'You gain Immunity to Charmed and Immunity to Fire damage.', decoy: true },
      level: 3,
      expected: ['Fire'],
    },
    {
      name: '2024 excludes majors feature one level above character level (boundary)',
      rules: '2024',
      fixture: { rules: '2024', featureLevel: 4, description: 'You gain Immunity to Fire damage.', decoy: false },
      level: 3,
      expected: [],
    },
  ])('subclass containers ($rules): $name', async ({ rules, fixture, level, expected }) => {
    mockClassData(subclassFixture(fixture));

    const result = await getResistanceLimits(baseArgs({ rules, level }));

    // Routing is observable through the decoy (wrong container would yield Cold);
    // the loader-argument census lives in the Limits lane's API-contract test.
    expectImmunityLimits(result, expected);
  });

  it.each([
    { name: 'null classData (unresolved fetch)', classData: undefined },
    { name: 'classData without class_levels', classData: { name: 'WeirdClass' } },
    { name: 'level entry without features key', classData: { class_levels: [{ level: 1 }] } },
  ])('tolerates missing class data: $name', async ({ classData }) => {
    mockClassData(classData);

    const result = await getResistanceLimits(baseArgs());

    expectImmunityLimits(result, []);
  });
});

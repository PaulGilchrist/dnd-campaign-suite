// Party attack total lane — the Extra Attack resolution rides the CANONICAL
// table reader (services/character/extraAttacks.js), so these pins mirror the
// real class tables' shapes: 5e nests extra_attacks under class_specific
// (Fighter rows only; Barbarian/Monk/Paladin/Ranger take the flat lv5 rule),
// 2024 carries it top-level. loadClassData is mocked — the shared cache's own
// fetch/caching contract is pinned in dataLoader.test.js.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { getPartyAttackTotal } from './partyAttacks.js';
import { loadClassData } from '../ui/dataLoader.js';

vi.mock('../ui/dataLoader.js', () => ({
  loadClassData: vi.fn(),
}));

// Shape-faithful class tables (the extra_attacks legs mirror the real disk
// rows: 5e Fighter class_specific ladder 1/2/3 at lv5/11/20; 2024 top-level
// column; the 2024 Paladin table stops at 19 exactly like disk).
const fighter5eRow = (level) => ({
  level,
  class_specific: { extra_attacks: level >= 20 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0 },
});
const fighter2024Row = (level) => ({
  level,
  extra_attacks: level >= 20 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0,
});
const paladin2024Row = (level) => ({ level, extra_attacks: level >= 5 ? 1 : 0 });

const levels = (from, to, row) => Array.from({ length: to - from + 1 }, (_, i) => row(from + i));

const FIGHTER_5E = { name: 'Fighter', class_levels: levels(1, 20, fighter5eRow) };
// The 5e Paladin table carries no extra_attacks column at all → flat lv5 rule.
const PALADIN_5E = { name: 'Paladin', class_levels: levels(1, 20, (level) => ({ level, class_specific: {} })) };
const FIGHTER_2024 = { name: 'Fighter', class_levels: levels(1, 20, fighter2024Row) };
// Disk truth: the 2024 Paladin ladder stops at level 19.
const PALADIN_2024 = { name: 'Paladin', class_levels: levels(1, 19, paladin2024Row) };
const WIZARD_2024 = { name: 'Wizard', class_levels: levels(1, 20, (level) => ({ level })) };

const TABLES = { '5e': [FIGHTER_5E, PALADIN_5E], '2024': [FIGHTER_2024, PALADIN_2024, WIZARD_2024] };

beforeEach(() => {
  vi.clearAllMocks();
  loadClassData.mockImplementation(async (version) => TABLES[version]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('getPartyAttackTotal', () => {
  it.each([
    ['a 5e Fighter 6 (table extra_attacks 1)', { name: 'T', level: 6, rules: '5e', class: { name: 'Fighter' } }, 2],
    ['a 5e Fighter 4 (below the threshold)', { name: 'T', level: 4, rules: '5e', class: { name: 'Fighter' } }, 1],
    ['a 5e Fighter 11 (table extra_attacks 2)', { name: 'T', level: 11, rules: '5e', class: { name: 'Fighter' } }, 3],
    ['a 5e Fighter 20 (table extra_attacks 3)', { name: 'T', level: 20, rules: '5e', class: { name: 'Fighter' } }, 4],
    ['a 5e Paladin 5 (no table column — flat lv5 rule)', { name: 'P', level: 5, rules: '5e', class: { name: 'Paladin' } }, 2],
    ['a 5e Paladin 4 (flat rule not yet)', { name: 'P', level: 4, rules: '5e', class: { name: 'Paladin' } }, 1],
    // The 2024 Paladin table stops at 19 — the missing level row falls
    // through to the flat rule, exactly like the canonical reader.
    ['a 2024 Paladin 20 (table stops at 19 — flat rule)', { name: 'P', level: 20, rules: '2024', class: { name: 'Paladin' } }, 2],
    ['a 2024 Fighter 5 (top-level extra_attacks)', { name: 'F', level: 5, rules: '2024', class: { name: 'Fighter' } }, 2],
    ['a 2024 Wizard 5 (no Extra Attack anywhere)', { name: 'W', level: 5, rules: '2024', class: { name: 'Wizard' } }, 1],
  ])('counts %s', (_name, character, expected) => {
    return expect(getPartyAttackTotal([character])).resolves.toBe(expected);
  });

  it('sums a mixed-ruleset party and loads exactly the tables present', async () => {
    const total = await getPartyAttackTotal([
      { name: 'F', level: 6, rules: '5e', class: { name: 'Fighter' } },    // 2
      { name: 'W', level: 5, rules: '2024', class: { name: 'Wizard' } },   // 1
      { name: 'P', level: 5, rules: '5e', class: { name: 'Paladin' } },    // 2
    ]);
    expect(total).toBe(5);
    expect(loadClassData).toHaveBeenCalledWith('5e');
    expect(loadClassData).toHaveBeenCalledWith('2024');
    expect(loadClassData).toHaveBeenCalledTimes(2);
  });

  it('loads no table for an all-5e party', async () => {
    await getPartyAttackTotal([{ name: 'F', level: 6, rules: '5e', class: { name: 'Fighter' } }]);
    expect(loadClassData).toHaveBeenCalledTimes(1);
    expect(loadClassData).toHaveBeenCalledWith('5e');
  });

  it('counts a name/level stub silently at the universal base (nothing to resolve)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await getPartyAttackTotal([{ name: 'Thorin', level: 5 }])).toBe(1);
    expect(loadClassData).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown rules field', { name: 'X', level: 5, rules: '9e', class: { name: 'Fighter' } }, 'no valid rules field'],
    ['a class missing from the table', { name: 'X', level: 5, rules: '5e', class: { name: 'NotExist' } }, 'not found in the 5e class table'],
  ])('refuses loudly for %s (base-1 contribution)', async (_name, character, expectedLog) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await getPartyAttackTotal([character])).toBe(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0].join(' ')).toContain(expectedLog);
  });

  it('refuses loudly when the loaded class table is not an array', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    loadClassData.mockResolvedValue({}); // inert-fetch shape — never the real contract
    expect(await getPartyAttackTotal([{ name: 'F', level: 5, rules: '5e', class: { name: 'Fighter' } }])).toBe(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0].join(' ')).toContain('not an array');
  });

  it.each([
    ['an empty party', []],
    ['a missing party', null],
  ])('returns the honest zero for %s without loading any table', async (_name, party) => {
    expect(await getPartyAttackTotal(party)).toBe(0);
    expect(loadClassData).not.toHaveBeenCalled();
  });
});

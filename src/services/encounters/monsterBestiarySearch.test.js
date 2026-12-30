// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:26:24
// Shared bestiary search/filter/cap helpers (moved verbatim out of
// EncounterBuilder.jsx by the quick-monster-spawn feature). These are the ONE
// narrowing lane both the Encounter Builder table and the tracker's
// "+ Monster" picker run through — pinned directly here (the EB's
// helpers.test.jsx keeps driving them through the real builder UI; this file
// owns the pure-unit behavior the picker depends on).
import { describe, it, expect } from 'vitest';

import {
  BESTIARY_RENDER_CAP,
  compareMonsters,
  filterMonsters,
  isBestiaryNarrowed,
  capBestiaryRows,
} from './monsterBestiarySearch.js';

const MONSTERS = [
  { index: 'cloud', name: 'Cloud', xp: 0, type: 'elemental', challenge_rating: 'None', environments: ['sky'] },
  { index: 'goblin', name: 'Goblin', xp: 50, type: 'humanoid', subtype: 'tribe', challenge_rating: 0.25, environments: ['forest'] },
  { index: 'kobold', name: 'Kobold', xp: 250, type: 'humanoid', challenge_rating: 0.25, environments: ['underdark'] },
  { index: 'orc', name: 'Orc', xp: 100, type: 'humanoid', challenge_rating: 0.5, environments: ['hill'] },
  { index: 'rat', name: 'Rat', xp: 25, type: 'beast', challenge_rating: '1/8', environments: ['forest'] },
];

describe('filterMonsters', () => {
  it('matches name, type AND subtype case-insensitively from one query', () => {
    expect(filterMonsters(MONSTERS, { searchQuery: 'GOB' }).map(m => m.index)).toEqual(['goblin']);
    expect(filterMonsters(MONSTERS, { searchQuery: 'elemental' }).map(m => m.index)).toEqual(['cloud']);
    expect(filterMonsters(MONSTERS, { searchQuery: 'TRIB' }).map(m => m.index)).toEqual(['goblin']);
  });

  it('filters environment, type and size case-insensitively; size never excludes un-sized rows', () => {
    // All three filters fold case on both sides (same normalization idiom —
    // `.toLowerCase()` on each side), so environment matches the data
    // vocabulary regardless of the case the filter value arrives in.
    expect(filterMonsters(MONSTERS, { environmentFilter: 'underdark' }).map(m => m.index)).toEqual(['kobold']);
    expect(filterMonsters(MONSTERS, { environmentFilter: 'UNDERDARK' }).map(m => m.index)).toEqual(['kobold']);
    expect(filterMonsters(MONSTERS, { typeFilter: 'Humanoid' }).map(m => m.index)).toEqual(['goblin', 'kobold', 'orc']);
    // Real data authors capitalized sizes ('Medium'); matching folds case.
    const sized = [
      { index: 'sprite', name: 'Sprite', size: 'Small' },
      { index: 'ogre', name: 'Ogre', size: 'Large' },
    ];
    expect(filterMonsters(sized, { sizeFilter: 'small' }).map(m => m.index)).toEqual(['sprite']);
    // Rows without an authored `size` are never excluded by the size filter
    // (data-side guard mirrored from the EB original).
    expect(filterMonsters(MONSTERS, { sizeFilter: 'small' }).map(m => m.index)).toEqual(MONSTERS.map(m => m.index));
  });

  it('parses fractional CR values on the DATA side and keeps bounds inclusive', () => {
    // Rat's challenge_rating is the string '1/8' → 0.125 for range math.
    expect(filterMonsters(MONSTERS, { crMin: '0.125', crMax: '0.125' }).map(m => m.index)).toEqual(['rat']);
    expect(filterMonsters(MONSTERS, { crMin: '0.25', crMax: 0.25 }).map(m => m.index)).toEqual(['goblin', 'kobold']);
  });

  it('excludes CR "None" rows from any CR-bounded query but keeps them unfiltered', () => {
    expect(filterMonsters(MONSTERS, { crMin: '0' }).map(m => m.index)).toEqual(['goblin', 'kobold', 'orc', 'rat']);
    // No CR bounds at all: every row passes, 'None' rows included.
    expect(filterMonsters(MONSTERS, {}).map(m => m.index)).toEqual(MONSTERS.map(m => m.index));
  });

  it('returns [] for a missing bestiary (data still loading)', () => {
    expect(filterMonsters(null, { searchQuery: 'goblin' })).toEqual([]);
  });
});

describe('isBestiaryNarrowed', () => {
  it('only a non-blank control value narrows — empty/whitespace do not; numeric-zero CR bounds do not (0 is a no-bound, mirroring filterMonsters)', () => {
    expect(isBestiaryNarrowed()).toBe(false);
    expect(isBestiaryNarrowed({ searchQuery: '   ' })).toBe(false);
    expect(isBestiaryNarrowed({ crMin: '', crMax: '' })).toBe(false);
    expect(isBestiaryNarrowed({ searchQuery: 'goblin' })).toBe(true);
    expect(isBestiaryNarrowed({ type: 'beast' })).toBe(true);
    // Numeric 0 is a NO-BOUND on BOTH faces: filterMonsters derives
    // `!crMin ? null : parseFloat(crMin)` (numeric 0 → null), so
    // isBestiaryNarrowed must not claim narrowed for it — otherwise a
    // numeric 0 would bypass the render cap while claiming narrowed. The
    // string '0' IS a real bound (filterMonsters keeps it — it excludes CR
    // 'None' rows, pinned above) and stays narrowing.
    expect(isBestiaryNarrowed({ crMin: 0 })).toBe(false);
    expect(isBestiaryNarrowed({ crMax: 0 })).toBe(false);
    expect(isBestiaryNarrowed({ crMin: '0' })).toBe(true);
  });
});

describe('capBestiaryRows', () => {
  const many = Array.from({ length: BESTIARY_RENDER_CAP + 10 }, (_, i) => ({
    index: `m${i}`, name: `Monster ${i}`,
  }));

  it('un-narrowed oversized sets keep the first cap rows in sort order, and a selected row beyond the cap is never hidden', () => {
    const plain = capBestiaryRows(many, [], false);
    expect(plain).toHaveLength(BESTIARY_RENDER_CAP);
    expect(plain.map(m => m.index)).toEqual(many.slice(0, BESTIARY_RENDER_CAP).map(m => m.index));

    const tail = many[BESTIARY_RENDER_CAP + 5];
    const kept = capBestiaryRows(many, [tail], false);
    expect(kept).toHaveLength(BESTIARY_RENDER_CAP + 1);
    expect(kept).toContain(tail);
  });

  it('narrowed or short result sets pass through untouched', () => {
    expect(capBestiaryRows(many, [], true)).toBe(many);
    const short = many.slice(0, 5);
    expect(capBestiaryRows(short, [], false)).toBe(short);
  });
});

describe('compareMonsters', () => {
  it('sorts by name case-insensitively and honors direction', () => {
    const sorted = [...MONSTERS].sort((a, b) => compareMonsters(a, b, 'name', 'asc', []));
    expect(sorted.map(m => m.name)).toEqual(['Cloud', 'Goblin', 'Kobold', 'Orc', 'Rat']);
    const desc = [...MONSTERS].sort((a, b) => compareMonsters(a, b, 'name', 'desc', []));
    expect(desc[0].name).toBe('Rat');
  });

  it('the "sel" field floats selected rows to the front', () => {
    const sorted = [...MONSTERS].sort((a, b) => compareMonsters(a, b, 'sel', 'asc', [MONSTERS[4]]));
    expect(sorted[0].index).toBe('rat');
  });

  it('sorts by the derived attacks-per-turn count, direction honored, unknown rows FIRST (never a hidden fabricated 0)', () => {
    const atkMonsters = [
      { index: 'single', name: 'Single', actions: [{ name: 'Scimitar', description: 'Melee Weapon Attack: +4 to hit.', attack_bonus: 4 }] },
      { index: 'double', name: 'Double', actions: [{ name: 'Multiattack', description: 'It makes two Rend attacks.' }] },
      { index: 'triple', name: 'Triple', actions: [{ name: 'Multiattack', description: 'It makes three Rend attacks.' }] },
      { index: 'zero', name: 'Zero', actions: [] },
      { index: 'stub', name: 'Stub' }, // no actions array — unknown
    ];
    const asc = [...atkMonsters].sort((a, b) => compareMonsters(a, b, 'atk', 'asc', []));
    // Unknown (stub) sorts FIRST — anomaly rows stay visible, never a hidden 0.
    expect(asc.map(m => m.index)).toEqual(['stub', 'zero', 'single', 'double', 'triple']);
    const desc = [...atkMonsters].sort((a, b) => compareMonsters(a, b, 'atk', 'desc', []));
    expect(desc.map(m => m.index)).toEqual(['triple', 'double', 'single', 'zero', 'stub']);
  });
});

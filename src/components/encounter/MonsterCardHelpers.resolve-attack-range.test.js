// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:46:53
// bug-monster-ranged-attack-wrong-range-bands: the monster-card press lane's
// resolveAttackRange fell back to a hard-coded 30 ft when an action JSON
// carried no structured `range` field (42 ranged actions, incl. Goblin
// Shortbow / Hobgoblin Longbow — their prose says "range 80/320 ft." /
// "range 150/600 ft."), so a 35-ft Shortbow shot was forced disadvantaged and
// a 65-ft shot auto-missed. The token is now derived reach → range → authored
// prose, returned RAW (dual notation preserved for rangePairToFeet), and stays
// null (LENIENT — no fabricated band) when nothing is derivable.
import { describe, it, expect } from 'vitest';
import { resolveAttackRange } from './MonsterCardHelpers.js';

describe('resolveAttackRange — structured fields win, prose is the fallback', () => {
  // Verbatim bestiary bytes (public/data/monsters.json).
  const GOB_SCIMITAR = { name: 'Scimitar', reach: '5 ft.', description: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.' };
  const GOB_SHORTBOW = { name: 'Shortbow', description: 'Ranged Weapon Attack: +4 to hit, range 80/320 ft., one target. Hit: 5 (1d6 + 2) piercing damage.' };
  const HOB_LONGBOW = { name: 'Longbow', description: 'Ranged Weapon Attack: +3 to hit, range 150/600 ft., one target. Hit: 5 (1d8 + 1) piercing damage.' };

  it('structured reach beats a structured range AND prose', () => {
    // All three sources present at once — asserts the reach-first precedence,
    // not just the reach pass-through (a reach-only fixture passed even with
    // the reach/range checks swapped in the source).
    expect(resolveAttackRange({ ...GOB_SCIMITAR, range: '20/60 ft.' })).toBe('5 ft.');
  });

  it('structured range wins over prose', () => {
    expect(resolveAttackRange({ range: '20/60 ft.', description: '… range 80/320 ft. …' })).toBe('20/60 ft.');
  });

  it.each([
    ['dual notation survives RAW (Goblin Shortbow)', GOB_SHORTBOW, '80/320 ft.'],
    ['dual notation survives RAW (Hobgoblin Longbow)', HOB_LONGBOW, '150/600 ft.'],
    ['single prose range keeps its unit suffix', { description: 'Ranged Spell Attack: +7 to hit, range 60 ft., one target.' }, '60 ft.'],
    ['prose reach token normalizes "feet" → "ft."', { description: 'Melee Weapon Attack: +5 to hit, reach 10 feet, one target.' }, '10 ft.'],
    ['whitespace inside the dual token is normalized', { description: 'Ranged Weapon Attack: +6 to hit, range 30 / 120 ft., one target.' }, '30/120 ft.'],
  ])('prose fallback: %s', (_label, action, expected) => {
    expect(resolveAttackRange(action)).toBe(expected);
  });

  it.each([
    ['melee-spell prose with no range token', { description: 'Melee Spell Attack: +5 to hit, one target. Hit: 10 necrotic damage.' }],
    ['empty action', {}],
    ['null action', null],
    ['the word "range" without a numeric feet token', { description: 'The target must move within range or fall.' }],
  ])('nothing derivable → null (LENIENT — the band is never invented): %s', (_label, action) => {
    expect(resolveAttackRange(action)).toBeNull();
  });
});
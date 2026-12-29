// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:15:27
// Centralized At Will sentinel — the ONE helper deciding "unlimited" for every
// monster reaction counter/prose consumer (chip lane: MonsterCardHelpers
// monsterReactionUsesRemaining → null → GatedReactionLink hides the em;
// backlog improve `at-will-reaction-chip-999`, Goblin Boss Redirect Attack repro).
// 2026-12-28 trim (4→2 tests, 9→6 table rows): family norm — one falsifier row
// per clause. DROPPED: 1/0 (same finite-below clause as 2), null/undefined
// (same clauses as 2/'At Will'; the chip lane null-guards maxUses before the
// call anyway), the standalone AT_WILL_USES_SENTINEL===999 constant pin (the
// [999,true] row owns the sentinel↔disk contract behaviorally — inflation
// reddens it; the export has zero production consumers). ADDED: Infinity — the
// SOLE falsifier of the Number.isFinite clause (as-is, every row passes with
// the guard removed, since Infinity >= 999 would silently read as unlimited).
// The githzerai-monk real-limit arithmetic leg DELETED — byte-identical
// duplicate of ma0853-githzerai-psionic-defense.test.js (same disk row, same
// 2→1→0 assertions). Real-limit arithmetic owners elsewhere: gated-reaction
// .test.js (1/Day feather_fall + plain-row null) and ma0853 (2/Day); printed
// "(N left)" rendering: MonsterAction.at-will-chip.test.jsx. This file stays
// the cited owner of the predicate table (delegated by monsterAbilityUses
// .test.js) and of the sentinel→null helper leg (cited by ma1407 +
// at-will-chip headers).
import { describe, it, expect } from 'vitest';
import { isAtWillUsesLimit } from './monsterAbilityUses.js';
import { monsterReactionUsesRemaining } from '../../components/encounter/MonsterCardHelpers.js';
import monsters from '../../../public/data/monsters.json';

describe('isAtWillUsesLimit — one helper decides at-will (no inline 999 checks)', () => {
  // One falsifier row per clause: 999 equality boundary (>= clause + sentinel
  // inflation), '999' coercion (a Number()-removal mutant reddens here —
  // Number.isFinite('999') is false), 1000 above (=== rewrite), 2 finite-below
  // (comparison removal/inversion), Infinity non-finite corrupt face (isFinite
  // clause — never silently unlimited), 'At Will' prose face (the numeric
  // sentinel decides, never the word).
  it.each([
    [999, true],
    ['999', true],
    [1000, true],
    [2, false],
    [Infinity, false],
    ['At Will', false],
  ])('maxUses %s → %s', (maxUses, expected) => {
    expect(isAtWillUsesLimit(maxUses)).toBe(expected);
  });
});

describe('monsterReactionUsesRemaining — At Will sentinel leg (chip counter suppression)', () => {
  const AT_WILL_ROW = monsters.find(m => m.index === 'goblin-boss').reactions.find(a => a.name === 'Redirect Attack');

  it('999 sentinel → null fresh AND after spends (chip prints no "(N left)")', () => {
    expect(AT_WILL_ROW.maxUses).toBe(999); // fixture guard — the face the helper reads first
    expect(monsterReactionUsesRemaining(AT_WILL_ROW, {})).toBeNull();
    expect(monsterReactionUsesRemaining(AT_WILL_ROW, { redirect_attack: 5 })).toBeNull();
  });
});

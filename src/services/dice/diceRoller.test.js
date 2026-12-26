// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ── diceRoller ENGINE lane ───────────────────────────────────────────
// This file owns the real dice engine: grammar (parse / can-roll / roll),
// exact RNG consumption, keep-highest/lowest selection core (#938),
// rerollOnes + healing reroll semantics, crit doubling, and display
// formatting. Consumer lanes (fallDamage, attack steps, automation
// handlers, modals) MOCK this module — they pin their own applied bytes
// (#1032), never engine math, so nothing here duplicates them.
// Stub-convention fidelity (#1026): consumer stubs roll NdM → ⌊M/2⌋+1;
// that mirrors this engine's real rollDie exactly at Math.random()=0.5 —
// pinned by the rollDie cases below. If that pin ever fails, the stub
// convention has drifted: forward the correction to the consumer lanes.
//
// RNG is the only external seam: every total is exact from a pinned random
// sequence, consumed-exactly pins on every roll (#973: no range assertions).
// No keep-highest dice grammar (kh/kl) is authored — such formulas honestly
// parse to null (#945). No huge-count cap is authored — not tested.
//
// Grammar invariants:
//   • or-chains select the first rollable leg and echo the SELECTED part's
//     formula; plus-chains sum every leg and echo the full input; bare
//     constants ('4 plus 3') add to total+modifier with zero dice. An
//     all-junk plus-chain fails honestly to null on every roll surface —
//     canRoll is false, and a fabricated {total: 0} roll violates #945.
//     Junk legs INSIDE a contributing chain are skipped (canRoll's some()).
//     The doubled twin's or/plus gates are case-insensitive like the
//     reference legs (fix#337S #1072 parity, extended to the twin).
//   • Zero-COUNT dice ('0d6') are disk-honest zero-contribution (True
//     Strike 2024 damage_at_slot_level "0": "0d6") — legal, 0 RNG, total =
//     modifier only (#1072).
//   • sides===0 ('d0','1d0','2d0+5','0d0','-d0') is refused at the regex to
//     null — pre-fix a phantom die always rolled 1 (#1072). The parse table
//     pins the class representative ('d0'); rollExpression's null table pins
//     the roll-surface representative ('2d0+5').
//
// Trim map (2026-12-11 audit, ~152 → 104 cases): removed rows that re-hit
// an already-pinned source line — duplicate d0-class members, case/space/
// tag variants of a pinned arm, the advantage tie row, rollDice(-1),
// doubled/maximized null duplicates, formatDamageFormula falsy/echo
// duplicates. Strengthened: rerollOnes 'all rerolled' row now carries a
// modifier (the reroll branch adds it, diceRoller.js:163). Added: the
// parseConstant table — exported and production-used (handlePlainDamage,
// attackRollBonuses, MonsterCardModal) but previously only seam-proven at
// MonsterCardModal.flat-hit-damage.test.jsx, never pinned at the engine.
//
// Trim map (2026-12-25 audit, 104 → 95 cases): removed cross-layer
// duplicates where one source branch was pinned at three surfaces —
// rollDice(3, d20) (faces pinned in rollD20, loop in 2d6), parse
// '[Damage] 1d8+3' (tag strip pinned by '2d6[fire]'), parse '2d0+5'
// (d0 class pinned by 'd0'; roll-surface rep '2d0+5' stays in
// rollExpression's null table), canRoll '2d' (plain-mismatch arm pinned
// by 'junk'), rollExpression null '2d6kh1' (parse-null arm pinned by
// '4'), rerollOnes 'reroll stays 1' (no behavior beyond 'one reroll'),
// doubled '2D6 plus 3' (uppercase die pinned in parse, constant leg in
// '1d8+7 plus 4', /i split in '1d8 PLUS 2d6'), format '2d6' (multi-roll
// join pinned by '1d8+3 (5, 6)'), healing 'single die' (same map path
// as 'two of three are 1s').
// ──────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  rollD20,
  rollDie,
  rollDice,
  rollAdvantage,
  rollDisadvantage,
  parseExpression,
  parseConstant,
  canRollExpression,
  rollExpression,
  rollExpressionDoubled,
  rollExpressionMaximized,
  formatDamageFormula,
  applyHealingRerollOnes,
} from './diceRoller.js';

// Pin Math.random to an exact byte sequence; over-consumption fails loudly
// and every test asserts the full sequence was consumed (consumed-exactly).
function pinRandom(seq) {
  const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
    const i = spy.mock.calls.length - 1;
    if (i >= seq.length) {
      throw new Error(`RNG over-consumed: call ${i + 1} exceeds pinned sequence of ${seq.length}`);
    }
    return seq[i];
  });
  return spy;
}

afterEach(() => {
  vi.restoreAllMocks(); // re-arms real Math.random (#1007/#1057)
});

// ── primitive dice: exact faces from pinned sequences ────────────────

describe('rollD20', () => {
  it.each([
    { label: 'min face', seq: [0], expected: 1 },
    { label: 'max face', seq: [0.999999], expected: 20 },
  ])('rolls exactly $expected ($label), consuming one random', ({ seq, expected }) => {
    const rng = pinRandom(seq);
    expect(rollD20()).toBe(expected);
    expect(rng).toHaveReturnedTimes(1);
  });
});

describe('rollDie', () => {
  // At Math.random()=0.5 the engine yields ⌊sides/2⌋+1 — the exact value
  // the #1026 consumer stub convention promises. Two cases bracket it
  // (common damage die → largest die); the sides-scaling formula is one
  // line, and its faces are pinned in the rollD20/rollDice tables.
  it.each([6, 20])('d%i at random=0.5 rolls ⌊sides/2⌋+1 (stub-convention mirror)', (sides) => {
    const rng = pinRandom([0.5]);
    expect(rollDie(sides)).toBe(Math.floor(sides / 2) + 1);
    expect(rng).toHaveReturnedTimes(1);
  });
});

describe('rollDice', () => {
  it.each([
    { count: 2, sides: 6, seq: [0.1, 0.9], rolls: [1, 6], total: 7 },
    { count: 0, sides: 6, seq: [], rolls: [], total: 0 },
  ])('rollDice($count, d$sides) → total $total, consuming exactly $seq.length randoms', ({ count, sides, seq, rolls, total }) => {
    const rng = pinRandom(seq);
    expect(rollDice(count, sides)).toEqual({ rolls, total });
    expect(rng).toHaveReturnedTimes(seq.length);
  });
});

// ── selection core (#938): keep-highest / keep-lowest pairs ─────────

describe('rollAdvantage', () => {
  it.each([
    { seq: [0.999999, 0.1], rolls: [20, 3], kept: 20 },
    { seq: [0.1, 0.999999], rolls: [3, 20], kept: 20 },
  ])('keeps highest of $rolls regardless of roll order, consuming exactly 2', ({ seq, rolls, kept }) => {
    const rng = pinRandom(seq);
    expect(rollAdvantage()).toEqual({ total: kept, rolls, label: 'advantage' });
    expect(rng).toHaveReturnedTimes(2);
  });
});

describe('rollDisadvantage', () => {
  it.each([
    { seq: [0.999999, 0.1], rolls: [20, 3], kept: 3 },
    { seq: [0.1, 0.999999], rolls: [3, 20], kept: 3 },
  ])('keeps lowest of $rolls regardless of roll order, consuming exactly 2', ({ seq, rolls, kept }) => {
    const rng = pinRandom(seq);
    expect(rollDisadvantage()).toEqual({ total: kept, rolls, label: 'disadvantage' });
    expect(rng).toHaveReturnedTimes(2);
  });
});

// ── grammar: parseExpression / parseConstant (pure, consume 0 RNG) ──

describe('parseExpression', () => {
  it.each([
    { formula: 'd20', count: 1, sides: 20, modifier: 0 },
    { formula: '2d6', count: 2, sides: 6, modifier: 0 },
    { formula: '1d8+3', count: 1, sides: 8, modifier: 3 },
    { formula: '1d10-2', count: 1, sides: 10, modifier: -2 },
    { formula: '1d10+5-3', count: 1, sides: 10, modifier: 2 },
    { formula: '2d6[fire]', count: 2, sides: 6, modifier: 0 },
    { formula: '2D6', count: 2, sides: 6, modifier: 0 },
    { formula: '2 d 6', count: 2, sides: 6, modifier: 0 },
    // Zero-count dice are disk-honest zero-contribution (True Strike 2024
    // damage_at_slot_level "0": "0d6") — #1072: they roll NOTHING, never a
    // phantom 1; that immunity is pinned in the null table below (d0/Nd0).
    { formula: '0d6+3', count: 0, sides: 6, modifier: 3 },
    { formula: '1d8 + 3 or 2d6', count: 1, sides: 8, modifier: 3 },
    { formula: 'invalid or 2d6', count: 2, sides: 6, modifier: 0 },
    // #1072 or-chain immunity: a refused d0 leg falls through to the
    // valid die, never the pre-fix phantom {count:1,sides:0}.
    { formula: 'd0 or 2d6', count: 2, sides: 6, modifier: 0 },
  ])('parses $formula', ({ formula, count, sides, modifier }) => {
    expect(parseExpression(formula)).toEqual({ count, sides, modifier });
  });

  // Junk fails honestly (null), never a fabricated roll (#945).
  // kh/kl keep notation is NOT authored here — selection core lives in
  // rollAdvantage/rollDisadvantage; junk keep-formulas parse to null.
  // d0-shaped dice are refused at the regex (#1072): no d0 exists in RAW
  // and sides:0 previously birthed a phantom die always rolling 1. 'd0' is
  // the class representative here; rollExpression's null table keeps the
  // roll-surface representative ('2d0+5').
  it.each([
    '', '[tag]', 'abc', '2d', '4', '-2d6', '2d6kh1', 'invalid or nonsense',
    'd0',
  ])('returns null for $formula', (formula) => {
    expect(parseExpression(formula)).toBeNull();
  });
});

describe('parseConstant', () => {
  // Exported flat-constant resolver: production consumers (handlePlainDamage,
  // attackRollBonuses, MonsterCardModal) rely on dice-less formulas like '0'
  // or '6' resolving to their number, and everything else to null.
  it.each([
    { formula: '6', expected: 6 },
    { formula: '-3', expected: -3 },
    { formula: '0', expected: 0 }, // MA-0322 dice-less flat damage rides '0'
    { formula: '[Damage] 3', expected: 3 }, // tag strip + trim
    { formula: 'junk', expected: null },
    { formula: '', expected: null },
  ])('parseConstant($formula) → $expected', ({ formula, expected }) => {
    expect(parseConstant(formula)).toBe(expected);
  });
});

describe('canRollExpression', () => {
  it.each([
    ['1d8+3[damage]', true],
    ['1d8 plus 2', true], // constant leg
    ['1d8 PLUS 2d6', true], // case-insensitive can/roll parity (fix#337S #1072)
    ['1d8+3 OR junk', true],
    [' 2d6 ', true],
    ['0d6', true], // zero-count is rollable — contributes nothing (#1072)
    ['', false],
    ['[tag]', false],
    ['junk', false],
    ['junk plus junk', false], // all-junk plus-chain: can false ⇒ roll null (#945)
    ['4', false], // bare constant: parseConstant yes, canRoll no
    ['d0', false], // refused: no d0 in RAW — phantom-immune (#1072)
    ['2d6kh1', false],
  ])('canRollExpression($formula) === $expected', (formula, expected) => {
    expect(canRollExpression(formula)).toBe(expected);
  });
});

// ── rollExpression: grammar + exact totals + RNG consumption ─────────

describe('rollExpression', () => {
  it.each([
    { formula: 'd20', seq: [0.5], rolls: [11], modifier: 0, total: 11, echo: 'd20' },
    { formula: '2d6+3', seq: [0.1, 0.9], rolls: [1, 6], modifier: 3, total: 10, echo: '2d6+3' },
    { formula: '1d8-2', seq: [0.5], rolls: [5], modifier: -2, total: 3, echo: '1d8-2' },
    { formula: '2 d 6', seq: [0.5, 0.5], rolls: [4, 4], modifier: 0, total: 8, echo: '2 d 6' },
    { formula: '2d6[fire]', seq: [0.5, 0.5], rolls: [4, 4], modifier: 0, total: 8, echo: '2d6[fire]' },
    { formula: '0d6+2', seq: [], rolls: [], modifier: 2, total: 2, echo: '0d6+2' },
    { formula: '1d8+7 plus 4', seq: [0.5], rolls: [5], modifier: 11, total: 16, echo: '1d8+7 plus 4' },
    { formula: '1d8 PLUS 2d6', seq: [0.5, 0.5, 0.5], rolls: [5, 4, 4], modifier: 0, total: 13, echo: '1d8 PLUS 2d6' }, // uppercase word parity (fix#337S #1072)
    { formula: '1d8+3 OR 2d6', seq: [0.5], rolls: [5], modifier: 3, total: 8, echo: '1d8+3' },
    { formula: 'invalid or 2d6', seq: [0.5, 0.5], rolls: [4, 4], modifier: 0, total: 8, echo: '2d6' },
    { formula: '4 plus 3', seq: [], rolls: [], modifier: 7, total: 7, echo: '4 plus 3' },
    { formula: '2d6 plus STRENGTH', seq: [0.5, 0.5], rolls: [4, 4], modifier: 0, total: 8, echo: '2d6 plus STRENGTH' }, // junk leg skipped while a leg contributes (canRoll some())
  ])('rolls $formula → total $total from pinned bytes, consuming exactly $seq.length', ({ formula, seq, rolls, modifier, total, echo }) => {
    const rng = pinRandom(seq);
    // "or" results echo the selected part's formula, "plus" results the full input.
    expect(rollExpression(formula)).toEqual({ total, rolls, modifier, formula: echo });
    expect(rng).toHaveReturnedTimes(seq.length);
  });

  // Flat constants alone never roll (#1063); junk and unauthored kh notation
  // fail honestly to null with 0 RNG consumed (#945). The full parse-failure
  // class is pinned in the parseExpression table; these representatives cover
  // rollExpression's OWN pre-parse arms (falsy / tag-stripped-empty /
  // parse-null / all-junk or-chain / all-junk plus-chain — pre-fix it
  // fabricated {total: 0} while canRoll said false / d0 phantom immunity)
  // plus the 0-RNG contract — pre-fix '2d0+5' fabricated total 7 from a
  // phantom die (#1072).
  it.each(['', '[tag]', '4', 'junk or nonsense', 'junk plus junk', '2d0+5'])('returns null for $formula (consuming 0)', (formula) => {
    const rng = pinRandom([]);
    expect(rollExpression(formula)).toBeNull();
    expect(rng).toHaveReturnedTimes(0);
  });

  // rerollOnes: only 1s consume a reroll; consumed counts are exact; the
  // reroll branch keeps the modifier flat (diceRoller.js:163).
  it.each([
    { formula: '1d6', label: 'no ones', seq: [0.5], rolls: [4], total: 4 },
    { formula: '3d6', label: 'one reroll', seq: [0, 0.5, 0.9, 0.7], rolls: [5, 4, 6], total: 15 },
    { formula: '2d6+3', label: 'all rerolled, modifier kept', seq: [0, 0, 0.999999, 0.5], rolls: [6, 4], modifier: 3, total: 13 },
  ])('rerollOnes $formula ($label) → rolls $rolls, consuming exactly $seq.length', ({ formula, seq, rolls, modifier = 0, total }) => {
    const rng = pinRandom(seq);
    expect(rollExpression(formula, { rerollOnes: true })).toEqual({ total, rolls, modifier, formula });
    expect(rng).toHaveReturnedTimes(seq.length);
  });
});

// ── crit doubling: dice double, modifiers and constants do not ──────

describe('rollExpressionDoubled', () => {
  it.each([
    { formula: '1d8+3', seq: [0.5], rolls: [5], doubledRolls: [5, 5], modifier: 3, total: 13, echo: '1d8+3' },
    { formula: '1d8+7 plus 4', seq: [0.5], rolls: [5], doubledRolls: [5, 5], modifier: 11, total: 21, echo: '1d8+7 plus 4' },
    { formula: '1d8 plus 2d6', seq: [0.5, 0.5, 0.5], rolls: [5, 4, 4], doubledRolls: [5, 5, 4, 4, 4, 4], modifier: 0, total: 26, echo: '1d8 plus 2d6' },
    // Uppercase word parity — the fix#337S #1072 twin row: canRoll('1d8 PLUS
    // 2d6') true + rollExpression rolls it, so the doubled gate/split must be
    // /i too (pre-fix the case-sensitive gate returned null here).
    { formula: '1d8 PLUS 2d6', seq: [0.5, 0.5, 0.5], rolls: [5, 4, 4], doubledRolls: [5, 5, 4, 4, 4, 4], modifier: 0, total: 26, echo: '1d8 PLUS 2d6' },
    { formula: '2d6 plus STRENGTH', seq: [0.5, 0.5], rolls: [4, 4], doubledRolls: [4, 4, 4, 4], modifier: 0, total: 16, echo: '2d6 plus STRENGTH' }, // junk leg skipped while a leg contributes
    { formula: '1d8+3 or 2d6', seq: [0.5], rolls: [5], doubledRolls: [5, 5], modifier: 3, total: 13, echo: '1d8+3' },
  ])('doubles $formula → total $total (modifier flat), consuming exactly $seq.length', ({ formula, seq, rolls, doubledRolls, modifier, total, echo }) => {
    const rng = pinRandom(seq);
    expect(rollExpressionDoubled(formula)).toEqual({ total, rolls, doubledRolls, modifier, formula: echo });
    expect(rng).toHaveReturnedTimes(seq.length);
  });

  // The full parse-failure class is pinned in the parseExpression table;
  // these representatives cover doubled's own arms (falsy / tag-stripped-
  // empty / parse-null / all-junk plus-chain — pre-fix it fabricated
  // {total: 0}, #945). d0 is the documented pre-fix fabricator here:
  // doubled('1d0') fabricated total 2 (#1072).
  it.each(['', '[tag]', '1d0', 'junk plus junk'])('returns null for $formula (consuming 0)', (formula) => {
    const rng = pinRandom([]);
    expect(rollExpressionDoubled(formula)).toBeNull();
    expect(rng).toHaveReturnedTimes(0);
  });
});

// ── maximize: no RNG at all ──────────────────────────────────────────

describe('rollExpressionMaximized', () => {
  it.each([
    { formula: '1d8+5', rolls: [8], modifier: 5, total: 13 },
    { formula: '3d10-2', rolls: [10, 10, 10], modifier: -2, total: 28 },
  ])('maximizes $formula → total $total without touching Math.random', ({ formula, rolls, modifier, total }) => {
    const rng = pinRandom([]);
    expect(rollExpressionMaximized(formula)).toEqual({ total, rolls, modifier, formula, maximized: true });
    expect(rng).toHaveReturnedTimes(0);
  });

  // Parses via parseExpression only — falsy input and the d0 class (which
  // pre-fix showed zero-face rolls:[0]) both fail to null (#1072).
  it.each(['', '1d0'])('returns null for $formula', (formula) => {
    expect(rollExpressionMaximized(formula)).toBeNull();
  });
});

// ── display formatting (pure strings) ───────────────────────────────

describe('formatDamageFormula', () => {
  it.each([
    { formula: '1d8', rolls: [5], isCrit: false, expected: '1d8 (5)' },
    { formula: '1d8+3', rolls: [5], isCrit: false, expected: '1d8+3 (5)' },
    { formula: '1d8-2', rolls: [5], isCrit: false, expected: '1d8-2 (5)' },
    { formula: '1d8+3', rolls: [5, 6], isCrit: false, expected: '1d8+3 (5, 6)' },
    { formula: '1d8+3', rolls: [5, 6], isCrit: true, expected: '1d8*2+3 (5, 6)' },
    { formula: '1d8+3[fire]', rolls: [5], isCrit: false, expected: '1d8+3 (5)' },
    { formula: '1d8+4+2', rolls: [3], isCrit: false, expected: '1d8+6 (3)' },
    { formula: '1d8+3', rolls: null, isCrit: false, expected: '1d8+3' },
    // d0 reaches the parse-failure echo arm, never a fabricated '1d0 (...)' (#1072)
    { formula: '1d0', rolls: null, isCrit: false, expected: '1d0' },
    { formula: '[tag]', rolls: [5], isCrit: false, expected: '[tag]' },
    { formula: null, rolls: [5], isCrit: false, expected: null },
  ])('formats $formula rolls=$rolls crit=$isCrit → $expected', ({ formula, rolls, isCrit, expected }) => {
    expect(formatDamageFormula(formula, rolls, isCrit)).toBe(expected);
  });
});

// ── healing reroll of 1s (Lucky / healing reroll UI) ────────────────

describe('applyHealingRerollOnes', () => {
  it.each([
    { label: 'two of three are 1s', formula: '3d6', seq: [0.5, 0.9], rolls: [1, 4, 1], displayRolls: [4, 4, 6], originalRolls: [1, 4, 1] },
    // Reroll consumed the RNG but landed on a 1 again — honest pass-through.
    { label: 'reroll stays 1', formula: '2d6', seq: [0, 0], rolls: [1, 1], displayRolls: [1, 1], originalRolls: null },
  ])('rerolls 1s in $rolls for $formula ($label), consuming exactly $seq.length', ({ formula, seq, rolls, displayRolls, originalRolls }) => {
    const rng = pinRandom(seq);
    expect(applyHealingRerollOnes(rolls, formula)).toEqual({ displayRolls, originalRolls });
    expect(rng).toHaveReturnedTimes(seq.length);
  });

  // Pass-through cases never touch the RNG.
  it.each([
    { rolls: null, formula: '1d8+3', expected: { displayRolls: null, originalRolls: null } },
    { rolls: 'not an array', formula: '1d8+3', expected: { displayRolls: 'not an array', originalRolls: null } },
    { rolls: [3, 4, 5], formula: '3d6', expected: { displayRolls: [3, 4, 5], originalRolls: null } },
    { rolls: [1, 2, 3], formula: 'invalid', expected: { displayRolls: [1, 2, 3], originalRolls: null } },
  ])('passes through $rolls / $formula without consuming RNG', ({ rolls, formula, expected }) => {
    const rng = pinRandom([]);
    expect(applyHealingRerollOnes(rolls, formula)).toEqual(expected);
    expect(rng).toHaveReturnedTimes(0);
  });
});
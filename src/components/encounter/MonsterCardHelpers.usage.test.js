// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0049: structured `usage` objects must render human text, never
// "[object Object]" (MV-26). OWNER lane: the formatActionUsage truth table
// lives here (ma1120/ma0305/ma0857 delegate their "At Will" passthrough —
// #530). Flat strings (incl. "At Will" sentinel) verbatim; primitives
// String()-coerced; "per day" → "N/Day" with an honest `!= null` guard
// (times:0 prints "0/Day", never the error path); recharge shapes → null
// SILENTLY (RechargeNote owns the label; case-insensitive — a bare null
// would also fall out of the error path, so the no-noise leg is the pin);
// unknown shapes console.error once per call → null, never silent.
// No-target refusal: the builders' single owner is
// services/combat/noTargetRefusal.js, whose suite byte-pins the copy —
// this lane pins ONLY the re-export wiring (same function objects, never a
// drifted local copy) plus the slug-normalization branches (sole pins
// suite-wide; the owner defers them here). buildCounterspellMessage:
// "At Will" on 999-sentinels, finite limits keep "N/Day" + honest remaining
// byte (pass#336T) — sole direct-call pin of the label branch (ma0314
// delegates the "3/Day · 0 left today" byte here); the auto/check message
// mechanics are covered through the gated-reaction seam.
import { describe, it, expect, vi } from 'vitest';
import { formatActionUsage, buildNoTargetRefusalPopup, buildNoTargetRefusalLog, buildCounterspellMessage } from './MonsterCardHelpers.js';
import { buildNoTargetRefusalPopup as ownerPopup, buildNoTargetRefusalLog as ownerLog } from '../../services/combat/noTargetRefusal.js';

describe('MA-0049 formatActionUsage — owner truth table', () => {
  it.each([
    ['absent null → null', null, null],
    ['absent undefined → null (== not ===)', undefined, null],
    ['"At Will" sentinel passthrough verbatim (#530, delegated from ma1120)', 'At Will', 'At Will'],
    ['per day object → "N/Day"', { type: 'per day', times: 3 }, '3/Day'],
    ['per day times:0 → honest "0/Day" (!= null guard, not truthy)', { type: 'per day', times: 0 }, '0/Day'],
    ['primitive coerced to string, never [object Object]', 3, '3'],
  ])('%s', (_label, usage, expected) => {
    expect(formatActionUsage(usage)).toBe(expected);
  });

  it('recharge shapes → null SILENTLY, case-insensitive (RechargeNote owns the label)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(formatActionUsage({ type: 'Recharge on a 6' })).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('unformattable objects: console.error once per call, null out (never silent)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(formatActionUsage({ type: 'per encounter' })).toBeNull();
    expect(formatActionUsage({ type: 'per day' })).toBeNull(); // per day without times
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});

describe('MA-0049 no-target refusal — MonsterCardModal re-export lane', () => {
  // Copy byte pins OWNED by noTargetRefusal.test.js (single owner); the
  // unique risk here is the re-export drifting into a local copy.
  it('re-export delegates to the single owner — same function objects, no local copy', () => {
    expect(buildNoTargetRefusalPopup).toBe(ownerPopup);
    expect(buildNoTargetRefusalLog).toBe(ownerLog);
  });

  it.each([
    ['punctuation/spaces collapse, edges trimmed', 'Tail Sweep (Recharge 5-6)', 'tail_sweep_recharge_5_6_refused'],
    ['missing actionName defaults to "action"', undefined, 'action_refused'],
  ])('slug normalization (suite-wide owner): %s', (_label, actionName, expectedSlug) => {
    expect(buildNoTargetRefusalLog({ monsterName: 'Hag 1', actionName }).automationType).toBe(expectedSlug);
  });
});

describe('buildCounterspellMessage — At-Will sentinel label (#517 discharge)', () => {
  const outcome = { auto: true, spellLevel: 2, countered: true, d20: 12, mod: 5, total: 17, targetDC: 15 };
  it('999 sentinel prints "At Will", never "999/Day"; finite limit keeps N/Day byte', () => {
    const atWill = buildCounterspellMessage({ monsterName: 'Hag 1', spellName: 'Magic Missile', outcome, limit: 999, remaining: 999 });
    expect(atWill).toContain('At Will · 999 left today.');
    expect(atWill).not.toContain('999/Day');
    const finite = buildCounterspellMessage({ monsterName: 'Archmage 1', spellName: 'Magic Missile', outcome, limit: 3, remaining: 0 });
    expect(finite).toContain('3/Day · 0 left today.');
  });
});
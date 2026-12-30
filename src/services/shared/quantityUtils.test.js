// 2026-12-29 (new file, not FORCE-listed): unit pins for the shared
// isWholeQuantity util — owner-ruled tidy item 6b, a behavior-neutral
// extraction from PartyInventory.jsx's canonical copy. These pins describe the
// predicate's UNCHANGED semantics (whole ≥ 1, no decimals, no blank, Number()
// coercion); they are not new behavior.
import { describe, it, expect } from 'vitest';
import { isWholeQuantity } from './quantityUtils.js';

describe('isWholeQuantity (shared item-qty-gate predicate)', () => {
  it('accepts whole numbers ≥ 1', () => {
    expect(isWholeQuantity(1)).toBe(true);
    expect(isWholeQuantity(7)).toBe(true);
    expect(isWholeQuantity(14400)).toBe(true);
  });

  it('accepts numeric strings via Number() coercion', () => {
    expect(isWholeQuantity('1')).toBe(true);
    expect(isWholeQuantity('12')).toBe(true);
  });

  it('refuses 0 and negatives', () => {
    expect(isWholeQuantity(0)).toBe(false);
    expect(isWholeQuantity(-3)).toBe(false);
    expect(isWholeQuantity('-3')).toBe(false);
  });

  it('refuses decimals', () => {
    expect(isWholeQuantity(1.5)).toBe(false);
    expect(isWholeQuantity('1.5')).toBe(false);
  });

  it('refuses blank / non-numeric / null / undefined / non-finite (no fabricated value)', () => {
    expect(isWholeQuantity('')).toBe(false);        // Number('') === 0 → below the floor
    expect(isWholeQuantity('   ')).toBe(false);     // Number('   ') === 0 → below the floor
    expect(isWholeQuantity('abc')).toBe(false);     // NaN
    expect(isWholeQuantity(null)).toBe(false);      // Number(null) === 0 → below the floor
    expect(isWholeQuantity(undefined)).toBe(false); // NaN
    expect(isWholeQuantity(NaN)).toBe(false);
    expect(isWholeQuantity(Infinity)).toBe(false);  // not an integer
  });
});
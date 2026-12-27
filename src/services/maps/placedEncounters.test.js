// Placed-encounters pure-math lane (hex-crawl-travel-rework Phase 3, owner
// ruling R7): the radius-2 falloff (4/4, 3/4, 2/4, beyond 0), the
// highest-chance-wins overlap law, the one-shot consume vs the repeat toggle,
// and the fourths dice. No store, no timers, no React.
import { describe, it, expect } from 'vitest';
import {
  placedEncounterNumerator,
  placedEncounterChanceAt,
  placedEncountersInRadius,
  placedEncounterGuardsHex,
  placedEncounterRollFires,
  consumePlacedEncounter,
  withConsumedMarks,
} from './placedEncounters.js';

const entry = (overrides = {}) => ({
  id: 'pe-1', encounterId: 'enc-1', col: 0, row: 0, repeat: false, ...overrides,
});

describe('placedEncounters — proximity falloff (R7)', () => {
  it('the radius-2 table: exact 4/4, adjacent 3/4, two hexes 2/4, beyond 0', () => {
    expect(placedEncounterNumerator(0)).toBe(4);
    expect(placedEncounterNumerator(1)).toBe(3);
    expect(placedEncounterNumerator(2)).toBe(2);
    expect(placedEncounterNumerator(3)).toBeNull();
    expect(placedEncounterNumerator(9)).toBeNull();

    const at = entry();
    expect(placedEncounterChanceAt(at, { col: 0, row: 0 })).toBe(1);        // 4/4
    expect(placedEncounterChanceAt(at, { col: 1, row: 0 })).toBe(0.75);     // 3/4
    expect(placedEncounterChanceAt(at, { col: 2, row: 0 })).toBe(0.5);      // 2/4
    expect(placedEncounterChanceAt(at, { col: 3, row: 0 })).toBeNull();     // beyond
  });

  it('refuses malformed entries/hexes honestly (null, never a fabricated chance)', () => {
    expect(placedEncounterChanceAt(null, { col: 0, row: 0 })).toBeNull();
    expect(placedEncounterChanceAt(entry(), null)).toBeNull();
    expect(placedEncounterChanceAt({ id: 'x', col: 'a', row: 0 }, { col: 0, row: 0 })).toBeNull();
    expect(placedEncounterChanceAt(entry(), { col: 'a', row: 0 })).toBeNull();
  });
});

describe('placedEncounters — overlap + consume', () => {
  it('overlapping radii: the HIGHEST single chance wins — no stacking', () => {
    const placed = [
      entry({ id: 'a', col: 0, row: 0 }),
      entry({ id: 'b', col: 1, row: 0 }),
    ];
    const hits = placedEncountersInRadius(placed, { col: 0, row: 0 });
    expect(hits.map(h => h.entry.id)).toEqual(['a', 'b']);
    expect(hits[0].chance).toBe(1);
    expect(hits[1].chance).toBe(0.75);
    // The fire lane reads [0] — the single highest chance, never the sum.
  });

  it('a consumed one-shot no longer guards; a repeat entry never consumes', () => {
    expect(placedEncounterGuardsHex([entry({ consumed: true })], { col: 0, row: 0 })).toBe(false);
    expect(placedEncounterGuardsHex([entry({ repeat: true, consumed: true })], { col: 0, row: 0 })).toBe(true);
    expect(placedEncounterGuardsHex([], { col: 0, row: 0 })).toBe(false);
    expect(placedEncounterGuardsHex(null, { col: 0, row: 0 })).toBe(false);
  });

  it('the consume marks one-shot entries and leaves repeat/absent entries alone', () => {
    const placed = [entry({ id: 'a' }), entry({ id: 'b', repeat: true }), entry({ id: 'c' })];
    const consumed = consumePlacedEncounter(placed, 'a');
    expect(consumed[0]).toEqual({ id: 'a', encounterId: 'enc-1', col: 0, row: 0, repeat: false, consumed: true });
    expect(consumed[1]).toEqual({ id: 'b', encounterId: 'enc-1', col: 0, row: 0, repeat: true });
    expect(consumed[2]).toEqual({ id: 'c', encounterId: 'enc-1', col: 0, row: 0, repeat: false });
    // Firing twice never fabricates a second consume.
    expect(consumePlacedEncounter(placed, 'missing').map(e => e.consumed === true)).toEqual([false, false, false]);
    // Purity: the input array is untouched.
    expect(placed[0].consumed).toBeUndefined();
  });

  // R7 (Phase 3): the map document carries the GM-authored placements; the
  // one-shot consume lives in the change-data id set — withConsumedMarks
  // composes the two into the face the guards/rolls read.
  it('withConsumedMarks stamps the consumed face over the id set, purely', () => {
    const placed = [entry({ id: 'a' }), entry({ id: 'b', repeat: true })];
    const marked = withConsumedMarks(placed, ['a']);
    expect(marked[0].consumed).toBe(true);
    expect(marked[1].consumed).toBeUndefined();
    expect(placed[0].consumed).toBeUndefined(); // purity
    expect(withConsumedMarks(null, ['a'])).toEqual([]);
    expect(withConsumedMarks(placed, null)).toEqual(placed);
  });
});

describe('placedEncounters — the fourths dice', () => {
  it('a fourths chance rolls a d4 and hits on 1..numerator; 4/4 always hits', () => {
    expect(placedEncounterRollFires(1, 4)).toBe(true);
    expect(placedEncounterRollFires(1, 1)).toBe(true);
    expect(placedEncounterRollFires(0.75, 3)).toBe(true);
    expect(placedEncounterRollFires(0.75, 4)).toBe(false);
    expect(placedEncounterRollFires(0.5, 2)).toBe(true);
    expect(placedEncounterRollFires(0.5, 3)).toBe(false);
  });

  it('refuses non-finite chances/rolls (never fabricates a hit)', () => {
    expect(placedEncounterRollFires(NaN, 2)).toBe(false);
    expect(placedEncounterRollFires(0.5, NaN)).toBe(false);
    expect(placedEncounterRollFires(undefined, 2)).toBe(false);
  });
});

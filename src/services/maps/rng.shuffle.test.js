// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:10:19
import { describe, it, expect } from 'vitest';
import { mulberry32, shuffle } from './rng.js';

// LANE: SEEDED SHUFFLE PRIMITIVE (rng.js shuffle). Added for the Room-Adjacent
// irreproducibility bug (bug-adjacent-generator-random-sort-irreproducible):
// `arr.sort(() => rng() - 0.5)` let Array.prototype.sort's comparator-call
// count — an engine/JIT implementation detail — decide how many seeded draws
// each shuffle consumed, so one seed produced different maps in node vs the
// browser and even flipped mid-session. Fisher-Yates consumes exactly
// length - 1 draws in every environment. Generator-level pins live in
// adjacentDungeonGenerator.seeded-shuffle.test.js — not re-tested here.
//
// 2026-12-28 re-audit (4 its → 3 its): the byte-anchor and the
// replay/divergence tests merged into one "pure function of the seed" test —
// the anchor's fixed expected value already pinned same-seed replay, so the
// separate replay leg was redundant. The merged test keeps every detection
// surface: a formula change breaks the anchor, hidden state breaks the
// replay leg, a degenerate rng breaks the divergence leg — no weaker.

describe('rng shuffle (Fisher-Yates)', () => {
  it('consumes exactly length - 1 draws regardless of array size', () => {
    for (const length of [0, 1, 2, 3, 4, 8, 50]) {
      let draws = 0;
      const counting = () => { draws++; return 0.5; };
      shuffle(Array.from({ length }, (_, i) => i), counting);
      expect(draws).toBe(Math.max(0, length - 1));
    }
  });

  it('is an in-place permutation: same array identity, same multiset', () => {
    const src = ['n', 's', 'w', 'e', 'u'];
    const out = shuffle(src, mulberry32(7));
    expect(out).toBe(src);
    expect([...out].sort()).toEqual([...src].sort());
  });

  it('is a pure function of the seed: anchored bytes, same-seed replay, seed divergence', () => {
    // The exact call the Room-Adjacent placeRooms loop makes per attempt.
    // Order is a pure function of the seeded stream, so node, Chromium and
    // any future engine must all read back these bytes — and a map saved
    // under a seed keeps regenerating identically forever.
    const anchored = shuffle(['n', 's', 'w', 'e'], mulberry32(42));
    expect(anchored).toEqual(['n', 'e', 's', 'w']);
    // Same seed through a fresh stream replays identically (no hidden state)...
    expect(shuffle(['n', 's', 'w', 'e'], mulberry32(42))).toEqual(anchored);
    // ...and a different seed diverges (the stream is not degenerate).
    expect(shuffle(['n', 's', 'w', 'e'], mulberry32(1337))).not.toEqual(anchored);
  });
});

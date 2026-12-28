// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:12:22
import { describe, it, expect, afterEach, vi } from 'vitest';
import { generateAdjacentDungeon } from './adjacentDungeonGenerator.js';

// LANE: SEED REPRODUCIBILITY OF THE ROOM-ADJACENT GENERATOR
// (bug-adjacent-generator-random-sort-irreproducible). The side/secret-door/
// trap shuffles used `sort(() => rng() - 0.5)`: a non-constant comparator made
// the number of rng draws per placement attempt depend on Array.prototype.sort
// internals, so the SAME seed + options produced different maps in node (233
// walls) vs Chromium-cold (237) vs Chromium-warm (213), and one long-lived
// page flipped mid-session. The fix shuffles via the seeded Fisher-Yates in
// rng.js — exactly length - 1 draws, engine-independent. Byte fixtures for the
// streams live in adjacentDungeonGenerator.test.js; the shuffle primitive is
// pinned in rng.shuffle.test.js — this file owns the "no random comparators
// remain + stable across repeats/fresh module instances" law.
//
// 2026-12-28 re-audit (4 its → 3 its, sibling idiom — the BSP seeded-shuffle
// file merged the same way): the repeat-stability and fresh-module legs merged
// into one determinism test — the loop catches per-call instability (the
// mid-session flip repro), the fresh import catches import-boundary state; the
// union of both former detection surfaces, no weaker. The census pin stays
// HERE (unlike the BSP sibling, whose census was a strict subset of its
// flagship pin): BUG_OPTS carries roomCount 8 vs the flagship's default 4 — a
// different map (199 walls/42 items vs 270/25) — and the modal-constructible
// sweep in adjacentDungeonGenerator.test.js generates this exact options
// tuple but pins only bounds + self-replay, so the census is the sole absolute
// anchor for the bug-report options.

// Exact options the bug report fed through the Generate Dungeon modal
// (Room Adjacent, Grid 20, Seed 42, Room Count 8, Room Size Standard,
// Corridor Compact, Layout Balanced).
const BUG_OPTS = {
  gridSize: 20,
  density: 0.5,
  seed: 42,
  roomCount: 8,
  corridorLength: 'compact',
  layoutStyle: 'balanced',
  minRoom: 4,
  maxRoom: 8,
};

const mapBytes = (map) =>
  JSON.stringify({
    name: map.name,
    description: map.description,
    walls: map.walls,
    items: map.placedItems.map(
      (i) => `${i.id}:${i.type}@${i.gridX},${i.gridY}:${i.rotation ?? ''}${i.name ?? ''}:${i.visible}`,
    ),
  });

describe('generateAdjacentDungeon seeded-shuffle reproducibility', () => {
  const originalSort = Array.prototype.sort;
  afterEach(() => {
    Array.prototype.sort = originalSort;
  });

  it('never shuffles through a non-constant (rng-driven) sort comparator', () => {
    // Structural lock on the reported anti-pattern: any comparator the
    // generator hands to Array.prototype.sort must answer the same question
    // twice the same way. `() => rng() - 0.5` fails on the first pair (a
    // seeded stream never repeats within one generation). Deterministic
    // comparators (assignRoomTypes' connection-count sort) pass untouched.
    // All four layout styles drive the three shuffle sites (placeRooms
    // sides, secret-door candidates, trap candidates) through every
    // source-pick branch of the seeded stream.
    const seen = [];
    Array.prototype.sort = function (comparator) {
      if (typeof comparator === 'function' && this.length >= 2) {
        const first = comparator(this[0], this[1]);
        const second = comparator(this[0], this[1]);
        if (!Object.is(first, second)) {
          seen.push(this.map(String).join(','));
        }
      }
      return originalSort.call(this, comparator);
    };
    for (const layoutStyle of ['balanced', 'linear', 'forking', 'winding']) {
      generateAdjacentDungeon({ ...BUG_OPTS, layoutStyle });
    }
    expect(seen).toEqual([]);
  });

  it('replays byte-identical across repeated calls and a fresh module instance', async () => {
    // A random comparator lets V8's sort internals (and even JIT tier) move
    // the output mid-session, and module-level state would move it across
    // imports; a pure seeded Fisher-Yates stream cannot budge a byte. 20
    // back-to-back calls reproduce the browser's mid-session flip (the repro
    // flipped on the 5th of five identical inputs); the fresh module instance
    // is the cross-environment anchor (node vs Chromium).
    const bytes = mapBytes(generateAdjacentDungeon(BUG_OPTS));
    for (let i = 0; i < 20; i++) {
      expect(mapBytes(generateAdjacentDungeon(BUG_OPTS))).toBe(bytes);
    }
    vi.resetModules();
    const freshModule = await import('./adjacentDungeonGenerator.js');
    expect(mapBytes(freshModule.generateAdjacentDungeon(BUG_OPTS))).toBe(bytes);
  });

  it('pins the post-fix engine-independent census for the bug-report options', () => {
    // node and Chromium previously answered 233/237/213 walls for these
    // options; Fisher-Yates collapses every environment onto these bytes
    // (browser re-verification must read the same values back).
    const map = generateAdjacentDungeon(BUG_OPTS);
    expect(map.walls.length).toBe(199);
    expect(map.placedItems.length).toBe(42);
    expect(map.name).toBe('The Haunted Tower of the Ancients');
    expect(map.seed).toBe(42);
  });
});
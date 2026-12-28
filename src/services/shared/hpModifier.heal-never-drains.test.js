// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:43:57
//
// ── heal-never-drains floor (bug-hoh-negative-heal-stale-snapshot-clamp) ──
// modifyHitPoints' shared clampHpLadder floor: a POSITIVE delta (heal intent)
// must never write a LOWER HP. When the resolved max sits BELOW the current
// value (a stale 1/1 Initiative fan-out placeholder row under a healed-up
// bucket, or a GM maxHp edit landing below current), the plain upper clamp
// min(maxHp, oldHp + heal) resolves below oldHp and the "heal" drains the
// target — live-proved 2026-11-14: a HoH commit whose dispatch-snapshot max
// was 1 vs bucket current 60 wrote 60→1, hp_change delta:-59 stamped
// isHealing:true.
//
// This file pins ONLY the floor's firing branch, both lanes (the fix#352(a)
// twin-byte law — the player runtime leg and the monster summary leg share one
// ladder). Every negative boundary is pinned in the sibling hpModifier.test.js
// and is NOT duplicated here: a normal heal still clamps UP to the max
// ('heal clamps to hitPoints' + the conflicting-snapshot runtime-outranks
// pin), the floor never misfires on damage ('damage unclamped'), and the
// maxHp-0 STRUCT exemption — the floor's `maxHp > 0` gate — keeps its
// impossible-RAW bytes ('hitPoints 0 survives ??' pin, which fails if the
// gate were dropped, since the heal would then be rescued up to oldHp).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Store-boundary mock, mock-faithful REAL-null (useRuntimeState.js:74).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { modifyHitPoints } from './hpModifier.js';

const CAMPAIGN = 'test-campaign';

function makePlayer(overrides = {}) {
  return { name: 'Thorin', type: 'player', maxHp: 10, ...overrides };
}
function makeNpc(overrides = {}) {
  return { name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 15, ...overrides };
}
const summary = (...creatures) => ({ creatures });

function seedRuntime({ hitPoints = null, currentHitPoints = null } = {}) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'hitPoints') return hitPoints;
    if (key === 'currentHitPoints') return currentHitPoints;
    return null;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  getRuntimeValue.mockImplementation(() => null);
  vi.spyOn(window, 'dispatchEvent');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('modifyHitPoints — heal-never-drains floor', () => {
  it('player lane: stale row max BELOW the bucket current — the heal never drains (bucket re-written at 60, delta 0, no event)', () => {
    // The filed face: bucket current 60 with NO bucket max (the full-store POST
    // replaced the whole bucket), dispatch-snapshot row a 1/1 fan-out
    // placeholder. Pre-fix: min(1, 60+16) = 1 → delta −59 into the bucket.
    seedRuntime({ hitPoints: null, currentHitPoints: 60 });
    const target = makePlayer({ maxHp: 1 }); // stale snapshot row

    const result = modifyHitPoints(summary(target), 'Thorin', 16, CAMPAIGN);

    expect(result).toStrictEqual({
      oldHp: 60, newHp: 60, delta: 0, isPlayer: true, creature: target, maxHp: 1,
    });
    expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 60, CAMPAIGN);
    expect(window.dispatchEvent).not.toHaveBeenCalled(); // zero actualDelta → event gate shut
  });

  it('monster lane twin: heal on a row whose currentHp rides above its maxHp writes no drain (entry never lowered, no event)', () => {
    // Mirror of the player-leg guard idiom (fix#352(a) twin-byte law): the
    // monster leg routes through the SAME ladder, so its firing branch gets
    // its own pin — the sibling file's monster heal row never exercises it.
    const target = makeNpc({ currentHp: 60, maxHp: 1 });

    const result = modifyHitPoints(summary(target), 'Goblin', 16, CAMPAIGN);

    expect(result).toStrictEqual({
      oldHp: 60, newHp: 60, delta: 0, isPlayer: false, creature: target, maxHp: 1,
    });
    expect(target.currentHp).toBe(60); // in-place entry never lowered
    expect(setRuntimeValue).not.toHaveBeenCalled(); // monsters never write the runtime store
    expect(window.dispatchEvent).not.toHaveBeenCalled();
  });
});
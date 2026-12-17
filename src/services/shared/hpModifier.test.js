// @maintained-by-ai 2026-12-12
//
// Unit pins for src/services/shared/hpModifier.js — the canonical dead-detection
// and HP-adjustment chokepoint. Both exports are LIVE (dead-export hunt, none dead):
//   isCreatureDead   <- spellGates.js:6 (SP-100 gate), revivifyService.js:6
//   modifyHitPoints  <- applyHealing.js:4 (MA-0367 heal chokepoint)
//   healTargetIsDead / playerHealIsDead <- applyHealing.js heal seam
//   (bug-heal-lanes-revive-dead-creatures; the wiring is pinned in
//   applyHealing.dead.test.js, the VERDICT lives here — that file mocks this module)
//
// HP-key alias map pinned here (conflation family #1435-48 / #1481 / #1484):
//   runtime store, PC-canonical:   hitPoints = max, currentHitPoints = current, isDead = latch
//   combatSummary entry, monster-canonical: maxHp, currentHp
//   Players' summary entries are 1/1 placeholders (pitfall 37) — player truth MUST come
//   from runtime, never from the summary snapshot (snapshot-trap tests below).
//
// No hit-dice derivation in this file: maxHp arrives pre-combined from callers and is
// never re-derived from classes.json rows here (boundary-cite: die formulas live upstream
// in the class/level lanes). CON mod is likewise never recomputed — canonical
// floor((score-10)/2) derivation is not re-rolled in this span (#1506 boundary-cite).
// The heal-never-drains floor (bug-hoh-negative-heal-stale-snapshot-clamp) is pinned
// in hpModifier.heal-never-drains.test.js — not duplicated here.
// NO-CLOCK: pure state read/write/derive only — no Date.now, no timers (no-timers law).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Store-boundary mock, mock-faithful REAL-null: the real getRuntimeValue returns
// null (NOT undefined) for missing keys (useRuntimeState.js:74).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { modifyHitPoints, isCreatureDead, healTargetIsDead, playerHealIsDead } from './hpModifier.js';

const CAMPAIGN = 'test-campaign';

// Fresh fixtures per test (mutation law: the NPC lane mutates its summary entry in
// place, so objects must never be shared across tests — purity/shared-reference law).
function makePlayer(overrides = {}) {
  // Players carry NO currentHp on the summary — runtime is canonical (pitfall 37).
  return { name: 'Thorin', type: 'player', maxHp: 10, ...overrides };
}
function makeNpc(overrides = {}) {
  return { name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 15, ...overrides };
}
const summary = (...creatures) => ({ creatures });

// Runtime seed mirroring REAL store shapes: unrequested keys answer null.
function seedRuntime({ hitPoints = null, currentHitPoints = null, isDead = null } = {}) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'hitPoints') return hitPoints;
    if (key === 'currentHitPoints') return currentHitPoints;
    if (key === 'isDead') return isDead;
    return null;
  });
}

beforeEach(() => {
  vi.clearAllMocks(); // call records only; implementation re-seeded per test
  getRuntimeValue.mockImplementation(() => null); // REAL-null default (NPC lane never reads)
  vi.spyOn(window, 'dispatchEvent');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('modifyHitPoints — early returns (pure null, zero side effects)', () => {
  // One row per structural branch: falsy summary (!combatSummary), missing creatures
  // key (!combatSummary.creatures), find-miss. (undefined mirrors null through the
  // same falsy check; an empty roster mirrors the find-miss — no extra rows.)
  it.each([
    { desc: 'combatSummary null', s: null, target: 'Goblin' },
    { desc: 'creatures key absent', s: {}, target: 'Goblin' },
    { desc: 'target not on the roster', s: summary(makeNpc({ currentHp: 7 })), target: 'Dragon' },
  ])('$desc returns null without touching the runtime store', ({ s, target }) => {
    expect(modifyHitPoints(s, target, 5, CAMPAIGN)).toBeNull();
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(window.dispatchEvent).not.toHaveBeenCalled();
  });
});

describe('modifyHitPoints — monster lane (combatSummary currentHp canonical)', () => {
  // Ladder arithmetic pin (disk-formula form): newHp = min(maxHp, max(0, oldHp + delta)).
  // Full-set toStrictEqual + result.creature identity + in-place mutation + event law,
  // all asserted per row (heal: delta negative; damage: delta positive).
  it.each([
    { desc: 'damage unclamped', currentHp: 7, maxHp: 15, delta: -4, oldHp: 7, newHp: 3, actual: -4, events: 1 },
    { desc: 'damage clamps to 0', currentHp: 3, maxHp: 15, delta: -7, oldHp: 3, newHp: 0, actual: -3, events: 1 },
    { desc: 'heal clamps to maxHp', currentHp: 7, maxHp: 15, delta: 20, oldHp: 7, newHp: 15, actual: 8, events: 1 },
    // The event gate reads ACTUAL delta, not requested delta: a non-zero damage
    // that floors to zero writes in place but stays silent (a `delta !== 0` gate
    // would fail this row; an explicit zero-delta row could not tell them apart).
    { desc: 'damage onto a 0-HP monster stays dead, no event', currentHp: 0, maxHp: 15, delta: -3, oldHp: 0, newHp: 0, actual: 0, events: 0 },
  ])('$desc', ({ currentHp, maxHp, delta, oldHp, newHp, actual, events }) => {
    const target = makeNpc({ currentHp, maxHp });
    const result = modifyHitPoints(summary(target), 'Goblin', delta, CAMPAIGN);

    expect(result).toStrictEqual({
      oldHp, newHp, delta: actual, isPlayer: false, creature: target, maxHp,
    });
    expect(result.creature).toBe(target);
    expect(target.currentHp).toBe(newHp); // mutation law: summary entry written in place (CLA-208)
    expect(window.dispatchEvent).toHaveBeenCalledTimes(events);
    if (events) {
      expect(window.dispatchEvent.mock.calls[0][0]).toBeInstanceOf(CustomEvent);
      expect(window.dispatchEvent.mock.calls[0][0].type).toBe('combat-summary-updated');
    }
    expect(setRuntimeValue).not.toHaveBeenCalled(); // monsters never write the runtime store
  });

  it('quirk pin FLIPPED (fix#352(a)): maxHp missing clamps nothing — finite HP, honest event (player-leg parity)', () => {
    // Pre-fix quirk flipped (#1348): the NPC branch read Math.min(undefined, n)
    // -> NaN onto the summary AND dispatched. Now the branch mirrors the player
    // leg's guards: no known max means NO upper clamp, never a NaN poison.
    const target = { name: 'Rug', type: 'npc', currentHp: 7 }; // maxHp absent
    const result = modifyHitPoints(summary(target), 'Rug', -2, CAMPAIGN);

    expect(result.maxHp).toBeUndefined();
    expect(result.newHp).toBe(5); // no upper clamp, finite
    expect(result.delta).toBe(-2);
    expect(target.currentHp).toBe(5);
    expect(window.dispatchEvent).toHaveBeenCalledTimes(1); // honest finite dispatch
  });

  it('NPC absent currentHp coalesces to 0 like the player twin — damage pins it silent, heal rises finite', () => {
    // fix#352(a) '?? 0' arm, both directions from the coalesced zero
    // (zero-is-data): absent HP is a zero, so NaN never lands on the entry.
    const damaged = { name: 'Wisp', type: 'npc', maxHp: 15 }; // currentHp absent
    const damageResult = modifyHitPoints(summary(damaged), 'Wisp', -4, CAMPAIGN);

    expect(damageResult).toStrictEqual({
      oldHp: 0, newHp: 0, delta: 0, isPlayer: false, creature: damaged, maxHp: 15,
    });
    expect(damaged.currentHp).toBe(0);
    expect(window.dispatchEvent).not.toHaveBeenCalled(); // zero actualDelta — event gate shut

    const healed = { name: 'Wisp', type: 'npc', maxHp: 15 };
    const healResult = modifyHitPoints(summary(healed), 'Wisp', 5, CAMPAIGN);

    expect(healResult.oldHp).toBe(0);
    expect(healResult.newHp).toBe(5); // rises from the coalesced zero, finite
    expect(healed.currentHp).toBe(5);
    expect(window.dispatchEvent).toHaveBeenCalledTimes(1);
  });

  it('non-finite delta is LOUD-refused: no NaN on the summary, no write, no dispatch, null result', () => {
    // fix#352(a) refuse-leg: ?? catches null/undefined only; a NaN delta (or
    // non-numeric currentHp) is caught by the Number.isFinite gate BEFORE the
    // in-place write, so combatSummary can never carry NaN.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const target = { name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 15 };
      expect(modifyHitPoints(summary(target), 'Goblin', NaN, CAMPAIGN)).toBeNull();
      expect(target.currentHp).toBe(7); // entry untouched — write refused upstream of the assignment
      expect(window.dispatchEvent).not.toHaveBeenCalled();
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toContain('non-finite HP for Goblin');
      expect(spy.mock.calls[0][0]).toContain('no write, no dispatch');

      const strTarget = { name: 'Rug', type: 'npc', currentHp: '7', maxHp: 15 }; // string HP never worked ('7'+-2 -> NaN pre-fix); now refused loudly
      expect(modifyHitPoints(summary(strTarget), 'Rug', -2, CAMPAIGN)).toBeNull();
      expect(strTarget.currentHp).toBe('7');
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('modifyHitPoints — player lane (runtime canonical)', () => {
  // newHp = min(hitPoints ?? maxHp, max(0, currentHitPoints ?? 0 + delta)), written back
  // to the runtime store under the EXACT key 'currentHitPoints'.
  it.each([
    { desc: 'damage clamps to 0', currentHitPoints: 3, delta: -20, newHp: 0, actual: -3, events: 1 },
    { desc: 'heal clamps to hitPoints', currentHitPoints: 8, delta: 10, newHp: 10, actual: 2, events: 1 },
    { desc: 'zero delta: store write still happens, event suppressed (write-vs-event divergence pin)', currentHitPoints: 5, delta: 0, newHp: 5, actual: 0, events: 0 },
  ])('$desc', ({ currentHitPoints, delta, newHp, actual, events }) => {
    seedRuntime({ hitPoints: 10, currentHitPoints });
    const target = makePlayer();

    const result = modifyHitPoints(summary(target), 'Thorin', delta, CAMPAIGN);

    expect(result).toStrictEqual({
      oldHp: currentHitPoints, newHp, delta: actual, isPlayer: true, creature: target, maxHp: 10,
    });
    expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', newHp, CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(window.dispatchEvent).toHaveBeenCalledTimes(events);
    expect(target.currentHp).toBeUndefined(); // placeholder purity: player lane writes runtime ONLY
  });

  it('runtime outranks a CONFLICTING summary snapshot for both max and current (pitfall 37)', () => {
    // Outcome proof replaces a call-order census: every resolved number must come
    // from the store. Snapshot says current 0 / max 10; store says current 4 / max 12.
    seedRuntime({ hitPoints: 12, currentHitPoints: 4 });
    const target = makePlayer({ maxHp: 10, currentHp: 0 });

    const result = modifyHitPoints(summary(target), 'Thorin', 20, CAMPAIGN);

    expect(result.oldHp).toBe(4); // not the snapshot 0 — runtime currentHitPoints decided
    expect(result.maxHp).toBe(12); // not the summary 10 — runtime hitPoints decided
    expect(result.newHp).toBe(12); // min(12, 4+20): a snapshot-max read would clamp to 10
    expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 12, CAMPAIGN);
    expect(target.currentHp).toBe(0); // snapshot untouched — placeholder never written
  });

  // Fallback + falsy-zero arms of the ?? chain. HP-0 IS a load-bearing
  // death state: '??' MUST keep 0 distinct from null/absent (#1482 :296 ||-swallow precedent).
  it.each([
    {
      desc: 'hitPoints null falls back to summary maxHp',
      runtime: { hitPoints: null, currentHitPoints: 8 },
      player: { maxHp: 12 }, delta: 5,
      shape: { oldHp: 8, newHp: 12, delta: 4, isPlayer: true, maxHp: 12 },
    },
    {
      desc: 'hitPoints 0 survives ?? (a || would silently swap in the summary maxHp)',
      runtime: { hitPoints: 0, currentHitPoints: 8 },
      player: {}, delta: 5,
      shape: { oldHp: 8, newHp: 0, delta: -8, isPlayer: true, maxHp: 0 }, // STRUCT probe: 0-max is impossible RAW; pins ?? vs || byte-difference
    },
    {
      desc: 'maxHp absent everywhere: no upper clamp — heal passes through uncapped',
      runtime: { hitPoints: null, currentHitPoints: 8 },
      player: { maxHp: undefined }, delta: 500,
      shape: { oldHp: 8, newHp: 508, delta: 500, isPlayer: true, maxHp: undefined },
    },
    {
      desc: 'currentHitPoints null defaults oldHp to 0',
      runtime: { hitPoints: 10, currentHitPoints: null },
      player: {}, delta: 5,
      shape: { oldHp: 0, newHp: 5, delta: 5, isPlayer: true, maxHp: 10 },
    },
    {
      desc: 'currentHitPoints 0 (death state) survives ?? — oldHp 0, re-writes 0, no event',
      runtime: { hitPoints: 10, currentHitPoints: 0 },
      player: {}, delta: -3,
      shape: { oldHp: 0, newHp: 0, delta: 0, isPlayer: true, maxHp: 10 },
    },
  ])('$desc', ({ runtime, player, delta, shape }) => {
    seedRuntime(runtime);
    const target = makePlayer(player);

    const result = modifyHitPoints(summary(target), 'Thorin', delta, CAMPAIGN);

    expect(result).toStrictEqual({ ...shape, creature: target });
    expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', shape.newHp, CAMPAIGN);
    expect(window.dispatchEvent).toHaveBeenCalledTimes(shape.delta === 0 ? 0 : 1);
  });
});

// NaN-GATE family #377 (fixpass census): the player leg read its bucket RAW
// (`?? 0` only catches null/undefined) with NO finiteness guard, so a corrupt
// currentHitPoints bucket flowed into clampHpLadder and re-stamped NaN on the
// SAME bucket ('abc' + delta is NaN; bounded — no cross-bucket amplification).
// The MONSTER leg has carried the fix#337S refusal since #337 (pinned above);
// these rows pin the player twin. Guard = the landed #371 family idiom:
// Number()-coerce then validate, so finite faces — numeric strings included —
// ride untouched; only non-finite faces refuse (loud console.error, null to the
// caller, ZERO writes, zero dispatch, no log row).
describe('modifyHitPoints — player lane non-finite refusal (NaN-GATE #377, fix#337S twin-leg parity)', () => {
  it.each([
    { desc: "string 'abc' bucket", currentHitPoints: 'abc' },
    { desc: 'NaN bucket', currentHitPoints: NaN },
    { desc: 'Infinity bucket', currentHitPoints: Infinity },
  ])('corrupt $desc → null result, zero writes, zero dispatch, loud refusal (no NaN re-stamp)', ({ currentHitPoints }) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      seedRuntime({ hitPoints: 10, currentHitPoints });
      const target = makePlayer();

      expect(modifyHitPoints(summary(target), 'Thorin', -4, CAMPAIGN)).toBeNull();
      expect(setRuntimeValue).not.toHaveBeenCalled(); // zero-write census: the corrupt bucket is never rewritten
      expect(window.dispatchEvent).not.toHaveBeenCalled();
      expect(target.currentHp).toBeUndefined(); // placeholder purity: the summary entry is never touched
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toContain('non-finite HP for Thorin');
      expect(spy.mock.calls[0][0]).toContain('no write, no dispatch');
    } finally {
      spy.mockRestore();
    }
  });

  it('corrupt delta on a finite bucket refuses too (two-operand guard — monster-leg NaN-delta parity)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      seedRuntime({ hitPoints: 10, currentHitPoints: 7 });

      expect(modifyHitPoints(summary(makePlayer()), 'Thorin', NaN, CAMPAIGN)).toBeNull();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(window.dispatchEvent).not.toHaveBeenCalled();
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toContain('non-finite HP for Thorin');
    } finally {
      spy.mockRestore();
    }
  });

  it('defer lane (the production applyHealing shape) refuses before the seam: null to the commit owner, zero writes, zero dispatch', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      seedRuntime({ hitPoints: 10, currentHitPoints: 'abc' });

      expect(modifyHitPoints(summary(makePlayer()), 'Thorin', 5, CAMPAIGN, { deferPlayerHpWrite: true })).toBeNull();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(window.dispatchEvent).not.toHaveBeenCalled();
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("untouched numeric-string face: '7' coerces and rides the ladder (the guard checks finiteness, not typeof)", () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      seedRuntime({ hitPoints: 10, currentHitPoints: '7' });
      const target = makePlayer();

      const result = modifyHitPoints(summary(target), 'Thorin', -2, CAMPAIGN);

      expect(result).toStrictEqual({ oldHp: 7, newHp: 5, delta: -2, isPlayer: true, creature: target, maxHp: 10 });
      expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 5, CAMPAIGN);
      expect(window.dispatchEvent).toHaveBeenCalledTimes(1);
      expect(spy).not.toHaveBeenCalled(); // the guard never fired on a finite face
    } finally {
      spy.mockRestore();
    }
  });
});

describe('modifyHitPoints — opt-in deferPlayerHpWrite seam (CLA-092 revive fold)', () => {
  it('player leg: zero runtime writes, zero dispatch; result carries deferredHpWrite (applyHealing owns the commit)', () => {
    seedRuntime({ hitPoints: 10, currentHitPoints: 0 });
    const target = makePlayer();

    const result = modifyHitPoints(summary(target), 'Thorin', 5, CAMPAIGN, { deferPlayerHpWrite: true });

    expect(result).toStrictEqual({
      oldHp: 0, newHp: 5, delta: 5, isPlayer: true, creature: target, maxHp: 10, deferredHpWrite: 5,
    });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // write-before-event law: the commit owner dispatches AFTER writing, so
    // listeners never read a stale currentHitPoints.
    expect(window.dispatchEvent).not.toHaveBeenCalled();
    expect(target.currentHp).toBeUndefined(); // placeholder purity preserved on the defer leg too
  });

  it('deferred newHp 0 is still carried (0 is data — the caller\'s != null commit gate must fire)', () => {
    seedRuntime({ hitPoints: 10, currentHitPoints: 0 });

    const result = modifyHitPoints(summary(makePlayer()), 'Thorin', -3, CAMPAIGN, { deferPlayerHpWrite: true });

    expect(result.deferredHpWrite).toBe(0); // a truthy gate would DROP the 0 and break the commit
    expect(result.delta).toBe(0);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(window.dispatchEvent).not.toHaveBeenCalled();
  });

  it('monster leg ignores the option entirely: in-place mutation + dispatch, no deferredHpWrite key', () => {
    const target = makeNpc({ currentHp: 7, maxHp: 15 });

    const result = modifyHitPoints(summary(target), 'Goblin', -4, CAMPAIGN, { deferPlayerHpWrite: true });

    expect(result).toStrictEqual({
      oldHp: 7, newHp: 3, delta: -4, isPlayer: false, creature: target, maxHp: 15,
    });
    expect(target.currentHp).toBe(3);
    expect(window.dispatchEvent).toHaveBeenCalledTimes(1);
  });
});

describe('isCreatureDead — canonical truth table', () => {
  it.each([
    // monster arm: reads ONLY the summary entry's currentHp — no store read.
    { desc: 'monster at 0 HP is dead', type: 'npc', currentHp: 0, expectDead: true },
    { desc: 'monster HP key absent is alive (guard != null, no HP-0 default)', type: 'npc', currentHp: undefined, expectDead: false },
    { desc: 'monster at 5 HP is alive', type: 'npc', currentHp: 5, expectDead: false },
    // player arm: reads ONLY the runtime store — HP-consistent corpse:
    // bucket currentHitPoints DECIDES (dead only at <= 0); the isDead latch only
    // corroborates when no HP key exists (bug-revivify-stale-isdead-negative-heal
    // inverted the old `isDead OR HP<=0` into a negative-heal drain).
    { desc: 'player with stale isDead latch but 7 HP is ALIVE (HP is canonical — no negative-heal corpse)', type: 'player', isDead: 1, runtimeHp: 7, expectDead: false },
    { desc: 'player with isDead latch and no HP key is dead (flag corroborates absent HP)', type: 'player', isDead: 1, runtimeHp: null, expectDead: true },
    { desc: 'player at runtime 0 HP is dead even with latch false (falsy-zero survives ?? vs ||)', type: 'player', isDead: 0, runtimeHp: 0, expectDead: true },
    { desc: 'player with both HP and latch null is alive (no data, no death)', type: 'player', isDead: 0, runtimeHp: null, expectDead: false },
  ])('$desc', ({ type, currentHp, isDead, runtimeHp, expectDead }) => {
    const entry = type === 'npc'
      ? makeNpc({ currentHp })
      : makePlayer(); // player placeholder carries no currentHp — runtime is canonical
    seedRuntime({ isDead, currentHitPoints: runtimeHp });

    expect(isCreatureDead(summary(entry), entry.name)).toBe(expectDead);
    if (type === 'npc') {
      expect(getRuntimeValue).not.toHaveBeenCalled(); // monster arm reads summary only
    }
  });

  it('absent creature (no summary / no creatures / name not on roster) reports alive without dereferencing the store', () => {
    // All miss shapes funnel through the same optional-chain -> !creature path.
    expect(isCreatureDead(undefined, 'Goblin')).toBe(false);
    expect(isCreatureDead(summary(makeNpc({ currentHp: 0 })), 'Dragon')).toBe(false);
    expect(getRuntimeValue).not.toHaveBeenCalled();
  });

  it('snapshot trap: a stale summary currentHp 0 never decides PC death — runtime is canonical', () => {
    // #1481 runtime-vs-snapshot pair: if the snapshot decided, this row would
    // read dead. The alive outcome alone proves the store was consulted.
    seedRuntime({ isDead: 0, currentHitPoints: 5 });
    const stale = makePlayer({ currentHp: 0 });

    expect(isCreatureDead(summary(stale), 'Thorin')).toBe(false);
  });
});

describe('healTargetIsDead / playerHealIsDead — heal-seam verdict (bug-heal-lanes-revive-dead-creatures)', () => {
  // The healing cut of the dead model: ordinary heals refuse the DEAD but a
  // dying/stable 0-HP PC (no terminal isDead latch) stays HEALABLE (any HP
  // regained wakes them); monsters are dead at 0 HP (canonical model — defeat
  // is terminal). Revive lanes bypass the SEAM gate via { reviveAuthorized },
  // pinned in applyHealing.dead.test.js — never by loosening this verdict.

  it('monster row at 0 HP (or below) is dead-to-healing; positive HP is not', () => {
    expect(healTargetIsDead(summary(makeNpc({ currentHp: 0 })), 'Goblin', CAMPAIGN)).toBe(true);
    expect(healTargetIsDead(summary(makeNpc({ currentHp: -3 })), 'Goblin', CAMPAIGN)).toBe(true);
    expect(healTargetIsDead(summary(makeNpc({ currentHp: 1 })), 'Goblin', CAMPAIGN)).toBe(false);
  });

  it('monster row with an ABSENT currentHp key stays healable (isCreatureDead parity, no HP-0 default)', () => {
    const row = { name: 'Goblin', type: 'npc', maxHp: 15 };
    expect(healTargetIsDead(summary(row), 'Goblin', CAMPAIGN)).toBe(false);
  });

  it('dying 0-HP PC without the isDead latch is NOT dead-to-healing (heal wakes them)', () => {
    seedRuntime({ isDead: null, currentHitPoints: 0 });
    expect(healTargetIsDead(summary(makePlayer()), 'Thorin', CAMPAIGN)).toBe(false);
  });

  it('isDead-latched PC at 0 HP is dead-to-healing; campaign name is forwarded on both keyed reads', () => {
    seedRuntime({ isDead: 1, currentHitPoints: 0 });
    expect(healTargetIsDead(summary(makePlayer()), 'Thorin', CAMPAIGN)).toBe(true);
    expect(playerHealIsDead('Thorin', CAMPAIGN)).toBe(true);
    expect(getRuntimeValue.mock.calls[0]).toEqual(['Thorin', 'isDead', CAMPAIGN]);
    expect(getRuntimeValue.mock.calls[1]).toEqual(['Thorin', 'currentHitPoints', CAMPAIGN]);
  });

  it('HP-consistent belt: a stale isDead latch never outvotes a positive bucket (no heal refuses a living ally)', () => {
    // Also the only outcome proof that playerHealIsDead actually READS the
    // currentHitPoints bucket: with no read, the latch alone would say dead.
    seedRuntime({ isDead: 1, currentHitPoints: 5 });
    expect(playerHealIsDead('Thorin', CAMPAIGN)).toBe(false);
    expect(healTargetIsDead(summary(makePlayer()), 'Thorin', CAMPAIGN)).toBe(false);
  });

  it('absent row or absent summary reports alive without dereferencing the store', () => {
    expect(healTargetIsDead(undefined, 'Goblin', CAMPAIGN)).toBe(false);
    expect(healTargetIsDead(summary(makeNpc({ currentHp: 0 })), 'Dragon', CAMPAIGN)).toBe(false);
    expect(getRuntimeValue).not.toHaveBeenCalled();
  });
});
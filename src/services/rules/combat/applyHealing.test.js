// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Behavioral pins for the applyHealingToTarget chokepoint — the wiring AFTER
// modifyHitPoints resolves: CLA-092 deferred-commit batching (a player revive
// folds HP + death-state reset into ONE setRuntimeBatch), the single-write
// control face, combat-summary-updated ordering, combatSummary persistence
// (NPC non-zero deltas only), Infernal Wound closure, and the death→life
// `unconscious` strip folded into the one write (never a second victim echo).
// Mocked boundaries are pinned in their own files: dead-target gate +
// reviveAuthorized in applyHealing.dead.test.js, the no_healing block in
// healingBlock.test.js, stripUnconsciousOnRevive's verdict table in
// reviveTargetHp.test.js, modifyHitPoints itself in hpModifier.test.js, and
// the Infernal Wound service behavior in infernalWoundService.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../shared/hpModifier.js', () => ({
  modifyHitPoints: vi.fn(),
  // Dead-to-healing verdicts consumed by the healingBlock dead gate — these
  // pins stay alive-target in this file; the refusal lane itself is pinned in
  // applyHealing.dead.test.js, the verdict logic in hpModifier.test.js.
  healTargetIsDead: vi.fn(() => false),
  playerHealIsDead: vi.fn(() => false),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  // Default null keeps the MA-0016 no_healing block lane open in these tests
  // (covered in healingBlock.test.js) and presents an absent condition bucket
  // to the REAL stripUnconsciousOnRevive; the strip tests stub per-test.
  getRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../ui/storage.js', () => ({ default: { set: vi.fn() } }));

// Chokepoint seam under test is the WIRING here (MA-0367); the service's
// own behavior lives in infernalWoundService.test.js.
vi.mock('../features/infernalWoundService.js', () => ({
  removeInfernalWoundOnHeal: vi.fn(() => Promise.resolve(false)),
}));

import { applyHealingToTarget } from './applyHealing.js';
import { modifyHitPoints } from '../../shared/hpModifier.js';
import { setRuntimeValue, setRuntimeBatch, getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import storage from '../../ui/storage.js';
import { removeInfernalWoundOnHeal } from '../features/infernalWoundService.js';

const CAMPAIGN = 'test-campaign';

function makeResult(opts) {
  return {
    isPlayer: opts.isPlayer ?? false,
    oldHp: opts.oldHp ?? 0,
    newHp: opts.newHp ?? 0,
    delta: opts.delta ?? 0,
    creature: opts.creature ?? { name: 'Test' },
    ...opts,
  };
}

// Mirrors the real modifyHitPoints seam (hpModifier.js): the player leg with
// { deferPlayerHpWrite: true } carries the resolved HP on the result and the
// choke owns the commit.
function makeDeferredPlayerResult({ name, oldHp, newHp }) {
  return makeResult({
    isPlayer: true,
    oldHp,
    newHp,
    delta: newHp - oldHp,
    maxHp: 10,
    creature: { name },
    deferredHpWrite: newHp,
  });
}

describe('applyHealingToTarget', () => {
  beforeEach(() => {
    modifyHitPoints.mockReset();
    setRuntimeValue.mockReset();
    setRuntimeBatch.mockReset();
    // Keep the factory default (null everywhere: no heal-block te, no crossing
    // conditions); the strip tests override per-test.
    getRuntimeValue.mockReset().mockReturnValue(null);
    storage.set.mockReset();
    removeInfernalWoundOnHeal.mockReset().mockResolvedValue(false);
  });

  const stubConditions = (conditions) => {
    getRuntimeValue.mockImplementation((owner, key) =>
      key === 'activeConditions' ? conditions : null);
  };

  it('returns null and writes nothing when modifyHitPoints finds no target', () => {
    for (const empty of [null, undefined]) {
      modifyHitPoints.mockReturnValue(empty);
      expect(applyHealingToTarget({}, 'Goblin', 5, CAMPAIGN)).toBeNull();
    }
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(removeInfernalWoundOnHeal).not.toHaveBeenCalled();
  });

  it('forwards the heal to modifyHitPoints and returns actualHeal, oldHp, newHp, maxHp', () => {
    const cs = { round: 1, creatures: [] };
    modifyHitPoints.mockReturnValue(
      makeResult({ oldHp: 10, newHp: 15, delta: 5, maxHp: 16, creature: { name: 'Goblin' } })
    );
    expect(applyHealingToTarget(cs, 'Goblin', 8, CAMPAIGN)).toEqual({
      actualHeal: 5, oldHp: 10, newHp: 15, maxHp: 16,
    });
    expect(modifyHitPoints).toHaveBeenCalledWith(cs, 'Goblin', 8, CAMPAIGN, { deferPlayerHpWrite: true });
  });

  it('player revive (oldHp<=0 -> newHp>0) commits HP + death reset in ONE setRuntimeBatch, zero setRuntimeValue', () => {
    // CLA-092 write-batching: the old HP-POST + 3 sequential reset-POSTs
    // (4 SSE echoes) fold into one merged full-store POST carrying all four
    // keys verbatim — the handOfUltimateMercy/revivification/CharHitPoints
    // idiom. Boundary: exactly 0 up, and from negative up.
    const legs = [
      { name: 'Fighter', oldHp: 0, newHp: 5 },
      { name: 'Cleric', oldHp: -3, newHp: 2 },
    ];
    for (const { name, oldHp, newHp } of legs) {
      setRuntimeValue.mockClear();
      setRuntimeBatch.mockClear();
      modifyHitPoints.mockReturnValue(makeDeferredPlayerResult({ name, oldHp, newHp }));
      const returned = applyHealingToTarget({}, name, 5, CAMPAIGN);

      expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
      expect(setRuntimeBatch).toHaveBeenCalledWith(name, {
        currentHitPoints: newHp,
        deathSaves: [false, false, false],
        deathFailures: [false, false, false],
        isDead: 0,
      }, CAMPAIGN);
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(returned).toEqual({ actualHeal: newHp - oldHp, oldHp, newHp, maxHp: 10 });
    }
  });

  it('non-revive player heal keeps the exact single setRuntimeValue HP POST (no batch)', () => {
    // Control face: the deferred commit is branch-local — a living-ally heal
    // writes ONLY currentHitPoints, never the death keys.
    modifyHitPoints.mockReturnValue(makeDeferredPlayerResult({ name: 'Paladin', oldHp: 10, newHp: 15 }));
    const returned = applyHealingToTarget({}, 'Paladin', 5, CAMPAIGN);

    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Paladin', 'currentHitPoints', 15, CAMPAIGN);
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(returned).toEqual({ actualHeal: 5, oldHp: 10, newHp: 15, maxHp: 10 });
  });

  it('dispatches combat-summary-updated once AFTER the deferred commit on non-zero delta, never on zero', () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    modifyHitPoints.mockReturnValue(makeDeferredPlayerResult({ name: 'Cleric', oldHp: 10, newHp: 15 }));
    applyHealingToTarget({}, 'Cleric', 5, CAMPAIGN);
    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy.mock.calls[0][0].type).toBe('combat-summary-updated');
    // The HP write must precede the event (listeners never read stale HP).
    expect(setRuntimeValue.mock.invocationCallOrder[0])
      .toBeLessThan(dispatchSpy.mock.invocationCallOrder[0]);

    dispatchSpy.mockClear();
    modifyHitPoints.mockReturnValue(makeDeferredPlayerResult({ name: 'Cleric', oldHp: 15, newHp: 15 }));
    applyHealingToTarget({}, 'Cleric', 0, CAMPAIGN);
    expect(dispatchSpy).not.toHaveBeenCalled();
    dispatchSpy.mockRestore();
  });

  it('persists combatSummary only for NPC HP changes', () => {
    const cs = { round: 1, creatures: [] };

    // fire: NPC delta non-zero persists the same summary object
    modifyHitPoints.mockReturnValue(
      makeResult({ isPlayer: false, oldHp: 10, newHp: 15, delta: 5, creature: { name: 'Goblin' } })
    );
    applyHealingToTarget(cs, 'Goblin', 5, CAMPAIGN);
    expect(storage.set).toHaveBeenCalledTimes(1);
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);

    // silence: NPC zero delta, and any player healing
    storage.set.mockClear();
    modifyHitPoints.mockReturnValue(
      makeResult({ isPlayer: false, oldHp: 10, newHp: 10, delta: 0, creature: { name: 'Goblin' } })
    );
    applyHealingToTarget(cs, 'Goblin', 0, CAMPAIGN);
    modifyHitPoints.mockReturnValue(
      makeResult({ isPlayer: true, oldHp: 10, newHp: 15, delta: 5, creature: { name: 'Cleric' } })
    );
    applyHealingToTarget(cs, 'Cleric', 5, CAMPAIGN);
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('closes the Infernal Wound on any actual heal, but never on a zero heal', () => {
    // fire: delta > 0
    modifyHitPoints.mockReturnValue(
      makeResult({ isPlayer: true, oldHp: 10, newHp: 15, delta: 5, creature: { name: 'Cleric' } })
    );
    applyHealingToTarget({}, 'Cleric', 5, CAMPAIGN);
    expect(removeInfernalWoundOnHeal).toHaveBeenCalledTimes(1);
    expect(removeInfernalWoundOnHeal).toHaveBeenCalledWith('Cleric', CAMPAIGN);

    // silence: delta === 0 (fully overhealed-blocked / refused heal)
    modifyHitPoints.mockReturnValue(
      makeResult({ isPlayer: true, oldHp: 15, newHp: 15, delta: 0, creature: { name: 'Cleric' } })
    );
    applyHealingToTarget({}, 'Cleric', 5, CAMPAIGN);
    expect(removeInfernalWoundOnHeal).toHaveBeenCalledTimes(1);
  });

  // ── Death→life crossing `unconscious` strip (improve 2026-11-15, QY
  // backlog) ── A corpse carrying `unconscious` must never be resurrected into
  // positive HP still Unconscious. The strip is folded INTO the ONE merged
  // revive POST — never a second victim write — and fires ONLY on the
  // oldHp<=0 -> newHp>0 crossing.

  it('player revive folds activeConditions into the ONE merged batch: unconscious shed, prone rides through', () => {
    stubConditions(['unconscious', 'prone']);
    modifyHitPoints.mockReturnValue(
      makeDeferredPlayerResult({ name: 'Fighter', oldHp: 0, newHp: 1 })
    );
    applyHealingToTarget({}, 'Fighter', 1, CAMPAIGN);

    expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(setRuntimeBatch).toHaveBeenCalledWith('Fighter', {
      currentHitPoints: 1,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
      activeConditions: ['prone'],
    }, CAMPAIGN);
    // No second victim write of any kind: the strip rode the same batch POST.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('living heal NEVER strips: oldHp>0 keeps the exact single HP write, bucket never even read', () => {
    // The gate is the CROSSING, not the condition presence.
    stubConditions(['unconscious']);
    modifyHitPoints.mockReturnValue(
      makeDeferredPlayerResult({ name: 'Paladin', oldHp: 4, newHp: 9 })
    );
    const returned = applyHealingToTarget({}, 'Paladin', 5, CAMPAIGN);

    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Paladin', 'currentHitPoints', 9, CAMPAIGN);
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    // …and the bucket was never even consulted (zero stray condition reads).
    const condReads = getRuntimeValue.mock.calls.filter(([, key]) => key === 'activeConditions');
    expect(condReads).toEqual([]);
    expect(returned).toEqual({ actualHeal: 5, oldHp: 4, newHp: 9, maxHp: 10 });
  });

  it('heals that do not cross death→life (0→0, below→below) read no conditions and write ONLY the HP key', () => {
    // Death-save state stays untouched outside the revive branch: the
    // deferredHpWrite-0 leg still commits HP, but no batch is ever formed.
    stubConditions(['unconscious']);
    const legs = [
      { name: 'Rogue', oldHp: 0, newHp: 0 },      // remains at 0
      { name: 'Barbarian', oldHp: -5, newHp: -2 }, // remains below 0
    ];
    for (const { name, oldHp, newHp } of legs) {
      modifyHitPoints.mockReturnValue(makeDeferredPlayerResult({ name, oldHp, newHp }));
      applyHealingToTarget({}, name, 5, CAMPAIGN);
    }
    const condReads = getRuntimeValue.mock.calls.filter(([, key]) => key === 'activeConditions');
    expect(condReads).toEqual([]);
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(setRuntimeValue).toHaveBeenCalledWith('Rogue', 'currentHitPoints', 0, CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('Barbarian', 'currentHitPoints', -2, CAMPAIGN);
  });

  it('monster revive crossing sheds unconscious from its condition bucket (single write, summary persists as before)', () => {
    stubConditions(['unconscious', 'prone']);
    const cs = { creatures: [] };
    modifyHitPoints.mockReturnValue(
      makeResult({ isPlayer: false, oldHp: 0, newHp: 1, delta: 1, creature: { name: 'Goblin' } })
    );
    applyHealingToTarget(cs, 'Goblin', 1, CAMPAIGN);

    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['prone'], CAMPAIGN);
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);
  });

  it('monster revive/heal with nothing to shed writes ZERO condition bytes', () => {
    // A non-empty bucket WITHOUT unconscious is the strongest case: the strip
    // returns null, so neither leg may write condition bytes. (The absent/empty
    // bucket variants are the strip function's own contract — pinned in
    // reviveTargetHp.test.js.)
    stubConditions(['prone']);
    // crossing leg
    modifyHitPoints.mockReturnValue(
      makeResult({ isPlayer: false, oldHp: 0, newHp: 1, delta: 1, creature: { name: 'Goblin' } })
    );
    applyHealingToTarget({}, 'Goblin', 1, CAMPAIGN);
    // living-heal leg
    modifyHitPoints.mockReturnValue(
      makeResult({ isPlayer: false, oldHp: 3, newHp: 8, delta: 5, creature: { name: 'Goblin' } })
    );
    applyHealingToTarget({}, 'Goblin', 5, CAMPAIGN);

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    // both legs' non-zero deltas persisted the summary
    expect(storage.set).toHaveBeenCalledTimes(2);
  });
});
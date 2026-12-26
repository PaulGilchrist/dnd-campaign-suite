// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
// Regression lock for bug-heal-lanes-revive-dead-creatures (2026-12-06):
// ordinary healing RESURRECTED dead board creatures live-proved on two lanes
// (Aura of Vitality healed a 0/7 Goblin to 7/7, Healing Word a 0/68 Ogre to
// 8/68 — free, ungated, no refusal). The fix gates at the shared heal seam:
//   - a positive heal onto a dead target (canonical healTargetIsDead verdict:
//     monster row at 0 HP, PC with the terminal isDead latch) REFUSES before
//     modifyHitPoints with exactly ONE named healing_refused automation row
//     (reason 'dead_target') and the blockedHealResult zero shape;
//   - dying/stable 0-HP PCs (no latch) and living targets keep their exact
//     pre-fix bytes (the CLA-092 crossing survives);
//   - sanctioned resurrection lanes opt out via { reviveAuthorized: true }
//     (revivifyService); negative deltas (damage rollbacks) never trip the
//     positive-heal gate.
// The verdict truth table lives in hpModifier.test.js; the no_healing block
// sibling in healingBlock.test.js. Here the gate WIRING is pinned with the
// REAL healingBlock.js (only hpModifier/applyHealing's other boundaries are
// mocked), so the refusal row shape is byte-pinned end to end.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../shared/hpModifier.js', () => ({
  modifyHitPoints: vi.fn(),
  healTargetIsDead: vi.fn(() => false),
  playerHealIsDead: vi.fn(() => false),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  getRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../ui/storage.js', () => ({ default: { set: vi.fn() } }));

vi.mock('../features/infernalWoundService.js', () => ({
  removeInfernalWoundOnHeal: vi.fn(() => Promise.resolve(false)),
}));

import { applyHealingToTarget } from './applyHealing.js';
import { modifyHitPoints, healTargetIsDead } from '../../shared/hpModifier.js';
import { addEntry } from '../../ui/logService.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import storage from '../../ui/storage.js';

const CAMPAIGN = 'test-campaign';
const cs = { creatures: [{ name: 'Goblin', type: 'npc', currentHp: 0, maxHp: 7 }] };

beforeEach(() => {
  vi.clearAllMocks();
  modifyHitPoints.mockReset();
  healTargetIsDead.mockReset().mockReturnValue(false);
  addEntry.mockReset().mockResolvedValue(undefined);
  setRuntimeValue.mockReset();
  storage.set.mockReset();
});

describe('applyHealingToTarget — dead-target gate (shared heal seam)', () => {
  it('refuses a positive heal on a dead target: zero-heal shape, no HP commit, exactly one named refusal row', () => {
    healTargetIsDead.mockReturnValue(true);

    const result = applyHealingToTarget(cs, 'Goblin', 7, CAMPAIGN);

    // blockedHealResult zero shape (monster row truth: 0/7).
    expect(result).toEqual({ actualHeal: 0, oldHp: 0, newHp: 0, maxHp: 7 });
    // The witness face this bug filed: cs row 0→7 — the seam must never reach
    // the HP mutation, so NO combatSummary/storage write happens.
    expect(modifyHitPoints).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    // Refuse-must-log (dead_target token, animalFriendshipHandler family).
    expect(addEntry).toHaveBeenCalledTimes(1);
    const row = addEntry.mock.calls[0][1];
    expect(row.type).toBe('automation');
    expect(row.automationType).toBe('healing_refused');
    expect(row.reason).toBe('dead_target');
    expect(row.targetName).toBe('Goblin');
    expect(row.description).toContain('Goblin is dead');
    expect(row.description).toContain('7 HP of healing refused');
    expect(cs.creatures[0].currentHp).toBe(0); // row untouched
  });

  it('reviveAuthorized (Revivify-class lane) bypasses the gate and commits normally', () => {
    healTargetIsDead.mockReturnValue(true);
    modifyHitPoints.mockReturnValue({
      isPlayer: false, oldHp: 0, newHp: 1, delta: 1,
      creature: cs.creatures[0], maxHp: 7, deferredHpWrite: null,
    });

    const result = applyHealingToTarget(cs, 'Goblin', 1, CAMPAIGN, { reviveAuthorized: true });

    expect(healTargetIsDead).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(modifyHitPoints).toHaveBeenCalledWith(cs, 'Goblin', 1, CAMPAIGN, { deferPlayerHpWrite: true });
    expect(result.actualHeal).toBe(1);
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);
  });

  it('living target keeps the exact pre-fix bytes (gate consults the verdict, then steps aside)', () => {
    modifyHitPoints.mockReturnValue({
      isPlayer: false, oldHp: 3, newHp: 7, delta: 4,
      creature: cs.creatures[0], maxHp: 7, deferredHpWrite: null,
    });

    const result = applyHealingToTarget(cs, 'Goblin', 4, CAMPAIGN);

    expect(healTargetIsDead).toHaveBeenCalledWith(cs, 'Goblin', CAMPAIGN);
    expect(addEntry).not.toHaveBeenCalled();
    expect(result).toEqual({ actualHeal: 4, oldHp: 3, newHp: 7, maxHp: 7 });
  });

  it('dying 0-HP PC (no terminal latch — verdict answers alive) crosses normally (CLA-092 wake-and-heal)', () => {
    const playerCs = { creatures: [{ name: 'Thorin', type: 'player', maxHp: 10 }] };
    modifyHitPoints.mockReturnValue({
      isPlayer: true, oldHp: 0, newHp: 3, delta: 3,
      creature: playerCs.creatures[0], maxHp: 10, deferredHpWrite: 3,
    });

    const result = applyHealingToTarget(playerCs, 'Thorin', 3, CAMPAIGN);

    expect(addEntry).not.toHaveBeenCalled();
    expect(result.actualHeal).toBe(3);
  });

  it('zero and negative deltas never trip the gate (damage rollbacks keep their lane)', () => {
    modifyHitPoints.mockReturnValue({
      isPlayer: false, oldHp: 4, newHp: 2, delta: -2,
      creature: cs.creatures[0], maxHp: 7, deferredHpWrite: null,
    });

    applyHealingToTarget(cs, 'Goblin', -2, CAMPAIGN);
    applyHealingToTarget(cs, 'Goblin', 0, CAMPAIGN);

    expect(healTargetIsDead).not.toHaveBeenCalled(); // -2 and 0 skipped the gate entirely
    expect(addEntry).not.toHaveBeenCalled();
  });
});

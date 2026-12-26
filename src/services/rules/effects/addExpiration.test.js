// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Barrel-import lane: addExpiration is reached here via ./expirations.js —
// the public re-export many production consumers import (CharActions, the
// shared save modals, useCharActionsAttackHandlers, ...). The exact-payload
// single-write lane (§39 BA-001 — rounds-omitted Infinity hold, FINITE count
// + until marker, append-without-mutation) is owned by
// addExpiration.ba001-single-write.test.js, which imports ./expirationQueue.js
// directly; processExpirationList maturity/sweep semantics live in
// expirationQueue.test.js. The faces unique to this file: (1) the barrel
// re-export contract itself, and (2) a FINITE round clock (rounds: 3 →
// expiryRounds: 3) WITHOUT a sweep marker — the written entry must carry
// no `until` key.
// No-timers policy: appliedRound is a round counter from
// getCurrentCombatRound, expiryRounds a round budget — never Date.now().
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../ui/utils.js', () => ({
  default: {
    getName: vi.fn((val) => String(val)),
  },
}));

vi.mock('../../ui/storage.js', () => ({
  default: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
  getActiveCreatureName: vi.fn(),
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 10),
}));

vi.mock('../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn((expr) => {
    if (typeof expr === 'number') return expr;
    return 1;
  }),
}));

import { addExpiration } from './expirations.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';

const KEY = 'pendingExpirations';

describe('addExpiration via ./expirations.js barrel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('finite rounds: 3 stamps expiryRounds: 3 — ONE exact-payload write through the barrel', () => {
    getRuntimeValue.mockReturnValueOnce([]);
    getCurrentCombatRound.mockReturnValueOnce(5);

    addExpiration({
      attackerName: 'Caster',
      targetName: 'Target',
      effects: [{ type: 'stunned' }],
      campaignName: 'MyCampaign',
      rounds: 3,
    });

    // Exact deep equality pins every byte of the entry: appliedRound from
    // the round counter, a FINITE expiryRounds, expireOnCreatureName
    // defaulted to null, no extra fields (no until key, no timestamps),
    // and one merged write (times(1) — no seed [] POST, per BA-001).
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Caster',
      KEY,
      [{
        target: 'Target',
        effects: [{ type: 'stunned' }],
        appliedRound: 5,
        expiryRounds: 3,
        expireOnCreatureName: null,
      }],
      'MyCampaign',
    );
  });
});
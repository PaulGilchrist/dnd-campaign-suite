// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// BA-001 / §39: addExpiration previously issued TWO un-awaited setRuntimeValue
// POSTs to the same /changes/<Name> replace-route when the store key was
// absent (seed [] then [entry]). Network-side reordering let the seed []
// POST land last, so pendingExpirations stayed [] and expireStaleEffects had
// nothing to consume — the Dodge buff never cleared at the host's next turn
// start. The fix is ONE merged write carrying the appended entry.
// Contract pinned here: exactly ONE write per call, exact entry bytes,
// round-counter stamps only (appliedRound from getCurrentCombatRound —
// never a wall-clock timestamp, per the strictly-turn-based mandate).
// Lane ownership: zoneDurationClock.test.js MOCKS addExpiration and owns the
// call sites; the bytes written INSIDE addExpiration are owned verbatim here.
// The finite-no-marker shape is owned by addExpiration.test.js (barrel lane).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { getName: vi.fn((val) => String(val)) },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 2),
}));

import { addExpiration } from './expirationQueue.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const KEY = 'pendingExpirations';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('addExpiration — BA-001 single merged write (§39)', () => {
  // Store key ABSENT — the BA-001 regression path. Deep equality forbids
  // extra fields (no timestamps; no until key when the caller passed none),
  // and times(1) makes a seed-only [] write impossible by construction.
  it.each([
    {
      name: 'creature-anchored hold — rounds omitted, no marker (rounds ?? Infinity design-hold contract)',
      call: {
        attackerName: 'LightfootHalfling',
        targetName: 'LightfootHalfling',
        effects: [{ type: 'remove_active_buff', buffName: 'Dodge' }],
        campaignName: 'test-campaign',
        rounds: undefined,
        expireOnCreatureName: 'LightfootHalfling',
      },
      entry: {
        target: 'LightfootHalfling',
        effects: [{ type: 'remove_active_buff', buffName: 'Dodge' }],
        appliedRound: 2,
        expiryRounds: Infinity,
        expireOnCreatureName: 'LightfootHalfling',
      },
    },
    {
      // Owner duration law 2026-11-29: FINITE count + sweep-class marker is
      // the canonical shape; rounds:Infinity is RETIRED as a duration sentinel.
      name: 'duration-law clock — FINITE count + until marker (canonical shape; rounds:Infinity RETIRED)',
      call: {
        attackerName: 'Caster',
        targetName: 'Target',
        effects: [{ type: 'remove_active_buff', buffName: 'Dodge' }],
        campaignName: 'test-campaign',
        rounds: 10, // 1 minute × 10 rounds/minute — the canonical example
        until: 'combat',
      },
      entry: {
        target: 'Target',
        effects: [{ type: 'remove_active_buff', buffName: 'Dodge' }],
        appliedRound: 2,
        expiryRounds: 10,
        expireOnCreatureName: null,
        until: 'combat',
      },
    },
  ])('$name', ({ call, entry }) => {
    getRuntimeValue.mockReturnValueOnce(undefined);

    addExpiration(call);

    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(call.attackerName, KEY, [entry], call.campaignName);
  });

  it('ONE write appending to an existing list — exact payload, caller-owned list never mutated', () => {
    const stored = [{ target: 'Orc', effects: [], appliedRound: 1, expiryRounds: Infinity, expireOnCreatureName: null }];
    getRuntimeValue.mockReturnValueOnce(stored);

    addExpiration({
      attackerName: 'Caster',
      targetName: 'Target',
      effects: [{ type: 'remove_active_buff', buffName: 'Dodge' }],
      campaignName: 'test-campaign',
    });

    // Existing entries preserved byte-for-byte ahead of the new one — dropping
    // them would silently lose pending expirations.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Caster', KEY, [
      { target: 'Orc', effects: [], appliedRound: 1, expiryRounds: Infinity, expireOnCreatureName: null },
      {
        target: 'Target',
        effects: [{ type: 'remove_active_buff', buffName: 'Dodge' }],
        appliedRound: 2,
        expiryRounds: Infinity,
        expireOnCreatureName: null,
      },
    ], 'test-campaign');
    // A fresh array is written; the stored list is never mutated in place
    // (the identity-based reload-merge downstream relies on store references).
    expect(setRuntimeValue.mock.calls[0][2]).not.toBe(stored);
    expect(stored).toHaveLength(1);
  });
});
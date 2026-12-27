// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:36:31
// usePartyAttacks lane: the null-until-resolved face and the party-change
// recompute. The service it wraps is pinned in
// src/services/encounters/partyAttacks.test.js — mocked here so this file
// owns only the hook contract (initial state, recompute, cancellation guard).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import usePartyAttacks from './usePartyAttacks.js';
import { getPartyAttackTotal } from '../../services/encounters/partyAttacks.js';

vi.mock('../../services/encounters/partyAttacks.js', () => ({
  getPartyAttackTotal: vi.fn(),
}));

const THORIN = [{ name: 'Thorin', level: 5 }];
const THORIN_ELARA = [{ name: 'Thorin', level: 5 }, { name: 'Elara', level: 3 }];

describe('usePartyAttacks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolves to the service total (null until the first settle)', async () => {
    getPartyAttackTotal.mockResolvedValue(6);
    const { result } = renderHook(() => usePartyAttacks(THORIN));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe(6));
    expect(getPartyAttackTotal).toHaveBeenCalledWith(THORIN);
  });

  it('recomputes for a changed party and discards a late settle from the superseded one', async () => {
    let resolveFirst;
    getPartyAttackTotal
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(9);
    const { result, rerender } = renderHook(({ characters }) => usePartyAttacks(characters), {
      initialProps: { characters: THORIN },
    });
    rerender({ characters: THORIN_ELARA });
    // The fresh party's settle lands, replacing the pending stale one.
    await waitFor(() => expect(result.current).toBe(9));
    // The first (stale) party settles AFTER the rerender — its value must
    // never land on the fresh total, and the stale settle must not re-fire
    // the service (exactly one call per party).
    resolveFirst(4);
    await Promise.resolve();
    expect(result.current).toBe(9);
    expect(getPartyAttackTotal).toHaveBeenCalledTimes(2);
  });
});

// usePartyAttacks lane: the null-until-resolved face and the party-change
// recompute. The service it wraps is pinned in
// src/services/encounters/partyAttacks.test.js — mocked here so this file
// owns only the hook contract (initial state, settle, cancellation guard).
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import usePartyAttacks from './usePartyAttacks.js';
import { getPartyAttackTotal } from '../../services/encounters/partyAttacks.js';

vi.mock('../../services/encounters/partyAttacks.js', () => ({
  getPartyAttackTotal: vi.fn(),
}));

const THORIN = [{ name: 'Thorin', level: 5 }];
const THORIN_ELARA = [{ name: 'Thorin', level: 5 }, { name: 'Elara', level: 3 }];

describe('usePartyAttacks', () => {
  it('resolves to the service total (null until the first settle)', async () => {
    getPartyAttackTotal.mockResolvedValue(6);
    const { result } = renderHook(() => usePartyAttacks(THORIN));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe(6));
    expect(getPartyAttackTotal).toHaveBeenCalledWith(THORIN);
  });

  it('recomputes when the party changes', async () => {
    getPartyAttackTotal.mockResolvedValueOnce(2).mockResolvedValueOnce(5);
    const { result, rerender } = renderHook(({ characters }) => usePartyAttacks(characters), {
      initialProps: { characters: THORIN },
    });
    await waitFor(() => expect(result.current).toBe(2));
    rerender({ characters: THORIN_ELARA });
    await waitFor(() => expect(result.current).toBe(5));
    expect(getPartyAttackTotal).toHaveBeenCalledTimes(2);
  });

  it('discards a late settle from a superseded party (cancellation guard)', async () => {
    let resolveFirst;
    getPartyAttackTotal
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(9);
    const { result, rerender } = renderHook(({ characters }) => usePartyAttacks(characters), {
      initialProps: { characters: THORIN },
    });
    rerender({ characters: THORIN_ELARA });
    await waitFor(() => expect(result.current).toBe(9));
    // The first (stale) party settles AFTER the rerender — its value must
    // never land on the fresh total.
    resolveFirst(4);
    await Promise.resolve();
    expect(result.current).toBe(9);
  });
});

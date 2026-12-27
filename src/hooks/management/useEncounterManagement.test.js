// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:31:51
// Deterministic hook-contract suite: encountersService is fully mocked. All
// EncounterBuilder*/EncounterModal* siblings MOCK this hook (or the service)
// and never run its real state wiring, so this file uniquely owns the hook
// contract: list/modal/loading state, service delegation with call censuses,
// error identity pass-through, and the single-layer logging fingerprint
// (c5d784d1f: the service owns the one console.error; every hook wrapper stays
// 0-console — leaf modals/builders own the user-facing copy). Service-level
// console.error copy is pinned in ../../services/encounters/
// encountersService.test.js; the modal's disabled-row rendering is pinned in
// ../../components/encounter/EncounterModal.loading-gate.test.jsx.
// Update only if the hook's public contract changes.
import { renderHook, act } from '@testing-library/react';
import useEncounterManagement from './useEncounterManagement.js';

const mockLoadEncounters = vi.fn();
const mockSaveEncounter = vi.fn();
const mockLoadEncounter = vi.fn();
const mockUpdateEncounter = vi.fn();
const mockDeleteEncounter = vi.fn();
const mockRenameEncounter = vi.fn();

vi.mock('../../services/encounters/encountersService.js', () => ({
  loadEncounters: (...args) => mockLoadEncounters(...args),
  saveEncounter: (...args) => mockSaveEncounter(...args),
  loadEncounter: (...args) => mockLoadEncounter(...args),
  updateEncounter: (...args) => mockUpdateEncounter(...args),
  deleteEncounter: (...args) => mockDeleteEncounter(...args),
  renameEncounter: (...args) => mockRenameEncounter(...args),
}));

// Deferred-promise helper: holds a service call pending so tests can observe
// the `loading` window mid-flight, then settle it deterministically (no timers).
function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Mutating operations sharing one contract: delegate to the service with
// (campaignName, ...args), then reload the encounter list (updateEncounter is
// the exception — pure delegation, no reload). On failure the error propagates
// untouched (identity preserved), no reload fires, and every wrapper stays
// 0-console (c5d784d1f single-layer fingerprint).
const mutatingOps = [
  {
    label: 'saveEncounter',
    service: mockSaveEncounter,
    hookFn: 'saveEncounter',
    args: ['goblin-ambush', { monsters: ['goblin'] }],
  },
  {
    label: 'updateEncounter',
    service: mockUpdateEncounter,
    hookFn: 'updateEncounter',
    args: ['goblin-ambush', { monsters: ['hobgoblin'], difficulty: 'medium' }],
    reloads: false,
  },
  {
    label: 'deleteEncounterAction',
    service: mockDeleteEncounter,
    hookFn: 'deleteEncounterAction',
    args: ['goblin-ambush'],
  },
  {
    label: 'renameEncounterAction',
    service: mockRenameEncounter,
    hookFn: 'renameEncounterAction',
    args: ['goblin-ambush', 'goblin-ambush-v2'],
  },
];

describe('useEncounterManagement', () => {
  let consoleSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockLoadEncounters.mockResolvedValue({ encounters: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to an empty closed surface and does not auto-fetch on mount', () => {
    const { result } = renderHook(() => useEncounterManagement('test-campaign'));

    expect(result.current.encounters).toEqual([]);
    expect(result.current.loading).toBe(false);
    expect(result.current.modalOpen).toBe(false);
    expect(result.current.modalMode).toBeNull();
    expect(mockLoadEncounters).not.toHaveBeenCalled();
  });

  describe('loadEncounterList', () => {
    it('raises loading during the fetch, then sets the list from the service response', async () => {
      const encountersData = [
        { name: 'Goblin Ambush', monsters: ['goblin'] },
        { name: 'Dragon Lair', monsters: ['young-red-dragon'] },
      ];
      const d = createDeferred();
      mockLoadEncounters.mockReturnValue(d.promise);

      const { result } = renderHook(() => useEncounterManagement('test-campaign'));

      let pending;
      act(() => {
        pending = result.current.loadEncounterList();
      });
      // QA 2026-10-24: the loading window must be visible so EncounterModal
      // can disable stale row actions during a reload.
      expect(result.current.loading).toBe(true);

      await act(async () => {
        d.resolve({ encounters: encountersData });
        await pending;
      });

      expect(mockLoadEncounters).toHaveBeenCalledTimes(1);
      expect(mockLoadEncounters).toHaveBeenCalledWith('test-campaign');
      expect(result.current.encounters).toEqual(encountersData);
      expect(result.current.loading).toBe(false);
    });

    it('does nothing without a campaign: no fetch, no loading window, empty list', async () => {
      const { result } = renderHook(() => useEncounterManagement(''));

      await act(async () => {
        await result.current.loadEncounterList();
      });

      expect(mockLoadEncounters).not.toHaveBeenCalled();
      expect(result.current.encounters).toEqual([]);
      expect(result.current.loading).toBe(false);
    });

    it('defaults to an empty array when the response has no encounters field', async () => {
      mockLoadEncounters.mockResolvedValue({});

      const { result } = renderHook(() => useEncounterManagement('test-campaign'));

      await act(async () => {
        await result.current.loadEncounterList();
      });

      expect(result.current.encounters).toEqual([]);
    });

    it('on failure stays silent (service owns the log), keeps the previous list, clears loading, and does not re-throw', async () => {
      const { result } = renderHook(() => useEncounterManagement('test-campaign'));

      // Land a real list first so "keeps previous state" is proven, not vacuous.
      await act(async () => {
        mockLoadEncounters.mockResolvedValue({ encounters: [{ name: 'goblin-ambush' }] });
        await result.current.loadEncounterList();
      });
      expect(result.current.encounters).toEqual([{ name: 'goblin-ambush' }]);

      await act(async () => {
        mockLoadEncounters.mockRejectedValue(new Error('Network error'));
        await expect(result.current.loadEncounterList()).resolves.toBeUndefined();
      });

      // Single-layer logging (c5d784d1f fingerprint, fixpass#94 follow-on
      // 2026-12-14): the service owns the one console.error
      // (`Error loading encounters:` — pinned in encountersService.test.js);
      // this wrapper shed its 'Failed to load encounter list:' stacker. The
      // swallow STAYS: a failed reload never rejects the caller.
      expect(consoleSpy).not.toHaveBeenCalled();
      expect(result.current.encounters).toEqual([{ name: 'goblin-ambush' }]);
      // finally-branch gate: no stuck-disabled rows after a failed reload.
      expect(result.current.loading).toBe(false);
    });
  });

  describe('modal state', () => {
    it('openSaveModal opens in save mode and closeModal closes and resets it', () => {
      const { result } = renderHook(() => useEncounterManagement('test-campaign'));

      act(() => {
        result.current.openSaveModal();
      });

      expect(result.current.modalOpen).toBe(true);
      expect(result.current.modalMode).toBe('save');

      act(() => {
        result.current.closeModal();
      });

      expect(result.current.modalOpen).toBe(false);
      expect(result.current.modalMode).toBeNull();
    });

    // QA 2026-10-24 backlog: the load list must fetch INSIDE the open modal
    // (loading=true gates the rows) instead of landing fresh rows straight
    // into an already-clickable surface (silent-close flake).
    it('openLoadModal opens immediately with loading=true, fetches with the campaign, and clears loading when the list lands', async () => {
      const d = createDeferred();
      mockLoadEncounters.mockReturnValue(d.promise);

      const { result } = renderHook(() => useEncounterManagement('test-campaign'));

      let pending;
      act(() => {
        pending = result.current.openLoadModal();
      });
      expect(result.current.modalOpen).toBe(true);
      expect(result.current.modalMode).toBe('load');
      expect(result.current.loading).toBe(true);
      expect(mockLoadEncounters).toHaveBeenCalledWith('test-campaign');

      await act(async () => {
        d.resolve({ encounters: [{ name: 'goblin-ambush' }] });
        await pending;
      });
      expect(result.current.loading).toBe(false);
      expect(result.current.encounters).toEqual([{ name: 'goblin-ambush' }]);
    });
  });

  describe('loadEncounterData', () => {
    it('raises loading during the read, returns the data, and closes an open modal', async () => {
      const encounterData = { name: 'goblin-ambush', monsters: ['goblin'] };
      const d = createDeferred();
      mockLoadEncounter.mockReturnValue(d.promise);

      const { result } = renderHook(() => useEncounterManagement('test-campaign'));

      // Open the modal first so "closes the modal" is proven, not vacuous.
      act(() => {
        result.current.openSaveModal();
      });
      expect(result.current.modalOpen).toBe(true);

      let data;
      let pending;
      act(() => {
        pending = result.current.loadEncounterData('goblin-ambush').then((res) => {
          data = res;
        });
      });
      expect(result.current.loading).toBe(true);

      await act(async () => {
        d.resolve(encounterData);
        await pending;
      });

      expect(mockLoadEncounter).toHaveBeenCalledTimes(1);
      expect(mockLoadEncounter).toHaveBeenCalledWith('test-campaign', 'goblin-ambush');
      expect(data).toEqual(encounterData);
      expect(result.current.modalOpen).toBe(false);
      expect(result.current.modalMode).toBeNull();
      expect(result.current.loading).toBe(false);
      // Single-encounter reads must not reload the list.
      expect(mockLoadEncounters).not.toHaveBeenCalled();
    });

    it('on failure passes the error through untouched, stays silent, clears loading, and leaves the modal open for retry', async () => {
      const failure = new Error('Load failed');
      const d = createDeferred();
      mockLoadEncounter.mockReturnValue(d.promise);

      const { result } = renderHook(() => useEncounterManagement('test-campaign'));

      act(() => {
        result.current.openSaveModal();
      });

      let caughtError;
      let pending;
      act(() => {
        pending = result.current.loadEncounterData('test').catch((err) => {
          caughtError = err;
        });
      });
      expect(result.current.loading).toBe(true);

      await act(async () => {
        d.reject(failure);
        await pending;
      });

      // Identity census (fixpass#74 idiom): the rejection passes through
      // untouched — the SAME object the service threw.
      expect(caughtError).toBe(failure);
      // Single-layer logging (c5d784d1f fingerprint): the service owns the one
      // console.error; this wrapper must stay silent.
      expect(consoleSpy).not.toHaveBeenCalled();
      expect(result.current.loading).toBe(false);
      // The modal stays open so the user can retry in place.
      expect(result.current.modalOpen).toBe(true);
    });
  });

  describe('mutating operations', () => {
    for (const op of mutatingOps) {
      const reloads = op.reloads !== false;

      it(`${op.label} calls the service once${reloads ? ' then reloads the list after success' : ' without reloading the list'}`, async () => {
        const updatedEncounters = [{ name: `${op.label}-list` }];
        op.service.mockResolvedValue({ success: true });
        mockLoadEncounters.mockResolvedValue({ encounters: updatedEncounters });

        const { result } = renderHook(() => useEncounterManagement('test-campaign'));

        await act(async () => {
          await result.current[op.hookFn](...op.args);
        });

        expect(op.service).toHaveBeenCalledTimes(1);
        expect(op.service).toHaveBeenCalledWith('test-campaign', ...op.args);
        if (reloads) {
          expect(mockLoadEncounters).toHaveBeenCalledTimes(1);
          expect(mockLoadEncounters).toHaveBeenCalledWith('test-campaign');
          // Ordered census: reload must happen AFTER the write succeeds, never
          // optimistically before it.
          expect(mockLoadEncounters.mock.invocationCallOrder[0]).toBeGreaterThan(
            op.service.mock.invocationCallOrder[0]
          );
          expect(result.current.encounters).toEqual(updatedEncounters);
        } else {
          expect(mockLoadEncounters).not.toHaveBeenCalled();
        }
      });

      it(`${op.label} throws the service error through untouched, without a wrapper log or a reload`, async () => {
        const failure = new Error(`${op.label} failed`);
        op.service.mockRejectedValue(failure);

        const { result } = renderHook(() => useEncounterManagement('test-campaign'));

        let caughtError;
        await act(async () => {
          try {
            await result.current[op.hookFn](...op.args);
          } catch (err) {
            caughtError = err;
          }
        });

        // Identity census (fixpass#74 idiom): the rejection passes through
        // untouched — the SAME object the service threw.
        expect(caughtError).toBe(failure);
        // Single-layer logging (c5d784d1f fingerprint): the service owns the
        // one console.error; this wrapper must stay silent.
        expect(consoleSpy).not.toHaveBeenCalled();
        // A failed write must never trigger an optimistic reload.
        expect(mockLoadEncounters).not.toHaveBeenCalled();
      });
    }
  });
});

// @maintained-by-ai 2026-12-13
// Deterministic hook-contract suite for the generic useEntityManagement hook:
// all load/save/delete dependencies are plain vi.fn() mocks, so there is no
// network, timer, or randomness here. This is the ONLY coverage of the hook
// implementation itself (consumers like Quests/NPCs/Settlements mock it).
// Update only if the hook's public contract changes.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEntityManagement } from './useEntityManagement.js';

describe('useEntityManagement', () => {
  const campaignName = 'test-campaign';

  const createHooks = () => ({
    load: vi.fn(),
    save: vi.fn(),
    delete: vi.fn(),
  });

  // Shorthand render: defaults to manual loading so each test states only
  // the options its behavior actually depends on.
  const render = (
    hooks,
    options = { loadOnMount: false },
    campaign = campaignName
  ) => renderHook(() => useEntityManagement(campaign, hooks, options));

  // Let pending load promises from an effect settle.
  const flush = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

  let consoleError;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('public contract', () => {
    it('starts with no items, not loading, and exposes loadItems/updateItems/saveItems/deleteItem', () => {
      const { result } = render(createHooks());

      expect(Object.keys(result.current)).toEqual([
        'items',
        'loading',
        'loadItems',
        'updateItems',
        'saveItems',
        'deleteItem',
      ]);
      expect(result.current.items).toEqual([]);
      expect(result.current.loading).toBe(false);
      for (const fn of ['loadItems', 'updateItems', 'saveItems', 'deleteItem']) {
        expect(typeof result.current[fn]).toBe('function');
      }
    });
  });

  describe('loading on mount', () => {
    it('loads items automatically on mount by default', async () => {
      const hooks = createHooks();
      hooks.load.mockResolvedValue([{ id: 1 }]);

      const { result } = render(hooks, {});
      await flush();

      expect(hooks.load.mock.calls).toEqual([[campaignName]]);
      expect(result.current.items).toEqual([{ id: 1 }]);
    });

    it('does not touch the backend on mount when loadOnMount is false', () => {
      const hooks = createHooks();

      render(hooks, { loadOnMount: false });

      expect(hooks.load).not.toHaveBeenCalled();
    });
  });

  describe('campaign switching', () => {
    it('reloads exactly once per campaign, in order, when the campaign changes', async () => {
      const hooks = createHooks();
      hooks.load.mockResolvedValue([{ id: 1 }]);

      const { result, rerender } = renderHook(
        ({ campaign }) => useEntityManagement(campaign, hooks, {}),
        { initialProps: { campaign: campaignName } }
      );
      await flush();
      expect(result.current.items).toEqual([{ id: 1 }]);

      hooks.load.mockResolvedValue([{ id: 2 }]);
      rerender({ campaign: 'test-campaign-2' });
      await flush();

      expect(hooks.load.mock.calls).toEqual([
        [campaignName],
        ['test-campaign-2'],
      ]);
      expect(result.current.items).toEqual([{ id: 2 }]);
    });

    it('clears the previous campaign’s rows while the new campaign’s load is in flight', async () => {
      // Stale-then-swap keeps rows mounted across a SAME-campaign re-fetch,
      // so the campaign switch itself must clear them first — campaign A's
      // rows must never render under campaign B.
      const hooks = createHooks();
      let resolveSecond;
      hooks.load
        .mockResolvedValueOnce([{ id: 1 }])
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveSecond = resolve;
            })
        );

      const { result, rerender } = renderHook(
        ({ campaign }) => useEntityManagement(campaign, hooks, {}),
        { initialProps: { campaign: campaignName } }
      );
      await flush();
      expect(result.current.items).toEqual([{ id: 1 }]);

      rerender({ campaign: 'test-campaign-2' });
      expect(result.current.items).toEqual([]);
      expect(result.current.loading).toBe(true);

      await act(async () => {
        resolveSecond([{ id: 2 }]);
      });
      expect(result.current.items).toEqual([{ id: 2 }]);
      expect(result.current.loading).toBe(false);
    });

    // Stale-response race (backlog run2#3323 / triage #25): the two switch
    // tests above only cover the first-load-completes-BEFORE-the-switch
    // ordering. These pin the post-await campaign-identity guard in
    // loadItems — a response issued for the campaign we LEFT must be
    // discarded when it lands after the switch, never applied over the new
    // campaign's list.
    it('discards a stale in-flight load from the campaign it was issued for when it resolves after the switch', async () => {
      const hooks = createHooks();
      let resolveFirst;
      hooks.load
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockResolvedValue([{ id: 2 }]);

      const { result, rerender } = renderHook(
        ({ campaign }) => useEntityManagement(campaign, hooks, {}),
        { initialProps: { campaign: campaignName } }
      );

      // Campaign A's load is in flight (nothing on screen → spinner up).
      expect(result.current.loading).toBe(true);

      // Switch to campaign B: the switch effect clears the rows and B's
      // load resolves to its own rows.
      rerender({ campaign: 'test-campaign-2' });
      await flush();
      expect(hooks.load.mock.calls).toEqual([[campaignName], ['test-campaign-2']]);
      expect(result.current.items).toEqual([{ id: 2 }]);
      expect(result.current.loading).toBe(false);

      // A's stale response lands AFTER B's rows are mounted: the guard
      // discards it instead of applying A's rows over B's list.
      resolveFirst([{ id: 1 }]);
      await flush();
      expect(result.current.items).toEqual([{ id: 2 }]);
      expect(result.current.loading).toBe(false);
    });

    it('keeps the cleared list empty when a stale response lands while the new campaign load is still in flight', async () => {
      const hooks = createHooks();
      let resolveFirst;
      let resolveSecond;
      hooks.load
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveSecond = resolve;
            })
        );

      const { result, rerender } = renderHook(
        ({ campaign }) => useEntityManagement(campaign, hooks, {}),
        { initialProps: { campaign: campaignName } }
      );

      // Switch to campaign B with A's load still in flight; B's load is
      // also still pending.
      rerender({ campaign: 'test-campaign-2' });
      expect(result.current.items).toEqual([]);
      expect(result.current.loading).toBe(true);

      // A's stale response lands while B has not answered yet: the rows
      // stay cleared — campaign B must never briefly render A's list.
      resolveFirst([{ id: 1 }]);
      await flush();
      expect(result.current.items).toEqual([]);

      // B's own response then lands normally.
      resolveSecond([{ id: 2 }]);
      await flush();
      expect(result.current.items).toEqual([{ id: 2 }]);
      expect(result.current.loading).toBe(false);
    });
  });

  // Same-campaign overlap (SESSION 21 addendum 9 ruling — the request-
  // generation counter): the campaignRef guard discriminates CAMPAIGN
  // identity, but two overlapping loads for the SAME campaign (an SSE
  // re-fetch during a save's reload, back-to-back list frames) share one
  // campaign name — the earlier-issued, slower response can still win by
  // resolution order. The LATEST ISSUED load wins, regardless of resolution
  // order.
  describe('same-campaign overlap (request-generation guard)', () => {
    it('a slower, earlier-issued load never lands after the latest request resolved', async () => {
      const hooks = createHooks();
      let resolveFirst;
      hooks.load
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockResolvedValueOnce([{ id: 2 }]);

      const { result } = render(hooks, {});
      // Load #1 (mount) is in flight; nothing on screen yet.
      expect(result.current.loading).toBe(true);

      // The SSE re-fetch leg: a second load issued for the SAME campaign.
      await act(async () => {
        await result.current.loadItems();
      });
      expect(result.current.items).toEqual([{ id: 2 }]);

      // Load #1's slower response lands AFTER the latest request resolved:
      // the generation guard discards it instead of overwriting #2's rows.
      await act(async () => {
        resolveFirst([{ id: 1 }]);
      });
      expect(result.current.items).toEqual([{ id: 2 }]);
    });

    it('an earlier-issued load that resolves FIRST is still superseded — its rows never paint', async () => {
      const hooks = createHooks();
      let resolveFirst;
      let resolveSecond;
      hooks.load
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveSecond = resolve;
            })
        );

      const { result } = render(hooks, {});

      // Issue the second (latest) request for the SAME campaign — it stays
      // pending while the first one resolves.
      act(() => {
        result.current.loadItems();
      });

      // The EARLIER-issued load resolves first: a newer request is already
      // current, so the generation guard refuses it — the list stays empty.
      resolveFirst([{ id: 1 }]);
      await flush();
      expect(result.current.items).toEqual([]);

      // The latest request then lands and applies normally.
      resolveSecond([{ id: 2 }]);
      await flush();
      expect(result.current.items).toEqual([{ id: 2 }]);
    });

    it('campaign A → B → A: the first A load resolving late is discarded — campaignRef passes (same name), the generation guard refuses', async () => {
      const hooks = createHooks();
      let resolveFirst;
      hooks.load
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockResolvedValueOnce([{ id: 2 }])
        .mockResolvedValueOnce([{ id: 3 }]);

      const { result, rerender } = renderHook(
        ({ campaign }) => useEntityManagement(campaign, hooks, {}),
        { initialProps: { campaign: campaignName } }
      );

      // A's first load is in flight; switch away and back — B's load and
      // the second A load resolve normally in between.
      rerender({ campaign: 'test-campaign-2' });
      await flush();
      rerender({ campaign: campaignName });
      await flush();
      expect(result.current.items).toEqual([{ id: 3 }]);

      // The first A load lands last: the campaignRef guard PASSES (the rows
      // on screen belong to this same campaign name) but the generation
      // guard discards it — the latest A request's rows stand.
      await act(async () => {
        resolveFirst([{ id: 1 }]);
      });
      expect(result.current.items).toEqual([{ id: 3 }]);
    });
  });

  describe('loadItems', () => {
    // Mount-with-default already proves the array happy path; here only the
    // defensive normalization branches that could leak a non-array into
    // items.
    it.each([
      ['responseKey set but the response key is missing', { responseKey: 'entities' }, {}],
      ['responseKey set but the response key holds a non-array', { responseKey: 'entities' }, { entities: 'not an array' }],
      ['no responseKey and a non-array response', {}, 'not an array'],
    ])(
      'falls back to an empty list when %s',
      async (_label, options, response) => {
        const hooks = createHooks();
        hooks.load.mockResolvedValue(response);

        const { result } = render(hooks, options);
        await act(async () => {
          await result.current.loadItems();
        });

        expect(result.current.items).toEqual([]);
        expect(result.current.loading).toBe(false);
      }
    );

    it('keeps previously loaded items and stops loading when the backend rejects', async () => {
      const hooks = createHooks();
      hooks.load
        .mockResolvedValueOnce([{ id: 1 }])
        .mockRejectedValueOnce(new Error('Network error'));

      const { result } = render(hooks);
      await act(async () => {
        await result.current.loadItems();
      });
      expect(result.current.items).toEqual([{ id: 1 }]);

      await act(async () => {
        await result.current.loadItems();
      });

      expect(result.current.items).toEqual([{ id: 1 }]);
      expect(result.current.loading).toBe(false);
    });

    // Stale-then-swap (improve 2026-12-05 run-AW backlog): the SSE list
    // broadcasts make the planner lanes re-fetch; while that GET is in
    // flight the previously loaded rows must stay mounted (loading NEVER
    // flips with rows on screen) and the final state must match the fresh
    // server data once it resolves.
    it('keeps previously loaded items mounted while a re-fetch is in flight, then swaps to server truth', async () => {
      const hooks = createHooks();
      let resolveRefetch;
      hooks.load
        .mockResolvedValueOnce({ entities: [{ id: 1, name: 'Iron Consortium' }] })
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveRefetch = resolve;
            })
        );

      const { result } = render(hooks, { responseKey: 'entities', loadOnMount: false });
      await act(async () => {
        await result.current.loadItems();
      });
      expect(result.current.items).toEqual([{ id: 1, name: 'Iron Consortium' }]);

      // Broadcast-triggered re-fetch: in flight with rows already loaded.
      let refetch;
      await act(async () => {
        refetch = result.current.loadItems();
      });
      expect(result.current.loading).toBe(false);
      expect(result.current.items).toEqual([{ id: 1, name: 'Iron Consortium' }]);

      await act(async () => {
        resolveRefetch({ entities: [{ id: 2, name: 'Cult of the Deep' }] });
        await refetch;
      });

      expect(result.current.loading).toBe(false);
      expect(result.current.items).toEqual([{ id: 2, name: 'Cult of the Deep' }]);
    });

    it('still shows the loading state on a re-fetch once the list is legitimately empty', async () => {
      // Deleting the last row means there are no stale rows to keep — the
      // next load is a from-nothing load and may show the spinner.
      const hooks = createHooks();
      let resolveRefetch;
      hooks.load
        .mockResolvedValueOnce([])
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveRefetch = resolve;
            })
        );

      const { result } = render(hooks);
      await act(async () => {
        await result.current.loadItems();
      });
      expect(result.current.items).toEqual([]);

      let refetch;
      await act(async () => {
        refetch = result.current.loadItems();
      });
      expect(result.current.loading).toBe(true);

      await act(async () => {
        resolveRefetch([{ id: 9 }]);
        await refetch;
      });
      expect(result.current.loading).toBe(false);
      expect(result.current.items).toEqual([{ id: 9 }]);
    });
  });

  describe('updateItems', () => {
    // Payload adoption (improve 2026-12-07): the six planner lanes merge
    // `<kind>-list` SSE frames through functional updaters, and itemsRef
    // mirrors the rows synchronously so back-to-back frames compose instead
    // of clobbering each other.
    it('adopts a plain array, then composes back-to-back functional updates against the current rows', () => {
      const { result } = render(createHooks());

      // A plain array replaces the list outright.
      act(() => {
        result.current.updateItems([{ id: 2 }, { id: 3 }]);
      });
      expect(result.current.items).toEqual([{ id: 2 }, { id: 3 }]);

      // Both frames in one batch: the second updater must see the first
      // frame's rows (ref mirror), not the pre-batch snapshot.
      act(() => {
        result.current.updateItems((prev) => [...prev, { id: 4 }]);
        result.current.updateItems((prev) => [...prev, { id: 5 }]);
      });
      expect(result.current.items).toEqual([
        { id: 2 },
        { id: 3 },
        { id: 4 },
        { id: 5 },
      ]);
    });
  });

  describe('saveItems', () => {
    it('saves the payload then reloads strictly afterwards to repopulate from server state', async () => {
      const hooks = createHooks();
      const payload = [{ id: 1, name: 'Draft' }];
      const serverState = [{ id: 1, name: 'Saved' }];
      hooks.save.mockResolvedValue(undefined);
      hooks.load.mockResolvedValue(serverState);

      const { result } = render(hooks);
      await act(async () => {
        await result.current.saveItems(payload);
      });

      expect(hooks.save.mock.calls).toEqual([[campaignName, payload]]);
      expect(hooks.load.mock.calls).toEqual([[campaignName]]);
      // Reload-after-write ordering: the refresh must never precede the save.
      expect(hooks.load.mock.invocationCallOrder[0]).toBeGreaterThan(
        hooks.save.mock.invocationCallOrder[0]
      );
      expect(result.current.items).toEqual(serverState);
    });

    it('rethrows without reloading when the save fails', async () => {
      const hooks = createHooks();
      hooks.save.mockRejectedValue(new Error('Save failed'));

      const { result } = render(hooks);
      await expect(
        act(async () => {
          await result.current.saveItems([{ id: 1 }]);
        })
      ).rejects.toThrow('Save failed');

      expect(hooks.load).not.toHaveBeenCalled();
    });

    it('stays silent on a handled 409 conflict — the service layer owns the single warn (improve 2026-10-27-J)', async () => {
      // The editor banner + "Reload list" affordance own user feedback and
      // the service layer logs the one redacted warn, so the hook must add
      // neither a warn nor a red console ERROR for the conflict case.
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});
      const conflictMessage =
        'Faction "Harpers" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';
      const hooks = createHooks();
      hooks.save.mockRejectedValue(
        Object.assign(new Error(conflictMessage), { conflict: true })
      );

      const { result } = render(hooks, { responseKey: 'factions' });
      await expect(
        act(async () => {
          await result.current.saveItems([]);
        })
      ).rejects.toThrow(conflictMessage);

      expect(consoleWarn).not.toHaveBeenCalled();
      expect(consoleError).not.toHaveBeenCalled();
    });
  });

  describe('deleteItem', () => {
    it('deletes by id then reloads strictly afterwards to repopulate from server state', async () => {
      const hooks = createHooks();
      hooks.delete.mockResolvedValue(undefined);
      hooks.load.mockResolvedValue([{ id: 'b' }]);

      const { result } = render(hooks);
      await act(async () => {
        await result.current.deleteItem('a');
      });

      expect(hooks.delete.mock.calls).toEqual([[campaignName, 'a']]);
      expect(hooks.load.mock.calls).toEqual([[campaignName]]);
      // Reload-after-delete ordering: the refresh must never precede the delete.
      expect(hooks.load.mock.invocationCallOrder[0]).toBeGreaterThan(
        hooks.delete.mock.invocationCallOrder[0]
      );
      expect(result.current.items).toEqual([{ id: 'b' }]);
    });

    it('rethrows without reloading when the delete fails', async () => {
      const hooks = createHooks();
      hooks.delete.mockRejectedValue(new Error('Delete failed'));
      hooks.load.mockResolvedValue([{ id: 'a' }]);

      const { result } = render(hooks);
      await expect(
        act(async () => {
          await result.current.deleteItem('entity-id-123');
        })
      ).rejects.toThrow('Delete failed');

      expect(hooks.load).not.toHaveBeenCalled();
    });
  });

  describe('without a campaign', () => {
    it.each([
      ['loadItems', (result) => result.loadItems()],
      ['saveItems', (result) => result.saveItems([{ id: 1 }])],
      ['deleteItem', (result) => result.deleteItem('entity-id-123')],
    ])(
      '%s touches no backend endpoint and leaves items empty',
      async (_label, run) => {
        const hooks = createHooks();

        const { result } = render(hooks, { loadOnMount: false }, null);
        await act(async () => {
          await run(result.current);
        });

        expect(hooks.load).not.toHaveBeenCalled();
        expect(hooks.save).not.toHaveBeenCalled();
        expect(hooks.delete).not.toHaveBeenCalled();
        expect(result.current.items).toEqual([]);
      }
    );
  });

  describe('logError: false', () => {
    // The hook's campaign guard is covered above; here every op is wired to
    // reject so each exercises its own silent-failure branch (load swallows,
    // save/delete rethrow without logging).
    it.each([
      ['loadItems', (result) => result.loadItems(), false, undefined],
      ['saveItems', (result) => result.saveItems([{ id: 1 }]), true, 'Save failed'],
      ['deleteItem', (result) => result.deleteItem('entity-id-123'), true, 'Delete failed'],
    ])(
      '%s fails without logging (rethrows: %s)',
      async (_label, run, shouldThrow, message) => {
        const hooks = createHooks();
        hooks.load.mockRejectedValue(new Error('Network error'));
        hooks.save.mockRejectedValue(new Error('Save failed'));
        hooks.delete.mockRejectedValue(new Error('Delete failed'));

        const { result } = render(hooks, { logError: false });
        const attempt = act(async () => {
          await run(result.current);
        });

        if (shouldThrow) {
          // save/delete rethrow the original error to the caller.
          await expect(attempt).rejects.toThrow(message);
        } else {
          // load swallows the rejection.
          await attempt;
        }
        expect(consoleError).not.toHaveBeenCalled();
      }
    );
  });

  describe('error log messages', () => {
    // Census of the hook's console.error templates for both the default
    // ('items'/'item') and responseKey naming. The save+responseKey lane
    // ('Failed to save factions:') is pinned by the sibling
    // useEntityManagement.plain-save-error.test.js suite, so it is not
    // repeated here. Rethrow/no-reload behavior is asserted per-operation
    // above.
    const messageCases = [
      {
        label: 'loadItems default',
        options: {},
        run: (result) => result.loadItems(),
        expected: 'Failed to load items list:',
      },
      {
        label: 'loadItems with responseKey',
        options: { responseKey: 'entities' },
        run: (result) => result.loadItems(),
        expected: 'Failed to load entities list:',
      },
      {
        label: 'saveItems default',
        options: {},
        run: (result) => result.saveItems([{ id: 1 }]),
        expected: 'Failed to save items:',
      },
      {
        label: 'deleteItem default (singular "item")',
        options: {},
        run: (result) => result.deleteItem('entity-id-123'),
        expected: 'Failed to delete item:',
      },
      {
        label: 'deleteItem with responseKey',
        options: { responseKey: 'entities' },
        run: (result) => result.deleteItem('entity-id-123'),
        expected: 'Failed to delete entities:',
      },
    ];

    it.each(messageCases)(
      'logs $label',
      async ({ options, run, expected }) => {
        const hooks = createHooks();
        hooks.load.mockRejectedValue(new Error('Network error'));
        hooks.save.mockRejectedValue(new Error('Save failed'));
        hooks.delete.mockRejectedValue(new Error('Delete failed'));

        const { result } = render(hooks, options);
        await act(async () => {
          await run(result.current).catch(() => {});
        });

        expect(consoleError).toHaveBeenCalledWith(
          expected,
          expect.any(Error)
        );
      }
    );
  });
});

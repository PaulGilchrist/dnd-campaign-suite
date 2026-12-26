// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// Transport-failure lane of the shared useEntityManagement DELETE funnel
// (plainSaveError asymmetry — fixpass#75 adjacent observation promoted by
// fixpass#95, dispatch #101): the save funnel codified its transform
// 2026-12-05 (improve 2026-12-05 run AR — sibling
// useEntityManagement.plain-save-error.test.js + services/ui/
// saveErrorCopy.js), but the delete funnel rethrew the RAW error, so a raw
// transport string ("Failed to fetch") could reach the user-visible delete
// banner verbatim — on the three planner panels whose delete catch surfaces
// err.message (Quests/Notes/Sessions; the Factions/Settlements/NPCs delete
// catches never raise a banner). The delete leg now mirrors the save
// funnel's transform: a transport rejection is swapped for the family's
// canonical delete copy BEFORE the rethrow (console.error still carries the
// ORIGINAL error), and the swap rides OUTSIDE the logError gate exactly as
// the save funnel's does. Server errors keep their verbatim messages on
// every leg (non-transport byte-identity). Same all-mocks deterministic rig
// as the template.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEntityManagement } from './useEntityManagement.js';

// The canonical delete copy, pinned as a LITERAL on purpose: the hook keeps
// DELETE_FAILED_COPY module-private so the planner rigs' factory mocks of
// this module (which provide `useEntityManagement` only) see zero export-
// surface change.
const DELETE_FAILED_COPY = 'Delete failed — nothing was deleted. Try again.';

describe('useEntityManagement deleteItem transport-failure funnel', () => {
  const campaignName = 'test-campaign';

  const render = (deleteFn, options = {}) =>
    renderHook(() =>
      useEntityManagement(
        campaignName,
        { load: vi.fn(), save: vi.fn(), delete: deleteFn },
        { responseKey: 'factions', loadOnMount: false, ...options }
      )
    );

  let consoleError;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rethrows the plain copy instead of the raw "Failed to fetch" string', async () => {
    const raw = new TypeError('Failed to fetch');
    const { result } = render(vi.fn().mockRejectedValue(raw));

    const rethrown = await act(async () => {
      try {
        await result.current.deleteItem('f1');
        return null;
      } catch (error) {
        return error;
      }
    });

    expect(rethrown).not.toBe(raw);
    expect(rethrown.message).toBe(DELETE_FAILED_COPY);
    expect(rethrown.message).not.toMatch(/Failed to fetch/);
    expect(rethrown.cause).toBe(raw);
  });

  it('logs the ORIGINAL transport error console-side before the swap', async () => {
    const raw = new TypeError('Failed to fetch');
    const { result } = render(vi.fn().mockRejectedValue(raw));

    await act(async () => {
      await result.current.deleteItem('f1').catch(() => {});
    });

    expect(consoleError).toHaveBeenCalledWith('Failed to delete factions:', raw);
  });

  it('an aborted delete (AbortError) gets the same plain copy', async () => {
    const aborted = Object.assign(new Error('The user aborted a request.'), {
      name: 'AbortError',
    });
    const { result } = render(vi.fn().mockRejectedValue(aborted));

    await expect(
      act(async () => {
        await result.current.deleteItem('f1');
      })
    ).rejects.toThrow(DELETE_FAILED_COPY);
  });

  it('a server 4xx Error keeps its verbatim message (no swap — non-transport byte-identity)', async () => {
    const server = new Error('The note could not be found');
    const { result } = render(vi.fn().mockRejectedValue(server));

    await expect(
      act(async () => {
        await result.current.deleteItem('f1');
      })
    ).rejects.toThrow('The note could not be found');
  });

  it('a non-Error rejection passes through untouched (the predicate is narrow: transport face only)', async () => {
    const { result } = render(vi.fn().mockRejectedValue('boom'));

    await expect(
      act(async () => {
        await result.current.deleteItem('f1');
      })
    ).rejects.toBe('boom');
  });

  it('logError:false (all six planner panels) still swaps — the transform rides OUTSIDE the log gate — with zero console lines', async () => {
    const raw = new TypeError('Failed to fetch');
    const { result } = render(vi.fn().mockRejectedValue(raw), {
      logError: false,
    });

    await expect(
      act(async () => {
        await result.current.deleteItem('f1');
      })
    ).rejects.toThrow(DELETE_FAILED_COPY);

    expect(consoleError).not.toHaveBeenCalled();
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:28:37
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
// every leg (non-transport byte-identity). Trimmed 2026-12-27 improve pass
// to the faces this layer uniquely owns: the swap+cause and console-
// original halves consolidated into ONE parameterized test over both
// transport predicate faces (mirroring the save sibling's 2026-12-26
// trim), and the server-4xx verbatim test removed as redundant with the
// sibling useEntityManagement.test.js "rethrows without reloading when the
// delete fails" (same non-transport pass-through branch, plus the
// no-reload pin). The surviving faces have NO unit-level sibling because
// plainDeleteError is module-private: the AbortError predicate face
// (parameterized below), the non-Error pass-through, and the
// logError:false swap-outside-gate (the Factions e2e single-log rig is a
// different lane — there the SERVICE owns one console line; this pins the
// FUNNEL logs zero while still swapping). The 'Failed to delete factions:'
// console template is delegated to this suite by the sibling
// useEntityManagement.test.js log-message census, so it is pinned here.
// Same all-mocks deterministic rig as the template.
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

  // Both transport faces of plainDeleteError's predicate (fetch TypeError /
  // AbortError) must swap identically. The banner renders err.message
  // verbatim, so the exact-copy assertion subsumes "no raw transport text
  // escapes": that copy is the only string the banner can show.
  it.each([
    ['fetch TypeError', new TypeError('Failed to fetch')],
    ['AbortError', Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' })],
  ])('a transport rejection (%s) is swapped for the plain delete copy — original preserved on cause and logged console-side', async (_label, raw) => {
    const { result } = render(vi.fn().mockRejectedValue(raw));

    const rethrown = await act(async () => {
      try {
        await result.current.deleteItem('f1');
        return null;
      } catch (error) {
        return error;
      }
    });

    expect(rethrown.message).toBe(DELETE_FAILED_COPY);
    expect(rethrown.cause).toBe(raw);
    expect(consoleError).toHaveBeenCalledWith('Failed to delete factions:', raw);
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
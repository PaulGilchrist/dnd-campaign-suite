// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:52:14
// Transport-failure lane of the shared useEntityManagement save funnel
// (trimmed 2026-12-26 improve pass to the one face only this layer owns):
// the planner banners render err.message verbatim, so saveItems must swap an
// aborted/failed fetch for the plain-English SAVE_FAILED_COPY BEFORE
// rethrowing, while console.error still carries the ORIGINAL raw error under
// the lane-honest template. One consolidated test pins both halves of that
// single behavior. Faces removed as redundant, with their surviving pins:
// the plainSaveError predicate branches (AbortError / "Load failed" swap;
// server-Error, flagged-conflict and non-Error pass-through) in
// services/ui/saveErrorCopy.test.js; the hook-level verbatim rethrow of a
// non-transport Error + no-reload and the handled-409 silence in the sibling
// useEntityManagement.test.js; the production logError:false face (swap rides
// OUTSIDE the log gate, raw string out of the DOM, exactly one service-owned
// console line) end-to-end over the REAL hook + REAL service in
// components/factions/Factions.save-error-single-log.test.jsx. Same all-mocks
// deterministic rig.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEntityManagement } from './useEntityManagement.js';
import { SAVE_FAILED_COPY } from '../services/ui/saveErrorCopy.js';

describe('useEntityManagement saveItems transport-failure funnel', () => {
  const campaignName = 'test-campaign';

  const render = (save) =>
    renderHook(() =>
      useEntityManagement(
        campaignName,
        { load: vi.fn(), save, delete: vi.fn() },
        { responseKey: 'factions', loadOnMount: false }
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

  it('a transport-failed save logs the ORIGINAL error console-side and rethrows the plain copy with the raw error on cause', async () => {
    const raw = new TypeError('Failed to fetch');
    const { result } = render(vi.fn().mockRejectedValue(raw));

    const rethrown = await act(async () => {
      try {
        await result.current.saveItems([{ id: 'f1' }]);
        return null;
      } catch (error) {
        return error;
      }
    });

    // The banner renders err.message verbatim: the plain copy must escape,
    // never the raw transport string, and the original rides on cause.
    expect(rethrown).not.toBe(raw);
    expect(rethrown.message).toBe(SAVE_FAILED_COPY);
    expect(rethrown.message).not.toMatch(/Failed to fetch/);
    expect(rethrown.cause).toBe(raw);
    // Console side keeps the ORIGINAL error under the responseKey template
    // (the save+responseKey log lane delegated to this suite by the sibling
    // useEntityManagement.test.js census).
    expect(consoleError).toHaveBeenCalledWith('Failed to save factions:', raw);
  });
});

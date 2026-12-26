// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
// Transport-failure lane of the shared useEntityManagement save funnel
// (improve 2026-12-05 run AR): the planner banners render err.message
// verbatim, so saveItems must swap an aborted/failed fetch for the
// plain-English SAVE_FAILED_COPY BEFORE rethrowing, while console.error
// still carries the ORIGINAL raw error. Server copy and flagged 409
// conflicts pass through untouched (behavior pinned in the sibling
// useEntityManagement.test.js suite). Same all-mocks deterministic rig.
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

  it('rethrows the plain copy instead of the raw "Failed to fetch" string', async () => {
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

    expect(rethrown).not.toBe(raw);
    expect(rethrown.message).toBe(SAVE_FAILED_COPY);
    expect(rethrown.message).not.toMatch(/Failed to fetch/);
    expect(rethrown.cause).toBe(raw);
  });

  it('logs the ORIGINAL transport error console-side before the swap', async () => {
    const raw = new TypeError('Failed to fetch');
    const { result } = render(vi.fn().mockRejectedValue(raw));

    await act(async () => {
      await result.current.saveItems([]).catch(() => {});
    });

    expect(consoleError).toHaveBeenCalledWith('Failed to save factions:', raw);
  });

  it('an aborted save (AbortError) gets the same plain copy', async () => {
    const aborted = Object.assign(new Error('The user aborted a request.'), {
      name: 'AbortError',
    });
    const { result } = render(vi.fn().mockRejectedValue(aborted));

    await expect(
      act(async () => {
        await result.current.saveItems([]);
      })
    ).rejects.toThrow(SAVE_FAILED_COPY);
  });

  it('a server 4xx Error keeps its verbatim message (no swap)', async () => {
    const server = new Error('A faction with that name already exists');
    const { result } = render(vi.fn().mockRejectedValue(server));

    await expect(
      act(async () => {
        await result.current.saveItems([]);
      })
    ).rejects.toThrow('A faction with that name already exists');
  });

  it('a flagged 409 conflict rethrows the SAME object with conflict intact', async () => {
    const conflict = Object.assign(
      new Error('changed elsewhere — it was NOT saved.'),
      { conflict: true }
    );
    const { result } = render(vi.fn().mockRejectedValue(conflict));

    const rethrown = await act(async () => {
      try {
        await result.current.saveItems([]);
        return null;
      } catch (error) {
        return error;
      }
    });

    expect(rethrown).toBe(conflict);
    expect(rethrown.conflict).toBe(true);
  });
});

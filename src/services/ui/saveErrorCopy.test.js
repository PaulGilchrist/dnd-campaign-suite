// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
// Unit pins for the planner save-failure copy funnel (improve 2026-12-05 run
// AR): a transport-level failure must never render its raw "Failed to fetch"
// string — plain-English copy swaps in, the original rides on `cause`, and
// server-authored 4xx/5xx copy + flagged 409 conflicts pass through verbatim.
// Pure module: no fetch, timers, or randomness here.
import { describe, it, expect } from 'vitest';
import { SAVE_FAILED_COPY, plainSaveError } from './saveErrorCopy.js';

describe('saveErrorCopy', () => {
  describe('plainSaveError', () => {
    it('swaps the fetch-reject TypeError for the plain copy, preserving the original on cause', () => {
      const original = new TypeError('Failed to fetch');

      const result = plainSaveError(original);

      expect(result).not.toBe(original);
      expect(result.message).toBe(SAVE_FAILED_COPY);
      expect(result.message).not.toMatch(/Failed to fetch/);
      expect(result.cause).toBe(original);
    });

    it('swaps the Safari "Load failed" variant and an AbortError the same way', () => {
      expect(plainSaveError(new TypeError('Load failed')).message).toBe(SAVE_FAILED_COPY);

      const aborted = Object.assign(
        new Error('The user aborted a request.'),
        { name: 'AbortError' }
      );
      expect(plainSaveError(aborted).message).toBe(SAVE_FAILED_COPY);
    });

    it('passes a server-side Error (4xx/5xx copy) through verbatim — same object', () => {
      const server = new Error('A faction with that name already exists');

      expect(plainSaveError(server)).toBe(server);
    });

    it('passes a flagged 409 conflict through verbatim even when transport-shaped', () => {
      // Defensive lane: the banner + "Reload list" recovery key off
      // error.conflict and render the server copy verbatim, so a conflict
      // must never be swallowed by the plain copy.
      const conflict = Object.assign(new TypeError('Failed to fetch'), {
        conflict: true,
      });

      expect(plainSaveError(conflict)).toBe(conflict);
    });

    it('passes non-Error throwables through untouched', () => {
      expect(plainSaveError('boom')).toBe('boom');
      expect(plainSaveError(undefined)).toBeUndefined();
      expect(plainSaveError(null)).toBeNull();
    });
  });
});

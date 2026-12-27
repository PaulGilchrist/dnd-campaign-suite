// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:54:55
// Unit pins for the planner save-failure copy funnel (improve 2026-12-05 run
// AR; consolidated 2026-12-26 improve pass to the three branches the
// predicate actually has): a transport-level failure must never render its
// raw "Failed to fetch" string — plain-English copy swaps in, the original
// rides on `cause`; server-authored 4xx/5xx copy, flagged 409 conflicts and
// non-Error throwables pass through verbatim. The sibling
// useEntityManagement.plain-save-error.test.js owns the hook-level face and
// delegates these predicate branches here. Pure module: no fetch, timers, or
// randomness here.
import { describe, it, expect } from 'vitest';
import { SAVE_FAILED_COPY, plainSaveError } from './saveErrorCopy.js';

describe('saveErrorCopy', () => {
  it('swaps every transport-failure shape for the plain copy, preserving the original on cause', () => {
    // Both predicate disjuncts: a fetch-reject TypeError (Chrome + Safari
    // wordings — the function keys off the type, never the message) and an
    // AbortError.
    const aborted = Object.assign(new Error('The user aborted a request.'), {
      name: 'AbortError',
    });
    for (const original of [
      new TypeError('Failed to fetch'),
      new TypeError('Load failed'),
      aborted,
    ]) {
      const result = plainSaveError(original);
      expect(result).not.toBe(original);
      expect(result.message).toBe(SAVE_FAILED_COPY);
      expect(result.message).not.toMatch(/Failed to fetch/);
      expect(result.cause).toBe(original);
    }
  });

  it('passes server-side Errors and non-Error throwables through untouched — same value', () => {
    // Same !isTransportFailure branch: a server 4xx/5xx message must render
    // verbatim, and null/undefined pin the optional-chaining guard.
    const server = new Error('A faction with that name already exists');
    expect(plainSaveError(server)).toBe(server);
    expect(plainSaveError('boom')).toBe('boom');
    expect(plainSaveError(undefined)).toBeUndefined();
    expect(plainSaveError(null)).toBeNull();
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
});

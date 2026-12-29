import { describe, it, expect, beforeAll, afterAll } from 'vitest';
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:58:20
// Regression lock for bug-spell-overlay-placement-broken-non-secure-origin:
// crypto.randomUUID only exists in secure contexts (HTTPS/localhost). LAN
// players on http://<ip> had it undefined and EVERY overlay placement died
// with "TypeError: crypto.randomUUID is not a function" before any fetch.
// createOverlay() stamps its id through utils.safeUuid(), which must fall
// back to utils.guid() off-secure-context: a full overlay whose id satisfies
// the lane's row-identity law (isValidOverlayId — the same predicate the
// server enforces), with no session collisions across placements.
// Sibling split: SpellOverlay.test.js pins the secure-context branch (spies
// on randomUUID); src/services/ui/utils.test.js pins guid()'s v4 shape and
// per-call uniqueness — so no UUID-format regex is repeated here.
import { createOverlay, isValidOverlayId } from './SpellOverlay.js';

const originalRandomUUID = crypto.randomUUID;

const simulateNonSecureOrigin = () => {
  Object.defineProperty(crypto, 'randomUUID', {
    value: undefined,
    configurable: true,
    writable: true,
  });
};

const restoreSecureContext = () => {
  Object.defineProperty(crypto, 'randomUUID', {
    value: originalRandomUUID,
    configurable: true,
    writable: true,
  });
};

describe('createOverlay on a non-secure origin (crypto.randomUUID undefined)', () => {
  beforeAll(simulateNonSecureOrigin);
  afterAll(restoreSecureContext);

  it('places a full overlay without throwing — id satisfies the row-identity law, no collisions', () => {
    // Precondition: the crash-prone context is genuinely simulated.
    expect(crypto.randomUUID).toBeUndefined();

    let overlay;
    expect(() => {
      overlay = createOverlay('sphere', 7, 9);
    }).not.toThrow();
    expect(overlay.shape).toBe('sphere');
    expect(overlay.startGridX).toBe(7);
    expect(overlay.startGridY).toBe(9);
    expect(overlay.angle).toBe(0);
    expect(overlay.radiusFt).toBe(20);
    // The id law the server enforces on every overlay row (non-empty string,
    // blank-rejecting) — the fallback id must clear it, not just exist.
    expect(isValidOverlayId(overlay.id)).toBe(true);

    // 50 placements → 50 distinct ids (no session collisions off-secure-context).
    const ids = new Set();
    for (let i = 0; i < 50; i++) {
      ids.add(createOverlay('cylinder', i, 0).id);
    }
    expect(ids.size).toBe(50);
  });
});
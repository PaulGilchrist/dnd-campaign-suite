// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-30
/**
 * banishment QUINTET lane #1873 — GAP-complement over the exported predicates
 * of banishmentHandler.js. Canonical homes for predicate internals are the
 * dedicated lanes (per the seam map in banishmentHandler.edge-cases.test.js):
 *  - isBanishmentBlocked L29-45 → #1874 (live gate; consumers verified at
 *        attackBlockers.js L10, blockChecks.js L149, attackRollHousekeeping.js L12).
 *
 * W7 RETIRED TWIN (owner ruling W7=A 2026-11-30, trapped-check sweep): the
 * dead export isCreatureTrappedInBanishment (L20-23 at flag time — zero
 * non-test callers repo-wide, unused inside its own module) was DELETED, and
 * with it its export-only test lanes: the dedicated #1875 file was removed
 * whole, and this lane's 'isCreatureTrappedInBanishment (complements #1875)'
 * describe + the predicate leg of the store-read contract went with it
 * (retirement of pins testing a deleted export = deletion completion). The
 * #1875 TRUE-leg judgement did not block this: the export's tests were its
 * only consumers, so the pins retired with it by owner law, not coverage
 * arithmetic. The getBanishmentEffects store-read contract below now rides
 * the sole surviving predicate, isBanishmentBlocked (same shared helper).
 *
 * This lane keeps ONLY what #1874 does not pin (coverage-diff 2026-10-16,
 * trimmed for the W7 deletion):
 *  - shared getBanishmentEffects store-read contract: exact-key read of
 *        campaign:targetEffects, pure read (never writes), and the `|| []`
 *        null-store guard — untested through the predicate in #1874;
 *  - falsy-arg short-circuit ORDER of isBanishmentBlocked (returns before the
 *        store read) plus the '' empty-string arm (#1874 uses null/undefined
 *        only);
 *  - non-banishment noise in the store: filter can never make an attack
 *        blocked (length-0-after-filter) — #1874 never feeds non-banishment
 *        effects.
 *
 * Turn-based: pure read predicates, no timers, no game-state writes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

import { isBanishmentBlocked } from './banishmentHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

describe('banishmentHandler helpers (gaps beyond #1874)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getBanishmentEffects store-read contract (shared via the surviving predicate)', () => {
    it('reads campaign:targetEffects exactly, once per predicate call, and never writes', () => {
      getRuntimeValue.mockReturnValue([]);

      expect(isBanishmentBlocked('Wizard', 'Goblin')).toBe(false);
      expect(isBanishmentBlocked('Orc', 'Troll')).toBe(false);

      expect(getRuntimeValue).toHaveBeenCalledTimes(2);
      expect(getRuntimeValue).toHaveBeenNthCalledWith(1, 'campaign', 'targetEffects');
      expect(getRuntimeValue).toHaveBeenNthCalledWith(2, 'campaign', 'targetEffects');
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('null runtime store falls back to [] via || [] — predicate reports false without throwing', () => {
      getRuntimeValue.mockReturnValue(null);

      expect(isBanishmentBlocked('Wizard', 'Goblin')).toBe(false);
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('isBanishmentBlocked (complements #1874)', () => {
    it('empty-string attacker or target short-circuits BEFORE the store read (L30)', () => {
      getRuntimeValue.mockReturnValue([
        { effect: 'banishment', target: 'Goblin', source: 'Caster' },
      ]);

      expect(isBanishmentBlocked('', 'Goblin')).toBe(false);
      expect(isBanishmentBlocked('Wizard', '')).toBe(false);
      expect(getRuntimeValue).not.toHaveBeenCalled();
    });

    it('non-banishment noise in the store can never block an attack (length-0 after filter, L32)', () => {
      getRuntimeValue.mockReturnValue([
        { effect: 'slowed', target: 'Goblin', source: 'Caster' },
        { effect: 'banished-ish', target: 'Wizard', source: 'Caster' },
      ]);

      expect(isBanishmentBlocked('Wizard', 'Goblin')).toBe(false);
    });
  });
});

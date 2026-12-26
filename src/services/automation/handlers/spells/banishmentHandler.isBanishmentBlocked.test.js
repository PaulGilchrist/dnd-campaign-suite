// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * Canonical home for isBanishmentBlocked (banishmentHandler.js) — the demiplane
 * gate. Live consumers re-verified at source 2026-12-11:
 *  - hooks/combat/attackBlockers.js — attack blocker table;
 *  - services/rules/spells/spellCastService/execution/blockChecks.js — spell-cast
 *        gate (passes campaignName; the gate must IGNORE it — campaign-global read);
 *  - services/combat/steps/attackRollHousekeeping.js — pipeline blocker table.
 *
 * Contract pinned here: falsy/empty attacker or target short-circuits false BEFORE
 * the store read; exact-key campaign:targetEffects read, pure (never writes), with
 * a `|| []` null guard; only effect==='banishment' rows count (exact match); strict
 * === name matching; blocks unless neither side is trapped, or both are trapped by
 * a shared caster source (same demiplane). A multi-banishment attacker unblocks on
 * ANY source shared with the target's, and its source list is attacker-scoped.
 *
 * Sibling lanes: seam map in banishmentHandler.edge-cases.test.js; #1873
 * helpers.test.js is fully subsumed by this file (redundancy reported to the
 * orchestrator 2026-12-11, not touched from here).
 *
 * Turn-based: pure read predicate over the runtime store — no timers, no writes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

import { isBanishmentBlocked } from './banishmentHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const te = (target, source) => ({ effect: 'banishment', target, source });

// Would-block-if-read for the canonical ('Caster', 'Goblin') pair: both trapped,
// no shared source. A false result alongside getRuntimeValue.not.toHaveBeenCalled()
// therefore proves the short-circuit, not a happy-store accident.
const wouldBlockStore = [te('Caster', 'Caster'), te('Goblin', 'OtherCaster')];

describe('banishmentHandler.isBanishmentBlocked', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('falsy or empty-string attacker/target returns false before any store read', () => {
    getRuntimeValue.mockReturnValue(wouldBlockStore);

    for (const missing of [null, undefined, '']) {
      expect(isBanishmentBlocked(missing, 'Goblin')).toBe(false);
      expect(isBanishmentBlocked('Caster', missing)).toBe(false);
    }
    expect(getRuntimeValue).not.toHaveBeenCalled();
  });

  describe('store-read contract', () => {
    it('reads campaign:targetEffects exactly once, ignores the campaignName arg, never writes', () => {
      getRuntimeValue.mockReturnValue([]);

      expect(isBanishmentBlocked('Caster', 'Goblin', 'some-campaign')).toBe(false);

      expect(getRuntimeValue).toHaveBeenCalledExactlyOnceWith('campaign', 'targetEffects');
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('null store falls back to [] — false without throwing', () => {
      getRuntimeValue.mockReturnValue(null);

      expect(isBanishmentBlocked('Caster', 'Goblin')).toBe(false);
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('non-banishment effects never block (exact effect match)', () => {
      // Sources deliberately differ: if the effect filter were dropped or loosened,
      // both sides would read as trapped by different casters and the gate would
      // return true — so this fixture fails on filter removal/loosening, not just
      // on a wrong filter.
      getRuntimeValue.mockReturnValue([
        { effect: 'slowed', target: 'Caster', source: 'OtherCaster' },
        { effect: 'banished-ish', target: 'Goblin', source: 'ThirdCaster' },
      ]);

      expect(isBanishmentBlocked('Caster', 'Goblin')).toBe(false);
    });
  });

  describe('block matrix', () => {
    it.each([
      ['neither side trapped — an unrelated banishment never blocks', [te('Orc', 'Caster')], false],
      // Near-miss spellings and lowercase 'caster' must not trap either side.
      ['near-miss names and case never trap (strict === matching)', [te('Goblins', 'Caster'), te('caster', 'Caster')], false],
      ['attacker trapped, target free blocks', [te('Caster', 'Caster')], true],
      ['target trapped, attacker free blocks', [te('Goblin', 'Caster')], true],
      ['both trapped by the same caster — same demiplane, allowed', [te('Caster', 'Caster'), te('Goblin', 'Caster')], false],
      ['both trapped by different casters blocks', [te('Caster', 'OtherCaster'), te('Goblin', 'Caster')], true],
      ['attacker banished twice, one source shared with target — allowed', [te('Caster', 'Caster'), te('Caster', 'OtherCaster'), te('Goblin', 'Caster')], false],
      ['attacker banished twice, no source shared — blocks (source list is attacker-scoped)', [te('Caster', 'A'), te('Caster', 'B'), te('Goblin', 'Caster')], true],
    ])('%s', (_desc, store, expected) => {
      getRuntimeValue.mockReturnValue(store);

      expect(isBanishmentBlocked('Caster', 'Goblin')).toBe(expected);
    });
  });
});
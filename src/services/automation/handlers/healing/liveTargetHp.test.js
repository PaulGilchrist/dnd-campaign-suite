// @maintained-by-ai 2026-11-13
//
// ── liveTargetHp.js — chooser HP precedence (bucket-first / row-fallback) ──
// Locks the EH 2026-11-13 cs-row-staleness fix face: heal writes commit to the
// bucket `currentHitPoints` and never move the combatSummary row, so the heal
// target-choosers (collectTouchTargets + healingPoolHandler scan) must display
// the BUCKET value whenever available, with the cs row used ONLY as fallback.
// Monster rows have no runtime HP keys at all (playbook §80) — their fallback
// leg IS the canonical display.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

import { resolveLiveTargetHp, reanchorTargetsToLiveBoard, markDeadHealTargets } from './liveTargetHp.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

const staleRow = { name: 'Fighting_Rogue', type: 'player', currentHp: 100, maxHp: 100 };

describe('resolveLiveTargetHp — bucket-first / row-fallback precedence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('bucket currentHitPoints + hitPoints win over the stale combatSummary row', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'currentHitPoints') return 134;
      if (key === 'hitPoints') return 143;
      return null;
    });

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 134, maxHp: 143 });
    expect(getRuntimeValue).toHaveBeenCalledWith('Fighting_Rogue', 'currentHitPoints');
    expect(getRuntimeValue).toHaveBeenCalledWith('Fighting_Rogue', 'hitPoints');
  });

  it('missing bucket (null) falls back to the row values', () => {
    getRuntimeValue.mockReturnValue(null);

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 100, maxHp: 100 });
  });

  it('empty-string bucket is treated as no data (row fallback, never NaN)', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'currentHitPoints' ? '' : null));

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 100, maxHp: 100 });
  });

  it('non-numeric current with NO bucket max coerces the row fallback; numeric strings coerce', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'currentHitPoints') return 'not-hp';
      return null;
    });

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 100, maxHp: 100 });

    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'currentHitPoints') return '90';
      if (key === 'hitPoints') return '143';
      return null;
    });

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 90, maxHp: 143 });
  });

  it('resolves per-field: bucket current with row max when only the current key exists', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'currentHitPoints' ? 90 : null));

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 90, maxHp: 100 });
  });

  // bug-heal-picker-interleaved-hp-pair-fakes-wound-row (2026-12-04): the
  // max-only interleave direction. A bucket holding ONLY `hitPoints` (the
  // CharSheet mount seed / a thinned whole-bucket POST) over a stale 1/1
  // skeleton cs row must NOT paint `1 of 143 HP (1%)` on a full-HP character
  // — no HP fact renders (both halves null → hasHpValues/cue skip to bare
  // `Select <Name>`).
  it('max-only bucket (hitPoints without currentHitPoints) suppresses the whole pair', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'hitPoints' ? 143 : null));
    const skeletonRow = { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 };

    expect(resolveLiveTargetHp(skeletonRow)).toEqual({ currentHp: null, maxHp: null });
  });

  it('empty-string current over a real bucket max also suppresses (same no-truth class)', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'currentHitPoints' ? '' : 143));

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: null, maxHp: null });
  });

  it('non-numeric current over a real bucket max suppresses rather than mixing in the stale row', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'currentHitPoints') return 'not-hp';
      if (key === 'hitPoints') return '143';
      return null;
    });

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: null, maxHp: null });
  });

  it('monster row (no runtime HP keys ever) keeps the combatSummary truth', () => {
    getRuntimeValue.mockReturnValue(null);
    const bandit = { name: 'Bandit 1', type: 'monster', currentHp: 1, maxHp: 11 };

    expect(resolveLiveTargetHp(bandit)).toEqual({ currentHp: 1, maxHp: 11 });
  });
});

describe('reanchorTargetsToLiveBoard — max-only interleave degrades to the bare-name face', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('name-only candidate over a skeleton row with a thin max-only bucket gains NO HP pair', () => {
    getCombatSummary.mockReturnValue({
      creatures: [{ name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 }],
    });
    getRuntimeValue.mockImplementation((name, key) => (key === 'hitPoints' ? 143 : null));

    expect(reanchorTargetsToLiveBoard([{ name: 'AasimarTest', type: 'creature' }], 'test-campaign'))
      .toEqual([expect.objectContaining({
        name: 'AasimarTest',
        currentHp: undefined,
        maxHp: undefined,
      })]);
  });

  it('control — honest bucket pair still re-anchors the candidate HP', () => {
    getCombatSummary.mockReturnValue({
      creatures: [{ name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 }],
    });
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'currentHitPoints') return 60;
      if (key === 'hitPoints') return 143;
      return null;
    });

    expect(reanchorTargetsToLiveBoard([{ name: 'AasimarTest', type: 'creature' }], 'test-campaign'))
      .toEqual([{ name: 'AasimarTest', type: 'creature', currentHp: 60, maxHp: 143 }]);
  });
});

describe('markDeadHealTargets / reanchorTargetsToLiveBoard — dead-row stamp (bug-heal-lanes-revive-dead-creatures)', () => {
  // Heal producers get the picker cue from this leaf: candidates whose LIVE
  // row is dead-to-healing gain `dead: true` (the modal renders them
  // disabled); living and row-less candidates stay byte-identical.
  it('stamps ONLY dead candidates; living/row-less candidates stay byte-identical', () => {
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'Goblin', type: 'npc', currentHp: 0, maxHp: 7 },
        { name: 'Wolf', type: 'npc', currentHp: 3, maxHp: 11 },
      ],
    });
    getRuntimeValue.mockReturnValue(null);

    expect(markDeadHealTargets([
      { name: 'Goblin', type: 'creature' },
      { name: 'Wolf', type: 'creature' },
      { name: 'Absent', type: 'creature' },
    ], 'test-campaign')).toEqual([
      { name: 'Goblin', type: 'creature', dead: true },
      { name: 'Wolf', type: 'creature' },
      { name: 'Absent', type: 'creature' },
    ]);
  });

  it('dying 0-HP PC (no isDead latch) is NOT stamped — Healing Word must still wake them', () => {
    getCombatSummary.mockReturnValue({
      creatures: [{ name: 'AasimarTest', type: 'player', maxHp: 143 }],
    });
    getRuntimeValue.mockImplementation((name, key) => (key === 'currentHitPoints' ? 0 : null));

    expect(markDeadHealTargets([{ name: 'AasimarTest', type: 'creature' }], 'test-campaign'))
      .toEqual([{ name: 'AasimarTest', type: 'creature' }]);
  });

  it('isDead-latched PC is stamped dead-to-healing', () => {
    getCombatSummary.mockReturnValue({
      creatures: [{ name: 'AasimarTest', type: 'player', maxHp: 143 }],
    });
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'isDead') return 1;
      if (key === 'currentHitPoints') return 0;
      return null;
    });

    expect(markDeadHealTargets([{ name: 'AasimarTest', type: 'creature' }], 'test-campaign'))
      .toEqual([{ name: 'AasimarTest', type: 'creature', dead: true }]);
  });

  it('no cached board → list stands unchanged (honest name-only face)', () => {
    getCombatSummary.mockReturnValue(null);
    const targets = [{ name: 'Goblin', type: 'creature' }];
    expect(markDeadHealTargets(targets, 'test-campaign')).toBe(targets);
  });

  it('reanchorTargetsToLiveBoard folds the stamp onto its HP re-anchor', () => {
    getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Goblin', type: 'npc', currentHp: 0, maxHp: 7 }],
    });
    getRuntimeValue.mockReturnValue(null);

    expect(reanchorTargetsToLiveBoard([{ name: 'Goblin', type: 'creature' }], 'test-campaign'))
      .toEqual([{ name: 'Goblin', type: 'creature', currentHp: 0, maxHp: 7, dead: true }]);
  });
});

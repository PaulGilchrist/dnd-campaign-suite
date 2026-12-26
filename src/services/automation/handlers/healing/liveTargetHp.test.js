// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
//
// ── liveTargetHp.js — chooser HP precedence (bucket-first / row-fallback) ──
// Canonical DIRECT coverage of this leaf (healingPoolHandler.test.js delegates
// precedence semantics here). Heal writes commit to the bucket
// `currentHitPoints` and never move the combatSummary row, so the heal target-
// choosers must display the BUCKET value whenever available, with the cs row
// used ONLY as fallback. Monster rows have no runtime HP keys at all
// (playbook §80) — their fallback leg IS the canonical display.
// Owned elsewhere, NOT re-pinned here: healTargetIsDead verdicts
// (services/shared/hpModifier.test.js), the consumer render face of the
// interleave law (SecondaryTargetModal.interleaved-hp-pair.test.jsx), revive
// lane HP truth (services/shared/reviveTargetHp.test.js).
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
// The mount-baked 1/1 skeleton row the picker re-anchors onto (interleave bug).
const skeletonRow = { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 };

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

  it('degenerate bucket values degrade honestly: ""/non-numeric → row fallback, numeric strings coerce', () => {
    // '' is the app's "no data" fingerprint, never a rendered NaN.
    getRuntimeValue.mockImplementation((name, key) => (key === 'currentHitPoints' ? '' : null));
    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 100, maxHp: 100 });

    // Non-numeric garbage coerces to null → row fallback.
    getRuntimeValue.mockImplementation((name, key) => (key === 'currentHitPoints' ? 'not-hp' : null));
    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 100, maxHp: 100 });

    // Numeric strings ARE data — coerced, not discarded.
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'currentHitPoints') return '90';
      if (key === 'hitPoints') return '143';
      return null;
    });
    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 90, maxHp: 143 });
  });

  it('thin {currentHitPoints}-only bucket resolves per-field: bucket current + row max', () => {
    // Mirror law: a thin current-only bucket must tolerate a missing max —
    // the honest `60 of 112` dwell face rides this leg.
    getRuntimeValue.mockImplementation((name, key) => (key === 'currentHitPoints' ? 90 : null));

    expect(resolveLiveTargetHp(staleRow)).toEqual({ currentHp: 90, maxHp: 100 });
  });

  // bug-heal-picker-interleaved-hp-pair-fakes-wound-row (2026-12-04): a bucket
  // carrying `hitPoints` WITHOUT a usable `currentHitPoints` over a stale 1/1
  // skeleton row must NOT paint `1 of 143 HP (1%)` on a full-HP character —
  // ANY non-data current (absent, '', non-numeric) suppresses the WHOLE pair
  // (both halves null → consumers degrade to the bare `Select <Name>` face).
  it('max-only interleave suppresses the whole pair for every non-data current', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'hitPoints' ? 143 : null));
    expect(resolveLiveTargetHp(skeletonRow)).toEqual({ currentHp: null, maxHp: null });

    getRuntimeValue.mockImplementation((name, key) => (key === 'currentHitPoints' ? '' : 143));
    expect(resolveLiveTargetHp(skeletonRow)).toEqual({ currentHp: null, maxHp: null });

    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'currentHitPoints') return 'not-hp';
      if (key === 'hitPoints') return '143';
      return null;
    });
    expect(resolveLiveTargetHp(skeletonRow)).toEqual({ currentHp: null, maxHp: null });
  });

  it('monster row (no runtime HP keys ever) keeps the combatSummary truth', () => {
    getRuntimeValue.mockReturnValue(null);
    const bandit = { name: 'Bandit 1', type: 'monster', currentHp: 1, maxHp: 11 };

    expect(resolveLiveTargetHp(bandit)).toEqual({ currentHp: 1, maxHp: 11 });
  });
});

describe('reanchorTargetsToLiveBoard — bucket-first HP re-anchor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('honest bucket pair re-anchors the candidate HP over the stale row', () => {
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

describe('markDeadHealTargets — dead-row stamp (bug-heal-lanes-revive-dead-creatures)', () => {
  // Heal producers get the picker cue from this leaf: candidates whose LIVE
  // row is dead-to-healing gain `dead: true` (the modal renders them disabled);
  // living and row-less candidates stay byte-identical. The verdict itself
  // (healTargetIsDead) is owned by hpModifier.test.js — pinned here only as
  // the stamp lane wires it (monster + player legs).
  beforeEach(() => {
    vi.clearAllMocks();
  });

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

  it('player leg: a dying 0-HP PC is NOT stamped (Healing Word wakes them); an isDead-latched PC is', () => {
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'DyingPC', type: 'player', maxHp: 143 },
        { name: 'LatchedPC', type: 'player', maxHp: 143 },
      ],
    });
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'currentHitPoints') return 0;
      if (key === 'isDead' && name === 'LatchedPC') return 1;
      return null;
    });

    expect(markDeadHealTargets([
      { name: 'DyingPC', type: 'creature' },
      { name: 'LatchedPC', type: 'creature' },
    ], 'test-campaign')).toEqual([
      { name: 'DyingPC', type: 'creature' },
      { name: 'LatchedPC', type: 'creature', dead: true },
    ]);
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
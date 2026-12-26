// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Base lane: the hook's mount contract (idle pending state) and the
// isBonusSorcerer metamagic gate only. Behaviour lanes own the paths:
// castClick, attackClick, aoeClick, confirm, skip, modalRouting,
// s293-unpaid-refusal — and those lanes DRIVE all four returned handlers
// (confirm/skip/castClick/attackClick each exercise theirs), so this file
// pins no API shape of its own.
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useActionSpellMetamagic, foldAttackRollFlags } from './useActionSpellMetamagic.js';
import {
  makeHookProps,
  makePlayerStats,
  makeNonSorcererStats,
  setupBeforeEach,
} from './useActionSpellMetamagic.test-utils.js';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
  executeSpellCast: vi.fn(() => Promise.resolve(null)),
}));

describe('useActionSpellMetamagic (base)', () => {
  setupBeforeEach();

  // Every mount starts idle (pendingActionMetamagic null — the metamagic
  // chooser must never show before a click), across all class faces; the
  // class-less case also proves the `playerStats.class?.name` gate reads
  // honestly (undefined, never a crash) for a character with no class.
  it.each([
    ['Sorcerer', makePlayerStats(), true],
    ['Wizard', makeNonSorcererStats(), false],
    ['class-less character', { name: 'TestChar' }, false],
  ])('mounts idle (pendingActionMetamagic null) — isBonusSorcerer gate: %s → %s', (_label, playerStats, expected) => {
    const { result } = renderHook(() =>
      useActionSpellMetamagic(makeHookProps({ playerStats })),
    );

    expect(result.current.pendingActionMetamagic).toBeNull();
    expect(result.current.isBonusSorcerer).toBe(expected);
  });
});

// PP127 carrier-helper reuse (owner ruling 2026-12-19 [2] — hub-side fold):
// foldAttackRollFlags — #868's landed carrier helper — is exported so the
// roll-decision hub (noSavePath.js) can APPLY the delivered carrier through
// it (reuse, never re-implement). This pin owns the EXPORT contract itself:
// the hub's import fails loudly if the export is removed, but ONLY this pin
// catches a fork-and-delete (helper inlined into the hub, export dropped) —
// the owner ruling's "reuse, never re-implement" clause. The fold's
// BEHAVIOR gates are pinned where it runs: noSavePath.test.js (hub fold
// faces + the no-carrier T1 falsifier) and attackClick.test.js (#868
// hit-chip parity, CLA-230/CLA-216 carriers). The absent-carrier passthrough
// faces below are the production shapes: noSavePath.js delivers null with no
// provider; the hook's buildCtx can yield undefined.
describe('PP127 carrier-helper reuse — foldAttackRollFlags export', () => {
  it('stays exported for the hub reuse — an absent carrier passes metaCtx through byte-identical', () => {
    expect(typeof foldAttackRollFlags).toBe('function');
    expect(foldAttackRollFlags(null, { slotLevel: 3 })).toEqual({ slotLevel: 3 });
    expect(foldAttackRollFlags(undefined, { slotLevel: 3 })).toEqual({ slotLevel: 3 });
  });
});

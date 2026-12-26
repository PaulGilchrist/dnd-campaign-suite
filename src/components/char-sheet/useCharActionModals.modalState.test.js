// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useCharActionModals from './useCharActionModals.js';

// This lane owns the setModalState contract in useCharActionModals.js:
// falsy clears all state to {}, truthy shallow-merges ({...prev, ...updates} —
// wholesale key replacement, never deep merge). Return shape + sub-hook arg
// pins live in useCharActionModals.integration.test.js; setModalState ref-
// stability and the pipeline-pause store args are pinned in
// useCharActionModals.additional.test.js — not restated here.
// No function-updater test lives here on purpose: spreading a function yields
// no own enumerable props (JS language trivia, not app behavior) and no caller
// passes a function — see the falsy-classes comment below for the same pruning
// logic applied to it.each rows.

// Sub-hook mocks are required: the real modules pull in the combat pipeline /
// runtime-store import graph. Each mock supplies every key the hook destructures
// (honest mocks), generated fresh per mount.
vi.mock('./useAttackDamageResolution.js', () => ({
  default: vi.fn(() => ({
    resolveAttackDamage: vi.fn(),
    resumeAttackPipeline: vi.fn(),
    proceedWithDamage: vi.fn(),
    handleAttackRiderManeuverUse: vi.fn(),
    handleAttackRiderManeuverSkip: vi.fn(),
  })),
}));

vi.mock('./useModalHandlers.js', () => ({
  default: vi.fn(() => ({
    handleMasteryClose: vi.fn(),
    handleWeaponMasteryChoice: vi.fn(),
    handleDivineFuryDamageType: vi.fn(),
    handleDivineFurySkip: vi.fn(),
    handleGenericDamageTypeChoice: vi.fn(),
    handleGenericDamageTypeSkip: vi.fn(),
    handleDamageTypeModifierChoice: vi.fn(),
    handleDamageTypeModifierSkip: vi.fn(),
    handleElementalStrikesChoice: vi.fn(),
    handleElementalStrikesSkip: vi.fn(),
    handleEnhancedUnarmedChoice: vi.fn(),
    handleEnhancedUnarmedSkip: vi.fn(),
    handleFeatureChoiceConfirm: vi.fn(),
    handleFeatureChoiceSkip: vi.fn(),
    handleConstellationSelect: vi.fn(),
    handleFlurryOfBlowsConfirm: vi.fn(),
    handleFlurryOfBlowsSkip: vi.fn(),
    handleFlurryElementalStrikesChoice: vi.fn(),
    handleFlurryElementalStrikesSkip: vi.fn(),
    handleOpenHandFromFlurryConfirm: vi.fn(),
    handleOpenHandFromFlurrySkip: vi.fn(),
  })),
}));

vi.mock('../../hooks/combat/useCombatSuperiorityModal.js', () => ({
  useCombatSuperiorityModal: vi.fn(() => ({
    combatSuperiorityModal: null,
    setCombatSuperiorityModal: vi.fn(),
    handleCombatSuperiorityConfirm: vi.fn(),
    handleCombatSuperiorityReopenSelection: vi.fn(),
  })),
}));

// The hook only reads [pendingDamage, setPendingDamage] for 'pipeline-pause';
// no pendingDamage behavior is exercised in this lane (its pin belongs to
// additional.test.js), so the mock returns the default with a no-op setter.
vi.mock('../../hooks/runtime/useSyncedState.js', () => ({
  useSyncedState: vi.fn((_characterKey, _key, defaultValue) => [defaultValue, vi.fn()]),
}));

const makeArgs = () => ({
  playerStats: { name: 'TestCharacter', class: { name: 'Fighter' } },
  campaignName: 'test-campaign',
  mapName: null,
  popupHtml: null,
  setPopupHtml: vi.fn(),
  rollDamage: vi.fn(),
  rollAttack: vi.fn(),
  buildCtx: vi.fn(() => Promise.resolve({})),
  buildCtxSync: vi.fn(() => ({})),
  setTacticalMasterModal: vi.fn(),
});

const mount = () => renderHook(() => useCharActionModals(makeArgs()));

describe('useCharActionModals — setModalState contract', () => {
  it('initial state is {} and each update shallow-merges: preserves untouched keys, replaces overwritten keys wholesale (no deep merge), adds new keys, retains explicit nulls, and treats {} as a no-op', () => {
    const { result } = mount();
    expect(result.current.modalState).toEqual({});

    act(() => {
      result.current.setModalState({
        constellation: { name: 'Archer' },
        divineFuryChoice: { type: 'Radiant' },
        damageTypeChoice: { types: ['Fire', 'Cold'] },
      });
    });
    act(() => {
      result.current.setModalState({
        divineFuryChoice: { pending: true },
        damageTypeChoice: null,
        featureChoice: { id: 'battle-spirit' },
      });
    });
    // byte-exact: constellation untouched (accumulation), divineFuryChoice fully
    // replaced — 'Radiant' must be gone (a lodash merge would keep it),
    // damageTypeChoice:null kept as a key (consumers truthiness-test it),
    // featureChoice added.
    expect(result.current.modalState).toEqual({
      constellation: { name: 'Archer' },
      divineFuryChoice: { pending: true },
      damageTypeChoice: null,
      featureChoice: { id: 'battle-spirit' },
    });

    // {} is truthy — it merges as a no-op rather than clearing.
    act(() => {
      result.current.setModalState({});
    });
    expect(result.current.modalState).toEqual({
      constellation: { name: 'Archer' },
      divineFuryChoice: { pending: true },
      damageTypeChoice: null,
      featureChoice: { id: 'battle-spirit' },
    });
  });

  // One row per falsy CLASS, not per falsy value: every falsy value takes the
  // identical `!updates` branch, so null (canonical clear), undefined (the
  // omitted-argument caller) and one non-nullish falsy ('' — catches `=== null`
  // / `== null` narrowing) pin the whole branch. false/0 add no discrimination.
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['empty string', ''],
  ])('clears all accumulated state when called with %s', (_label, falsyValue) => {
    const { result } = mount();
    act(() => {
      result.current.setModalState({
        divineFuryChoice: { type: 'Radiant' },
        damageTypeChoice: { types: ['Fire'] },
      });
    });
    act(() => {
      result.current.setModalState(falsyValue);
    });
    expect(result.current.modalState).toEqual({});
  });
});

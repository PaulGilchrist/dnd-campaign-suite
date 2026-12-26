// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// #564 cfClearPending root-cause surgery — DOUBLE-PRESS regression pin.
// The confirm/skip flow keeps a "pending chooser" record. Before the surgery
// the clear was STATE-ONLY (functional updater) while the fast-path guard read
// the render-lagged ref mirror — a second press arriving before the re-render
// still saw the armed record and re-committed. Worst face: the metamagic
// Skip button (double-press = the spell casts TWICE). The surgery makes every
// writer (setPending + the ONE canonical clearPending) advance the ref
// SYNCHRONOUSLY at call time; state stays purely the re-render trigger;
// getPending reads the ref. Its [pendingOps] dep is intentionally UNUSED in
// the body — it exists purely as the identity-churn signal the two-stage
// stage-arming effects ride (useTwoStageHandlers.js:101-117, deps
// [getPending, ...]); gate-two-stage.test.js exercises those flows but does
// NOT pin the dep identity (the old ":299" citation is stale — do not trust
// it; useConfirmableFlow.js:226-228's comment carries the same drift).
// Faces pinned here (mutant-proven: reverting the ref advance inside
// clearPending turns A/B/C RED; restoring turns them GREEN):
//  (A) metamagic Skip same-tick double-press (#520-M5 handler form) →
//      exactly ONE prepareSpellCast/onExecute — the worst-face guard law;
//  (B) metamagic Confirm same-tick double-press → ONE payment pair
//      (spendSorceryPoints + logMetamagicUse) + ONE prepare + ONE onExecute;
//  (C) paid-chooser (createSkipHandler) double-skip → exactly ONE refund
//      pair + ONE spell row;
//  (D) control: same-tick setPending → getPending sees the arm — the only
//      pin of the ref-synchronous WRITE half (A/B/C arm across act() seams
//      and would pass a render-time ref sync).
// Owned elsewhere — do not duplicate here:
//  - the popup Escape→onSkip listener wiring (single dispatch):
//    components/char-sheet/popups/MetamagicPopup.test.jsx ("skips only via
//    Escape or Cast Without Metamagic — overlay clicks are inert");
//  - the unpaid double-skip zero-write control: a second unpaid press is
//    refused by the !slotConsumed gate EVEN with a broken clear, so it is
//    non-discriminating for this law — the unpaid-skip law itself is pinned
//    with the byte-exhaustive census by
//    useConfirmableFlow.skip-paid-gate.test.js and the gate-armed sweep by
//    useSpellMetamagicFlow.skip.test.js;
//  - paid skip refund BYTES (single press):
//    useConfirmableFlow.skip-paid-gate.test.js;
//  - no-pending misfire guards: useSpellMetamagicFlow.handler-guards.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useConfirmableFlow } from './useConfirmableFlow.js';
import { useMetamagicHandler } from './useSpellMetamagicFlow/useMetamagicHandler.js';
import { spendSorceryPoints, logMetamagicUse } from './useMetamagic.js';
import { addEntry } from '../../services/ui/logService.js';
import { setRuntimeValue } from '../runtime/useRuntimeState.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';

const CAMPAIGN = 'test-campaign';
const playerStats = { name: 'Test_Sorcerer', class: { name: 'Sorcerer' }, level: 6 };

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Slot ledger: available = 3 at every level (skip-paid-gate idiom) — a refund
// is observable as setRuntimeValue(name, 'spell_slots_level_N', 4, campaign).
vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(async (spell) => ({ modifiedSpell: spell, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./useMetamagic.js', () => ({
  getMaxSorceryPoints: vi.fn(() => 6),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
}));

// Wiring per useSpellMetamagicFlow/index.js:16-19 — the REAL useConfirmableFlow
// feeds the REAL useMetamagicHandler (cfClearPending + getPending + onExecute).
function useWiredFlow(onExecute) {
  const { setPending, getPending, createConfirmHandler, createSkipHandler, clearPending } =
    useConfirmableFlow(playerStats, CAMPAIGN);
  const { handleConfirm, handleSkip } =
    useMetamagicHandler({ playerStats, campaignName: CAMPAIGN, cfClearPending: clearPending, getPending, onExecute });
  return { setPending, getPending, createConfirmHandler, createSkipHandler, clearPending, handleConfirm, handleSkip };
}

const makeMetamagicPending = (overrides = {}) => ({
  spell: { name: 'Chromatic Orb', level: 1 },
  spellName: 'Chromatic Orb',
  spellLevel: 1,
  castingTime: '1 action',
  _metaCtx: {},
  ...overrides,
});

describe('useConfirmableFlow — #564 double-press (ref-synchronous cfClearPending)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('(A) metamagic Skip same-tick double-press: exactly ONE prepareSpellCast + ONE onExecute', async () => {
    const onExecute = vi.fn();
    const { result } = renderHook(() => useWiredFlow(onExecute));
    act(() => {
      result.current.setPending('metamagic', makeMetamagicPending());
    });

    // #520-M5 handler-level form: two SYNCHRONOUS presses inside one act — the
    // second lands before any re-render can refresh the (now retired) mirror.
    await act(async () => {
      result.current.handleSkip();
      result.current.handleSkip();
    });

    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(result.current.getPending('metamagic')).toBeNull();
  });

  it('(B) metamagic Confirm same-tick double-press: ONE spend + ONE log + ONE prepare + ONE onExecute', async () => {
    const onExecute = vi.fn();
    const { result } = renderHook(() => useWiredFlow(onExecute));
    act(() => {
      result.current.setPending('metamagic', makeMetamagicPending());
    });

    const payload = { options: ['Quickened Spell'], totalCost: 2, psionicActive: false, twinTarget: null };
    await act(async () => {
      result.current.handleConfirm(payload);
      result.current.handleConfirm(payload);
    });

    // cost > 0 face: the payment pair (spendSorceryPoints + logMetamagicUse)
    // and the execution hand-off each land EXACTLY once.
    expect(spendSorceryPoints).toHaveBeenCalledTimes(1);
    expect(spendSorceryPoints).toHaveBeenCalledWith(playerStats.name, 2, CAMPAIGN, 6);
    expect(logMetamagicUse).toHaveBeenCalledTimes(1);
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(result.current.getPending('metamagic')).toBeNull();
  });

  it('(C) paid-chooser double-skip: exactly ONE refund + ONE spell row', () => {
    const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
    act(() => {
      result.current.setPending('cureWounds', {
        spellName: 'Cure Wounds',
        spell: { name: 'Cure Wounds', level: 1 },
        spellLevel: 1,
        castingTime: '1 action',
        creatureTargets: ['AasimarTest'],
        slotConsumed: true, // the confirm-lane pay seam already stamped it
      });
    });
    const skip = result.current.createSkipHandler('cureWounds', (pending) => pending.creatureTargets);

    act(() => {
      skip();
      skip();
    });

    // The refund pair (cast row + slot rollback 3→4) lands EXACTLY once — the
    // second same-tick press is refused by the guard at the cleared ref.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls[0][1]).toEqual(expect.objectContaining({
      type: 'spell',
      spellName: 'Cure Wounds',
    }));
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Test_Sorcerer', 'spell_slots_level_1', 4, CAMPAIGN);
    expect(result.current.getPending('cureWounds')).toBeNull();
  });

  it('(D) control: same-tick setPending → getPending sees the arm (ref-synchronous write)', () => {
    const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
    const pending = makeMetamagicPending();

    act(() => {
      result.current.setPending('metamagic', pending);
      // No re-render has happened yet inside this synchronous block — the OLD
      // render-lagged mirror read {} here; the ref must already carry the arm.
      expect(result.current.getPending('metamagic')).toBe(pending);
    });
  });
});
// @maintained-by-ai 2026-12-19: 2026-12-19
// #564 cfClearPending root-cause surgery — DOUBLE-PRESS regression pin
// (Wave 4 ruling (b), fixpass#785 §4 corrected plan; re-dispatched as #787):
// the confirm/skip flow keeps a "pending chooser" record. Before the surgery
// the clear was STATE-ONLY (functional updater) while the fast-path guard read
// the render-lagged ref mirror — a second press arriving before the re-render
// still saw the armed record and re-committed. Worst face: the metamagic
// Skip button (double-press = the spell casts TWICE). The surgery makes every
// writer (setPending + the ONE canonical clearPending) advance the ref
// SYNCHRONOUSLY at call time; state stays purely the re-render trigger.
// getPending keeps its [pendingOps] dep — the two-stage stage-arming effects
// (useTwoStageHandlers.js:51-67) ride that identity churn (pinned by
// useSpellMetamagicFlow.gate-two-stage.test.js:299); only the BODY reads the
// ref now. Faces: (A) metamagic Skip same-tick double-press — handler-level
// (#520-M5 form) AND the raw-dispatchEvent DOM face through MetamagicPopup's
// native Escape listener (:141-147) → exactly ONE prepareSpellCast/onExecute;
// (B) metamagic Confirm same-tick double-press → ONE payment/execute (+ONE
// spendSorceryPoints/logMetamagicUse at cost>0); (C) paid-chooser double-skip
// → exactly ONE refund + ONE spell row; (D) control: unpaid double-skip →
// zero writes (the unpaid-skip law survives); (E) control: same-tick
// setPending → getPending sees the arm (the ref-synchronous write half).
// Mutant-proven both directions: reverting the ref advance inside clearPending
// turns A/B/C RED; restoring turns them GREEN.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderHook, render, act } from '@testing-library/react';
import { useConfirmableFlow } from './useConfirmableFlow.js';
import { useMetamagicHandler } from './useSpellMetamagicFlow/useMetamagicHandler.js';
import MetamagicPopup from '../../components/char-sheet/popups/MetamagicPopup.jsx';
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

// MetamagicPopup DOM face (A2): no options → NoOptionsView, but the native
// Escape listener (MetamagicPopup.jsx:141-147) registers BEFORE the early
// return, so the raw-dispatchEvent face exercises the real listener.
vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  getPreCastOptions: vi.fn(() => []),
  getMaxMetamagicPerSpell: vi.fn(() => 1),
  computeMetamagicCost: vi.fn(() => ({ totalCost: 0, waivedName: null })),
  hasArcaneApotheosis: vi.fn(() => false),
  consumeArcaneApotheosisWaiver: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

vi.mock('../../services/combat/creaturePresence.js', () => ({
  isCreaturePresent: vi.fn(() => true),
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

  it('(A1) metamagic Skip same-tick double-press: exactly ONE prepareSpellCast + ONE onExecute', async () => {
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

  it('(A2) metamagic Skip via the popup Escape listener, two same-tick dispatchEvents: exactly ONE onExecute', async () => {
    const onExecute = vi.fn();
    const { result } = renderHook(() => useWiredFlow(onExecute));
    act(() => {
      result.current.setPending('metamagic', makeMetamagicPending());
    });

    render(React.createElement(MetamagicPopup, {
      spell: { name: 'Chromatic Orb', level: 1 },
      playerStats,
      campaignName: CAMPAIGN,
      onConfirm: vi.fn(),
      onSkip: result.current.handleSkip,
    }));

    // Raw DOM face: two keydown dispatches with NO flush between them — the
    // native listener fires onSkip() twice inside one synchronous block,
    // exactly like a stuck/echoed Escape keypress on the real Skip button.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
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

  it('(D) control: unpaid double-skip writes NOTHING (the unpaid-skip law survives the surgery)', () => {
    const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
    act(() => {
      result.current.setPending('revivify', {
        spellName: 'Revivify',
        spell: { name: 'Revivify', level: 3 },
        spellLevel: 3,
        castingTime: '1 action',
        creatureTargets: ['AasimarTest'],
        // NO slotConsumed — the gated chooser arms UNPAID.
      });
    });
    const skip = result.current.createSkipHandler('revivify', (pending) => pending.creatureTargets);

    act(() => {
      skip();
      skip();
    });

    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(result.current.getPending('revivify')).toBeNull();
  });

  it('(E) control: same-tick setPending → getPending sees the arm (ref-synchronous write)', () => {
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

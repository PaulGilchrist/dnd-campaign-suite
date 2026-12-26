// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CharActionModals.jsx HOST wiring for two modal lanes (the modal components
// are mocked to minimal doubles — their own behavior lives in modals/**):
// 1. attackRiderModal plain close — clears the modal, refreshes target effects
//    exactly once, does NOT resume the attack pipeline for non-resuming
//    actions (the resume family has its own *-resume.test.jsx files).
// 2. openHandFromFlurry — renders the target at currentIndex; confirm passes
//    { optionName, characters } AND returns the dispatch promise; close skips;
//    both refresh; neither lane unmounts the queue (the hook owns that).
//
// Covered elsewhere (NOT duplicated here):
// - shieldBashModal, quiveringPalmModal close → modal-closes-2.test.jsx
// - openHandTechniqueModal close → CharActionModals.handler-callbacks.test.jsx
// - Stalker's Flurry / Charger / Cunning Strike resume-on-close → *-resume.test.jsx
// - openHandFromFlurry handler logic (queue advance, roster gate, latch)
//   → useModalHandlers-flurry.test.js

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';

// ── Minimal mocks — only the modals actually rendered by these tests ──

vi.mock('./modals/shared/AttackRiderModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return (
      <div data-testid="attack-rider-modal">
        <button data-testid="attack-rider-close" onClick={onClose}>Close</button>
      </div>
    );
  },
}));
// The mock records what the host's onConfirm prop RETURNS (fixpass#510): the
// wrapper must pass the dispatch promise through so the modal's catch can
// consume the host's reject — a discarded promise re-wedges the committed
// face on the error path. The modal test's own onConfirm mock cannot catch a
// wrapper regression, so this file pins the routing end.
const { ohHostCapture } = vi.hoisted(() => ({ ohHostCapture: {} }));

vi.mock('./modals/OpenHandTechniqueModal.jsx', () => ({
  default: function TestModal({ onClose, onConfirm, targetName, saveDc }) {
    return (
      <div data-testid="open-hand-technique-modal">
        <span data-testid="open-hand-target">{targetName}</span>
        <span data-testid="open-hand-save-dc">{saveDc}</span>
        <button data-testid="open-hand-close" onClick={onClose}>Close</button>
        <button data-testid="open-hand-confirm" onClick={() => { ohHostCapture.confirmReturn = onConfirm('grappled'); }}>Grapple</button>
      </div>
    );
  },
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/automation/common/healingRoll.js', () => ({
  logHealingToSSE: vi.fn(),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ── Tests ──

describe('CharActionModals — modal close handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    // Failure-safe spy cleanup (a mid-test assertion failure must not leak
    // the window.dispatchEvent spy into later tests).
    vi.restoreAllMocks();
  });

  it('closes attackRiderModal, refreshes target effects exactly once, and does not resume the pipeline for a plain action', () => {
    const setModalState = vi.fn();
    const resumeAttackPipeline = vi.fn();
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    render(
      <CharActionModals
        {...createBaseProps({ resumeAttackPipeline })}
        modalState={{ attackRiderModal: { action: { name: 'Test Attack' } } }}
        setModalState={setModalState}
      />
    );
    fireEvent.click(screen.getByTestId('attack-rider-close'));
    // Exactly one modalState write (the clear) — a plain close must not open
    // another modal or write extra keys.
    expect(setModalState).toHaveBeenCalledTimes(1);
    expect(setModalState).toHaveBeenCalledWith({ attackRiderModal: null });
    // Close is the app-wide signal that target effects changed — exactly one
    // dispatch, so downstream listeners don't double-refresh.
    const refreshes = dispatchSpy.mock.calls
      .map(([event]) => event.type)
      .filter(type => type === 'target-effects-updated');
    expect(refreshes).toHaveLength(1);
    // Only resume-capable riders (Stalker's Flurry, Charger, Cunning Strike)
    // resume on close — a plain action must leave the pipeline paused state alone.
    expect(resumeAttackPipeline).not.toHaveBeenCalled();
  });

  it('openHandFromFlurry shows the current target; close skips, confirm confirms — both refresh and neither unmounts the queue', () => {
    const handleSkip = vi.fn();
    const dispatchSentinel = Promise.resolve();
    const handleConfirm = vi.fn(() => dispatchSentinel);
    const setModalState = vi.fn();
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    // fixpass#1073 — ruling #34(i): the host threads its `characters` roster
    // through the confirm argument (the useModalHandlers hook has no characters
    // prop) so the handler's Topple→Prone immunity gate can consult the oracle.
    const roster = [{ name: 'Goblin', rules: '2024', immunities: ['Prone'] }];
    render(
      <CharActionModals
        {...createBaseProps({
          handleOpenHandFromFlurrySkip: handleSkip,
          handleOpenHandFromFlurryConfirm: handleConfirm,
          characters: roster,
        })}
        modalState={{
          openHandFromFlurry: {
            targets: [
              { action: {}, playerStats: {}, campaignName: 'test-campaign', targetName: 'Decoy', saveDc: 11 },
              { action: {}, playerStats: {}, campaignName: 'test-campaign', targetName: 'Goblin', saveDc: 15 },
            ],
            currentIndex: 1,
            saveDc: 15,
          },
        }}
        setModalState={setModalState}
      />
    );

    // Modal shows the target at currentIndex, not the first target.
    expect(screen.getByTestId('open-hand-target')).toHaveTextContent('Goblin');
    expect(screen.getByTestId('open-hand-save-dc')).toHaveTextContent('15');

    // Confirm passes the chosen technique option AND the characters roster
    // through to the handler (fixpass#1073 — the #34(i) gate's roster leg).
    fireEvent.click(screen.getByTestId('open-hand-confirm'));
    expect(handleConfirm).toHaveBeenCalledWith({ optionName: 'grappled', characters: roster });
    // The wrapper RETURNS the dispatch promise (fixpass#510): the modal's
    // onConfirm leg awaits it and its catch consumes the host REJECT — a
    // discarded promise re-wedges the committed face on the error path.
    expect(ohHostCapture.confirmReturn).toBe(dispatchSentinel);
    expect(handleSkip).not.toHaveBeenCalled();
    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'target-effects-updated' }));
    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'combat-summary-updated' }));

    // Close declines via the skip handler — and confirm must not fire twice.
    dispatchSpy.mockClear();
    fireEvent.click(screen.getByTestId('open-hand-close'));
    expect(handleSkip).toHaveBeenCalledTimes(1);
    expect(handleConfirm).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'target-effects-updated' }));
    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'combat-summary-updated' }));

    // Neither lane unmounts the queue itself — advancing/clearing targets is
    // the hook's job (useModalHandlers-flurry.test.js); a host-side clear here
    // would destroy the remaining targets mid-flurry. Exactly zero writes.
    expect(setModalState).not.toHaveBeenCalled();
  });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CharActionModals inline-modal wiring tests — behaviors NOT covered elsewhere:
// - BastionOfLaw confirm → handleApply payload flows into setPopupHtml, then
//   modal closes. (Arg routing → secondary-targets.test.jsx; close-on-onClose →
//   same file. This is the only lane asserting the payload→popup display path.
//   The mocked handleApply result rides the REAL handler contract —
//   bastionOfLawHandler.handleApply always resolves { type: 'popup', payload:
//   { type: 'automation_info', … } } (all three return paths), and
//   CharSheet.modals.jsx renderPopup renders that structured face; the earlier
//   string-payload mock pinned a shape production never produces.)
// - moonlightStepFallbackModal full contract IN ONE TEST: metadata render +
//   "Yes, Consume Slot" → confirmTeleport args, popup payload, modal cleared,
//   plus the same-tick double-press latch (fixpass#546: ONE slot consumption,
//   settle-release). The happy-path contract and the latch regression share
//   one mount/click path — split renders added count, not coverage.
// - naturesSanctuaryCreaturesModal isMove title/note/confirmLabel ternary
//   mapping through HealingModals. (Confirm dispatch →
//   target-selection-handlers.test.jsx; skip close → mass-healing-skips.test.jsx.)
// - clockworkCavalcadeRepairModal Repair-confirm click (canonical keeper;
//   title + Cancel-close live in full-rendering.test.jsx).
//
// Consolidated: moonlightStepFallback render+flow+latch merged into one test
// per mounted tree; naturesSanctuary isMove variants parameterized.
// NaturesSanctuary confirm-click removed — byte-identical path to
// target-selection-handlers.test.jsx.
//
// Mocks follow the lane convention: only the modals actually mounted by these
// tests, plus the minimal service set the CharActionModals tree needs at mount.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';

// ── Mocks (all inline due to vi.mock hoisting) ──

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({ getCombatContext: vi.fn().mockResolvedValue(null) }));

vi.mock('./modals/divine/BastionOfLawModal.jsx', () => ({
  default: ({ onClose, onConfirm }) => (
    <div data-testid="bastion-of-law-modal">
      <button data-testid="bastion-confirm" onClick={() => onConfirm(5, 'target')}>Confirm</button>
      <button data-testid="bastion-close" onClick={onClose}>Close</button>
    </div>
  ),
}));
vi.mock('../../services/automation/handlers/class-cleric-paladin/bastionOfLawHandler.js', () => ({
  handle: vi.fn().mockResolvedValue(undefined),
  handleSpendDice: vi.fn().mockResolvedValue(undefined),
  // Real handler contract: every return path resolves { type: 'popup', payload }
  // with a STRUCTURED automation_info payload (bastionOfLawHandler.js) — not HTML.
  handleApply: vi.fn().mockResolvedValue({
    type: 'popup',
    payload: { type: 'automation_info', name: 'Bastion of Law', description: 'Bastion of Law applied.' },
  }),
}));
vi.mock('../../services/automation/handlers/class-warlock/tempTeleportHandler.js', () => ({
  confirmTeleport: vi.fn().mockResolvedValue({ type: 'popup', payload: { name: 'Moonlight Step', description: 'Teleported' } }),
}));
vi.mock('./modals/shared/CreatureSelectionModal.jsx', () => ({
  default: ({ title, note, targets, confirmLabel, onConfirm, onSkip }) => (
    <div data-testid="creature-selection-modal">
      <div data-testid="creature-title">{title}</div>
      {note && <div data-testid="creature-note">{note}</div>}
      {targets.map((t, i) => <label key={i} data-testid={`creature-target-${t.name}`} onClick={() => onConfirm([t.name])}>{t.name}</label>)}
      <button data-testid="creature-confirm" onClick={() => onConfirm(targets.map(t => t.name))}>{confirmLabel}</button>
      <button data-testid="creature-skip" onClick={onSkip}>Skip</button>
    </div>
  ),
}));

// ── Tests ──

describe('CharActionModals — inline modals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays the BastionOfLaw handleApply payload as popup, then closes the modal', async () => {
    const setModalState = vi.fn();
    const setPopupHtml = vi.fn();
    render(<CharActionModals
      {...createBaseProps({ setPopupHtml })}
      modalState={{ bastionOfLawModal: { featureName: 'Bastion', auto: {} } }}
      setModalState={setModalState}
    />);
    fireEvent.click(screen.getByTestId('bastion-confirm'));
    // The handler's structured payload rides through UNMODIFIED into
    // setPopupHtml (CharSheet.modals.jsx renderPopup is what reads the
    // automation_info face).
    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalledWith({
        type: 'automation_info',
        name: 'Bastion of Law',
        description: 'Bastion of Law applied.',
      });
    });
    expect(setModalState).toHaveBeenCalledWith({ bastionOfLawModal: null });
  });

  // fixpass#546 (B-sev-1 member 2): the inline button is UNMOUNT-FIRST
  // (setModalState clears the lane, THEN awaits confirmTeleport) — the
  // same-tick window before React's unmount flush leaves the button rendered
  // and unlatched, so a double-press re-enters confirmTeleport against the
  // stale closure and DOUBLE-CONSUMES the spell slot. The lane-level WeakSet
  // carrier (InlineChoiceModals.jsx, #520 M5 idiom) keyed on the lane state
  // object is the only guard in this window. Mutant-discriminating: without
  // the claim the second press re-dispatches (times(2) legs below). Raw-
  // dispatchEvent shape (#511/#521). The render contract and settle-popup
  // content ride the same mount — one test, no split renders.
  it('moonlightStepFallbackModal: renders the slot-fallback contract; a same-tick double-press consumes ONE slot, the settle popup shows the result, and the claim releases (never wedged)', async () => {
    const { confirmTeleport } = await import('../../services/automation/handlers/class-warlock/tempTeleportHandler.js');
    const setModalState = vi.fn();
    const setPopupHtml = vi.fn();
    const modalData = { action: { name: 'Moonlight Step' }, playerStats: {}, campaignName: 'test-campaign', slotLevel: 2 };
    let resolveTeleport;
    confirmTeleport.mockImplementationOnce(() => new Promise((resolve) => { resolveTeleport = resolve; }));
    render(<CharActionModals
      {...createBaseProps({ setPopupHtml })}
      modalState={{ moonlightStepFallbackModal: modalData }}
      setModalState={setModalState}
    />);

    // Render contract: the fallback prompt, its consume button, and its dismiss.
    expect(screen.getByText(/No Moonlight Step uses remaining/)).toBeInTheDocument();
    expect(screen.getByText('Yes, Consume Slot')).toBeInTheDocument();
    expect(screen.getByText('No')).toBeInTheDocument();

    // Same-tick double-press → ONE dispatch against the lane: exact slot args,
    // one clear. (Second press stands down on the WeakSet claim.)
    const button = screen.getByRole('button', { name: /Yes, Consume Slot/i });
    act(() => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(confirmTeleport).toHaveBeenCalledTimes(1);
    expect(confirmTeleport).toHaveBeenCalledWith(modalData.action, {}, 'test-campaign', false, 2);
    expect(setModalState).toHaveBeenCalledTimes(1);
    expect(setModalState).toHaveBeenCalledWith({ moonlightStepFallbackModal: null });

    // Settle: the popup leg fires once with the confirmTeleport result; the
    // finally released the claim.
    resolveTeleport({ type: 'popup', payload: { name: 'Moonlight Step', description: 'Teleported' } });
    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalledTimes(1);
      const html = setPopupHtml.mock.calls[0][0];
      expect(html).toContain('Moonlight Step');
      expect(html).toContain('Teleported');
    });

    // The claim released on settle — a fresh press against the same lane
    // re-dispatches (never wedged, #510-#512 honest-unlatch law). The host
    // setter is mocked so the button is still mounted here; in production the
    // host unmount is the terminal truth.
    fireEvent.click(button);
    await waitFor(() => {
      expect(confirmTeleport).toHaveBeenCalledTimes(2);
    });
  });

  describe.each([
    {
      isMove: false,
      expectedTitle: "Nature's Sanctuary — Choose Creatures",
      expectedNote: 'Expend 1 Wild Shape use to create the sanctuary.',
      expectedConfirmLabel: 'Create Sanctuary',
    },
    {
      isMove: true,
      expectedTitle: "Nature's Sanctuary (Move) — Choose Creatures",
      expectedNote: 'Existing creatures are pre-selected. Toggle to add or remove creatures.',
      expectedConfirmLabel: 'Move Sanctuary',
    },
  ])('naturesSanctuaryCreaturesModal (isMove: $isMove)', ({ isMove, expectedTitle, expectedNote, expectedConfirmLabel }) => {
    it('maps the isMove ternary to title, note, and confirm label through HealingModals', () => {
      render(<CharActionModals
        {...createBaseProps({ handleNaturesSanctuaryConfirm: vi.fn() })}
        modalState={{ naturesSanctuaryCreaturesModal: { creatureTargets: [{ name: 'Goblin' }], isMove } }}
        setModalState={vi.fn()}
      />);
      expect(screen.getByTestId('creature-title').textContent).toBe(expectedTitle);
      expect(screen.getByTestId('creature-note').textContent).toBe(expectedNote);
      expect(screen.getByTestId('creature-confirm').textContent).toBe(expectedConfirmLabel);
    });
  });

  it('clockworkCavalcadeRepairModal: Repair click invokes handleClockworkCavalcadeRepairConfirm', () => {
    const handler = vi.fn();
    render(<CharActionModals
      {...createBaseProps({ handleClockworkCavalcadeRepairConfirm: handler })}
      modalState={{ clockworkCavalcadeRepairModal: {} }}
      setModalState={vi.fn()}
    />);
    fireEvent.click(screen.getByText('Repair'));
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

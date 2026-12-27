// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:51:16
// ElfisLineageModal isolated lane (fixpass#544 A1 lineage-confirm twins —
// the elfish twin of GnomishLineageModal.test.jsx): the chooser's
// option/cancel faces and the committed latch during the host confirm. The
// host (CharSpecialActions.jsx useLineageConfirms) awaits
// confirmElfisLineage with this modal still open and unmounts LAST — the
// host's `if (!elfishLineageModal) return` guard reads RENDER state, so a
// same-tick second press passed it (double elfish lineage confirm + double
// popup). The latch HELDS: confirmElfisLineage cannot reject (lookup-then-
// sync setRuntimeValue legs only — #519 assessment), so no catch-release pin
// exists (contrast BastionOfLawModal.test.jsx's reject-retry leg).
// Owned elsewhere (do not re-pin here):
// - elfishLineageHandler.test.js — handle()/confirmElfisLineage pins.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ElfisLineageModal from './ElfisLineageModal.jsx';

const playerStats = { name: 'TestCharacter' };
const campaignName = 'test-campaign';

function makePayload() {
  return {
    action: {
      name: 'Elfish Lineage',
      description: 'Choose your elfish lineage.',
      automation: {
        type: 'elfish_lineage',
        options: [
          { name: 'Drow' },
          { name: 'High Elf' },
        ],
      },
    },
    playerStats,
    campaignName,
  };
}

function renderModal(overrides = {}) {
  const handleElfisLineageConfirm = vi.fn().mockResolvedValue(undefined);
  const handleElfisLineageSkip = vi.fn();
  render(
    <ElfisLineageModal
      elfishLineageModal={makePayload()}
      handleElfisLineageConfirm={handleElfisLineageConfirm}
      handleElfisLineageSkip={handleElfisLineageSkip}
      {...overrides}
    />
  );
  return { handleElfisLineageConfirm, handleElfisLineageSkip };
}

const optionButton = (name) => screen.getByRole('button', { name });
const cancelButton = () => screen.getByRole('button', { name: 'Cancel' });

describe('ElfisLineageModal', () => {
  it('renders one button per dispatched option plus Cancel, with no committed note before dispatch', () => {
    renderModal();
    expect(optionButton('Drow')).toBeInTheDocument();
    expect(optionButton('High Elf')).toBeInTheDocument();
    expect(cancelButton()).toBeInTheDocument();
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
  });

  it('cancel closes through the host skip without confirming', () => {
    const { handleElfisLineageConfirm, handleElfisLineageSkip } = renderModal();
    fireEvent.click(cancelButton());
    expect(handleElfisLineageSkip).toHaveBeenCalledTimes(1);
    expect(handleElfisLineageConfirm).not.toHaveBeenCalled();
  });

  // ── Committed latch during dispatch (fixpass#544 A1; ShieldBashChoiceModal
  // #481 family idiom, BastionOfLawModal #517 A2 template): the host
  // useLineageConfirms handler awaits confirmElfisLineage with this modal
  // open and unmounts LAST. The ref guards same-tick re-entry; the state
  // drives every face's disabled + the committed note. HELD: the confirm
  // cannot reject (#519 assessment — no catch-release leg), and on resolve
  // the host unmounts this modal (outside this island), so the committed
  // face is the terminal truth.
  describe('Committed latch during dispatch', () => {
    // Deferred host confirm: models the real apply window — the host's
    // await confirmElfisLineage has NOT resolved yet.
    function deferred() {
      let resolve;
      const promise = new Promise(r => { resolve = r; });
      return { promise, resolve };
    }

    it('same-tick double-press dispatches once, commits every face inert, and holds through the settle', async () => {
      const { promise, resolve } = deferred();
      const handleElfisLineageConfirm = vi.fn(() => promise);
      render(
        <ElfisLineageModal
          elfishLineageModal={makePayload()}
          handleElfisLineageConfirm={handleElfisLineageConfirm}
          handleElfisLineageSkip={vi.fn()}
        />
      );

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state — the ref latch is the only guard in this window.
      // Mutant-discriminating against a disabled-attribute-only fix (#511/#521
      // raw-dispatchEvent shape): without the ref guard the second click
      // re-dispatches (times(2) = DOUBLE elfish lineage confirm + DOUBLE popup).
      // Target is the NON-FIRST option on purpose: the latch scenario is
      // option-agnostic, and pressing 'High Elf' pins the per-button wiring
      // (a hardcoded options[0] mutant would slip past a Drow-only press).
      act(() => {
        const btn = optionButton('High Elf');
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(handleElfisLineageConfirm).toHaveBeenCalledTimes(1);
      expect(handleElfisLineageConfirm).toHaveBeenCalledWith('High Elf', playerStats, campaignName);

      // Committed face: every option + Cancel inert for the whole pending
      // window, plus the family committed-note.
      expect(optionButton('Drow')).toBeDisabled();
      expect(optionButton('High Elf')).toBeDisabled();
      expect(cancelButton()).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the apply window — jsdom fires click even
      // on the disabled button (#528 harness nuance), so this leg bites the
      // ref latch itself: still no second dispatch.
      fireEvent.click(optionButton('High Elf'));
      expect(handleElfisLineageConfirm).toHaveBeenCalledTimes(1);

      // The confirm resolves: the HELD latch survives the settle flush (the
      // host unmount is outside this island) — the committed face is the
      // terminal truth and no further dispatch ever lands.
      await act(async () => {
        resolve(undefined);
      });
      expect(handleElfisLineageConfirm).toHaveBeenCalledTimes(1);
      expect(optionButton('High Elf')).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });
  });
});
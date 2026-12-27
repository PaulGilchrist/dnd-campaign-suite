// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:50:41
// GnomishLineageModal isolated lane (fixpass#544 A1 lineage-confirm twins):
// the chooser's option/cancel faces and the committed latch during the host
// confirm. The host (CharSpecialActions.jsx useLineageConfirms) awaits
// confirmGnomishLineage with this modal still open and unmounts LAST — the
// host's `if (!gnomishLineageModal) return` guard reads RENDER state, so a
// same-tick second press passed it (double lineage confirm + double popup).
// The latch HELDS: confirmGnomishLineage cannot reject (lookup-then-sync
// setRuntimeValue legs only — #519 assessment), so no catch-release pin
// exists (contrast BastionOfLawModal.test.jsx's reject-retry leg).
// Owned elsewhere (do not re-pin here):
// - CharSpecialActions.gnomishLineage.test.jsx — the sheet seam through the
//   REAL modal + REAL handler over the runtime-store mock.
// - gnomishLineageHandler.test.js — handle()/confirmGnomishLineage pins.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import GnomishLineageModal from './GnomishLineageModal.jsx';

const playerStats = { name: 'TestCharacter' };
const campaignName = 'test-campaign';

function makePayload() {
  return {
    action: {
      name: 'Gnomish Lineage',
      description: 'Choose your gnomish lineage.',
      automation: {
        type: 'gnomish_lineage',
        options: [
          { name: 'Forest Gnome' },
          { name: 'Rock Gnome' },
        ],
      },
    },
    playerStats,
    campaignName,
  };
}

function renderModal(overrides = {}) {
  const handleGnomishLineageConfirm = vi.fn().mockResolvedValue(undefined);
  const handleGnomishLineageSkip = vi.fn();
  render(
    <GnomishLineageModal
      gnomishLineageModal={makePayload()}
      handleGnomishLineageConfirm={handleGnomishLineageConfirm}
      handleGnomishLineageSkip={handleGnomishLineageSkip}
      {...overrides}
    />
  );
  return { handleGnomishLineageConfirm, handleGnomishLineageSkip };
}

const optionButton = (name) => screen.getByRole('button', { name });
const cancelButton = () => screen.getByRole('button', { name: 'Cancel' });

describe('GnomishLineageModal', () => {
  it('renders the dispatched description, one button per option plus Cancel, and no committed note before dispatch', () => {
    renderModal();
    // The payload's description actually renders — the content-binding leg
    // (sanitizeHtml path) the sheet-seam test does not assert.
    expect(screen.getByText('Choose your gnomish lineage.')).toBeInTheDocument();
    expect(optionButton('Forest Gnome')).toBeInTheDocument();
    expect(optionButton('Rock Gnome')).toBeInTheDocument();
    expect(cancelButton()).toBeInTheDocument();
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
  });

  it('cancel closes through the host skip without confirming', () => {
    const { handleGnomishLineageConfirm, handleGnomishLineageSkip } = renderModal();
    fireEvent.click(cancelButton());
    expect(handleGnomishLineageSkip).toHaveBeenCalledTimes(1);
    expect(handleGnomishLineageConfirm).not.toHaveBeenCalled();
  });

  // ── Committed latch during dispatch (fixpass#544 A1; ShieldBashChoiceModal
  // #481 family idiom, BastionOfLawModal #517 A2 template): the host
  // useLineageConfirms handler awaits confirmGnomishLineage with this modal
  // open and unmounts LAST. The ref guards same-tick re-entry; the state
  // drives every face's disabled + the committed note. HELD: the confirm
  // cannot reject (#519 assessment — no catch-release leg), and on resolve
  // the host unmounts this modal (outside this island), so the committed
  // face is the terminal truth.
  describe('Committed latch during dispatch', () => {
    // Deferred host confirm: models the real apply window — the host's
    // await confirmGnomishLineage has NOT resolved yet.
    function deferred() {
      let resolve;
      const promise = new Promise(r => { resolve = r; });
      return { promise, resolve };
    }

    it('same-tick double-press dispatches once, commits every face inert, and holds through the settle', async () => {
      const { promise, resolve } = deferred();
      const handleGnomishLineageConfirm = vi.fn(() => promise);
      render(
        <GnomishLineageModal
          gnomishLineageModal={makePayload()}
          handleGnomishLineageConfirm={handleGnomishLineageConfirm}
          handleGnomishLineageSkip={vi.fn()}
        />
      );

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state — the ref latch is the only guard in this window.
      // Mutant-discriminating against a disabled-attribute-only fix (#511/#521
      // raw-dispatchEvent shape): without the ref guard the second click
      // re-dispatches (times(2) = DOUBLE lineage confirm + DOUBLE popup).
      act(() => {
        const btn = optionButton('Forest Gnome');
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(handleGnomishLineageConfirm).toHaveBeenCalledTimes(1);
      expect(handleGnomishLineageConfirm).toHaveBeenCalledWith('Forest Gnome', playerStats, campaignName);

      // Committed face: every option + Cancel inert for the whole pending
      // window, plus the family committed-note.
      expect(optionButton('Forest Gnome')).toBeDisabled();
      expect(optionButton('Rock Gnome')).toBeDisabled();
      expect(cancelButton()).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the apply window — jsdom fires click even
      // on the disabled button (#528 harness nuance), so this leg bites the
      // ref latch itself: still no second dispatch.
      fireEvent.click(optionButton('Forest Gnome'));
      expect(handleGnomishLineageConfirm).toHaveBeenCalledTimes(1);

      // The confirm resolves: the HELD latch survives the settle flush (the
      // host unmount is outside this island) — the committed face is the
      // terminal truth and no further dispatch ever lands.
      await act(async () => {
        resolve(undefined);
      });
      expect(handleGnomishLineageConfirm).toHaveBeenCalledTimes(1);
      expect(optionButton('Forest Gnome')).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });
  });
});
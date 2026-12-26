// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import CreateUndeadModal from './CreateUndeadModal.jsx';

// Single-counter modal: the [1, maxTargets] clamp on one ghoul counter is
// owned here. Multi-creature cap-crossing clamping (zombie⇄skeleton trims)
// and the disabled-at-zero confirm are owned by AnimateDeadModal.test.jsx;
// checkbox target selection, row-disable-at-cap, overlay pre-selection and
// distance badges are owned by shared/CreatureSelectionModal.test.jsx —
// this modal has none of those mechanics (one counter, confirm disabled
// only by the committed latch — no zero-cap disable lane).

// ── Fixtures & helpers ──

function renderModal(overrides) {
  const props = {
    maxTargets: 3,
    onConfirm: vi.fn(),
    onClose: vi.fn(),
    ...(overrides || {}),
  };
  render(<CreateUndeadModal {...props} />);
  return props;
}

function getTotalDisplay() {
  return screen.getByText(/Total creatures:/);
}

function getConfirmButton() {
  return screen.getByRole('button', { name: /Create Undead \(\d+\)/ });
}

// Locate the row's +/- button by its FontAwesome icon, scoped to the row
// containing the creature label (AnimateDeadModal.test.jsx convention).
function adjustButton(dir) {
  const row = screen.getByText('Ghoul(s)').closest('div');
  const btn = within(row)
    .getAllByRole('button')
    .find((b) => b.querySelector(`i.fa-${dir}`));
  if (!btn) throw new Error(`${dir} button for Ghoul not found`);
  return btn;
}

// The count is the only plain-number text node in the creature row.
function countFor() {
  const row = screen.getByText('Ghoul(s)').closest('div');
  return within(row).getByText(/^\d+$/).textContent;
}

// ── Tests ──

describe('CreateUndeadModal', () => {
  // ── Rendering ──

  describe('initial render', () => {
    it('renders header, capacity text, ghoul row, totals, and buttons', () => {
      renderModal({ maxTargets: 5 });
      expect(screen.getByText('Create Undead')).toBeInTheDocument();
      expect(screen.getByText(/You can create up to/)).toHaveTextContent(
        'You can create up to 5 ghoul(s). Choose how many to summon.'
      );
      expect(countFor()).toBe('1');
      expect(getTotalDisplay()).toHaveTextContent('Total creatures: 1 / 5');
      expect(getConfirmButton()).toHaveTextContent('Create Undead (1)');
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });
  });

  // ── Count adjustment ──

  describe('count adjustment', () => {
    it('plus raises the count and minus lowers it; total and confirm label track it', () => {
      renderModal({ maxTargets: 5 });
      fireEvent.click(adjustButton('plus'));
      expect(countFor()).toBe('2');
      expect(getTotalDisplay()).toHaveTextContent('Total creatures: 2 / 5');
      expect(getConfirmButton()).toHaveTextContent('Create Undead (2)');

      fireEvent.click(adjustButton('minus'));
      expect(countFor()).toBe('1');
      expect(getTotalDisplay()).toHaveTextContent('Total creatures: 1 / 5');
      expect(getConfirmButton()).toHaveTextContent('Create Undead (1)');
    });

    it('plus clamps at maxTargets and stays inert past the cap', () => {
      renderModal({ maxTargets: 2 });
      fireEvent.click(adjustButton('plus')); // 1 → 2
      fireEvent.click(adjustButton('plus')); // inert at cap
      fireEvent.click(adjustButton('plus')); // inert at cap
      expect(countFor()).toBe('2');
      expect(getTotalDisplay()).toHaveTextContent('Total creatures: 2 / 2');
      expect(getConfirmButton()).toHaveTextContent('Create Undead (2)');
    });
  });

  // ── Confirm ──

  describe('confirm', () => {
    // One dispatch instance at a NON-initial count (3): catches a hard-coded
    // ghoulCount and a stale mount-time closure. The count-1 dispatch path is
    // pinned by the committed-latch test below; count tracking (1↔2, label +
    // total) is pinned by the count-adjustment tests above.
    it('calls onConfirm once with the exact adjusted ghoulCount', () => {
      const { onConfirm } = renderModal({ maxTargets: 5 });
      fireEvent.click(adjustButton('plus')); // 1 → 2
      fireEvent.click(adjustButton('plus')); // 2 → 3
      expect(countFor()).toBe('3');
      fireEvent.click(getConfirmButton());
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith({ ghoulCount: 3 });
    });
  });

  // ── Committed latch during dispatch (fixpass#531 B1 undead/summon inline
  // trio, the ShieldBashChoiceModal fixpass#481 / #511 / #519 idiom): the
  // confirm dispatches onConfirm, whose host (SummonConfirmationModals)
  // NULLS this modal's state FIRST then awaits confirmCreateUndead — the
  // same-tick window before React flushes the unmount is the double-press
  // exposure (double board write + double log rows). The latch HOLDS:
  // fire-and-forget dispatch, the host await cannot reject (loadMonsters'
  // loader-body catch, the storage.set leg is not even awaited, sync
  // writeTargetEffectsBucket, .catch'd addEntry), so there is no settle
  // this modal could observe to release against.
  describe('Committed latch during dispatch', () => {
    it('same-tick double-press on confirm dispatches once, commits the confirm face inert, and holds', () => {
      const { onConfirm } = renderModal({ maxTargets: 5 });

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state (or flush the host's unmount) — the ref latch is
      // the only guard in this window. Mutant-discriminating against a
      // disabled-attribute-only fix: without the ref guard the second click
      // re-dispatches (times(2)).
      act(() => {
        const confirmBtn = getConfirmButton();
        confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith({ ghoulCount: 1 });

      // Committed face: confirm inert + the family committed-note.
      expect(getConfirmButton()).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the await window — still no second dispatch,
      // and the held latch survives the settle flush (the host unmount is
      // outside this island): the committed face is the terminal truth.
      fireEvent.click(getConfirmButton());
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });
  });

  // ── Cancel / Close ──

  describe('cancel / close', () => {
    it('calls onClose once when Cancel is clicked and never touches onConfirm', () => {
      const { onClose, onConfirm } = renderModal();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();
    });

    it('is inert when clicking the overlay or modal content', () => {
      const { onClose } = renderModal();
      fireEvent.click(document.querySelector('.sp-overlay'));
      fireEvent.click(document.querySelector('.sp-modal'));
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });
  });

  // ── Edge cases ──

  describe('edge cases', () => {
    // Pins current product behaviour: unlike AnimateDeadModal (zero-total
    // disable lane owned by AnimateDeadModal.test.jsx), confirm here has NO
    // zero-cap disable lane — only the committed latch disables it — and the
    // min-1 clamp pins the count at 1 and lets a zero-cap confirm through.
    it('handles maxTargets of 0: min clamp pins the count at 1, confirm enabled and dispatches one ghoul', () => {
      const { onConfirm } = renderModal({ maxTargets: 0 });
      expect(screen.getByText(/You can create up to/)).toHaveTextContent(
        'You can create up to 0 ghoul(s)'
      );
      expect(getTotalDisplay()).toHaveTextContent('Total creatures: 1 / 0');

      // Both controls inert at the zero cap: minus floors at 1, plus cannot
      // exceed maxTargets (the min-1 clamp wins) — the count stays pinned.
      fireEvent.click(adjustButton('minus'));
      fireEvent.click(adjustButton('minus'));
      fireEvent.click(adjustButton('plus'));
      expect(countFor()).toBe('1');

      const confirm = getConfirmButton();
      expect(confirm).toBeEnabled();
      fireEvent.click(confirm);
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith({ ghoulCount: 1 });
    });
  });
});

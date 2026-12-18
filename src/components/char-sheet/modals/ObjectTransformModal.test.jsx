// @maintained-by-ai 2026-12-11
// Latch lane added fixpass#533 B3 (see the Committed latch describe below).
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ObjectTransformModal from './ObjectTransformModal.jsx';

// Catalogue mirrored from OBJECT_TYPES in ObjectTransformModal.jsx — the contract
// of what the modal renders and what each button emits through onConfirm.
const OBJECT_TYPES = [
  { value: 'stone_block', label: 'Stone Block', icon: 'fa-cube' },
  { value: 'iron_chain', label: 'Iron Chain', icon: 'fa-link' },
  { value: 'wooden_crate', label: 'Wooden Crate', icon: 'fa-box' },
  { value: 'iron_bars', label: 'Iron Bars', icon: 'fa-grip-lines' },
  { value: 'glass_vial', label: 'Glass Vial', icon: 'fa-flask' },
  { value: 'leather_book', label: 'Leather Book', icon: 'fa-book' },
  { value: 'bronze_statue', label: 'Bronze Statue', icon: 'fa-monument' },
  { value: 'other', label: 'Other Object', icon: 'fa-circle' },
];

function renderModal() {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  return { ...render(<ObjectTransformModal onConfirm={onConfirm} onCancel={onCancel} />), onConfirm, onCancel };
}

// Type buttons are found by accessible name (their label); the returned button
// carries the 'selected' class — the only visible state signal the component has.
function clickType(label) {
  const btn = screen.getByRole('button', { name: label });
  fireEvent.click(btn);
  return btn;
}

function clickTransform() {
  fireEvent.click(screen.getByRole('button', { name: 'Transform' }));
}

describe('ObjectTransformModal', () => {
  it('renders all 8 object types with icons, Stone Block selected by default, no custom input', () => {
    renderModal();
    OBJECT_TYPES.forEach(({ label, icon }) => {
      const btn = screen.getByRole('button', { name: label });
      expect(btn).toBeInTheDocument();
      expect(btn.querySelector(`i.fa-solid.${icon}`)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Stone Block' })).toHaveClass('selected');
    expect(document.querySelector('.custom-object-input')).not.toBeInTheDocument();
  });

  it.each(OBJECT_TYPES)(
    'selecting $label then Transform confirms $value',
    ({ label, value }) => {
      const { onConfirm } = renderModal();
      clickType(label);
      expect(onConfirm).not.toHaveBeenCalled();
      clickTransform();
      // The confirm value proves the click selected the type. 'other' with an
      // empty custom input falls back to 'Stone Block'.
      expect(onConfirm).toHaveBeenCalledWith(value === 'other' ? 'Stone Block' : value);
    },
  );

  it('shows custom input when Other Object is selected and hides it when switching away', () => {
    renderModal();
    clickType('Other Object');
    expect(document.querySelector('.custom-object-input input')).toBeInTheDocument();
    expect(clickType('Stone Block')).toHaveClass('selected');
    expect(document.querySelector('.custom-object-input')).not.toBeInTheDocument();
  });

  it('confirms trimmed custom text (internal spaces kept) when Other Object has input', () => {
    const { onConfirm } = renderModal();
    clickType('Other Object');
    fireEvent.change(document.querySelector('.custom-object-input input'), {
      target: { value: '  Ancient Rune Stone  ' },
    });
    clickTransform();
    expect(onConfirm).toHaveBeenCalledWith('Ancient Rune Stone');
  });

  it('cancels via the Cancel button and Escape; unmount removes the Escape listener', () => {
    const { onCancel, unmount } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('stays open when the overlay or modal body is clicked', () => {
    const { onCancel } = renderModal();
    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));
    expect(onCancel).not.toHaveBeenCalled();
    expect(document.querySelector('.sp-modal')).toBeInTheDocument();
  });

  // ── Committed latch during dispatch (fixpass#533 B3 — #481 family idiom,
  // the PolymorphSelectionModal fixpass#532 B2 sibling shape: the SAME
  // CharSheet.modals.jsx unmount-first lane — setPopupHtml(null) FIRST, then
  // fire-and-forget the dispatch. The same-tick window between the click and
  // React's unmount flush is the double-press exposure (double
  // applyObjectTransform — double save_result log row + double
  // caster-concentration arm). The pins are the #511/#521
  // mutant-discriminating shape: a disabled-attribute-only fix fails the raw-
  // dispatchEvent leg (jsdom fires onClick on raw-dispatched clicks even to
  // disabled buttons — the second click re-dispatches → times(2)); a
  // ref-only fix fails the disabled-face leg. The latch HOLDS: fire-and-forget
  // dispatch, the host unmounts BEFORE the dispatch call, and no settle is
  // observable to release against — no catch-release, no release leg, no
  // scoped reset (the host unmounts this modal, never re-renders it in place).
  describe('Committed latch during dispatch', () => {
    it('same-tick double-press on Transform dispatches once, commits both footer faces inert, and holds', () => {
      const { onConfirm } = renderModal();

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state — the ref latch is the only guard in this window.
      act(() => {
        const btn = screen.getByRole('button', { name: 'Transform' });
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith('stone_block');

      // Committed face: BOTH footer faces inert (the held-latch unmount-first
      // shape — the window is terminal) + the family committed-note.
      expect(screen.getByRole('button', { name: 'Transform' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the window — still no second dispatch, and
      // the held latch survives the flush (the host unmount is outside this
      // island): the committed face is the terminal truth.
      fireEvent.click(screen.getByRole('button', { name: 'Transform' }));
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });

    it('Escape stays live during the committed window — the zero-write close lane', () => {
      const { onConfirm, onCancel } = renderModal();

      act(() => {
        screen.getByRole('button', { name: 'Transform' }).dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);

      // The keyboard close lane never dispatches: Escape closes even after the
      // commit (the host's onCancel is the already-nulled setPopupHtml during
      // the window — zero dispatch exposure).
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });
});

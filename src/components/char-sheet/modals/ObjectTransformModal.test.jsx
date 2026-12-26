// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ObjectTransformModal — the True Polymorph object-form picker (CharSheet.modals.jsx
// true_polymorph_object lane). Every sibling CharSheet.* test mocks this modal
// wholesale (host wiring only), so the modal's OWN behavior lives here: the type
// catalogue + default selection, the select→Transform dispatch contract (incl. the
// 'other' custom-text trim/fallback), the close lanes (Cancel / Escape / listener
// cleanup; the backdrop never closes), and the committed latch during dispatch
// (fixpass#533 B3, #481 family idiom).
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ObjectTransformModal from './ObjectTransformModal.jsx';

// Catalogue mirrored from OBJECT_TYPES in ObjectTransformModal.jsx — the contract
// of what the modal renders and what each button emits through onConfirm.
const OBJECT_TYPES = [
  { value: 'stone_block', label: 'Stone Block' },
  { value: 'iron_chain', label: 'Iron Chain' },
  { value: 'wooden_crate', label: 'Wooden Crate' },
  { value: 'iron_bars', label: 'Iron Bars' },
  { value: 'glass_vial', label: 'Glass Vial' },
  { value: 'leather_book', label: 'Leather Book' },
  { value: 'bronze_statue', label: 'Bronze Statue' },
  { value: 'other', label: 'Other Object' },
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

// The custom-text input is found by its placeholder (accessible), not by class.
function queryCustomInput() {
  return screen.queryByPlaceholderText('Enter object description...');
}

describe('ObjectTransformModal', () => {
  it('renders all 8 object types (each with an icon), Stone Block selected by default — an immediate Transform confirms stone_block', () => {
    const { onConfirm } = renderModal();
    OBJECT_TYPES.forEach(({ label }) => {
      const btn = screen.getByRole('button', { name: label });
      expect(btn.querySelector('i.fa-solid')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Stone Block' })).toHaveClass('selected');
    expect(queryCustomInput()).not.toBeInTheDocument();
    // The default selection is behavior, not just a class: confirming without
    // touching the grid dispatches the default type.
    clickTransform();
    expect(onConfirm).toHaveBeenCalledWith('stone_block');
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
    expect(queryCustomInput()).toBeInTheDocument();
    expect(clickType('Stone Block')).toHaveClass('selected');
    expect(queryCustomInput()).not.toBeInTheDocument();
  });

  it('confirms trimmed custom text (internal spaces kept) when Other Object has input', () => {
    const { onConfirm } = renderModal();
    clickType('Other Object');
    fireEvent.change(screen.getByPlaceholderText('Enter object description...'), {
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

  it('stays open when the overlay backdrop or the modal body is clicked', () => {
    const { onCancel } = renderModal();
    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(screen.getByText('Creature into Object'));
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByText('Creature into Object')).toBeInTheDocument();
  });

  // ── Committed latch during dispatch (fixpass#533 B3 — #481 family idiom;
  // PolymorphSelectionModal fixpass#532 B2 sibling shape): onConfirm's host
  // (CharSheet.modals.jsx true_polymorph_object) runs setPopupHtml(null) FIRST
  // (unmount-first) and then fire-and-forgets the dispatch, so the same-tick
  // window between the click and React's unmount flush is the double-press
  // exposure (double applyObjectTransform — double save_result log row + double
  // caster-concentration arm). The pins are mutant-discriminating: a
  // disabled-attribute-only fix fails the raw-dispatchEvent leg (jsdom fires
  // onClick on raw-dispatched clicks even to disabled buttons → times(2)); a
  // ref-only fix fails the disabled-face leg. The latch HOLDS — no catch-release,
  // no scoped reset: the host unmounts this modal BEFORE the dispatch call, so no
  // settle is observable to release against. Escape stays live during the window
  // — the zero-write close lane (the host's onCancel is the already-nulled
  // setPopupHtml there).
  it('committed window: same-tick double-press dispatches once, both footer faces go inert with the committed note, and Escape stays live', () => {
    const { onConfirm, onCancel } = renderModal();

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

    // User-face re-click during the window — still no second dispatch, and the
    // held latch survives the flush: the committed face is the terminal truth.
    fireEvent.click(screen.getByRole('button', { name: 'Transform' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // The keyboard close lane never dispatches: Escape closes even after the
    // commit (the host's onCancel is the already-nulled setPopupHtml during the
    // window — zero dispatch exposure).
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
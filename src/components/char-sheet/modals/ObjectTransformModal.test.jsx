// @maintained-by-ai 2026-12-11
import { render, screen, fireEvent } from '@testing-library/react';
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
});

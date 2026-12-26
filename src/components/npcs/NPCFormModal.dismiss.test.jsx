// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
// Regression lock for the 2026-12-05 planner-dismiss backlog: NPCFormModal's
// .ct-modal overlay answers Escape (subtree + stranded-focus rescue lanes)
// AND a pure backdrop click as PURE ALIASES of the × lane (shared
// useModalDismiss), with the drag guard and the stacked-dialog disabled gate
// (host toll/delete tier via `stackedDialogOpen`, plus this modal's own
// avatar viewer). Dirty-draft toll integration is the parent's lane —
// NPCs.reload-discard-confirm.test.jsx pins handleRequestClose; these tests
// pin that every dismiss gesture routes to exactly onClose, exactly once.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import NPCFormModal from './NPCFormModal.jsx';
import { getDefaultFormData } from '../../services/npcs/npcFormUtils.js';

const callbacks = {
  setFormData: vi.fn(),
  onClose: vi.fn(),
  onReloadList: vi.fn(),
  onSave: vi.fn(),
  onDelete: vi.fn(),
  onSaveAndAddToInitiative: vi.fn(),
};

const renderModal = (props = {}) =>
  render(
    <NPCFormModal
      formData={getDefaultFormData({ name: 'Marta Copperkettle' })}
      editingNPC={{ name: 'Marta Copperkettle' }}
      {...callbacks}
      {...props}
    />
  );

const overlay = () => document.querySelector('.ct-modal-overlay');
const nameInput = () => document.getElementById('npc-name');

const backdropClick = () => {
  fireEvent.mouseDown(overlay());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

const dragFromPanelToBackdrop = () => {
  fireEvent.mouseDown(nameInput());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

describe('NPCFormModal Escape + backdrop dismiss (pure aliases of the × lane)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Escape aimed inside the panel calls onClose exactly once', () => {
    renderModal();
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    expect(callbacks.onClose).toHaveBeenCalledTimes(1);
  });

  it('body-targeted Escape (stranded focus, rescue lane) calls onClose exactly once', () => {
    renderModal();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(callbacks.onClose).toHaveBeenCalledTimes(1);
  });

  it('a pure backdrop mousedown+click calls onClose exactly once', () => {
    renderModal();
    backdropClick();
    expect(callbacks.onClose).toHaveBeenCalledTimes(1);
  });

  it('clicks inside the panel are inert', () => {
    renderModal();
    fireEvent.mouseDown(nameInput());
    fireEvent.click(nameInput());
    fireEvent.click(screen.getByRole('heading', { name: 'Edit NPC' }));
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });

  it('a drag starting inside the panel and releasing on the backdrop is inert (drag guard)', () => {
    renderModal();
    dragFromPanelToBackdrop();
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });

  it('non-Escape keys are inert', () => {
    renderModal();
    fireEvent.keyDown(nameInput(), { key: 'Enter' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    callbacks.onClose.mockClear();
    fireEvent.keyDown(nameInput(), { key: 'a' });
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });

  it('stackedDialogs gates every dismiss lane (host toll/delete tier above)', () => {
    renderModal({ stackedDialogs: [true] });
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    backdropClick();
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });

  it('with no editor mounted the rescue lane is inert (unmounted host)', () => {
    const { unmount } = renderModal();
    unmount();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });
});

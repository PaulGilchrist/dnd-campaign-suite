// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:46:27
// Regression lock for the 2026-12-05 planner-dismiss backlog: NPCFormModal's
// .ct-modal overlay answers Escape (subtree + stranded-focus rescue lanes)
// AND a pure backdrop click as PURE ALIASES of the × lane (shared
// useCtModalDismiss/useModalDismiss), with the drag guard and BOTH stacked
// gates: the host tiers forwarded via `stackedDialogs` (NPCs.jsx delete/
// discard dialogs) and this modal's own avatar viewer via `localStacked`.
// PINNED ELSEWHERE — deliberately not re-pinned here: the hook mechanism
// (lane split exactly-once, non-Escape silence, unmount listener cleanup)
// lives in src/hooks/ui/useModalDismiss.escape-body-focus.test.jsx; the
// ×/Cancel button lanes in NPCFormModal.test.jsx; the dirty-draft toll the
// aliases route into in NPCs.reload-discard-confirm.test.jsx (parent's lane).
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

const renderModal = (formOverrides = {}, props = {}) =>
  render(
    <NPCFormModal
      formData={getDefaultFormData({ name: 'Marta Copperkettle', ...formOverrides })}
      editingNPC={{ name: 'Marta Copperkettle' }}
      {...callbacks}
      {...props}
    />
  );

const overlay = () => document.querySelector('.ct-modal-overlay');
const nameInput = () => document.getElementById('npc-name');

// A PURE backdrop click: pointer down AND up on the overlay, outside the
// panel — the exact useModalDismiss discriminator.
const backdropClick = () => {
  fireEvent.mouseDown(overlay());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

// A text selection that STARTS inside the panel and releases on the backdrop
// — the mousedown-tracking drag guard must swallow it.
const dragFromPanelToBackdrop = () => {
  fireEvent.mouseDown(nameInput());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

describe('NPCFormModal Escape + backdrop dismiss (pure aliases of the × lane)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('panel-targeted and body-targeted (rescue) Escape each dismiss exactly once', () => {
    renderModal();
    // Focus inside the panel (the input autoFocuses on open): the overlay's
    // keydown lane answers.
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    expect(callbacks.onClose).toHaveBeenCalledTimes(1);
    // Focus stranded on BODY: the window rescue answers, adding exactly one.
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(callbacks.onClose).toHaveBeenCalledTimes(2);
  });

  it('a pure backdrop mousedown+click dismisses exactly once', () => {
    renderModal();
    backdropClick();
    expect(callbacks.onClose).toHaveBeenCalledTimes(1);
  });

  it('clicks inside the panel and a panel-started drag released on the backdrop are inert', () => {
    renderModal();
    // In-panel down+click and a heading click bubble through the overlay
    // handlers — the closest(panelSelector) test keeps them inert (also the
    // canary for the '.npcs-modal' selector matching this component's panel).
    fireEvent.mouseDown(nameInput());
    fireEvent.click(nameInput());
    fireEvent.click(screen.getByRole('heading', { name: 'Edit NPC' }));
    expect(callbacks.onClose).not.toHaveBeenCalled();
    // A selection dragged off the panel onto the backdrop: the drag guard
    // swallows it — no dismiss.
    dragFromPanelToBackdrop();
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });

  it('stackedDialogs gates every dismiss lane (host toll/delete tier above)', () => {
    renderModal({}, { stackedDialogs: [true] });
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    backdropClick();
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });

  it('the avatar viewer gates the dismiss lanes while it is open (localStacked tier)', () => {
    renderModal({ imagePath: '/campaigns/test-campaign/marta.png' });
    fireEvent.click(screen.getByRole('button', { name: 'Marta Copperkettle' }));
    expect(screen.getByTestId('avatar-modal-overlay')).toBeInTheDocument();

    // Backdrop FIRST (no key events yet): the zoom is still open, so the
    // editor's click lane must be inert. The Escape comes last on purpose —
    // the zoom's OWN document-level lane (AvatarModal's contract, pinned in
    // AvatarModal.test.jsx) answers it and closes the zoom, which would
    // re-arm the editor for any gesture fired afterwards.
    backdropClick();
    expect(callbacks.onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });
});

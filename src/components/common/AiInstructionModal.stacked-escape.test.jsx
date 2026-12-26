// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Stacked-escape lock for the 2026-12-05 planner-dismiss backlog: the refine
// shell renders INSIDE host editors (the .ct-modal planner overlays now carry
// ancestor useModalDismiss Escape lanes). An Escape aimed inside this dialog
// must answer ONLY the dialog — the overlay keydown lane stops propagation
// and closes directly, so neither the host editor's ancestor handler nor the
// shell's own document rescue lane can double-answer. The stranded-focus face
// (target <body>, owned by the shell's document listener) is pinned against
// the LIVE useCtModalDismiss ancestor in the suite below — that host is the
// only one whose rescue lane can actually observe a <body>-targeted Escape.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AiInstructionModal from './AiInstructionModal.jsx';
import { useCtModalDismiss } from '../../hooks/ui/useCtModalDismiss.js';

function Host({ busy = false, onClose, hostKeyDown }) {
  return (
    // Mirrors the planner face: the AI shell mounted inside an editor overlay
    // that has its own Escape handler (the useModalDismiss subtree lane).
    <div className="ct-modal-overlay" onKeyDown={hostKeyDown}>
      <div className="ct-modal quests-modal">
        <AiInstructionModal
          title="Refine quest with AI"
          closeLabel="Close AI refine"
          busy={busy}
          onClose={onClose}
        >
          <textarea data-testid="instruction" autoFocus />
        </AiInstructionModal>
      </div>
    </div>
  );
}

describe('AiInstructionModal stacked Escape precedence', () => {
  let onClose;
  let hostKeyDown;

  beforeEach(() => {
    onClose = vi.fn();
    hostKeyDown = vi.fn();
  });

  it('Escape aimed inside the dialog closes it exactly once and never reaches the host editor lane', () => {
    render(<Host onClose={onClose} hostKeyDown={hostKeyDown} />);

    fireEvent.keyDown(screen.getByTestId('instruction'), { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(hostKeyDown).not.toHaveBeenCalled();
  });

  it('busy: Escape stays inert for the dialog AND the host (non-dismissible mid-request)', () => {
    render(<Host busy onClose={onClose} hostKeyDown={hostKeyDown} />);

    fireEvent.keyDown(screen.getByTestId('instruction'), { key: 'Escape' });

    expect(onClose).not.toHaveBeenCalled();
    expect(hostKeyDown).not.toHaveBeenCalled();
  });

  it('non-Escape keys still bubble to the host (the guard is Escape-only)', () => {
    render(<Host onClose={onClose} hostKeyDown={hostKeyDown} />);

    fireEvent.keyDown(screen.getByTestId('instruction'), { key: 'a' });

    expect(onClose).not.toHaveBeenCalled();
    expect(hostKeyDown).toHaveBeenCalledTimes(1);
  });

  // The stranded-focus face (target <body>, owned by the shell's document
  // listener) is pinned in the live-ancestor suite below: only that host's
  // window rescue lane can actually observe a <body>-targeted Escape, so a
  // stand-in-host variant here could only re-assert onClose exactly once.
});

// Live-ancestor face (fixpass#26 follow-on to the run2#1906 AvatarModal
// double-answer): the host above is a stand-in subtree lane, which a
// <body>-targeted Escape can never reach (React's root sits below body in
// the bubble chain). The REAL refine hosts (Quests/Factions/NPCs/Sessions/
// Settlements) wire their overlays through useCtModalDismiss — the
// useModalDismiss composition whose WINDOW rescue answers a body/html-
// targeted Escape while the panel class is mounted. The refine dialog's
// open state lives INSIDE AiRefineButton, so no host stackedDialogs gate
// can include it — the rescue is live beneath the AI shell, and one
// body-targeted Escape answered BOTH lanes in one dispatch (the AI dialog
// closed AND the host editor stray-closed under it — same family as
// AvatarModal's run2#1906 double answer, cross-modal here).
function HookHost({ busy = false, onClose, hostOnCancel }) {
  const dismiss = useCtModalDismiss(hostOnCancel, { panelSelector: '.quests-modal' });
  return (
    <div
      className="ct-modal-overlay"
      onKeyDown={dismiss.handleKeyDown}
      onMouseDown={dismiss.handleOverlayMouseDown}
      onClick={dismiss.handleOverlayClick}
    >
      <div className="ct-modal quests-modal">
        <AiInstructionModal
          title="Refine quest with AI"
          closeLabel="Close AI refine"
          busy={busy}
          onClose={onClose}
        >
          <textarea data-testid="instruction" autoFocus />
        </AiInstructionModal>
      </div>
    </div>
  );
}

describe('AiInstructionModal stacked Escape precedence — live useCtModalDismiss ancestor', () => {
  let onClose;
  let hostOnCancel;

  beforeEach(() => {
    onClose = vi.fn();
    hostOnCancel = vi.fn();
  });

  it('body-targeted Escape answers ONLY the dialog — the window rescue must not stray-close the host editor beneath', () => {
    render(<HookHost onClose={onClose} hostOnCancel={hostOnCancel} />);

    fireEvent.keyDown(document.body, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(hostOnCancel).not.toHaveBeenCalled();
  });

  it('body-targeted Escape while busy: the dialog stays inert AND the rescue must not stray-close the editor mid-request', () => {
    render(<HookHost busy onClose={onClose} hostOnCancel={hostOnCancel} />);

    fireEvent.keyDown(document.body, { key: 'Escape' });

    expect(onClose).not.toHaveBeenCalled();
    expect(hostOnCancel).not.toHaveBeenCalled();
  });
});

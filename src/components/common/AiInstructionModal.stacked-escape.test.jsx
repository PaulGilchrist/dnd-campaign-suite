// @maintained-by-ai 2026-12-05
// Stacked-escape lock for the 2026-12-05 planner-dismiss backlog: the refine
// shell renders INSIDE host editors (the .ct-modal planner overlays now carry
// ancestor useModalDismiss Escape lanes). An Escape aimed inside this dialog
// must answer ONLY the dialog — the overlay keydown lane stops propagation
// and closes directly, so neither the host editor's ancestor handler nor the
// shell's own document rescue lane can double-answer. The document listener
// still owns the stranded-focus face (target <body>).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AiInstructionModal from './AiInstructionModal.jsx';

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

  it('stranded focus on <body> still answers via the document lane, exactly once', () => {
    render(<Host onClose={onClose} hostKeyDown={hostKeyDown} />);

    fireEvent.keyDown(document.body, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    // A <body> target never traverses the editor overlay element, so the
    // host subtree lane cannot fire for it either.
    expect(hostKeyDown).not.toHaveBeenCalled();
  });
});

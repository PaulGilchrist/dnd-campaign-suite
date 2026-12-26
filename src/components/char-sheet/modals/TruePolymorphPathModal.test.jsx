// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TruePolymorphPathModal from './TruePolymorphPathModal.jsx';

const mockOnConfirm = vi.fn();
const mockOnCancel = vi.fn();

function renderModal() {
  return render(<TruePolymorphPathModal onConfirm={mockOnConfirm} onCancel={mockOnCancel} />);
}

// ── Path selection data (mirrors the three onConfirm payloads in the source) ──

const paths = [
  { label: 'Creature into Creature', value: 'creature_to_creature' },
  { label: 'Object into Creature', value: 'object_into_creature' },
  { label: 'Creature into Object', value: 'creature_to_object' },
];

describe('TruePolymorphPathModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders title, instruction, three path buttons and Cancel without firing callbacks', () => {
    renderModal();
    expect(screen.getByText('True Polymorph')).toBeInTheDocument();
    expect(screen.getByText('Choose the type of transformation:')).toBeInTheDocument();
    // Guardrail: exactly the 3 path buttons + Cancel, nothing else.
    expect(screen.getAllByRole('button')).toHaveLength(4);
    for (const { label } of paths) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(mockOnConfirm).not.toHaveBeenCalled();
    expect(mockOnCancel).not.toHaveBeenCalled();
  });

  for (const { label, value } of paths) {
    it(`confirms exactly "${value}" when the "${label}" path button is clicked`, () => {
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
      expect(mockOnConfirm).toHaveBeenCalledTimes(1);
      expect(mockOnConfirm).toHaveBeenCalledWith(value);
      expect(mockOnCancel).not.toHaveBeenCalled();
    });
  }

  it('cancels once when the Cancel button is clicked', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockOnCancel).toHaveBeenCalledTimes(1);
    expect(mockOnConfirm).not.toHaveBeenCalled();
  });

  it('cancels once on Escape only — other keys are ignored', () => {
    renderModal();
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(mockOnCancel).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(mockOnCancel).toHaveBeenCalledTimes(1);
    expect(mockOnConfirm).not.toHaveBeenCalled();
  });

  // ── Committed latch (fixpass#520 M3 — #481 family idiom, the
  // MagicMissileTargetPopup fixpass#518 shape twin: same SP-005 refusal-string
  // transport documented in the modal header). The object_into_creature leg
  // awaits prepareSpellCast with the pending STILL ARMED (the host-side
  // double-pay window is a filed ⚠ line — useComplexSpellHandlers.js is
  // off-limits; this is the modal-side guard). A same-tick double-press on
  // ANY path button must never dispatch a second path. The pins are the
  // #511/#519 mutant-discriminating shape: a disabled-attribute-only fix fails
  // the raw-dispatchEvent leg (the second click re-dispatches before React can
  // re-render).
  it('same-tick double-press on a path button dispatches once, commits all path buttons inert, and the commit holds', async () => {
    let resolveConfirm;
    mockOnConfirm.mockImplementationOnce(() => new Promise((resolve) => { resolveConfirm = resolve; }));
    renderModal();

    await act(async () => {
      const btn = screen.getByRole('button', { name: /Object into Creature/ });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(mockOnConfirm).toHaveBeenCalledTimes(1);
    expect(mockOnConfirm).toHaveBeenCalledWith('object_into_creature');
    // ALL THREE path buttons are inert (any path press is a commit)…
    for (const { label } of paths) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeDisabled();
    }
    // …Cancel stays live (the MM-popup transport twin's shape), and the
    // family committed-note rides.
    expect(screen.getByRole('button', { name: 'Cancel' })).not.toBeDisabled();
    expect(screen.getByTestId('tp-path-committed')).toBeInTheDocument();

    // The commit resolves (undefined — cfSetPending/cfClearPending advances
    // the flow and unmounts this modal): the latch HOLDS.
    await act(async () => { resolveConfirm(undefined); });
    expect(screen.getByTestId('tp-path-committed')).toBeInTheDocument();
    // Cancel/Escape stay live post-commit (the MM-popup transport twin's
    // shape): Escape still dismisses, and the held latch is untouched.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(mockOnCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('tp-path-committed')).toBeInTheDocument();
  });

  it('a refusal-string path select re-arms the buttons — the unpaid refusal committed nothing', async () => {
    mockOnConfirm.mockResolvedValueOnce('No spell slot available at level 9 — True Polymorph refused.');
    renderModal();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Object into Creature/ }));
    });
    expect(mockOnConfirm).toHaveBeenCalledTimes(1);
    // #49 (Class-C extension of B6-1): the refusal face carries the single
    // resource-neutral tail — the slot-flavored "cast again once slots are
    // available" clause is gone. The HEAD above legitimately names slots (a
    // slot-only lane: each head names its own resource, the B6-1 law), so the
    // absence checks target the tail clause only.
    const face = screen.getByTestId('tp-path-unpaid-refusal');
    expect(face).toBeInTheDocument();
    expect(face.textContent).toContain('Nothing was spent — Cancel, or try again once the resource is available.');
    expect(face.textContent).not.toContain('cast again');
    expect(face.textContent).not.toContain('slots are available');

    // Honest unlatch: the committed note is gone and the path buttons are live
    // again; the retained path retries.
    expect(screen.queryByTestId('tp-path-committed')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Object into Creature/ })).not.toBeDisabled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Object into Creature/ }));
    });
    expect(mockOnConfirm).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('tp-path-unpaid-refusal')).not.toBeInTheDocument();
  });

  it('a host REJECT releases the latch — loud log, honest error face, the path retries', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockOnConfirm.mockRejectedValueOnce(new Error('boom'));
      renderModal();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Creature into Creature/ }));
      });
      expect(mockOnConfirm).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith('TruePolymorphPathModal: onConfirm rejected', expect.any(Error));

      // Catch release (#510-#512 law): the committed face is gone, the error
      // face is honest, and the path buttons re-arm.
      expect(screen.queryByTestId('tp-path-committed')).not.toBeInTheDocument();
      expect(screen.getByTestId('tp-path-confirm-error')).toHaveTextContent('Failed to select path: boom');
      expect(screen.getByRole('button', { name: /Creature into Creature/ })).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Creature into Creature/ }));
      });
      expect(mockOnConfirm).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('tp-path-confirm-error')).not.toBeInTheDocument();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

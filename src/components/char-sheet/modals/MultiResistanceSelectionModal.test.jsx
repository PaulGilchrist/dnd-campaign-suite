// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-17
// Latch lane: the committed-latch regression below is fixpass#534 B5 (the
// ShieldBash #481 family idiom; resistance-family twin of fixpass#528 B4's
// SingleResistanceSelectionModal latch) — same-tick double-press confirms
// exactly once against the host's unmount-first dispatch window.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MultiResistanceSelectionModal from './MultiResistanceSelectionModal.jsx';

function makeProps(overrides = {}) {
  return {
    title: 'Resistance Selection',
    icon: 'fa-shield-halved',
    damageTypes: ['Acid', 'Fire', 'Cold', 'Lightning'],
    existingTypes: [],
    maxSelections: 2,
    onConfirm: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
}

const defaultResult = {
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: 'Resistance Selection',
    description: 'Resistance to Acid and Fire selected.',
  },
};

async function clickConfirm(name = 'Choose Resistances') {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

function iconCount(className) {
  return document.querySelectorAll(`i.fa-solid.${className}`).length;
}

describe('MultiResistanceSelectionModal', () => {
  it('renders the selection screen disabled until a type is chosen', () => {
    render(<MultiResistanceSelectionModal {...makeProps({ existingTypes: undefined })} />);
    expect(document.querySelector('.sp-overlay .sp-modal')).toBeInTheDocument();
    expect(screen.getByText('Resistance Selection')).toBeInTheDocument();
    expect(iconCount('fa-shield-halved')).toBeGreaterThan(0);
    expect(screen.getByText(/Choose 2 damage types to gain resistance to:/)).toBeInTheDocument();
    for (const type of ['Acid', 'Fire', 'Cold', 'Lightning']) {
      expect(screen.getByLabelText(type)).not.toBeChecked();
    }
    expect(screen.getByRole('button', { name: 'Choose Resistances' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('enforces maxSelections while toggling damage types', () => {
    render(<MultiResistanceSelectionModal {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Acid'));
    fireEvent.click(screen.getByLabelText('Fire'));
    expect(screen.getByLabelText('Acid')).toBeChecked();
    expect(screen.getByLabelText('Fire')).toBeChecked();
    expect(screen.getByRole('button', { name: 'Choose Resistances' })).toBeEnabled();

    // At the cap: unselected types are disabled and cannot be checked.
    fireEvent.click(screen.getByLabelText('Cold'));
    expect(screen.getByLabelText('Cold')).toBeDisabled();
    expect(screen.getByLabelText('Cold')).not.toBeChecked();

    // Deselecting frees a slot, allowing a switch.
    fireEvent.click(screen.getByLabelText('Fire'));
    expect(screen.getByLabelText('Fire')).not.toBeChecked();
    expect(screen.getByLabelText('Cold')).not.toBeDisabled();
    fireEvent.click(screen.getByLabelText('Cold'));
    expect(screen.getByLabelText('Cold')).toBeChecked();
  });

  it('supports a single selection with singular wording and submits it', async () => {
    const props = makeProps({ maxSelections: 1 });
    render(<MultiResistanceSelectionModal {...props} />);
    expect(screen.getByText(/Choose 1 damage type to gain resistance to:/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Cold'));
    expect(screen.getByLabelText('Cold')).toBeChecked();
    expect(screen.getByLabelText('Fire')).toBeDisabled();
    await clickConfirm();
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).toHaveBeenCalledWith(['Cold']);
  });

  it('allows every type when maxSelections covers the list', () => {
    render(<MultiResistanceSelectionModal {...makeProps({ maxSelections: 4 })} />);
    for (const type of ['Acid', 'Fire', 'Cold', 'Lightning']) {
      fireEvent.click(screen.getByLabelText(type));
    }
    for (const type of ['Acid', 'Fire', 'Cold', 'Lightning']) {
      expect(screen.getByLabelText(type)).toBeChecked();
      expect(screen.getByLabelText(type)).not.toBeDisabled();
    }
  });

  it('preselects existing types and marks deselected ones "(current)"', () => {
    render(<MultiResistanceSelectionModal {...makeProps({ existingTypes: ['Fire', 'Cold'] })} />);
    expect(screen.getByText(/Change resistance types \(currently Fire, Cold\):/)).toBeInTheDocument();
    expect(screen.getByLabelText('Fire')).toBeChecked();
    expect(screen.getByLabelText('Cold')).toBeChecked();
    expect(screen.getByLabelText('Acid')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Change Resistances' })).toBeEnabled();

    fireEvent.click(screen.getByLabelText('Fire'));
    expect(screen.getByLabelText(/Fire/)).not.toBeChecked();
    expect(screen.getByLabelText(/Fire/).closest('label').textContent).toContain('(current)');
    // Selection still contains Cold, so confirm stays enabled.
    expect(screen.getByRole('button', { name: 'Change Resistances' })).toBeEnabled();

    fireEvent.click(screen.getByLabelText(/Fire/));
    expect(screen.getByLabelText(/Fire/)).toBeChecked();
    expect(screen.getByLabelText(/Fire/).closest('label').textContent).not.toContain('(current)');
  });

  it('disables the Change button when all existing types are deselected', () => {
    render(<MultiResistanceSelectionModal {...makeProps({ existingTypes: ['Fire'] })} />);
    expect(screen.getByRole('button', { name: 'Change Resistances' })).toBeEnabled();
    fireEvent.click(screen.getByLabelText('Fire'));
    expect(screen.getByRole('button', { name: 'Change Resistances' })).toBeDisabled();
  });

  it('calls onConfirm with the selected damage types', async () => {
    const props = makeProps();
    render(<MultiResistanceSelectionModal {...props} />);
    fireEvent.click(screen.getByLabelText('Acid'));
    fireEvent.click(screen.getByLabelText('Fire'));
    await clickConfirm();
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).toHaveBeenCalledWith(['Acid', 'Fire']);
  });

  it('shows the result screen after confirming, then closes via Done', async () => {
    const props = makeProps();
    props.onConfirm.mockResolvedValue(defaultResult);
    render(<MultiResistanceSelectionModal {...props} />);
    fireEvent.click(screen.getByLabelText('Acid'));
    await clickConfirm();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument());
    expect(screen.getByText('Resistance to Acid and Fire selected.')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose Resistances' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D1 #29, injection-audit PLAIN-ESCAPE;
  // MIGRATED from the old fixture-echo pin that asserted <strong>/<em>
  // injection): the result face renders result.payload.description as JSX
  // text — a markup-laden description (feature name + damage types,
  // rules-data face via boonOfEnergyResistanceHandler.js) must render
  // LITERALLY, never as injected elements. The old dangerouslySetInnerHTML
  // sink (:16) parsed description markup as raw HTML. Both legs are
  // mutant-discriminating against a sink regression: under the old sink
  // getByText(full literal copy) fails (text split across injected elements)
  // AND the element census bites independently.
  it('renders a markup-laden result description as literal escaped text, zero element injection', async () => {
    const hostile = '<strong>Resistance:</strong> Acid <em>selected</em> <img src=x>.';
    const props = makeProps();
    props.onConfirm.mockResolvedValue({
      ...defaultResult,
      payload: { ...defaultResult.payload, description: hostile },
    });
    const { container } = render(<MultiResistanceSelectionModal {...props} />);
    fireEvent.click(screen.getByLabelText('Acid'));
    await clickConfirm();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();
  });

  it('stays on the selection screen when onConfirm resolves null', async () => {
    const props = makeProps();
    props.onConfirm.mockResolvedValue(null);
    render(<MultiResistanceSelectionModal {...props} />);
    fireEvent.click(screen.getByLabelText('Acid'));
    await clickConfirm();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose Resistances' })).toBeInTheDocument();
    // Held verdict (fixpass#534): the unmount-first host means the null settle
    // is NOT an observable release — the committed face stays inert with the
    // family note (contrast fixpass#528's self-apply leg on the sibling, where
    // the modal STAYS as the only UI and a null result RELEASES the retry
    // face; a host unmount-first hold is the default). Mutant-discriminating
    // against a release-leg regression: a null-release would flip these inert.
    expect(screen.getByRole('button', { name: 'Choose Resistances' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
  });

  // ── Committed latch during dispatch (fixpass#534 B5 — the ShieldBash #481 /
  // #511 / #519 / #521 idiom, resistance-family twin of fixpass#528 B4's
  // SingleResistanceSelectionModal latch): the confirm awaits onConfirm, whose
  // host (MultiResistanceBlock, CharSpecialActionsModals) NULLS this modal's
  // state FIRST then awaits applyBoonOfEnergyResistance — the same-tick window
  // before React flushes the unmount is the double-press exposure (double
  // chosenTypes write + double log rows). Raw-dispatchEvent shape (#511/#521
  // mutant-discriminating): the ref latch is the only guard in the window —
  // WITHOUT it (or against a disabled-attribute-only fix, which React has not
  // re-rendered yet in this tick) the second dispatch re-fires (times(2)).
  // jsdom fires onClick on programmatically disabled buttons, so the ref latch
  // carries the real guard; the disabled faces pin the user-facing contract.
  // HOLD verdict (#519 discipline): the forwarded leg cannot reject or settle
  // observably from here (the host nulls BEFORE the await; applyTypeChoice's
  // only await is the sync setRuntimeValue mirror), so the latch holds through
  // the settle — no catch-release leg, no scoped reset, and the null settle
  // above stays committed (contrast #528's self-apply release leg).
  describe('Committed latch during dispatch', () => {
    it('same-tick double-press on confirm dispatches once, commits both footer faces inert, and holds through the settle', async () => {
      const props = makeProps();
      let resolveConfirm;
      props.onConfirm.mockReturnValueOnce(new Promise(r => { resolveConfirm = r; }));
      render(<MultiResistanceSelectionModal {...props} />);
      fireEvent.click(screen.getByLabelText('Acid'));

      act(() => {
        const confirmBtn = screen.getByRole('button', { name: 'Choose Resistances' });
        confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(props.onConfirm).toHaveBeenCalledTimes(1);
      expect(props.onConfirm).toHaveBeenCalledWith(['Acid']);

      // Committed face: both footer faces inert for the whole pending window
      // plus the family committed-note.
      expect(screen.getByRole('button', { name: 'Choose Resistances' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the pending window — still no second
      // confirm; the held latch survives the settle flush (the host unmount is
      // outside this island): the committed face is the terminal truth.
      fireEvent.click(screen.getByRole('button', { name: 'Choose Resistances' }));
      expect(props.onConfirm).toHaveBeenCalledTimes(1);

      // The wait ends on the apply result: the result view replaces the
      // chooser — one dispatch for the whole cycle, latch still held.
      await act(async () => {
        resolveConfirm(defaultResult);
      });
      expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
      expect(props.onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  it('closes via Cancel but not via overlay or modal clicks', () => {
    const props = makeProps();
    render(<MultiResistanceSelectionModal {...props} />);
    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('renders custom title and icon, falling back to defaults', () => {
    const { unmount } = render(<MultiResistanceSelectionModal {...makeProps({ title: 'Elemental Resistance', icon: 'fa-fire' })} />);
    expect(screen.getByText('Elemental Resistance')).toBeInTheDocument();
    expect(iconCount('fa-fire')).toBeGreaterThan(0);
    unmount();
    render(<MultiResistanceSelectionModal {...makeProps({ title: undefined, icon: undefined })} />);
    expect(screen.getByText('Resistance Selection')).toBeInTheDocument();
    expect(iconCount('fa-shield-halved')).toBeGreaterThan(0);
  });

  it('lists existing types missing from damageTypes in the current list only', () => {
    render(<MultiResistanceSelectionModal {...makeProps({ existingTypes: ['Poison'], damageTypes: ['Acid', 'Fire'] })} />);
    expect(screen.getByText(/Change resistance types \(currently Poison\):/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Poison')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Acid')).not.toBeChecked();
    expect(screen.getByLabelText('Fire')).not.toBeChecked();
  });
});

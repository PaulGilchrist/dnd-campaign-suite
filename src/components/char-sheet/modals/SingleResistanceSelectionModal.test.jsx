// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SingleResistanceSelectionModal from './SingleResistanceSelectionModal.jsx';

// Resistance-application internals (store writes, latches, logging) are owned by
// services/automation/handlers/class-warlock/fiendishResilienceHandler.test.js —
// this file covers only the modal UI lane: rendering, radio semantics, exact
// confirm payload, dismiss paths, result-screen transitions, the corrupt-chooser
// refusal face (Class A #1168 no-fallback law), and the committed-latch lane
// (fixpass#528 B4): ONE latch guards BOTH dispatch paths (#524 A8 multi-leg
// shape) — same-tick double-press confirms/applies exactly once — while a null
// apply result RELEASES the latch for the "stays on the selection screen" retry.

// ── Mocked modules ──

vi.mock('../../../services/automation/handlers/class-warlock/fiendishResilienceHandler.js', () => ({
  applyTypeChoice: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as fiendishResilienceHandler from '../../../services/automation/handlers/class-warlock/fiendishResilienceHandler.js';

// ── Test fixtures ──

const baseAction = {
  name: 'Fiendish Resilience',
  automation: {
    type: 'choice',
    damageTypes: ['Acid', 'Fire', 'Cold'],
  },
};

const basePlayerStats = {
  name: 'Warlock1',
  level: 5,
  hitPoints: 30,
};

const defaultProps = {
  action: baseAction,
  playerStats: basePlayerStats,
  campaignName: 'test-campaign',
  onClose: vi.fn(),
};

function makeProps(overrides) {
  return { ...defaultProps, ...(overrides || {}) };
}

const mockSuccessResult = {
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: 'Fiendish Resilience',
    description: 'Fiendish Resilience: Acid selected. You gain resistance to Acid damage.',
  },
};

// ── Helpers ──

// Radio accessible names may carry a trailing "(current)" marker, so match by prefix.
function selectDamageType(type) {
  fireEvent.click(screen.getByRole('radio', { name: new RegExp(type) }));
}

function checkedRadios() {
  return screen.queryAllByRole('radio', { checked: true });
}

// ── Tests ──

describe('SingleResistanceSelectionModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders header, instruction, and exactly the provided damage-type radios, none pre-selected', () => {
    render(<SingleResistanceSelectionModal {...defaultProps} />);
    expect(screen.getByText('Fiendish Resilience')).toBeInTheDocument();
    expect(screen.getByText(/Choose one damage type/)).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: /Acid/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Fire/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Cold/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Poison/ })).not.toBeInTheDocument();
    expect(checkedRadios()).toHaveLength(0);
  });

  it('shows the current type in the instruction, option marker, and button label when existingType is set, and clears the marker once a type is chosen', () => {
    const actionWithExisting = { ...baseAction, existingType: 'Fire' };
    render(<SingleResistanceSelectionModal {...makeProps({ action: actionWithExisting })} />);
    expect(screen.getByText(/Change damage type \(currently Fire\)/)).toBeInTheDocument();
    expect(screen.getByText('(current)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Damage Type' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();

    // The "(current)" marker is a pre-selection hint only — it clears once any
    // type is chosen (isExisting && !hasSelection).
    selectDamageType('Fire');
    expect(screen.queryByText('(current)')).not.toBeInTheDocument();
  });

  it('resolves header title (title prop > action name > generic)', () => {
    // title prop wins over the action name.
    const { unmount } = render(<SingleResistanceSelectionModal {...makeProps({ title: 'Elemental Resistance' })} />);
    expect(screen.getByText('Elemental Resistance')).toBeInTheDocument();
    expect(screen.queryByText('Fiendish Resilience')).not.toBeInTheDocument();
    unmount();

    // Generic title fallback for an action-less name (the chooser face itself is
    // pinned by the corrupt-chooser control below — a missing action is a CORRUPT
    // chooser now, refused loud; #1168).
    render(<SingleResistanceSelectionModal {...makeProps({ action: { automation: { damageTypes: ['Acid'] } } })} />);
    expect(screen.getByText('Resistance Selection')).toBeInTheDocument();
  });

  // Class A #1168 (S68 — no-fallback law, mutant-discriminating): the chooser
  // offers ONLY what the rows author — a corrupt action refuses loud with honest
  // absence and zero writes (the retired `|| [12 types]` tail fabricated the full
  // menu, and the retired `||` never caught an EMPTY array — [] is truthy).
  // Validator legs: missing action, empty array, and a non-string/blank entry.
  it.each([
    ['no action', null, null],
    ['empty damageTypes array', { name: 'Fiendish Resilience', automation: { damageTypes: [] } },
      expect.objectContaining({ name: 'Fiendish Resilience' })],
    ['blank damageTypes entry', { name: 'Fiendish Resilience', automation: { damageTypes: ['Acid', '  '] } },
      expect.objectContaining({ name: 'Fiendish Resilience' })],
  ])('refuses a corrupt chooser (%s) — no fabricated menu, loud console.error, Close only', (_label, action, expectedErrorArg) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SingleResistanceSelectionModal {...makeProps({ action })} />);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change Damage Type' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.getByText(/no usable damageTypes/)).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[SingleResistanceSelectionModal]'),
      expectedErrorArg,
    );
    errorSpy.mockRestore();
  });

  it('enforces single selection and enables apply only after a type is chosen', () => {
    render(<SingleResistanceSelectionModal {...defaultProps} />);
    const applyButton = screen.getByRole('button', { name: 'Choose Damage Type' });

    // Inert before selection: disabled button never triggers the handler.
    expect(applyButton).toBeDisabled();
    fireEvent.click(applyButton);
    expect(fiendishResilienceHandler.applyTypeChoice).not.toHaveBeenCalled();

    // First selection checks exactly one radio and enables the button.
    selectDamageType('Acid');
    expect(checkedRadios()).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Acid/ })).toBeChecked();
    expect(applyButton).toBeEnabled();

    // Re-selection is exclusive — including over the existing type.
    selectDamageType('Fire');
    expect(checkedRadios()).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Fire/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Acid/ })).not.toBeChecked();
  });

  it('applies with the exact action, stats, campaign, and type, then swaps to the result screen closed by Done', async () => {
    const onClose = vi.fn();
    fiendishResilienceHandler.applyTypeChoice.mockResolvedValue(mockSuccessResult);
    render(<SingleResistanceSelectionModal {...makeProps({ onClose })} />);
    selectDamageType('Acid');
    fireEvent.click(screen.getByRole('button', { name: 'Choose Damage Type' }));

    expect(fiendishResilienceHandler.applyTypeChoice).toHaveBeenCalledWith(
      baseAction,
      basePlayerStats,
      'test-campaign',
      'Acid',
    );
    await screen.findByRole('button', { name: 'Done' });
    expect(screen.getByText('Fiendish Resilience: Acid selected. You gain resistance to Acid damage.')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays on the selection screen when applyTypeChoice resolves without a result (release leg)', async () => {
    fiendishResilienceHandler.applyTypeChoice.mockResolvedValue(null);
    render(<SingleResistanceSelectionModal {...defaultProps} />);
    selectDamageType('Acid');
    fireEvent.click(screen.getByRole('button', { name: 'Choose Damage Type' }));
    await screen.findByRole('button', { name: 'Choose Damage Type' });
    expect(screen.getByRole('button', { name: 'Choose Damage Type' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  // ── Committed latch during dispatch (fixpass#528 B4 self-apply cluster;
  // ShieldBash #481 / #511 / #519 / #521 / #524 idiom). ONE latch guards BOTH
  // dispatch paths (the #524 A8 multi-leg shape): the onConfirm forward (the
  // TargetSpellPopups hosts await the spell apply BEHIND the prop THEN
  // unmount) and the self-apply leg (awaits applyTypeChoice inline; the
  // SecondaryModals fiendishResilience host is close-only). Raw-dispatchEvent
  // same-tick shape (#511/#521 mutant-discriminating): the ref latch is the
  // only guard in the window. The RELEASE leg (null apply result → retry face)
  // is pinned by "stays on the selection screen" above — applyTypeChoice
  // cannot reject, so no catch-release exists (contrast BastionOfLawModal).
  describe('Committed latch during dispatch', () => {
    it('self-apply leg: same-tick double-press applies once, commits both footer faces inert, and swaps to the result view', async () => {
      let resolveApply;
      fiendishResilienceHandler.applyTypeChoice.mockReturnValueOnce(new Promise(r => { resolveApply = r; }));
      render(<SingleResistanceSelectionModal {...defaultProps} />);
      selectDamageType('Acid');

      act(() => {
        const apply = screen.getByRole('button', { name: 'Choose Damage Type' });
        apply.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        apply.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(fiendishResilienceHandler.applyTypeChoice).toHaveBeenCalledTimes(1);

      // Committed face: both footer faces inert for the whole pending window
      // plus the family committed-note.
      expect(screen.getByRole('button', { name: 'Choose Damage Type' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the pending window — still no second dispatch.
      fireEvent.click(screen.getByRole('button', { name: 'Choose Damage Type' }));
      expect(fiendishResilienceHandler.applyTypeChoice).toHaveBeenCalledTimes(1);

      // The wait ends on the apply result: the result view replaces the
      // chooser — one apply for the whole cycle.
      await act(async () => {
        resolveApply(mockSuccessResult);
      });
      expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
      expect(fiendishResilienceHandler.applyTypeChoice).toHaveBeenCalledTimes(1);
    });

    it('onConfirm leg: routes the choice through onConfirm once — no self-apply, no result screen — and a same-tick double-press commits both footer faces inert and holds (host owns the unmount)', () => {
      const onConfirm = vi.fn();
      render(<SingleResistanceSelectionModal {...makeProps({ onConfirm })} />);
      selectDamageType('Fire');

      act(() => {
        const apply = screen.getByRole('button', { name: 'Choose Damage Type' });
        apply.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        apply.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith('Fire');
      expect(fiendishResilienceHandler.applyTypeChoice).not.toHaveBeenCalled();
      // The onConfirm path never swaps to a result screen (the host owns the flow).
      expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();

      // Committed face persists: the forward leg has no observable settle from
      // here (the host unmount is outside this island), so the latch holds and
      // both footer faces stay inert with the family committed-note.
      expect(screen.getByRole('button', { name: 'Choose Damage Type' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click — still no second confirm.
      fireEvent.click(screen.getByRole('button', { name: 'Choose Damage Type' }));
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  it('dismisses via Cancel exactly once; overlay clicks do not close', () => {
    const onClose = vi.fn();
    const { container } = render(<SingleResistanceSelectionModal {...makeProps({ onClose })} />);
    const overlay = container.querySelector('.sp-overlay');

    fireEvent.click(overlay);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D1 #31, injection-audit PLAIN-ESCAPE):
  // the result face renders result.payload.description as JSX text — a
  // markup-laden description (feature name + chosen damage type, rules-data
  // face via fiendishResilienceHandler.js applyTypeChoice) must render
  // LITERALLY, never as injected elements. The old dangerouslySetInnerHTML
  // sink (:23) parsed description markup as raw HTML. Both legs are
  // mutant-discriminating against a sink regression: under the old sink
  // getByText(full literal copy) fails (text split across injected elements)
  // AND the element census bites independently.
  it('result copy escapes markup — literal text, zero element injection', async () => {
    const hostile = 'Fiendish Resilience: <b>Acid</b> selected. You gain resistance to <img src=x> damage.';
    fiendishResilienceHandler.applyTypeChoice.mockResolvedValue({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Fiendish Resilience', description: hostile },
    });
    const { container } = render(<SingleResistanceSelectionModal {...defaultProps} />);
    selectDamageType('Acid');
    fireEvent.click(screen.getByRole('button', { name: 'Choose Damage Type' }));

    await screen.findByRole('button', { name: 'Done' });
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });
});

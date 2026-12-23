// @maintained-by-ai 2026-11-28
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SingleResistanceSelectionModal from './SingleResistanceSelectionModal.jsx';

// Resistance-application internals (store writes, latches, logging) are owned by
// services/automation/handlers/class-warlock/fiendishResilienceHandler.test.js —
// this file covers only the modal UI lane: rendering, radio semantics, exact
// confirm payload, dismiss paths, result-screen transitions, and the
// committed-latch lane (fixpass#528 B4 self-apply cluster): ONE latch guards
// BOTH dispatch paths (the #524 A8 multi-leg shape) — same-tick double-press
// confirms/applies exactly once — while a null apply result RELEASES the
// latch for the pinned "stays on the selection screen" retry face below.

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

const DEFAULT_DAMAGE_TYPES = [
  'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Lightning',
  'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant',
  'Slashing', 'Thunder',
];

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

  it('shows the current type in the instruction, option marker, and button label when existingType is set', () => {
    const actionWithExisting = { ...baseAction, existingType: 'Fire' };
    render(<SingleResistanceSelectionModal {...makeProps({ action: actionWithExisting })} />);
    expect(screen.getByText(/Change damage type \(currently Fire\)/)).toBeInTheDocument();
    expect(screen.getByText('(current)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Damage Type' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();
  });

  it('resolves header title (title prop > action name > generic)', () => {
    // title prop wins over the action name.
    const { unmount } = render(<SingleResistanceSelectionModal {...makeProps({ title: 'Elemental Resistance' })} />);
    expect(screen.getByText('Elemental Resistance')).toBeInTheDocument();
    expect(screen.queryByText('Fiendish Resilience')).not.toBeInTheDocument();
    unmount();

    // Generic title fallback for an action-less name (the chooser face itself is
    // pinned by the disk-verbatim control below — a missing action is a CORRUPT
    // chooser now, refused loud; #1168).
    render(<SingleResistanceSelectionModal {...makeProps({ action: { automation: { damageTypes: ['Acid'] } } })} />);
    expect(screen.getByText('Resistance Selection')).toBeInTheDocument();
  });

  // Class A #1168 (S68 — byte-identity control): every healthy chooser face
  // (rows that author damageTypes) renders the IDENTICAL menu. The disk Fiendish
  // Resilience row authors the full 12-type list in BOTH editions — the chooser
  // passes those bytes through verbatim (the retired `|| [12 types]` tail's
  // output for healthy rows is unchanged, byte-for-byte).
  it('byte-identity control: a disk-verbatim 12-type row renders exactly those radios', () => {
    const diskAction = {
      name: 'Fiendish Resilience',
      automation: { damageTypes: DEFAULT_DAMAGE_TYPES },
    };
    render(<SingleResistanceSelectionModal {...makeProps({ action: diskAction })} />);
    expect(screen.getAllByRole('radio')).toHaveLength(DEFAULT_DAMAGE_TYPES.length);
    DEFAULT_DAMAGE_TYPES.forEach(type => {
      expect(screen.getByRole('radio', { name: type })).toBeInTheDocument();
    });
  });

  // Class A #1168 (S68 — FLIPPED from the fabrication-blessing pin: the old arm
  // asserted `action: null` fell back to the full 12-type default menu; the
  // chooser now offers only what the rows author — a corrupt action refuses
  // loud with honest absence, zero writes).
  it('refuses a corrupt chooser action (no action) — no fabricated menu, loud console.error, Close only', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SingleResistanceSelectionModal {...makeProps({ action: null })} />);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change Damage Type' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.getByText(/no usable damageTypes/)).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[SingleResistanceSelectionModal]'),
      null,
    );
    errorSpy.mockRestore();
  });

  // Class A #1168 (S68 — FLIPPED from the old "empty array renders no options"
  // pin, which blessed the SILENT empty-menu face: the retired `||` never caught
  // [] (truthy), so [] fell through to a zero-option chooser with no explanation.
  // The family validator refuses [] loud — honest absence, not a silent data hole.)
  it('refuses an empty damageTypes array the same way — the retired || never caught [] (truthy)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SingleResistanceSelectionModal {...makeProps({ action: { name: 'Fiendish Resilience', automation: { damageTypes: [] } } })} />);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.getByText(/no usable damageTypes/)).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[SingleResistanceSelectionModal]'),
      expect.objectContaining({ name: 'Fiendish Resilience' }),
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

  it('applies the selection by calling applyTypeChoice with the exact action, stats, campaign, and type', async () => {
    fiendishResilienceHandler.applyTypeChoice.mockResolvedValue(mockSuccessResult);
    render(<SingleResistanceSelectionModal {...defaultProps} />);
    selectDamageType('Acid');
    fireEvent.click(screen.getByRole('button', { name: 'Choose Damage Type' }));
    expect(fiendishResilienceHandler.applyTypeChoice).toHaveBeenCalledWith(
      baseAction,
      basePlayerStats,
      'test-campaign',
      'Acid',
    );
  });

  it('routes through onConfirm instead of applyTypeChoice when onConfirm is provided', () => {
    const onConfirm = vi.fn();
    render(<SingleResistanceSelectionModal {...makeProps({ onConfirm })} />);
    selectDamageType('Fire');
    fireEvent.click(screen.getByRole('button', { name: 'Choose Damage Type' }));
    expect(onConfirm).toHaveBeenCalledWith('Fire');
    expect(fiendishResilienceHandler.applyTypeChoice).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  it('replaces the selection UI with the result screen after a successful apply, closed by Done', async () => {
    const onClose = vi.fn();
    fiendishResilienceHandler.applyTypeChoice.mockResolvedValue(mockSuccessResult);
    render(<SingleResistanceSelectionModal {...makeProps({ onClose })} />);
    selectDamageType('Acid');
    fireEvent.click(screen.getByRole('button', { name: 'Choose Damage Type' }));

    await screen.findByRole('button', { name: 'Done' });
    expect(screen.getByText('Fiendish Resilience: Acid selected. You gain resistance to Acid damage.')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays on the selection screen when applyTypeChoice resolves without a result', async () => {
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

    it('onConfirm leg: same-tick double-press confirms once, commits both footer faces inert, and holds (host owns the unmount)', () => {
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

  it('calls onClose when Cancel is clicked', () => {
    const onClose = vi.fn();
    render(<SingleResistanceSelectionModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('styles via scoped classes, keeping only dynamic selection colors inline (no-inline-styles convention)', () => {
    // fix#313 recipe pin: statics from the former inline styles on the container,
    // option label, radio input, and "(current)" marker (:30/:36/:39/:77-era) now
    // live in SingleResistanceSelectionModal.css (exact-value migration); the only
    // lawful inline is the selection-derived background/border on option labels
    // (dynamic-data exception).
    render(<SingleResistanceSelectionModal {...makeProps({ action: { ...baseAction, existingType: 'Fire' } })} />);

    const list = document.querySelector('.single-resistance-types');
    expect(list).toBeTruthy();
    expect(list.getAttribute('style')).toBeNull();

    const rows = list.querySelectorAll('.single-resistance-option');
    expect(rows).toHaveLength(3);
    const inputs = list.querySelectorAll('.single-resistance-input');
    expect(inputs).toHaveLength(3);

    // Rows at rest: inline attr carries ONLY background/border — no statics
    // (display/padding/margin/cursor/border-radius are class-owned).
    for (const row of rows) {
      const inline = row.getAttribute('style') || '';
      expect(inline).toMatch(/background/i);
      expect(inline).toMatch(/border/i);
      expect(inline).not.toMatch(/display|padding|margin|cursor|border-radius/i);
    }
    // Whole-body census at rest: exactly the three option labels are inline-styled.
    expect(document.querySelectorAll('.sp-body [style]')).toHaveLength(3);

    // Static-only sites are style-free ("(current)" text itself pinned above).
    for (const input of inputs) expect(input.getAttribute('style')).toBeNull();
    const current = list.querySelector('.single-resistance-current');
    expect(current).toBeTruthy();
    expect(current.getAttribute('style')).toBeNull();

    // Selecting flips only dynamic inline values: link-colored solid border on the
    // chosen row; the untouched Cold row stays transparent.
    selectDamageType('Acid');
    const acidRow = screen.getByText('Acid').closest('.single-resistance-option');
    expect(acidRow.getAttribute('style') || '').toMatch(/var\(--color-link\)/);
    const coldRow = screen.getByText('Cold').closest('.single-resistance-option');
    expect(coldRow.getAttribute('style') || '').toMatch(/transparent/);
    expect(document.querySelectorAll('.sp-body [style]')).toHaveLength(3);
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

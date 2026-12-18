// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MistyWandererModal from './MistyWandererModal.jsx';

// ── Mocked modules ──

vi.mock('../../../services/automation/handlers/class-warlock/mistyWandererHandler.js', () => ({
  confirmMistyWanderer: vi.fn(),
}));

// CLA-229: companion select is populated from the live combatSummary.
let mockCombatSummary = { creatures: [] };
vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => mockCombatSummary),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
}));

// ── Re-import mocked modules ──

import { confirmMistyWanderer } from '../../../services/automation/handlers/class-warlock/mistyWandererHandler.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// ── Fixtures ──

const baseAction = { name: 'Misty Wanderer' };
const basePlayerStats = { name: 'Warlock1', level: 3 };

const mockResult = {
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: 'Misty Wanderer',
    description: 'Misty Wanderer: Cast Misty Step (0 remaining).',
  },
};

function makeProps(overrides) {
  return {
    action: baseAction,
    playerStats: basePlayerStats,
    campaignName: 'test-campaign',
    onClose: vi.fn(),
    ...(overrides || {}),
  };
}

// ── Tests ──

describe('MistyWandererModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCombatSummary = { creatures: [] };
    getRuntimeValue.mockReturnValue(undefined);
    confirmMistyWanderer.mockResolvedValue(mockResult);
  });

  it('renders header, spell description, companion prompt, and pre-confirm controls', () => {
    const action = { ...baseAction, name: 'Custom Misty Step' };
    render(<MistyWandererModal {...makeProps({ action })} />);

    // Header shows the action name (not a hardcoded label)
    expect(screen.getByText('Custom Misty Step')).toBeInTheDocument();
    expect(screen.getByText(/Bring a willing creature within 5 feet/)).toBeInTheDocument();
    expect(screen.getByText(/The creature appears in an unoccupied space within 5 feet/)).toBeInTheDocument();
    // Fresh character with no stored pool defaults to max; Done only appears post-cast
    expect(screen.getByText(/Free casts remaining: 1 \/ 1/)).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('');
    expect(screen.getByRole('button', { name: /Cast Misty Step/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  it('populates the companion select with combatants other than the caster (CLA-229)', () => {
    mockCombatSummary = {
      creatures: [
        { name: 'Warlock1', type: 'player' },
        { name: 'HexWarlock', type: 'player' },
        { name: 'Goblin Boss', type: 'monster' },
      ],
    };
    render(<MistyWandererModal {...makeProps()} />);
    const optionValues = Array.from(screen.getByRole('combobox').querySelectorAll('option')).map(o => o.value);
    expect(optionValues).toEqual(['', 'HexWarlock', 'Goblin Boss']);
  });

  it('reads free casts remaining from the runtime pool, defaulting to max', () => {
    const { rerender } = render(<MistyWandererModal {...makeProps({ usesMax: 3 })} />);
    expect(getRuntimeValue).toHaveBeenCalledWith(
      'Warlock1',
      expect.stringContaining('freeCastCount'),
      'test-campaign'
    );
    expect(screen.getByText(/Free casts remaining: 3 \/ 3/)).toBeInTheDocument();

    getRuntimeValue.mockReturnValue(2);
    rerender(<MistyWandererModal {...makeProps({ usesMax: 3 })} />);
    expect(screen.getByText(/Free casts remaining: 2 \/ 3/)).toBeInTheDocument();
  });

  it('casts with no companion, shows the result view, and Done closes the modal', async () => {
    const onClose = vi.fn();
    render(<MistyWandererModal {...makeProps({ onClose })} />);

    fireEvent.click(screen.getByRole('button', { name: /Cast Misty Step/ }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    expect(confirmMistyWanderer).toHaveBeenCalledWith(baseAction, basePlayerStats, 'test-campaign', false, null);
    expect(document.querySelector('.sp-body')).toHaveTextContent('Misty Wanderer: Cast Misty Step (0 remaining).');
    expect(screen.queryByRole('button', { name: /Cast Misty Step/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('passes the selected companion to confirmMistyWanderer', async () => {
    mockCombatSummary = { creatures: [{ name: 'HexWarlock', type: 'player' }] };
    render(<MistyWandererModal {...makeProps()} />);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'HexWarlock' } });
    fireEvent.click(screen.getByRole('button', { name: /Cast Misty Step/ }));

    await waitFor(() => {
      expect(confirmMistyWanderer).toHaveBeenCalledWith(baseAction, basePlayerStats, 'test-campaign', true, 'HexWarlock');
    });
  });

  it('Cancel closes the modal; clicking the overlay background does not', () => {
    const onClose = vi.fn();
    render(<MistyWandererModal {...makeProps({ onClose })} />);

    fireEvent.click(document.querySelector('.sp-overlay'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Escaped-render regression (injection-audit Wave C #16, 2026-12-15): the
  // result face renders the handler description as JSX text (the old
  // dangerouslySetInnerHTML sink is gone) — a markup-laden allyName (the
  // GM-authored-data face interpolated by mistyWandererHandler's bring-ally
  // clause) must render LITERALLY, never as injected elements.
  // Mutant-discriminating against a sink regression: the raw literal copy
  // fails getByText (text split across injected elements) and the element
  // census bites independently.
  it('result copy escapes markup in allyName — literal text, zero element injection', async () => {
    const hostile = 'Misty Wanderer: Cast Misty Step (0 remaining). Brought <b>Bolgor</b> to an unoccupied space within 5 feet of your destination.';
    confirmMistyWanderer.mockResolvedValue({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Misty Wanderer', description: hostile },
    });
    const { container } = render(<MistyWandererModal {...makeProps()} />);

    fireEvent.click(screen.getByRole('button', { name: /Cast Misty Step/ }));
    await screen.findByRole('button', { name: 'Done' });

    const body = container.querySelector('.sp-body');
    expect(body).not.toBeNull();
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });

  // ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY
  // FLEET; ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom):
  // handleConfirm awaits confirmMistyWanderer INLINE (self-apply — NOT
  // picker-hosted; the result face swaps the view only post-resolve), so a
  // same-tick double-press re-fires the confirm over the window (double
  // freeCastCount decrement + double ability_use row). Raw-dispatchEvent
  // shape (#511/#521 mutant-discriminating): jsdom fires onClick on
  // programmatically disabled buttons, so the ref latch is the only guard in
  // the window. HOLD verdict (#519 discipline): confirmMistyWanderer cannot
  // reject (sync setRuntimeValue mirror + the awaited addEntry carries its own
  // .catch), the exhausted-count refusal arm is a RESOLVED settle that swaps
  // to the result view, and no retry face exists — the latch holds through
  // the settle; the result view is the terminal truth.
  it('same-tick double-press on Cast casts once, commits both footer faces inert, and swaps to the result view', async () => {
    let resolveCast;
    confirmMistyWanderer.mockReturnValueOnce(new Promise(r => { resolveCast = r; }));
    render(<MistyWandererModal {...makeProps()} />);

    act(() => {
      const castBtn = screen.getByRole('button', { name: /Cast Misty Step/ });
      castBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      castBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(confirmMistyWanderer).toHaveBeenCalledTimes(1);
    expect(confirmMistyWanderer).toHaveBeenCalledWith(baseAction, basePlayerStats, 'test-campaign', false, null);

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(screen.getByRole('button', { name: /Cast Misty Step/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: /Cast Misty Step/ }));
    expect(confirmMistyWanderer).toHaveBeenCalledTimes(1);

    // The wait ends on the cast result: the result view replaces the chooser —
    // one dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveCast(mockResult);
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(confirmMistyWanderer).toHaveBeenCalledTimes(1);
  });
});

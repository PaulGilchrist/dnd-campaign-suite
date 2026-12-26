// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ThirdEyeModal from './ThirdEyeModal.jsx';

// Write contract owned by this modal:
//   Apply → applyThirdEye(action, playerStats, campaignName, selected) — the exact
//     props objects plus the radio-selected benefit name, defaulting to the first
//     option — then each resolved logEntries item is flushed via
//     addEntry(campaignName, entry) in order, failures swallowed with console.error.
//     The result view renders the handler's description as literal JSX text
//     (never HTML) and Done closes once.
//   Cancel → onClose once, handler never runs.
//   Overlay/modal-surface clicks are inert — .sp-overlay carries no handler.

// ── Mocked modules ──

vi.mock('../../../../services/automation/handlers/class-wizard/thirdEyeHandler.js', () => ({
  applyThirdEye: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

// Re-import mocked modules after mocking
import { applyThirdEye } from '../../../../services/automation/handlers/class-wizard/thirdEyeHandler.js';
import { addEntry } from '../../../../services/ui/logService.js';

// ── Fixtures ──

// Fresh per call: pristine callback and per-test payload objects for exact-arg and
// same-object-identity assertions (no shared baseProps leaking between tests).
function makeProps(overrides = {}) {
  return {
    action: { name: 'Third Eye', automation: { duration: 'short_or_long_rest' } },
    playerStats: { name: 'Wizard1', level: 14 },
    campaignName: 'test-campaign',
    onClose: vi.fn(),
    ...overrides,
  };
}

function thirdEyeResult(description, logEntries) {
  return {
    type: 'popup',
    payload: { type: 'automation_info', name: 'Third Eye', description },
    ...(logEntries ? { logEntries } : {}),
  };
}

// ── Tests ──

describe('ThirdEyeModal', () => {
  let consoleError;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    applyThirdEye.mockResolvedValue(thirdEyeResult('Third Eye: Darkvision (120 feet) chosen. You gain Darkvision out to a range of 120 feet.'));
    // addEntry must return a Promise — the component chains .catch() on it.
    addEntry.mockResolvedValue({});
  });

  afterEach(() => {
    // clearAllMocks keeps mockResolvedValue implementations — reset both mocks so
    // per-test overrides (custom logs, rejections) never leak forward.
    applyThirdEye.mockReset();
    addEntry.mockReset();
    consoleError.mockRestore();
  });

  // ── Initial render + surface inertness ──

  it('renders the selection view: header, prompt, three radios with the first pre-selected, enabled Apply — and overlay/modal/header clicks are inert', () => {
    const props = makeProps();
    const { container } = render(<ThirdEyeModal {...props} />);
    expect(screen.getByText('Third Eye')).toBeInTheDocument();
    expect(screen.getByText(/Choose a benefit \(lasts until start of Short or Long Rest\)/)).toBeInTheDocument();

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(3);
    const names = ['Darkvision (120 feet)', 'Greater Comprehension', 'See Invisibility'];
    names.forEach((name, i) => {
      const radio = screen.getByRole('radio', { name: new RegExp(name.replace(/[()]/g, '\\$&')) });
      expect(radio).toBe(radios[i]);
      if (i === 0) expect(radio).toBeChecked();
      else expect(radio).not.toBeChecked();
    });

    expect(screen.getByRole('button', { name: 'Use Bonus Action' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Darkvision/ })); // re-click checked radio: controlled, stays selected
    expect(screen.getByRole('radio', { name: /Darkvision/ })).toBeChecked();

    // No surface outside the controls carries a close/apply handler.
    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    fireEvent.click(container.querySelector('.sp-header'));
    expect(props.onClose).not.toHaveBeenCalled();
    expect(applyThirdEye).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  // ── Selection gating and apply — exact write contract ──
  // Default (first option, never clicked) and explicit selection paths — the
  // middle option adds nothing beyond the onChange wiring the third case proves.

  it.each([
    ['default first option', 0, 'Darkvision (120 feet)'],
    ['explicit selection', 2, 'See Invisibility'],
  ])('applying with the %s applies the exact selection %s with the same prop objects, once', async (_label, index, name) => {
    const props = makeProps();
    render(<ThirdEyeModal {...props} />);
    if (index > 0) {
      fireEvent.click(screen.getByRole('radio', { name: new RegExp(name.replace(/[()]/g, '\\$&')) }));
    }
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use Bonus Action' }));
    });

    expect(applyThirdEye).toHaveBeenCalledTimes(1);
    expect(applyThirdEye).toHaveBeenCalledWith(props.action, props.playerStats, 'test-campaign', name);
    // same-object identity, not just deep-equal fixtures
    expect(applyThirdEye.mock.calls[0][0]).toBe(props.action);
    expect(applyThirdEye.mock.calls[0][1]).toBe(props.playerStats);
    await screen.findByRole('button', { name: 'Done' });
  });

  // ── Result view + escaped-render regression (Wave D2 #37, injection-audit
  // PLAIN-ESCAPE): the result face renders result.payload.description as JSX
  // text — a markup-laden description must render LITERALLY, never as injected
  // elements (the old dangerouslySetInnerHTML sink parsed description markup as
  // raw HTML). Mutant-discriminating on both legs: under the old sink
  // getByText(full literal copy) fails AND the element census bites independently.

  it('result view renders the handler description as literal escaped text (no element injection), hides all selection controls, and Done closes once without re-applying', async () => {
    const props = makeProps();
    const hostile = 'Third Eye: <strong>Greater Comprehension</strong> chosen. You can read <em>any</em> language <img src=x>.';
    applyThirdEye.mockResolvedValue(thirdEyeResult(hostile));
    const { container } = render(<ThirdEyeModal {...props} />);
    fireEvent.click(screen.getByRole('radio', { name: /Greater Comprehension/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use Bonus Action' }));
    });

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.getByText('Third Eye')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use Bonus Action' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);

    // Literal render: the RAW markup string is one text node's content — proves
    // the view renders the handler response, not the static option copy.
    const body = container.querySelector('.sp-body');
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();

    fireEvent.click(container.querySelector('.sp-modal')); // inert even in the result view
    expect(props.onClose).not.toHaveBeenCalled();

    fireEvent.click(done);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(applyThirdEye).toHaveBeenCalledTimes(1);
  });

  // ── Cancel ──

  it('Cancel closes once, discards a non-default selection, and never applies or logs', () => {
    const props = makeProps();
    render(<ThirdEyeModal {...props} />);
    fireEvent.click(screen.getByRole('radio', { name: /See Invisibility/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(applyThirdEye).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  // ── Log flushing ──

  it('flushes handler logEntries to addEntry in order with exact campaign and same-object entry payloads, after the handler resolves', async () => {
    const entries = [
      { characterName: 'Wizard1', type: 'ability_use', abilityName: 'The Third Eye', description: 'Wizard1 uses The Third Eye, choosing Darkvision (120 feet).', timestamp: 123 },
      { characterName: 'Wizard1', type: 'info', description: 'Darkvision active.', timestamp: 124 },
    ];
    applyThirdEye.mockResolvedValue(thirdEyeResult('Granted.', entries));
    render(<ThirdEyeModal {...makeProps()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use Bonus Action' }));
    });

    await screen.findByRole('button', { name: 'Done' });
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(addEntry).toHaveBeenCalledWith('test-campaign', entries[0]);
    expect(addEntry).toHaveBeenCalledWith('test-campaign', entries[1]);
    expect(addEntry.mock.calls[0][1]).toBe(entries[0]);
    expect(addEntry.mock.calls[1][1]).toBe(entries[1]);
    // flush strictly follows the handler
    expect(applyThirdEye.mock.invocationCallOrder[0]).toBeLessThan(addEntry.mock.invocationCallOrder[0]);
  });

  it('does not call addEntry when the handler returns no logEntries, but still reaches the result view', async () => {
    applyThirdEye.mockResolvedValue(thirdEyeResult('Granted quietly.'));
    render(<ThirdEyeModal {...makeProps()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use Bonus Action' }));
    });
    await screen.findByRole('button', { name: 'Done' });
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('reaches the result view when a log write rejects, logging the error without re-throwing', async () => {
    applyThirdEye.mockResolvedValue(thirdEyeResult('Granted.', [
      { characterName: 'Wizard1', type: 'ability_use', description: 'uses The Third Eye', timestamp: 123 },
    ]));
    addEntry.mockRejectedValueOnce(new Error('log service down'));
    render(<ThirdEyeModal {...makeProps()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use Bonus Action' }));
    });
    await screen.findByRole('button', { name: 'Done' });
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalled();
  });

  // ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY
  // FLEET, SUB-BATCH B; ShieldBash #481/#511/#519 family idiom):
  // handleApply awaits applyThirdEye INLINE plus the logEntries flush with a
  // dispatchedRef latch — without it a same-tick double-press re-fires the whole
  // cycle over the await window (double buff-array write attempt + double
  // ability_use log rows). Raw-dispatchEvent same-tick shape (#511/#521
  // mutant-discriminating): jsdom fires onClick on programmatically disabled
  // buttons, so the ref latch is the only guard in the window — the addEntry
  // times(1) pin bites the double-flush leg independently. HOLD verdict
  // (#519 discipline): applyThirdEye cannot reject and the flush legs are each
  // .catch'd (resolve-only); NO retry face exists — the latch holds through the
  // settle; the result view is the terminal truth.

  it('same-tick double-press on Use Bonus Action applies once (single log flush), commits both footer faces inert, and swaps to the result view', async () => {
    const entries = [
      { characterName: 'Wizard1', type: 'ability_use', description: 'uses The Third Eye', timestamp: 123 },
    ];
    let resolveApply;
    applyThirdEye.mockReturnValueOnce(new Promise(r => { resolveApply = r; }));
    render(<ThirdEyeModal {...makeProps()} />);

    act(() => {
      const btn = screen.getByRole('button', { name: 'Use Bonus Action' });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(applyThirdEye).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // + the family committed-note.
    expect(screen.getByRole('button', { name: 'Use Bonus Action' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: 'Use Bonus Action' }));
    expect(applyThirdEye).toHaveBeenCalledTimes(1);

    // The wait ends on the apply result: the flush runs ONCE, then the result
    // view replaces the chooser — one dispatch for the whole cycle, latch held.
    await act(async () => {
      resolveApply(thirdEyeResult('Granted.', entries));
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(applyThirdEye).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith('test-campaign', entries[0]);
  });
});

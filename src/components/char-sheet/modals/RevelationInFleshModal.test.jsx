// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import RevelationInFleshModal from './RevelationInFleshModal.jsx';

vi.mock(
  '../../../services/automation/handlers/class-warlock/revelationInFleshHandler.js',
  () => ({
    applyRevelationOptions: vi.fn(),
  })
);

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockImplementation(() => Promise.resolve()),
}));

import * as revelationHandler from '../../../services/automation/handlers/class-warlock/revelationInFleshHandler.js';
import { addEntry } from '../../../services/ui/logService.js';

const mockOnClose = vi.fn();

const baseAction = {
  name: 'Revelation in Flesh',
  automation: {
    options: [
      { name: 'Charm Person', description: 'Gain the ability to charm others' },
      { name: 'Detect Thoughts', description: 'Read the thoughts of others' },
      { name: 'Elongated Fingers', description: 'Your fingers stretch and become prehensile' },
    ],
    duration: '10_minutes',
  },
};

const baseProps = {
  action: baseAction,
  playerStats: { name: 'Warlock1', level: 5, hitPoints: 30 },
  campaignName: 'test-campaign',
  onClose: mockOnClose,
};

function makeProps(overrides) {
  return { ...baseProps, ...(overrides || {}) };
}

function successResult(description, logEntries) {
  return {
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: baseAction.name,
      description,
    },
    logEntries,
  };
}

async function selectAndActivate(...indices) {
  const checkboxes = screen.getAllByRole('checkbox');
  indices.forEach((i) => fireEvent.click(checkboxes[i]));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /Activate/ }));
  });
}

describe('RevelationInFleshModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue(undefined);
    revelationHandler.applyRevelationOptions.mockResolvedValue(
      successResult('Revelation in Flesh: chosen.', [])
    );
  });

  it('renders prompt, every option with its description, a disabled Activate until something is selected, and Cancel', () => {
    const { container } = render(<RevelationInFleshModal {...makeProps()} />);
    expect(screen.getByText('Revelation in Flesh')).toBeInTheDocument();
    expect(screen.getByText(/Choose bodily alterations/)).toBeInTheDocument();
    baseAction.automation.options.forEach((opt) => {
      expect(screen.getByText(opt.name)).toBeInTheDocument();
      expect(screen.getByText(new RegExp(opt.description))).toBeInTheDocument();
    });
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(screen.getByRole('button', { name: /Activate Revelation in Flesh/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(container.querySelector('.sp-overlay')).toBeInTheDocument();
  });

  it('toggles options and enables Activate only while at least one option is selected', () => {
    render(<RevelationInFleshModal {...makeProps()} />);
    const [first] = screen.getAllByRole('checkbox');
    const activate = screen.getByRole('button', { name: /Activate/ });

    fireEvent.click(first);
    expect(first).toBeChecked();
    expect(activate).toBeEnabled();

    fireEvent.click(first);
    expect(first).not.toBeChecked();
    expect(activate).toBeDisabled();
  });

  it('renders a usable modal with no checkboxes when options are absent, and omits missing descriptions', () => {
    const { unmount } = render(
      <RevelationInFleshModal {...makeProps({ action: { name: 'Revelation in Flesh' } })} />
    );
    expect(screen.getByText(/Choose bodily alterations/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    unmount();

    render(
      <RevelationInFleshModal
        {...makeProps({
          action: {
            name: 'Revelation in Flesh',
            automation: { options: [{ name: 'Without Desc' }] },
          },
        })}
      />
    );
    const nameOnly = screen.getByText('Without Desc');
    expect(nameOnly).toBeInTheDocument();
    expect(nameOnly.closest('label').querySelector('span')).toBeNull();
  });

  it('activates with the selected names, logs each returned logEntry, then swaps the selection UI for a plain-text result screen closed by Done', async () => {
    // Producer-shape plain copy — mirrors revelationInFleshHandler.js:116
    // (`${action.name}: ${validOptions.join(', ')} chosen. (N SP spent, …)`).
    const description = 'Revelation in Flesh: Charm Person, Detect Thoughts chosen. (2 SP spent, duration: 10 minutes)';
    const logEntry = { characterName: 'Warlock1', type: 'ability_use', description: 'Charm Person chosen. (1 SP spent, duration: 10 minutes)' };
    revelationHandler.applyRevelationOptions.mockResolvedValue(
      successResult(description, [logEntry, { ...logEntry, description: 'Detect Thoughts chosen. (1 SP spent, duration: 10 minutes)' }])
    );

    render(<RevelationInFleshModal {...makeProps()} />);
    await selectAndActivate(0, 1);

    expect(revelationHandler.applyRevelationOptions).toHaveBeenCalledWith(
      baseProps.action,
      baseProps.playerStats,
      baseProps.campaignName,
      ['Charm Person', 'Detect Thoughts']
    );
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(addEntry).toHaveBeenCalledWith(baseProps.campaignName, logEntry);
    expect(addEntry).toHaveBeenCalledWith(
      baseProps.campaignName,
      expect.objectContaining({ description: 'Detect Thoughts chosen. (1 SP spent, duration: 10 minutes)' })
    );

    await waitFor(() => {
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.queryByText(/Choose bodily alterations/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    });
    expect(screen.getByText(description)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(mockOnClose).toHaveBeenCalledTimes(1);
  });

  it('shows the handler description without logging when the handler returns no logEntries (e.g. insufficient SP)', async () => {
    revelationHandler.applyRevelationOptions.mockResolvedValue({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: baseAction.name,
        description: 'Revelation in Flesh: Not enough Sorcery Points. Need 2, have 1.',
      },
    });

    render(<RevelationInFleshModal {...makeProps()} />);
    await selectAndActivate(0);

    await waitFor(() => {
      expect(screen.getByText(/Not enough Sorcery Points/)).toBeInTheDocument();
    });
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('still shows the result screen when a campaign log write fails', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    addEntry.mockRejectedValueOnce(new Error('log write failed'));
    revelationHandler.applyRevelationOptions.mockResolvedValue(
      successResult('One option chosen.', [{ description: 'Charm Person chosen.' }])
    );

    render(<RevelationInFleshModal {...makeProps()} />);
    await selectAndActivate(0);

    await waitFor(() => {
      expect(screen.getByText('One option chosen.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    expect(consoleSpy).toHaveBeenCalledWith(
      '[revelationInFleshModal:log-error]',
      expect.any(Error)
    );
    consoleSpy.mockRestore();
  });

  it('closes via Cancel but ignores overlay clicks', () => {
    const { container } = render(<RevelationInFleshModal {...makeProps()} />);

    fireEvent.click(container.querySelector('.sp-overlay'));
    expect(mockOnClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockOnClose).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D1 #24, injection-audit PLAIN-ESCAPE):
  // the result face renders result.payload.description as JSX text — a
  // markup-laden description (rules-data face: option names + action.name via
  // revelationInFleshHandler.js) must render LITERALLY, never as injected
  // elements. The old dangerouslySetInnerHTML sink (:44) parsed description
  // markup as raw HTML. Both legs are mutant-discriminating against a sink
  // regression: under the old sink getByText(full literal copy) fails (text
  // split across injected elements) AND the element census bites independently.
  it('result copy escapes markup — literal text, zero element injection', async () => {
    const hostile = 'Revelation in Flesh: <b>Bolgor</b>, <img src=x> chosen. (2 SP spent, duration: 10 minutes)';
    revelationHandler.applyRevelationOptions.mockResolvedValue(successResult(hostile, []));

    const { container } = render(<RevelationInFleshModal {...makeProps()} />);
    await selectAndActivate(0);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });

  // ── Committed latch (fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A;
  // ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom) ──
  // handleApply awaits applyRevelationOptions INLINE (self-apply — the result
  // face swaps the view only post-resolve), so a same-tick double-press re-fires
  // the spend over the window: the sorceryPoints read is the sync mirror, so the
  // second press's spend gate PASSES and DOUBLE-SPENDS (double activeBuffs write
  // + double log rows); with SP for only one selection it renders a FALSE 'Not
  // enough Sorcery Points' refusal over the successful cast. Raw-dispatchEvent
  // shape (#511/#521 mutant-discriminating): jsdom fires onClick on
  // programmatically disabled buttons, so the ref latch is the only guard in the
  // window — WITHOUT it the second press re-enters the handler. The hanging
  // first settle holds the await window open so the committed face is observable
  // mid-window; the post-flush re-click leg proves the held latch survives.
  it('same-tick double-press activates ONCE — the second press stands down on the latch (committed face inert)', async () => {
    let resolveApply;
    revelationHandler.applyRevelationOptions.mockReturnValueOnce(
      new Promise(r => { resolveApply = r; })
    );
    render(<RevelationInFleshModal {...makeProps()} />);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);

    act(() => {
      const activate = screen.getByRole('button', { name: /Activate Revelation in Flesh/ });
      activate.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      activate.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE dispatch with the exact args.
    expect(revelationHandler.applyRevelationOptions).toHaveBeenCalledTimes(1);
    expect(revelationHandler.applyRevelationOptions).toHaveBeenCalledWith(
      baseProps.action,
      baseProps.playerStats,
      baseProps.campaignName,
      ['Charm Person']
    );

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(screen.getByRole('button', { name: /Activate Revelation in Flesh/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: /Activate Revelation in Flesh/ }));
    expect(revelationHandler.applyRevelationOptions).toHaveBeenCalledTimes(1);

    // The wait ends: the activation completes EXACTLY ONCE — result screen,
    // one dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveApply(successResult('Revelation in Flesh: Charm Person chosen. (1 SP spent, duration: 10 minutes)', []));
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(revelationHandler.applyRevelationOptions).toHaveBeenCalledTimes(1);
    expect(mockOnClose).not.toHaveBeenCalled();
  });
});

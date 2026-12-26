// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PrimalCompanionBonusActionModal from './PrimalCompanionBonusActionModal.jsx';

vi.mock('../../../services/automation/handlers/class-ranger/primalCompanionHandler.js', () => ({
  // Command-shaped copy: the description echoes the commanded action so each
  // case asserts ITS OWN result text (not a fixed Dash string).
  applyBonusActionCommand: vi.fn((action, playerStats, campaignName, command) => Promise.resolve({
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: action.name,
      automationType: 'bonus_action',
      // Producer-shape plain copy — mirrors primalCompanionHandler.js:733
      // (`${action.name}: Commanded ${companionType} to take a ${selectedAction}…`).
      // The result face renders it as JSX text (Wave D1 #30 PLAIN-ESCAPE);
      // the escaped-render census below is the hostile-input leg.
      description: `Primal Companion: Commanded Wolf to take a ${command} action as a Bonus Action.`,
      automation: { type: 'bonus_action' },
    },
  })),
}));

import * as primalCompanionHandler from '../../../services/automation/handlers/class-ranger/primalCompanionHandler.js';

const COMMANDS = [
  ['Dash', 'Double movement speed this turn'],
  ['Disengage', "Movement doesn't trigger opportunity attacks"],
  ['Dodge', 'Attackers have disadvantage against the companion'],
  ['Help', 'Next ally attack against a target has advantage'],
];

const baseProps = {
  action: {
    name: 'Primal Companion',
    automation: { type: 'bonus_action' },
  },
  playerStats: { name: 'Ranger1', level: 5 },
  campaignName: 'test-campaign',
  companionType: 'Wolf',
  onClose: vi.fn(),
};

function makeProps(overrides) {
  return { ...baseProps, ...(overrides || {}) };
}

function withAutomation(automationOverrides, overrides) {
  return makeProps({
    action: { name: 'Primal Companion', automation: { type: 'bonus_action', ...automationOverrides } },
    ...(overrides || {}),
  });
}

describe('PrimalCompanionBonusActionModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts with four unchecked commands and inert submit; selecting checks exclusively and enables submit without closing', () => {
    const onClose = vi.fn();
    render(<PrimalCompanionBonusActionModal {...makeProps({ onClose })} />);
    expect(screen.getByText('Primal Companion')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(COMMANDS.length);
    COMMANDS.forEach(([command, description]) => {
      const radio = screen.getByRole('radio', { name: new RegExp(`${command}.*${description}`) });
      expect(radio.checked).toBe(false);
    });

    // Submit is inert until a command is chosen.
    expect(screen.getByRole('button', { name: /Command Companion/ })).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: /^Dash/ }));
    expect(screen.getByRole('radio', { name: /^Dash/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Help/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: /Command Companion/ })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('only Cancel closes the modal — an overlay click must not dismiss it', () => {
    const onClose = vi.fn();
    render(<PrimalCompanionBonusActionModal {...makeProps({ onClose })} />);
    fireEvent.click(document.querySelector('.sp-overlay'));
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector('.sp-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // `false` and absent hit the same falsy branch of `canUseForceDamage &&`
  // (:38/:104) — one representative case covers both.
  it.each([
    { label: 'shown and unchecked', automation: { forceDamageOption: true }, present: true },
    { label: 'hidden when flag falsy or absent', automation: { forceDamageOption: false }, present: false },
  ])('force damage checkbox is $label', ({ automation, present }) => {
    render(<PrimalCompanionBonusActionModal {...withAutomation(automation)} />);
    const checkbox = screen.queryByLabelText(/Deal Force damage/);
    if (present) {
      expect(checkbox).toBeInTheDocument();
      expect(checkbox).not.toBeChecked();
    } else {
      expect(checkbox).not.toBeInTheDocument();
    }
  });

  it.each([
    { command: 'Help', force: false },
    { command: 'Dash', force: true },
  ])('commanding "$command" (force damage: $force) applies, shows the plain-text result, and Done closes', async ({ command, force }) => {
    const onClose = vi.fn();
    render(<PrimalCompanionBonusActionModal {...withAutomation({ forceDamageOption: true }, { onClose })} />);
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${command}`) })); });
    if (force) {
      await act(async () => { fireEvent.click(screen.getByLabelText(/Deal Force damage/)); });
    }
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Command Companion/ }));
    });

    expect(primalCompanionHandler.applyBonusActionCommand).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Primal Companion' }),
      expect.objectContaining({ name: 'Ranger1' }),
      'test-campaign',
      command,
      force,
    );

    // Result screen renders the handler's plain-text description as JSX text
    // (Wave D1 #30 PLAIN-ESCAPE — migrated from the old fixture-markup pin
    // that asserted a <b> element inside the result body). The mock echoes
    // the commanded action, so each case asserts its OWN result copy.
    // (Markup escaping is pinned by the dedicated hostile-input test below —
    // this mock's description carries no markup, so a render-time census here
    // would never bite.)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    const body = document.querySelector('.sp-body');
    expect(body.textContent).toContain(`Commanded Wolf to take a ${command} action`);

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D1 #30, injection-audit PLAIN-ESCAPE):
  // the result face renders result.payload.description as JSX text — a
  // markup-laden description (action name + companion type + command,
  // rules-data face via primalCompanionHandler.js applyBonusActionCommand)
  // must render LITERALLY, never as injected elements. The old
  // dangerouslySetInnerHTML sink (:39) parsed description markup as raw HTML.
  // Both legs are mutant-discriminating against a sink regression: under the
  // old sink getByText(full literal copy) fails (text split across injected
  // elements) AND the element census bites independently.
  it('result copy escapes markup — literal text, zero element injection', async () => {
    const hostile = 'Primal Companion: Commanded <b>Wolf</b> to take a <img src=x> action as a Bonus Action.';
    primalCompanionHandler.applyBonusActionCommand.mockResolvedValueOnce({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Primal Companion',
        automationType: 'bonus_action',
        description: hostile,
        automation: { type: 'bonus_action' },
      },
    });

    const { container } = render(<PrimalCompanionBonusActionModal {...makeProps()} />);
    fireEvent.click(screen.getByRole('radio', { name: /^Dash/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Command Companion/ }));
    });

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
  // handleApply awaits applyBonusActionCommand INLINE (self-apply — the result
  // face swaps the view only post-resolve), so a same-tick double-press re-fires
  // the command over the window: a DUPLICATE automation log row for the same
  // commanded bonus action (the command itself is GM-adjudicated flavor text —
  // the row is the commit). Raw-dispatchEvent shape (#511/#521
  // mutant-discriminating): jsdom fires onClick on programmatically disabled
  // buttons, so the ref latch is the only guard in the window — WITHOUT it the
  // second press re-enters the handler. The hanging first settle holds the await
  // window open so the committed face is observable mid-window; the post-flush
  // re-click leg proves the held latch survives. HOLD verdict (#519 discipline):
  // the handler cannot reject (sync reads + the single .catch'd addEntry leg),
  // no retry face exists, the result view is terminal. See component comment.
  it('same-tick double-press commands ONCE — the second press stands down on the latch (committed face inert)', async () => {
    let resolveApply;
    primalCompanionHandler.applyBonusActionCommand.mockReturnValueOnce(
      new Promise(r => { resolveApply = r; })
    );
    const onClose = vi.fn();
    render(<PrimalCompanionBonusActionModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getByRole('radio', { name: /^Dash/ }));

    act(() => {
      const command = screen.getByRole('button', { name: /Command Companion/ });
      command.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      command.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE dispatch with the exact args.
    expect(primalCompanionHandler.applyBonusActionCommand).toHaveBeenCalledTimes(1);
    expect(primalCompanionHandler.applyBonusActionCommand).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Primal Companion' }),
      expect.objectContaining({ name: 'Ranger1' }),
      'test-campaign',
      'Dash',
      false,
    );

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(screen.getByRole('button', { name: /Command Companion/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: /Command Companion/ }));
    expect(primalCompanionHandler.applyBonusActionCommand).toHaveBeenCalledTimes(1);

    // The wait ends: the command completes EXACTLY ONCE — result screen, one
    // dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveApply({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Primal Companion',
          automationType: 'bonus_action',
          description: 'Primal Companion: Commanded Wolf to take a Dash action as a Bonus Action.',
          automation: { type: 'bonus_action' },
        },
      });
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(primalCompanionHandler.applyBonusActionCommand).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});

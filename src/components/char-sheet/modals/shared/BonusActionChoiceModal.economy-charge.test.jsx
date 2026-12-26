// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// LANE: BonusActionChoiceModal economy CHARGE (bug-action-economy-chooser-modal-never-charges).
// The chooser is a deferred lane: useCharActionsAutomation gates the row at click
// ('modal' results defer their L5-002 charge to the apply seam, plan §7.2), and this
// modal's handleApply is that seam. Pin HERE: confirm charges the bonusAction slot
// exactly once with exact args, AFTER the handler resolves (charge-on-resolve); any
// non-confirm path (no selection, no-result apply, Cancel, background clicks) spends
// nothing; each chooser open spends one slot per execution. Off-switch zero-write
// guarantee is owned by chargeEconomy.test.js — here chargeSlot is mocked, only ITS
// call sites are pinned. Selection-gating / latch faces / logging / grant shapes are
// owned by BonusActionChoiceModal.test.jsx and BonusActionChoiceModal.one-row-per-use
// .test.jsx; handler grants by bonusActionChoiceHandler.test.js — not duplicated here.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import BonusActionChoiceModal from './BonusActionChoiceModal.jsx';

vi.mock('../../../../services/automation/handlers/combat/bonusActionChoiceHandler.js', () => ({
  applyBonusActionChoice: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/combat/chargeEconomy.js', () => ({
  chargeSlot: vi.fn(() => true),
}));

import * as bonusActionHandler from '../../../../services/automation/handlers/combat/bonusActionChoiceHandler.js';
import { chargeSlot } from '../../../../services/combat/chargeEconomy.js';

const callOrder = [];

const cunningAction = {
  name: 'Cunning Action',
  automation: {
    type: 'bonus_action_choice',
    casting_time: '1 bonus action',
    options: [
      { name: 'Dash', description: 'Double your movement speed until the end of the turn' },
      { name: 'Disengage', description: 'Your movement doesn\'t provoke opportunity attacks until the end of the turn' },
    ],
  },
};

const baseProps = {
  action: cunningAction,
  playerStats: { name: 'AasimarTest', level: 20 },
  campaignName: 'test-campaign',
  onClose: vi.fn(),
};

function popupResult(description) {
  return {
    type: 'popup',
    payload: { type: 'automation_info', name: cunningAction.name, description, automation: cunningAction.automation },
  };
}

async function applyDash() {
  fireEvent.click(document.querySelectorAll('input[type="radio"]')[0]);
  fireEvent.click(screen.getByRole('button', { name: /Use Bonus Action/ }));
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  });
}

describe('BonusActionChoiceModal economy charge (L5-002 deferred lane)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callOrder.length = 0;
    bonusActionHandler.applyBonusActionChoice.mockImplementation(async () => {
      callOrder.push('apply');
      return popupResult('Dash selected: You take the Dash bonus action.');
    });
    chargeSlot.mockImplementation(() => {
      callOrder.push('charge');
      return true;
    });
  });

  it('confirm charges the bonusAction slot exactly once with exact args — only AFTER the handler resolves (charge-on-resolve, not charge-on-open)', async () => {
    render(<BonusActionChoiceModal {...baseProps} />);
    // Modal open + option selected: nothing charged yet (the click-time gate deferred it).
    fireEvent.click(document.querySelectorAll('input[type="radio"]')[0]);
    expect(chargeSlot).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Use Bonus Action/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    expect(chargeSlot).toHaveBeenCalledTimes(1);
    expect(chargeSlot).toHaveBeenCalledWith({
      creatureName: 'AasimarTest',
      bucket: 'bonusAction',
      campaignName: 'test-campaign',
    });
    expect(callOrder).toEqual(['apply', 'charge']);
  });

  it('one charge per chooser open across repeated opens — no double-charge, no missed charge', async () => {
    const view = render(<BonusActionChoiceModal {...baseProps} />);
    await applyDash();
    expect(chargeSlot).toHaveBeenCalledTimes(1);

    // The parent remounts a fresh chooser per open (modal state nulled on close):
    // a second resolved execution must charge again — the lane never double-charges
    // one confirm, and one spent slot per execution is what the assertCanAct gate
    // reads to refuse the next click.
    view.unmount();
    render(<BonusActionChoiceModal {...baseProps} />);
    await applyDash();
    expect(chargeSlot).toHaveBeenCalledTimes(2);
    expect(chargeSlot).toHaveBeenLastCalledWith({
      creatureName: 'AasimarTest',
      bucket: 'bonusAction',
      campaignName: 'test-campaign',
    });
  });

  // No-result settle under the committed latch (fixpass#SUB-BATCH-C): the charge
  // gate (`if (res)`) is untouched — nothing charged. The arm is synthetic (the
  // real handler always returns a popup); the committed-inert chooser face is
  // owned by BonusActionChoiceModal.test.jsx.
  it('a no-result apply resolves the charge gate: charges nothing', async () => {
    bonusActionHandler.applyBonusActionChoice.mockResolvedValue(null);
    render(<BonusActionChoiceModal {...baseProps} />);
    fireEvent.click(document.querySelectorAll('input[type="radio"]')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Use Bonus Action/ }));
    await waitFor(() => {
      expect(bonusActionHandler.applyBonusActionChoice).toHaveBeenCalledTimes(1);
    });
    expect(chargeSlot).not.toHaveBeenCalled();
  });

  it('dismissal without confirm spends nothing — Cancel and background clicks', () => {
    const onClose = vi.fn();
    render(<BonusActionChoiceModal {...baseProps} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // No wiring on the overlay or modal body may ever reach the commit seam.
    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(bonusActionHandler.applyBonusActionChoice).not.toHaveBeenCalled();
  });

  it('disabled Apply with no selection charges nothing', () => {
    render(<BonusActionChoiceModal {...baseProps} />);
    const apply = screen.getByRole('button', { name: /Use Bonus Action/ });
    expect(apply).toBeDisabled();
    // jsdom fires onClick on disabled buttons (the same-tick latch window in
    // BonusActionChoiceModal.test.jsx relies on this) — the handleApply
    // `!selected` guard is the only thing between this click and a spend.
    fireEvent.click(apply);
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(bonusActionHandler.applyBonusActionChoice).not.toHaveBeenCalled();
  });
});

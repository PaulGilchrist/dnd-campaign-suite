// @maintained-by-ai 2026-11-30
/**
 * SleepShakeModal economy CHARGE — W9=B (owner ruling 2026-11-30: shaking a
 * sleeper awake HARD-CONSUMES the character's action slot; RAW: "someone uses
 * an action to shake or slap the sleeper awake", public/data/spells.json
 * Sleep). Mirror of BonusActionChoiceModal.economy-charge.test.jsx (the L5-002
 * deferred chooser-modal seam this confirm lane now joins): the press through
 * useCharActionsAutomation only GATES the bucket ('modal' results defer, plan
 * §7.2); handleShake is the resolve seam.
 *
 * OWNED HERE (raw-arg capture of the economy call only):
 * - one completed confirm charges bucket 'action' exactly once with exact args,
 *   AFTER the confirm seam commits (order: wake → confirm → charge);
 * - open + select charges nothing (deferred, not press-time);
 * - double-click confirm cannot double-spend (confirmStartedRef guard);
 * - Cancel / no-result confirm / rejected confirm spend nothing;
 * - the repeated-open case re-charges (the gate reads the spent slot to deny
 *   the next press — BonusActionChoiceModal precedent).
 * Off-switch zero-write guarantee is owned by chargeEconomy.test.js (here
 * chargeSlot is mocked, only ITS call sites are pinned); the wake-first order,
 * log-row composition, and te-strip behavior stay owned by
 * SleepShakeModal.test.jsx.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SleepShakeModal from './SleepShakeModal.jsx';

vi.mock('../../../../services/automation/handlers/spells/sleepShakeHandler.js', () => ({
  handleConfirm: vi.fn(),
}));
vi.mock('../../../../services/rules/features/sleepService.js', () => ({
  wakeSleepTarget: vi.fn(() => true),
}));
vi.mock('../../../../hooks/ui/useOverlayEntranceFocus.js', () => ({
  useOverlayEntranceFocus: vi.fn(),
}));
vi.mock('../../../../services/combat/chargeEconomy.js', () => ({
  chargeSlot: vi.fn(() => true),
}));

import { handleConfirm } from '../../../../services/automation/handlers/spells/sleepShakeHandler.js';
import { wakeSleepTarget } from '../../../../services/rules/features/sleepService.js';
import { chargeSlot } from '../../../../services/combat/chargeEconomy.js';

const CAMPAIGN = 'test-campaign';
const callOrder = [];

function makeProps(overrides = {}) {
  return {
    attackerName: 'Hero',
    campaignName: CAMPAIGN,
    targets: ['Goblin A', 'Orc Warrior'],
    rangeFeet: 5,
    featureName: 'Shake Awake',
    ...overrides,
  };
}

function selectAndShake() {
  fireEvent.click(document.querySelectorAll('input[type=radio]')[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Shake Awake (Goblin A)' }));
}

describe('SleepShakeModal economy charge — W9=B charge-on-resolve', () => {
  beforeEach(() => {
    vi.clearAllMocks(); // calls/results only — implementations re-armed below
    callOrder.length = 0;
    wakeSleepTarget.mockImplementation(() => { callOrder.push('wake'); return true; });
    handleConfirm.mockImplementation(async () => {
      callOrder.push('confirm');
      return { type: 'popup', payload: { type: 'automation_info', name: 'Shake Asleep' } };
    });
    chargeSlot.mockImplementation(() => { callOrder.push('charge'); return true; });
  });

  it('a completed confirm charges the action slot exactly once with exact args', async () => {
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    selectAndShake();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    expect(chargeSlot).toHaveBeenCalledTimes(1);
    expect(chargeSlot).toHaveBeenCalledWith({
      creatureName: 'Hero',
      bucket: 'action',
      campaignName: CAMPAIGN,
    });
  });

  it('charges only AFTER the wake + confirm commit — order wake → confirm → charge', async () => {
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    // Open + select: nothing charged yet (press-time gate deferred it).
    fireEvent.click(document.querySelectorAll('input[type=radio]')[0]);
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(wakeSleepTarget).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Shake Awake (Goblin A)' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(callOrder).toEqual(['wake', 'confirm', 'charge']);
  });

  it('double-click confirm cannot double-spend: one charge, one wake, one confirm', async () => {
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(document.querySelectorAll('input[type=radio]')[0]);
    const shakeBtn = screen.getByRole('button', { name: 'Shake Awake (Goblin A)' });
    fireEvent.click(shakeBtn);
    // Re-entrant second press on the same (possibly already-removed) button:
    // the confirmStartedRef guard, not the processing re-render, is the pin.
    fireEvent.click(shakeBtn);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    expect(chargeSlot).toHaveBeenCalledTimes(1);
    expect(handleConfirm).toHaveBeenCalledTimes(1);
    expect(wakeSleepTarget).toHaveBeenCalledTimes(1);
  });

  it('Cancel spends nothing — no charge, no confirm, no wake', () => {
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(handleConfirm).not.toHaveBeenCalled();
    expect(wakeSleepTarget).not.toHaveBeenCalled();
  });

  it('a no-result confirm commits nothing: no charge (retry posture, BonusActionChoiceModal precedent)', async () => {
    handleConfirm.mockImplementation(async () => { callOrder.push('confirm'); return null; });
    const onClose = vi.fn();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    selectAndShake();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(chargeSlot).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('a rejected confirm charges nothing', async () => {
    handleConfirm.mockRejectedValueOnce(new Error('confirm boom'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    selectAndShake();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(chargeSlot).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('one charge per completed confirm across repeated opens (fresh mount per press — the gate reads the spent slot)', async () => {
    const onClose = vi.fn();
    const view = render(<SleepShakeModal {...makeProps({ onClose })} />);
    selectAndShake();
    await waitFor(() => expect(chargeSlot).toHaveBeenCalledTimes(1));
    view.unmount();

    render(<SleepShakeModal {...makeProps({ onClose })} />);
    selectAndShake();
    await waitFor(() => expect(chargeSlot).toHaveBeenCalledTimes(2));
    expect(chargeSlot).toHaveBeenLastCalledWith({
      creatureName: 'Hero',
      bucket: 'action',
      campaignName: CAMPAIGN,
    });
  });
});

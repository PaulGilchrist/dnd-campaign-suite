// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-30
// G12a 2026-11-30: literal pins flipped 'Shake Asleep'->'Shake Awake' (factory default unified to
// the UI truth, ledger owner discretion); assertions/structure unchanged.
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
  // G8a=B: the modal consults the tri-state forecast BEFORE committing. The
  // pre-existing legs run on 'available' (unchanged W9=B posture); the deny
  // legs below flip it to 'exhausted'.
  chargeSlotState: vi.fn(() => 'available'),
}));
vi.mock('../../../../services/automation/common/refusalLog.js', () => ({
  logFeatureRefusal: vi.fn(() => Promise.resolve()),
}));

import { handleConfirm } from '../../../../services/automation/handlers/spells/sleepShakeHandler.js';
import { wakeSleepTarget } from '../../../../services/rules/features/sleepService.js';
import { chargeSlot, chargeSlotState } from '../../../../services/combat/chargeEconomy.js';
import { logFeatureRefusal } from '../../../../services/automation/common/refusalLog.js';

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
      return { type: 'popup', payload: { type: 'automation_info', name: 'Shake Awake' } };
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

  // G8a=B (lane GY, owner ruling 2026-11-30) — confirm-time DENY. The W9=B
  // charge-on-resolve already proves the spend face; G8a closes the OTHER
  // face: with enforcement ON and the Action already spent, the confirm must
  // REFUSE outright (RAW prices the shake as an action) instead of waking on
  // a free ride. Forecast 'exhausted' ⇒ zero wake, zero confirm, zero charge,
  // no close, error face, shared refusal row.
  describe('G8a=B exhausted-economy deny', () => {
    it('exhausted at confirm: no wake, no confirm-seam, no charge, modal stays open with the error face + refusal row', async () => {
      chargeSlotState.mockImplementation(() => 'exhausted');
      const onClose = vi.fn();
      render(<SleepShakeModal {...makeProps({ onClose })} />);
      selectAndShake();
      await waitFor(() => expect(logFeatureRefusal).toHaveBeenCalledTimes(1));

      expect(wakeSleepTarget).not.toHaveBeenCalled();
      expect(handleConfirm).not.toHaveBeenCalled();
      expect(chargeSlot).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(callOrder).toEqual([]);
      expect(screen.getByText(/no Action remaining this turn/)).toBeInTheDocument();

      expect(logFeatureRefusal).toHaveBeenCalledWith(CAMPAIGN, {
        featureName: 'Shake Awake',
        characterName: 'Hero',
        reason: 'no action remaining',
        why: 'Hero has no Action remaining this turn.',
      });
    });

    it("'inactive' (enforcement OFF) NEVER denies: the W9=B wake+charge lane runs unchanged", async () => {
      chargeSlotState.mockImplementation(() => 'inactive');
      const onClose = vi.fn();
      render(<SleepShakeModal {...makeProps({ onClose })} />);
      selectAndShake();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

      expect(chargeSlot).toHaveBeenCalledTimes(1);
      expect(wakeSleepTarget).toHaveBeenCalledTimes(1);
      expect(handleConfirm).toHaveBeenCalledTimes(1);
      expect(logFeatureRefusal).not.toHaveBeenCalled();
    });

    it("the deny does not latch confirmStartedRef: after a refund lands ('available' again) the same mount can complete", async () => {
      chargeSlotState.mockImplementationOnce(() => 'exhausted');
      const onClose = vi.fn();
      render(<SleepShakeModal {...makeProps({ onClose })} />);
      selectAndShake();
      await waitFor(() => expect(logFeatureRefusal).toHaveBeenCalledTimes(1));
      expect(onClose).not.toHaveBeenCalled();

      selectAndShake();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(chargeSlot).toHaveBeenCalledTimes(1);
      expect(logFeatureRefusal).toHaveBeenCalledTimes(1); // refused once, then succeeded
    });
  });
});

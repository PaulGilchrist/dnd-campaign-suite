// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:15:07
/**
 * SleepShakeModal economy CHARGE — W9=B (owner ruling 2026-11-30: shaking a
 * sleeper awake HARD-CONSUMES the character's action slot; RAW: "someone uses
 * an action to shake or slap the sleeper awake", public/data/spells.json
 * Sleep). Mirror of BonusActionChoiceModal.economy-charge.test.jsx (the L5-002
 * deferred chooser-modal seam this confirm lane now joins): the press through
 * useCharActionsAutomation only GATES the bucket ('modal' results defer, plan
 * §7.2 — the press-time deferral is owned by CharActions.sleepShakeRow.test.jsx);
 * handleShake is the resolve seam.
 *
 * OWNED HERE (raw-arg capture of the economy call only):
 * - open + select charges nothing (deferred, not press-time); one completed
 *   confirm charges bucket 'action' exactly once with exact args, AFTER the
 *   confirm seam commits (order: wake → confirm → charge);
 * - double-click confirm cannot double-spend (confirmStartedRef guard);
 * - Cancel / no-result confirm / rejected confirm spend nothing;
 * - G8a=B exhausted-economy deny (owner ruling 2026-11-30, lane GY): the
 *   mocked-forecast decision seam — the refusal call shape, AND the fact that
 *   the forecast is read BEFORE the confirmStartedRef latch, so a denied press
 *   stays retryable on the SAME mount. The REAL-stack deny face (real
 *   chargeEconomy + real refusalLog, parameterized default/custom featureName
 *   rows) is owned by SleepShakeModal.test.jsx; the enforcement-OFF ('inactive')
 *   never-deny path rides its real-lane strips over the real chargeSlotState.
 * Off-switch zero-write guarantee is owned by chargeEconomy.test.js (here
 * chargeSlot/chargeSlotState are mocked, only ITS call sites are pinned); the
 * wake-first order, log-row composition, and te-strip behavior stay owned by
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
  // leg below flips it to 'exhausted'.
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
    // Re-arm the forecast default every test: a deny-leg override below must
    // never leak into the next test (clearAllMocks keeps implementations).
    chargeSlotState.mockImplementation(() => 'available');
  });

  it('press defers the spend until the wake + confirm commit — open+select charges nothing, then exactly one charge with exact args (order wake → confirm → charge)', async () => {
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    // Open + select: the press-time gate deferred the charge — nothing spent yet.
    fireEvent.click(document.querySelectorAll('input[type=radio]')[0]);
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(wakeSleepTarget).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Shake Awake (Goblin A)' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    expect(callOrder).toEqual(['wake', 'confirm', 'charge']);
    expect(chargeSlot).toHaveBeenCalledTimes(1);
    expect(chargeSlot).toHaveBeenCalledWith({
      creatureName: 'Hero',
      bucket: 'action',
      campaignName: CAMPAIGN,
    });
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

  it.each([
    { label: 'no-result', impl: async () => null },
    { label: 'rejected', impl: async () => { throw new Error('confirm boom'); } },
  ])('a $label confirm resolves nothing: closes once but charges nothing (retry posture, BonusActionChoiceModal precedent)', async ({ impl }) => {
    handleConfirm.mockImplementation(impl);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    selectAndShake();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(chargeSlot).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  // G8a=B (lane GY, owner ruling 2026-11-30) — confirm-time DENY, mocked-forecast
  // decision seam. The W9=B charge-on-resolve above proves the spend face; G8a
  // closes the OTHER face: with enforcement ON and the Action already spent, the
  // confirm must REFUSE outright (RAW prices the shake as an action) instead of
  // waking on a free ride — AND the forecast is read BEFORE the confirmStartedRef
  // latch, so a denied press stays retryable on the same mount (e.g. after a GM
  // refund lands via SSE). The real-stack deny face lives in SleepShakeModal.test.jsx.
  describe('G8a=B exhausted-economy deny', () => {
    it('exhausted at confirm refuses everything (no wake/confirm/charge, no close, error face + refusal row) and does NOT latch: once the slot is free the same mount completes', async () => {
      chargeSlotState.mockImplementationOnce(() => 'exhausted');
      const onClose = vi.fn();
      render(<SleepShakeModal {...makeProps({ onClose })} />);
      selectAndShake();
      await waitFor(() => expect(logFeatureRefusal).toHaveBeenCalledTimes(1));

      // Refused outright: nothing woke, no confirm seam, no spend, no close.
      expect(callOrder).toEqual([]);
      expect(wakeSleepTarget).not.toHaveBeenCalled();
      expect(handleConfirm).not.toHaveBeenCalled();
      expect(chargeSlot).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText(/no Action remaining this turn/)).toBeInTheDocument();
      expect(logFeatureRefusal).toHaveBeenCalledWith(CAMPAIGN, {
        featureName: 'Shake Awake',
        characterName: 'Hero',
        reason: 'no action remaining',
        why: 'Hero has no Action remaining this turn.',
      });

      // The denied press left confirmStartedRef untouched: with the forecast
      // 'available' again (the beforeEach re-arm), the same mount completes.
      selectAndShake();
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(wakeSleepTarget).toHaveBeenCalledTimes(1);
      expect(handleConfirm).toHaveBeenCalledTimes(1);
      expect(chargeSlot).toHaveBeenCalledTimes(1);
      expect(chargeSlot).toHaveBeenCalledWith({
        creatureName: 'Hero',
        bucket: 'action',
        campaignName: CAMPAIGN,
      });
      expect(logFeatureRefusal).toHaveBeenCalledTimes(1); // refused once, then succeeded
    });
  });
});
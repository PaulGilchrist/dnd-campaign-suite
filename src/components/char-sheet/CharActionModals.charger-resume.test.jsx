// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression tests (FT-022/023): closing the Charger (Charge Attack) rider
// modal in CharActionModals must resume the paused attack damage pipeline,
// and must latch the once-per-round skip flag only when the player declined
// the option (handleAttackRiderClose's `melee_hit_after_10ft_charge` branch).
//
// Lane map (covered elsewhere, NOT duplicated here):
// - Generic attackRiderModal close → CharActionModals.modal-closes.test.jsx
// - Stalker's Flurry resume → stalkersFlurry-resume · Cunning Strike →
//   cunningStrike-resume · Shield Bash → shieldBash-resume
//
// Minimal mocks: the rider modal (stub so only this lane's close behavior is
// observable), the runtime store (getRuntimeValue is the test's input: chosen
// vs declined), and setSkipFlag (the observable latch output). Everything else
// in CharActionModals' import surface loads safely unmocked — unopened modals
// render nothing, so a new modal must NOT require an edit to this file.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';

vi.mock('./modals/shared/AttackRiderModal.jsx', () => ({
  default: function TestModal({ onClose }) {
    return <div data-testid="attack-rider-modal"><button data-testid="attack-rider-close" onClick={onClose}>Done</button></div>;
  },
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/automation/common/oncePerTurn.js', () => ({
  setSkipFlag: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { setSkipFlag } from '../../services/automation/common/oncePerTurn.js';

// Opens the Charger rider modal, renders CharActionModals, clicks the stub
// modal's close button, and returns the props so each test asserts on the
// observable close behavior. `runtimeOptions` maps runtime-store keys to the
// values getRuntimeValue should return (empty = player declined).
function renderAndCloseChargerModal(runtimeOptions = {}) {
  getRuntimeValue.mockImplementation((_name, key) => runtimeOptions[key] ?? null);
  const props = createBaseProps({
    resumeAttackPipeline: vi.fn(() => Promise.resolve()),
  });
  props.modalState.attackRiderModal = {
    action: {
      name: 'Charge Attack',
      trigger: 'melee_hit_after_10ft_charge',
      chooseOne: true,
      oncePerTurn: true,
    },
    playerStats: props.playerStats,
    campaignName: 'test-campaign',
    targetName: 'Goblin',
  };
  render(<CharActionModals {...props} />);
  fireEvent.click(screen.getByTestId('attack-rider-close'));
  return props;
}

describe('CharActionModals — Charger rider close resumes pipeline (FT-022/023)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('applied option: closes the modal and resumes the pipeline without latching the skip flag', async () => {
    const props = renderAndCloseChargerModal({ '_Charge_Attack_option': 'Push 10 ft' });

    expect(props.setModalState).toHaveBeenCalledWith({ attackRiderModal: null });
    await waitFor(() => expect(props.resumeAttackPipeline).toHaveBeenCalledTimes(1));
    // Asserted only after the close lane has fully settled, so a late (or
    // resume-then-latch) skip write could not slip past the check.
    expect(setSkipFlag).not.toHaveBeenCalled();
  });

  it('declined option: closes the modal, latches the skip flag BEFORE resuming the pipeline', async () => {
    const props = renderAndCloseChargerModal();

    await waitFor(() => expect(props.resumeAttackPipeline).toHaveBeenCalledTimes(1));
    expect(props.setModalState).toHaveBeenCalledWith({ attackRiderModal: null });
    expect(setSkipFlag).toHaveBeenCalledTimes(1);
    expect(setSkipFlag).toHaveBeenCalledWith(
      '_Charge_Attack_skippedRound',
      props.playerStats,
      'test-campaign',
    );
    // The latch write is awaited before resume, so the resumed pipeline reads
    // the skip flag and no re-prompt happens for the rest of the round.
    expect(setSkipFlag.mock.invocationCallOrder[0])
      .toBeLessThan(props.resumeAttackPipeline.mock.invocationCallOrder[0]);
  });
});
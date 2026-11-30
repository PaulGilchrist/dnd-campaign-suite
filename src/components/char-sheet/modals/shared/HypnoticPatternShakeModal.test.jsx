// @maintained-by-ai 2026-11-27
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import HypnoticPatternShakeModal from './HypnoticPatternShakeModal.jsx';

vi.mock('../../../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// W9=B (owner ruling 2026-11-30): the confirm seam now hard-charges the
// action slot (RAW: "if someone else uses an action to shake the creature out
// of its stupor"). Mocked so the pre-existing chooser/log legs above stay
// store-free as they were; the charge CALLS are pinned in the economy describe
// below (mirror of SleepShakeModal.economy-charge.test.jsx — its off-switch
// zero-write guarantee is owned by chargeEconomy.test.js).
vi.mock('../../../../services/combat/chargeEconomy.js', () => ({
  chargeSlot: vi.fn(() => true),
  // G8a=B: modal consults the tri-state forecast BEFORE committing; the
  // pre-existing legs run on 'available', deny legs flip it to 'exhausted'.
  chargeSlotState: vi.fn(() => 'available'),
}));

vi.mock('../../../../services/ui/consoleLogger.js', () => ({}));

import { executeHandler } from '../../../../services/automation/index.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { chargeSlot, chargeSlotState } from '../../../../services/combat/chargeEconomy.js';

// featureName omitted so the header/payload fallback to "Shake Out Stupor" is
// exercised by the default-prop tests (including the ability_use log pin below);
// the custom-name branch is pinned in the shake-success test, where the log row
// must COHERE with the action name (fix: single-source displayName).
const baseProps = {
  attackerName: 'Wizard1',
  campaignName: 'test-campaign',
  targets: ['Orc Warrior', 'Goblin A', 'Goblin B'],
  rangeFeet: 60,
  onClose: vi.fn(),
};

function makeProps(overrides) {
  return { ...baseProps, ...(overrides || {}) };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('HypnoticPatternShakeModal', () => {
  it('renders header, range instructions, one radio per target, and a disabled Shake Free button; an empty target list renders no radios and stays disabled', () => {
    const { unmount } = render(<HypnoticPatternShakeModal {...makeProps()} />);
    expect(screen.getByText('Shake Out Stupor')).toBeInTheDocument();
    expect(screen.getByText(/within 60 feet/)).toBeInTheDocument();
    expect(screen.getByText(/Hypnotic Pattern/)).toBeInTheDocument();
    expect(screen.getByText(/Select a creature/)).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    ['Orc Warrior', 'Goblin A', 'Goblin B'].forEach(name => {
      expect(screen.getByText(name)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Shake Free (none)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    unmount();

    render(<HypnoticPatternShakeModal {...makeProps({ targets: [] })} />);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Shake Free (none)' })).toBeDisabled();
  });

  it('enables Shake Free with the selected target name and updates it when selection switches', () => {
    render(<HypnoticPatternShakeModal {...makeProps()} />);
    const radios = screen.getAllByRole('radio');

    fireEvent.click(radios[1]);
    expect(radios[1].checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Shake Free (Goblin A)' })).toBeEnabled();

    fireEvent.click(radios[2]);
    expect(radios[2].checked).toBe(true);
    expect(radios[1].checked).toBe(false);
    expect(screen.getByRole('button', { name: 'Shake Free (Goblin B)' })).toBeEnabled();
  });

  it('closes when Cancel is clicked and never closes on overlay or modal clicks', () => {
    const onClose = vi.fn();
    const { container } = render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);

    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('.sp-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shakes the selected target free: custom feature name reaches header, action, and log payload coherently, logs the ability use, and closes', async () => {
    executeHandler.mockResolvedValue({ success: true });
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ featureName: 'Custom Shake', onClose })} />);

    expect(screen.getByText('Custom Shake')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));
    await waitFor(() => {
      expect(executeHandler).toHaveBeenCalledWith(
        {
          automation: { type: 'hypnotic_pattern_shake', range: '60 ft' },
          name: 'Custom Shake',
        },
        { name: 'Wizard1' },
        'test-campaign',
        null
      );
      expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'ability_use',
        characterName: 'Wizard1',
        abilityName: 'Custom Shake',
        description: 'Wizard1 used an action to shake Orc Warrior out of its hypnotic stupor.',
        targetName: 'Orc Warrior',
        timestamp: expect.any(Number),
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    // Log-vs-action coherence: the header text, the action name re-run through
    // the engine, and the ability_use log row are ONE value (variant features
    // must never log a name the action never claimed).
    const [actionName] = executeHandler.mock.calls[0];
    const logPayload = addEntry.mock.calls[0][1];
    expect(logPayload.abilityName).toBe(actionName.name);
    expect(screen.getAllByText('Custom Shake').length).toBeGreaterThan(0);
  });

  it('logs the default "Shake Out Stupor" ability name when no featureName is supplied', async () => {
    executeHandler.mockResolvedValue({ success: true });
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);

    fireEvent.click(screen.getAllByRole('radio')[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Goblin A)' }));
    await waitFor(() => {
      expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        type: 'ability_use',
        characterName: 'Wizard1',
        abilityName: 'Shake Out Stupor',
        targetName: 'Goblin A',
      }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(executeHandler.mock.calls[0][0].name).toBe('Shake Out Stupor');
  });

  it('replaces the target list and action buttons with a processing message, then closes when the shake resolves', async () => {
    let resolveHandler;
    executeHandler.mockReturnValue(new Promise(resolve => { resolveHandler = resolve; }));
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));

    expect(screen.getByText('Shaking target free...')).toBeInTheDocument();
    expect(screen.queryByText(/Select a creature/)).not.toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Shake Free/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

    await act(async () => { await resolveHandler({ success: true }); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('skips the log entry but still closes when the automation returns no result', async () => {
    executeHandler.mockResolvedValue(null);
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));
    await waitFor(() => {
      expect(executeHandler).toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('recovers from a rejected shake automation: closes exactly once, logs no ability use, and surfaces the error', async () => {
    executeHandler.mockRejectedValue(new Error('shake automation boom'));
    const onClose = vi.fn();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
      fireEvent.click(screen.getAllByRole('radio')[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));

      // Processing message shows while the (doomed) automation is in flight.
      expect(screen.getByText('Shaking target free...')).toBeInTheDocument();

      // A rejection must not leave the modal stuck: it closes exactly once.
      // (An escaping rejection would fail this test on its own — no probe needed.)
      await waitFor(() => {
        expect(onClose).toHaveBeenCalledTimes(1);
      });
      expect(screen.queryByText('Shaking target free...')).not.toBeInTheDocument();
      expect(addEntry).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

// W9=B (owner ruling 2026-11-30) — charge-on-resolve pins for the hypnotic
// sibling, the per-feature posture decision made IN LANE from the spell text
// ("if someone else uses an action to shake the creature out of its stupor"):
// the confirm is an Action, so it hard-consumes the slot exactly like the
// SleepShakeModal mirror. NOT a blanket 'modal'-result rule — modalMap lanes
// like Rally/Bardic Inspiration are bonus-action features and a shared rule
// would mis-charge them; the opt-in lives in each action-costing modal.
describe('HypnoticPatternShakeModal economy charge — W9=B charge-on-resolve', () => {
  it('a completed confirm charges the action slot exactly once with exact args', async () => {
    executeHandler.mockResolvedValue({ success: true });
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    expect(chargeSlot).toHaveBeenCalledTimes(1);
    expect(chargeSlot).toHaveBeenCalledWith({
      creatureName: 'Wizard1',
      bucket: 'action',
      campaignName: 'test-campaign',
    });
  });

  it('charges only AFTER the handler resolves and its ability_use log lands (charge-on-resolve)', async () => {
    const order = [];
    executeHandler.mockImplementation(async () => { order.push('handler'); return { success: true }; });
    addEntry.mockImplementation(async () => { order.push('log'); return undefined; });
    chargeSlot.mockImplementation(() => { order.push('charge'); return true; });
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    // Open + select: nothing charged yet (press-time gate deferred it).
    fireEvent.click(screen.getAllByRole('radio')[0]);
    expect(chargeSlot).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['handler', 'log', 'charge']);
  });

  it('double-click confirm cannot double-spend: one charge, one handler run', async () => {
    executeHandler.mockResolvedValue({ success: true });
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    const btn = screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' });
    fireEvent.click(btn);
    // Re-entrant second press: the confirmStartedRef guard is the pin, not the
    // processing re-render.
    fireEvent.click(btn);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(chargeSlot).toHaveBeenCalledTimes(1);
    expect(executeHandler).toHaveBeenCalledTimes(1);
  });

  it('Cancel spends nothing — no charge without confirm', () => {
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('no-result and rejected runs charge nothing (nothing resolved, nothing spent)', async () => {
    executeHandler.mockResolvedValue(null);
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(chargeSlot).not.toHaveBeenCalled();
  });

  it('a rejected shake automation charges nothing', async () => {
    executeHandler.mockRejectedValue(new Error('boom'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(chargeSlot).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  // G8a=B (lane GY, owner ruling 2026-11-30) — confirm-time DENY (the
  // SleepShakeModal twin). 'exhausted' forecast at confirm ⇒ refuse: the
  // REAL shared refusalLog lane runs over the mocked addEntry here, so the
  // hypnotic_shake_refused row shape itself is pinned (the Sleep twin pins
  // the logFeatureRefusal CALL instead).
  describe('G8a=B exhausted-economy deny', () => {
    afterEach(() => {
      chargeSlotState.mockImplementation(() => 'available');
    });

    it('exhausted at confirm: no run, no ability_use row, no charge, no close; error face + hypnotic_shake_refused row', async () => {
      chargeSlotState.mockImplementation(() => 'exhausted');
      const onClose = vi.fn();
      render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
      fireEvent.click(screen.getAllByRole('radio')[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));
      await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1));

      expect(executeHandler).not.toHaveBeenCalled();
      expect(chargeSlot).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText(/no Action remaining this turn/)).toBeInTheDocument();
      expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        type: 'automation',
        automationType: 'hypnotic_shake_refused',
        reason: 'no action remaining',
        characterName: 'Wizard1',
        abilityName: 'Hypnotic Shake',
        description: 'Hypnotic Shake refused: Wizard1 has no Action remaining this turn. Nothing spent.',
      }));
      // and NOT an ability_use row — the shake never ran.
      expect(addEntry.mock.calls.every(c => c[1].type === 'automation')).toBe(true);
    });

    it("'inactive' (enforcement OFF) never denies: wake + charge lane runs unchanged", async () => {
      chargeSlotState.mockImplementation(() => 'inactive');
      executeHandler.mockResolvedValue({ success: true });
      const onClose = vi.fn();
      render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
      fireEvent.click(screen.getAllByRole('radio')[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' }));
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

      expect(executeHandler).toHaveBeenCalledTimes(1);
      expect(chargeSlot).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledTimes(1); // ability_use only, no refusal row
      expect(addEntry.mock.calls[0][1].type).toBe('ability_use');
    });

    it('the deny leaves the chooser live: a later available press completes', async () => {
      chargeSlotState.mockImplementationOnce(() => 'exhausted');
      executeHandler.mockResolvedValue({ success: true });
      const onClose = vi.fn();
      render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
      fireEvent.click(screen.getAllByRole('radio')[0]);
      const btn = screen.getByRole('button', { name: 'Shake Free (Orc Warrior)' });
      fireEvent.click(btn);
      await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1));
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(btn);
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(executeHandler).toHaveBeenCalledTimes(1);
      expect(chargeSlot).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledTimes(2); // refusal, then the real ability_use
      expect(addEntry.mock.calls[1][1].type).toBe('ability_use');
    });
  });
});

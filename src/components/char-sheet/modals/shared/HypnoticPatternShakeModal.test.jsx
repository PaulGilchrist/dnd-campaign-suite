// @maintained-by-ai 2026-12-13
/**
 * HypnoticPatternShakeModal.test.jsx — behavioral coverage for the Hypnotic
 * Pattern "shake out of stupor" chooser (RAW: "if someone else uses an action
 * to shake the creature out of its stupor", spells.json).
 *
 * Mocked seams: the automation engine (executeHandler), the campaign log
 * (addEntry), and the action economy (chargeSlot/chargeSlotState). The REAL
 * refusalLog helper runs over the mocked addEntry, so the refusal row shape
 * (shake_out_stupor_refused slug by default) is pinned here. The economy
 * no-op when
 * enforcement is OFF is owned by chargeEconomy.test.js — not re-proven here.
 *
 * Owner rulings pinned below:
 * - W9=B (2026-11-30): a completed confirm hard-charges the Action slot,
 *   charge-on-resolve (after the handler resolves and its ability_use row
 *   lands). Cancel / no-result / rejected runs spend nothing.
 * - G8a=B (2026-11-30): an 'exhausted' forecast at confirm refuses — error
 *   face + refusal row, no run, no charge, no close; the chooser stays live.
 *
 * NOTE: the confirmStartedRef double-press guard is NOT observable through the
 * DOM — the processing face removes the confirm button, so a second press
 * cannot reach the handler (that unmount IS the double-spend prevention and
 * is pinned by the processing test). Sleep twin (separate component):
 * SleepShakeModal.test.jsx + SleepShakeModal.economy-charge.test.jsx.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import HypnoticPatternShakeModal from './HypnoticPatternShakeModal.jsx';

vi.mock('../../../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/combat/chargeEconomy.js', () => ({
  chargeSlot: vi.fn(() => true),
  // Tri-state forecast consulted BEFORE commit: 'available'/'inactive'
  // proceed, 'exhausted' denies (the component branches only on 'exhausted').
  chargeSlotState: vi.fn(() => 'available'),
}));

vi.mock('../../../../services/ui/consoleLogger.js', () => ({}));

import { executeHandler } from '../../../../services/automation/index.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { chargeSlot, chargeSlotState } from '../../../../services/combat/chargeEconomy.js';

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
  // clearAllMocks keeps implementations; re-pin the factory defaults so a
  // stateful install (order probe, exhausted forecast) never leaks forward.
  executeHandler.mockImplementation(() => undefined);
  addEntry.mockResolvedValue(undefined);
  chargeSlot.mockImplementation(() => true);
  chargeSlotState.mockImplementation(() => 'available');
});

describe('HypnoticPatternShakeModal', () => {
  it('renders header, range instructions, one radio per target, and a disabled Shake Out Stupor button; an empty target list renders no radios and stays disabled', () => {
    const { unmount } = render(<HypnoticPatternShakeModal {...makeProps()} />);
    expect(screen.getByText('Shake Out Stupor')).toBeInTheDocument();
    expect(screen.getByText(/within 60 feet/)).toBeInTheDocument();
    expect(screen.getByText(/Hypnotic Pattern/)).toBeInTheDocument();
    expect(screen.getByText(/Select a creature/)).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    ['Orc Warrior', 'Goblin A', 'Goblin B'].forEach(name => {
      expect(screen.getByText(name)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Shake Out Stupor (none)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    unmount();

    render(<HypnoticPatternShakeModal {...makeProps({ targets: [] })} />);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Shake Out Stupor (none)' })).toBeDisabled();
  });

  it('enables the Shake Out Stupor button with the selected target name and updates it when selection switches', () => {
    render(<HypnoticPatternShakeModal {...makeProps()} />);
    const radios = screen.getAllByRole('radio');

    fireEvent.click(radios[1]);
    expect(radios[1].checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Shake Out Stupor (Goblin A)' })).toBeEnabled();

    fireEvent.click(radios[2]);
    expect(radios[2].checked).toBe(true);
    expect(radios[1].checked).toBe(false);
    expect(screen.getByRole('button', { name: 'Shake Out Stupor (Goblin B)' })).toBeEnabled();
  });

  it('Cancel closes and spends nothing: overlay/modal clicks never dismiss, no run, no charge', () => {
    const onClose = vi.fn();
    const { container } = render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);

    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('.sp-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(executeHandler).not.toHaveBeenCalled();
    expect(chargeSlot).not.toHaveBeenCalled();
  });

  // Single-source displayName (fix#164): the header, the action name re-run
  // through the engine, and the ability_use row are ONE value — a variant
  // featureName can never log a name the action never claimed. Pinned for
  // both the custom-name branch and the default fallback.
  it.each([
    ['custom featureName', 'Custom Shake', 'Custom Shake'],
    ['default featureName fallback', undefined, 'Shake Out Stupor'],
  ])('shakes the selected target free — %s: action payload, ability_use row, and close cohere', async (_label, featureName, expectedName) => {
    executeHandler.mockResolvedValue({ success: true });
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ featureName, onClose })} />);

    expect(screen.getByText(expectedName)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: `${expectedName} (Orc Warrior)` }));
    await waitFor(() => {
      expect(executeHandler).toHaveBeenCalledWith(
        {
          automation: { type: 'hypnotic_pattern_shake', range: '60 ft' },
          name: expectedName,
        },
        { name: 'Wizard1' },
        'test-campaign',
        null
      );
      expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'ability_use',
        characterName: 'Wizard1',
        abilityName: expectedName,
        description: 'Wizard1 used an action to shake Orc Warrior out of its hypnotic stupor.',
        targetName: 'Orc Warrior',
        timestamp: expect.any(Number),
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    const [action] = executeHandler.mock.calls[0];
    expect(addEntry.mock.calls[0][1].abilityName).toBe(action.name);
  });

  // fixpass#654 (#484/#625/#636 naming law): the chooser button reads
  // displayName — a custom feature name is never overridden by a hardcoded
  // label on the button face. Mutant: reverting the button to a hardcoded
  // string ('Shake Free') turns this RED.
  it('chooser button label carries a custom featureName (single-source law — the button reads displayName)', () => {
    render(<HypnoticPatternShakeModal {...makeProps({ featureName: 'Custom Shake' })} />);
    expect(screen.getByRole('button', { name: 'Custom Shake (none)' })).toBeDisabled();
    fireEvent.click(screen.getAllByRole('radio')[0]);
    expect(screen.getByRole('button', { name: 'Custom Shake (Orc Warrior)' })).toBeEnabled();
  });

  it('replaces the target list and action buttons with a processing message, then closes when the shake resolves', async () => {
    let resolveHandler;
    executeHandler.mockReturnValue(new Promise(resolve => { resolveHandler = resolve; }));
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Out Stupor (Orc Warrior)' }));

    expect(screen.getByText('Shaking target free...')).toBeInTheDocument();
    expect(screen.queryByText(/Select a creature/)).not.toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Shake Out Stupor/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

    await act(async () => { await resolveHandler({ success: true }); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('skips the log and the charge but still closes when the automation returns no result', async () => {
    executeHandler.mockResolvedValue(null);
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Out Stupor (Orc Warrior)' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(executeHandler).toHaveBeenCalledTimes(1);
    expect(addEntry).not.toHaveBeenCalled();
    expect(chargeSlot).not.toHaveBeenCalled();
  });

  it('recovers from a rejected shake automation: closes exactly once, logs nothing, charges nothing, and surfaces the error', async () => {
    executeHandler.mockRejectedValue(new Error('shake automation boom'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const onClose = vi.fn();
      render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
      fireEvent.click(screen.getAllByRole('radio')[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Shake Out Stupor (Orc Warrior)' }));

      // Processing message shows while the (doomed) automation is in flight.
      expect(screen.getByText('Shaking target free...')).toBeInTheDocument();

      // A rejection must not leave the modal stuck: it closes exactly once.
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(screen.queryByText('Shaking target free...')).not.toBeInTheDocument();
      expect(addEntry).not.toHaveBeenCalled();
      expect(chargeSlot).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

// W9=B (owner ruling 2026-11-30) — charge-on-resolve pins for the hypnotic
// sibling. The confirm is RAW-priced as an Action, so it hard-consumes the
// slot exactly like the SleepShakeModal mirror. NOT a blanket 'modal'-result
// rule — modalMap lanes like Rally/Bardic Inspiration are bonus-action
// features and a shared rule would mis-charge them; the opt-in lives in each
// action-costing modal.
describe('HypnoticPatternShakeModal economy charge — W9=B charge-on-resolve', () => {
  it('a completed confirm charges the action slot exactly once with exact args', async () => {
    executeHandler.mockResolvedValue({ success: true });
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Out Stupor (Orc Warrior)' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Shake Out Stupor (Orc Warrior)' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['handler', 'log', 'charge']);
  });
});

// G8a=B (lane GY, owner ruling 2026-11-30) — confirm-time DENY (the
// SleepShakeModal twin). 'exhausted' forecast at confirm ⇒ refuse: the REAL
// shared refusalLog lane runs over the mocked addEntry here, so the refusal
// row shape itself is pinned (the Sleep twin pins the
// logFeatureRefusal CALL instead).
describe('HypnoticPatternShakeModal exhausted-economy deny — G8a=B', () => {
  it('exhausted at confirm: no run, no ability_use row, no charge, no close; error face + shake_out_stupor_refused row', async () => {
    chargeSlotState.mockImplementation(() => 'exhausted');
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Shake Out Stupor (Orc Warrior)' }));
    await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1));

    expect(executeHandler).not.toHaveBeenCalled();
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/no Action remaining this turn/)).toBeInTheDocument();
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'automation',
      automationType: 'shake_out_stupor_refused',
      reason: 'no action remaining',
      characterName: 'Wizard1',
      abilityName: 'Shake Out Stupor',
      description: 'Shake Out Stupor refused: Wizard1 has no Action remaining this turn. Nothing spent.',
    }));
  });

  it('the deny leaves the chooser live: a later available press completes', async () => {
    chargeSlotState.mockImplementationOnce(() => 'exhausted');
    executeHandler.mockResolvedValue({ success: true });
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    const btn = screen.getByRole('button', { name: 'Shake Out Stupor (Orc Warrior)' });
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

  // fixpass#654 (#484/#625/#636 naming law): the refusal row's featureName is
  // the single-source displayName — a custom feature's refusal never logs a
  // name the action never claimed. The automationType slug follows the name
  // fleet-wide (refusalLog.js featureSlug). Mutant: reverting the refusal to
  // a hardcoded string turns this RED.
  it('G8a=B deny carries a CUSTOM featureName into the refusal row — abilityName + description + slug all follow displayName', async () => {
    chargeSlotState.mockImplementation(() => 'exhausted');
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose, featureName: 'Custom Shake' })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Custom Shake (Orc Warrior)' }));
    await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1));

    expect(executeHandler).not.toHaveBeenCalled();
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/Custom Shake refused/)).toBeInTheDocument();
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'automation',
      automationType: 'custom_shake_refused',
      reason: 'no action remaining',
      characterName: 'Wizard1',
      abilityName: 'Custom Shake',
      description: 'Custom Shake refused: Wizard1 has no Action remaining this turn. Nothing spent.',
    }));
  });
});

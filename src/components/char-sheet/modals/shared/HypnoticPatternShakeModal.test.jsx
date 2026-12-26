// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * HypnoticPatternShakeModal.test.jsx — behavioral coverage for the Hypnotic
 * Pattern "shake out of stupor" chooser (RAW: "if someone else uses an action
 * to shake the creature out of its stupor", spells.json).
 *
 * Mocked seams: the automation engine (executeHandler), the campaign log
 * (addEntry), and the action economy (chargeSlot/chargeSlotState). The REAL
 * refusalLog helper runs over the mocked addEntry; the refusal ROW SHAPE
 * (slug derivation, description composition, "Nothing spent." tail) is owned
 * by refusalLog.test.js — pinned here is only the modal's contract: the
 * displayName-driven slug/abilityName, the reason token + character, and the
 * error face copy. The economy no-op when enforcement is OFF is owned by
 * chargeEconomy.test.js — not re-proven here.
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

    // A confirm-style modal must not be dismissable by an accidental
    // backdrop/modal click — only the explicit Cancel button closes it.
    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(executeHandler).not.toHaveBeenCalled();
    expect(chargeSlot).not.toHaveBeenCalled();
  });

  // Single-source displayName (fix#164): the header, the chooser BUTTON, the
  // action name re-run through the engine, and the ability_use row are ONE
  // value — a variant featureName can never log a name the action never
  // claimed. Pinned for both the custom-name branch and the default fallback
  // (the confirm is addressed by the `${displayName} (<target>)` button, so
  // a hardcoded button label turns the custom branch RED).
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

  // An unsuccessful run spends nothing and never leaves the modal stuck: a
  // null result skips the log + charge; a rejected automation additionally
  // surfaces the error (console.error). Both close exactly once.
  it.each([
    ['no result', () => executeHandler.mockResolvedValue(null), false],
    ['rejected automation', () => executeHandler.mockRejectedValue(new Error('shake automation boom')), true],
  ])('unsuccessful run (%s): closes exactly once, logs nothing, charges nothing', async (_label, setup, expectsError) => {
    setup();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const onClose = vi.fn();
      render(<HypnoticPatternShakeModal {...makeProps({ onClose })} />);
      fireEvent.click(screen.getAllByRole('radio')[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Shake Out Stupor (Orc Warrior)' }));
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(executeHandler).toHaveBeenCalledTimes(1);
      expect(addEntry).not.toHaveBeenCalled();
      expect(chargeSlot).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(expectsError ? 1 : 0);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

// W9=B (owner ruling 2026-11-30) — charge-on-resolve pin for the hypnotic
// sibling. The confirm is RAW-priced as an Action, so it hard-consumes the
// slot exactly like the SleepShakeModal mirror. NOT a blanket 'modal'-result
// rule — modalMap lanes like Rally/Bardic Inspiration are bonus-action
// features and a shared rule would mis-charge them; the opt-in lives in each
// action-costing modal.
describe('HypnoticPatternShakeModal economy charge — W9=B charge-on-resolve', () => {
  it('a completed confirm charges the Action slot exactly once with exact args — only AFTER the handler resolves and its ability_use row lands', async () => {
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
    expect(chargeSlot).toHaveBeenCalledWith({
      creatureName: 'Wizard1',
      bucket: 'action',
      campaignName: 'test-campaign',
    });
  });
});

// G8a=B (lane GY, owner ruling 2026-11-30) — confirm-time DENY (the
// SleepShakeModal twin). 'exhausted' forecast at confirm ⇒ refuse. The row
// SHAPE itself is owned by refusalLog.test.js; pinned here is the modal's
// contract: displayName-driven slug/abilityName + reason token + character
// (fixpass#654 #484/#625/#636 naming law — parameterized over the default
// and a CUSTOM featureName so the refusal row follows displayName, never a
// hardcoded label), the error face copy, and zero spend.
describe('HypnoticPatternShakeModal exhausted-economy deny — G8a=B', () => {
  it.each([
    ['default name', undefined, 'Shake Out Stupor', 'shake_out_stupor_refused'],
    ['custom name', 'Custom Shake', 'Custom Shake', 'custom_shake_refused'],
  ])('exhausted at confirm (%s): no run, no ability_use row, no charge, no close; error face + displayName-slug refusal row', async (_label, featureName, displayName, slug) => {
    chargeSlotState.mockImplementation(() => 'exhausted');
    const onClose = vi.fn();
    render(<HypnoticPatternShakeModal {...makeProps({ onClose, featureName })} />);
    fireEvent.click(screen.getAllByRole('radio')[0]);
    fireEvent.click(screen.getByRole('button', { name: `${displayName} (Orc Warrior)` }));
    await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1));

    // The forecast is consulted with the RAW Action pricing BEFORE commit.
    expect(chargeSlotState).toHaveBeenCalledWith({
      creatureName: 'Wizard1',
      bucket: 'action',
      campaignName: 'test-campaign',
    });
    expect(executeHandler).not.toHaveBeenCalled();
    expect(chargeSlot).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(`${displayName} refused: Wizard1 has no Action remaining this turn. Nothing spent.`)).toBeInTheDocument();
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'automation',
      automationType: slug,
      reason: 'no action remaining',
      characterName: 'Wizard1',
      abilityName: displayName,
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
});
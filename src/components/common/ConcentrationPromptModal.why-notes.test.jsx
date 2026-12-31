// P5-01 — the CONCENTRATION-save door (Class C: the identical adjudicated
// shape as SavePromptModal's result panel extends to the identical instance).
// The door must carry the RESULT's mode — the plain face renders the base
// saving-throw line alone; a War-Caster-style advantage modifier adds the
// two-dice rule line. Harness mirrors ConcentrationPromptModal.test.jsx's
// four-mock set; this lane pins ONLY the why-notes door.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';
import { rollD20 } from '../../services/dice/diceRoller.js';
import ConcentrationPromptModal from './ConcentrationPromptModal.jsx';

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendConcentrationResult: vi.fn().mockResolvedValue(true),
  clearConcentrationPrompt: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('./Subscriber.jsx', () => {
  function MockSubscriber({ handleEvent, campaignName }) {
    const handlerRef = React.useRef(handleEvent);
    handlerRef.current = handleEvent;
    return React.createElement(
      'div',
      { 'data-testid': 'subscriber', 'data-campaign': campaignName },
      React.createElement('button', {
        'data-testid': 'subscriber-trigger',
        onClick: () => handlerRef.current({
          key: `change-${campaignName}-concentrationPrompt-testTarget-test-prompt-1`,
          data: { promptId: 'test-prompt-1', targetName: 'testTarget', spellName: 'Bless', dc: 10 },
        }),
      }),
    );
  }
  return { default: MockSubscriber };
});

const MockEventSource = vi.fn();
MockEventSource.prototype.close = vi.fn();

// The REAL 2024 producer shape: the War Caster feat's conditional_advantage
// row (public/data/2024/feats.json) as a collectSaveModifiers row — the same
// fixture idiom the main suite uses.
const CON_ADVANTAGE_MOD = { source: 'War Caster', target: 'concentration_saving_throws', effect: 'advantage', abilities: ['CON'] };

function makeRoller(extra = {}) {
  return {
    name: 'testTarget',
    computedStats: { abilities: [{ name: 'Constitution', bonus: 3 }] },
    ...extra,
  };
}

async function openAndRoll(characters) {
  render(<ConcentrationPromptModal campaignName="test-campaign" characters={characters} activeMapName={null} />);
  fireEvent.click(screen.getByTestId('subscriber-trigger'));
  await waitFor(() => expect(screen.getByText(/must make a/i)).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: /roll con save/i }));
  await waitFor(() => expect(screen.getByText(/CONCENTRATION (MAINTAINED|BROKEN)/i)).toBeInTheDocument());
}

describe('ConcentrationPromptModal — save why-notes door (P5-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(globalThis, 'EventSource', { value: MockEventSource, writable: true, configurable: true });
    rollD20.mockReturnValue(12);
  });
  afterEach(() => {
    cleanup();
    delete globalThis.EventSource;
  });

  it('a resolved concentration save renders the saving-throw rule note under the result', async () => {
    await openAndRoll([makeRoller()]);
    const notes = document.querySelector('.cnp-result .roll-why-notes');
    expect(notes).not.toBeNull();
    expect(notes.textContent).toContain('saving throw');
    expect(notes.textContent).toContain('Saving Throws');
  });

  it('a plain concentration save carries exactly the base line — no mode line', async () => {
    await openAndRoll([makeRoller()]);
    expect(document.querySelectorAll('.cnp-result .roll-why-line')).toHaveLength(1);
  });

  it('a War-Caster advantage save carries the two-dice rule line the roll used', async () => {
    rollD20.mockReturnValueOnce(16).mockReturnValueOnce(8);
    await openAndRoll([makeRoller({ saveModifiers: [CON_ADVANTAGE_MOD] })]);
    const lines = document.querySelectorAll('.cnp-result .roll-why-line');
    expect(lines).toHaveLength(2);
    expect(lines[1].textContent).toContain('higher');
  });

  it('the pre-roll prompt renders NO notes — the door lives with the result', async () => {
    render(<ConcentrationPromptModal campaignName="test-campaign" characters={[makeRoller()]} activeMapName={null} />);
    fireEvent.click(screen.getByTestId('subscriber-trigger'));
    await waitFor(() => expect(screen.getByText(/must make a/i)).toBeInTheDocument());
    expect(document.querySelector('.roll-why-notes')).toBeNull();
  });
});
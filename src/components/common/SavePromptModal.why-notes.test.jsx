// P5-01 — the SAVE-surface door: SavePromptModal's result panel renders the
// rules-as-written "why" notes under the total-vs-DC line, carrying the
// RESULT's own mode (the mode the roll actually used — the same fact the
// breakdown suffix reads). The harness mirrors .rolling.test.jsx's mock set
// (the modal's real graph); this lane pins ONLY the why-notes door.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import SavePromptModal from './SavePromptModal.jsx';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { setupDefaults, cleanupDefaults } from './SavePromptModal.test-utils.jsx';

vi.mock('../../services/ui/utils.js', () => ({
  default: { getName: (name) => name || 'Unknown' },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
  sendSaveResult: vi.fn(),
  clearSavePrompt: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilitySaveBonus: vi.fn(() => 0),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => null),
  getStore: vi.fn(() => new Map()),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    set: vi.fn(() => Promise.resolve()),
    get: vi.fn(() => Promise.resolve(null)),
  },
}));

vi.mock('../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => []),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, isCircleOfPowerActive: vi.fn(() => false) };
});

// One plain prompt + one disadvantage prompt — the door must carry the
// RESULT's mode, so the disadvantage face is the discriminating pin.
vi.mock('./Subscriber.jsx', () => {
  const promptEvent = (handleEvent, testId, campaign, data) =>
    React.createElement('button', {
      'data-testid': testId,
      onClick: () => handleEvent({ key: `change-${campaign}-savePrompt-${data.targetName}`, data }),
    });

  const PROMPTS = {
    'why-plain': {
      promptId: 'why-p1', targetName: 'whyTarget', saveType: 'dex', saveDc: 13,
      sourceName: 'Fireball',
    },
    'why-disadv': {
      promptId: 'why-p2', targetName: 'whyTarget2', saveType: 'con', saveDc: 12,
      disadvantage: true, sourceName: 'Moonbeam',
    },
  };

  function MockSubscriber({ handleEvent, campaignName }) {
    return React.createElement('div', { 'data-testid': 'subscriber', 'data-campaign': campaignName },
      ...Object.entries(PROMPTS).map(([testId, data]) => promptEvent(handleEvent, testId, campaignName, data)),
    );
  }
  return { default: MockSubscriber };
});

function renderModal() {
  return render(
    <SavePromptModal campaignName="test-campaign" characters={[]} activeMapName={null} />,
  );
}

async function openAndRoll(testId) {
  fireEvent.click(screen.getByTestId(testId));
  await waitFor(() => expect(screen.getByText(/must make a/i)).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Roll Save' }));
  await waitFor(() => expect(screen.getByText(/^(SAVE SUCCESS|SAVE FAILURE)$/)).toBeInTheDocument());
}

describe('SavePromptModal — save why-notes door (P5-01)', () => {
  beforeEach(() => {
    setupDefaults(rollD20, computeAuraBonus, getRuntimeValue);
  });
  afterEach(cleanup);
  afterEach(cleanupDefaults);

  it('a resolved save renders the saving-throw rule note under the result', async () => {
    rollD20.mockReturnValue(15);
    renderModal();
    await openAndRoll('why-plain');
    const notes = document.querySelector('.sp-result .roll-why-notes');
    expect(notes).not.toBeNull();
    expect(notes.textContent).toContain('saving throw');
    expect(notes.textContent).toContain('Saving Throws');
  });

  it('a plain save carries exactly the base line — no mode line', async () => {
    rollD20.mockReturnValue(15);
    renderModal();
    await openAndRoll('why-plain');
    expect(document.querySelectorAll('.sp-result .roll-why-line')).toHaveLength(1);
  });

  it('a disadvantage save carries the mode line the roll actually used', async () => {
    rollD20.mockReturnValueOnce(16).mockReturnValueOnce(7);
    renderModal();
    await openAndRoll('why-disadv');
    const lines = document.querySelectorAll('.sp-result .roll-why-line');
    expect(lines).toHaveLength(2);
    expect(lines[1].textContent).toContain('lower');
  });

  it('the pre-roll prompt renders NO notes — the door lives with the result', async () => {
    renderModal();
    fireEvent.click(screen.getByTestId('why-plain'));
    await waitFor(() => expect(screen.getByText(/must make a/i)).toBeInTheDocument());
    expect(document.querySelector('.roll-why-notes')).toBeNull();
  });
});
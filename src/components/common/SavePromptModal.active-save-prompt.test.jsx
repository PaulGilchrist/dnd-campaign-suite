// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// SavePromptModal — active-save-prompt testid contract (backlog 2026-11-11 IE).
// The ACTIVE save prompt's `.sp-modal` carries data-testid="active-save-prompt"
// across BOTH stages (Roll Save → Done) so harnesses never play `.sp-modal`
// class-order archaeology: after a monster AoE confirm the dispatched picker
// (CreatureSelectionModal) stays mounted DISABLED ahead of the prompt in DOM
// order, and a first-match `.sp-modal` probe reads its dead confirm button.
// This file pins ONLY the picker-shadowed compositions: the testid finds the
// live prompt exactly once while the dead picker shadows the first match, the
// match is the SAME element through the Done stage, and a two-prompt queue
// stays single-active across Next Save. Owned by siblings, not repeated here:
// pre-mount/post-evict absence (.rendering, .actions), Done submission
// semantics (.actions), queue counter copy (.resolved-header), roll math,
// bonus routing, dismissal hygiene, evasion flows.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import SavePromptModal from './SavePromptModal.jsx';
import CreatureSelectionModal from '../char-sheet/modals/shared/CreatureSelectionModal.jsx';

const TESTID = '[data-testid="active-save-prompt"]';

// ── Mocks ──

vi.mock('../../services/ui/utils.js', () => ({
  default: {
    getName: (name) => name || 'Unknown',
  },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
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
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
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
  return {
    ...actual,
    isCircleOfPowerActive: vi.fn(() => false),
  };
});

// Test-event feeder: SSE-shaped prompt echoes through the real handleEvent
// (bare-target arrival keys, as the legacy producers dispatch them).
vi.mock('./Subscriber.jsx', () => {
  const promptEvent = (handleEvent, testId, campaign, data) =>
    React.createElement('button', {
      'data-testid': testId,
      onClick: () => handleEvent({ key: `change-${campaign}-savePrompt-${data.targetName}`, data }),
    });
  function MockSubscriber({ handleEvent, campaignName }) {
    return React.createElement('div', { 'data-testid': 'subscriber', 'data-campaign': campaignName },
      promptEvent(handleEvent, 'trigger-stack', campaignName, {
        promptId: 'sp-stack', targetName: 'StackTarget', saveType: 'con', saveDc: 12,
        disadvantage: false, sourceName: 'Beguiling Song',
      }),
      promptEvent(handleEvent, 'trigger-queue', campaignName, {
        promptId: 'sp-queue', targetName: 'QueueTarget', saveType: 'dex', saveDc: 12,
        disadvantage: false, sourceName: 'Beguiling Song',
      }),
    );
  }
  return { default: MockSubscriber };
});

// ── Re-import mocked modules ──

import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { setupDefaults, cleanupDefaults } from './SavePromptModal.test-utils.jsx';

// ── Helpers ──

function renderModal(props = {}) {
  return render(
    <SavePromptModal campaignName="test-campaign" characters={[]} activeMapName={null} {...props} />
  );
}

// The REAL dispatched-latch picker: CreatureSelectionModal mounted BEFORE the
// SavePromptModal root in document.body order, with its confirm disabled
// exactly as SaveAttackAoeModal leaves it after the cast dispatches
// (confirmDisabled={dispatched}, selection pre-kept → "<action> (1)").
function mountDispatchedPicker() {
  const host = document.createElement('div');
  document.body.insertBefore(host, document.body.firstChild);
  render(
    <CreatureSelectionModal
      title="Beguiling Song"
      icon="fa-bomb"
      targets={[{ name: 'StackTarget', type: 'player' }]}
      description="Choose targets"
      confirmLabel="Beguiling Song"
      confirmDisabled
      defaultSelected={['StackTarget']}
      onConfirm={vi.fn()}
      onSkip={vi.fn()}
    />,
    { container: host },
  );
  return host;
}

async function openPrompt(testId = 'trigger-stack') {
  fireEvent.click(screen.getByTestId(testId));
  await waitFor(() => {
    expect(screen.getByText(/must make a/i)).toBeInTheDocument();
  });
}

function activePromptMatches() {
  return Array.from(document.querySelectorAll(TESTID));
}

describe('SavePromptModal — active-save-prompt testid', () => {
  beforeEach(() => {
    setupDefaults(rollD20, computeAuraBonus, getRuntimeValue);
  });
  afterEach(cleanupDefaults);

  // ── Adversarial stacked face: dead picker shadows the first .sp-modal ──

  it('exposes the live prompt via the testid while the dead picker owns the first .sp-modal match', async () => {
    const pickerHost = mountDispatchedPicker();
    renderModal();
    await openPrompt();

    // The old trap reproduced: FIRST `.sp-modal` DOM match is the disabled
    // picker, which carries no Roll Save/Done leaf.
    const firstModal = document.querySelector('.sp-modal');
    expect(pickerHost.contains(firstModal)).toBe(true);
    expect(within(firstModal).queryByRole('button', { name: /Roll Save/ })).toBeNull();
    expect(within(firstModal).queryByRole('button', { name: 'Done' })).toBeNull();
    expect(firstModal.hasAttribute('data-testid')).toBe(false);

    // The testid query IS the live prompt — exactly one match on the modal
    // face (single-active: the queue front renders; the picker never carries
    // the attr), with the live leaves reachable inside it.
    const matches = activePromptMatches();
    expect(matches).toHaveLength(1);
    const prompt = matches[0];
    expect(prompt.classList.contains('sp-modal')).toBe(true);
    expect(within(prompt).getByText('StackTarget')).toBeInTheDocument();
    expect(within(prompt).getByRole('button', { name: 'Roll Save' })).toBeInTheDocument();
  });

  it('keeps the same testid element through the Done stage and drops it on evict, picker never gaining it', async () => {
    const pickerHost = mountDispatchedPicker();
    renderModal();
    await openPrompt();

    const prompt = activePromptMatches()[0];
    fireEvent.click(within(prompt).getByRole('button', { name: 'Roll Save' }));
    await waitFor(() => {
      expect(within(prompt).getByText('SAVE SUCCESS')).toBeInTheDocument();
    });

    // Done stage: the SAME element still carries the single match — a harness
    // holding the reference never loses it across the stage swap.
    expect(activePromptMatches()).toEqual([prompt]);
    expect(within(prompt).getByRole('button', { name: 'Done' })).toBeInTheDocument();

    // Drain: Done clears the queue → the testid matches nothing again, and
    // the lingering picker never gains the attribute.
    fireEvent.click(within(prompt).getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(activePromptMatches()).toHaveLength(0);
    });
    expect(pickerHost.querySelector(TESTID)).toBeNull();
  });

  // ── Queue face stays single-active ──

  it('keeps exactly one testid match across a two-prompt queue and moves it to the next prompt on Next Save', async () => {
    renderModal();
    await openPrompt('trigger-stack');
    fireEvent.click(screen.getByTestId('trigger-queue'));

    // Two queued prompts, one rendered face: single-active.
    expect(activePromptMatches()).toHaveLength(1);
    const prompt = activePromptMatches()[0];

    fireEvent.click(within(prompt).getByRole('button', { name: 'Roll Save' }));
    await waitFor(() => {
      expect(within(prompt).getByText('SAVE SUCCESS')).toBeInTheDocument();
    });

    fireEvent.click(within(prompt).getByRole('button', { name: 'Next Save' }));
    await waitFor(() => {
      const next = activePromptMatches()[0];
      expect(within(next).getByText('QueueTarget')).toBeInTheDocument();
    });
    // Still single-active on the second front — and only the second prompt's
    // identity remains queryable.
    expect(activePromptMatches()).toHaveLength(1);
  });
});

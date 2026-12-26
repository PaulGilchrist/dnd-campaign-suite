// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// SavePromptModal — pre-roll save-bonus breakdown display honesty.
// Locks what the pre-Roll chip lane must NOT get wrong beyond the face text
// (owned by .live-breakdown / .replay-header-hydration): the aura chip's
// bearer tooltip, the shared computeAuraBonus seam the pad reads through,
// the phantom-bearer ("assumed co-present") caveat, the unmeasured-bearer
// note that explains a dropped aura without paying it (pre- AND post-Roll),
// and staleness eviction across prompt swaps.
// Roll math, mid-prompt buff reactivity, rerolls, and dismissal live in the
// sibling lanes — not re-tested here.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import React from 'react';
import SavePromptModal from './SavePromptModal.jsx';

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

// Test-event feeder: dispatches SSE-shaped prompt events through the real
// handleEvent (per-prompt arrival key shape '<Target>-<promptId>').
vi.mock('./Subscriber.jsx', () => {
  const promptEvent = (handleEvent, testId, campaign, data) =>
    React.createElement('button', {
      'data-testid': testId,
      onClick: () => handleEvent({ key: `change-${campaign}-savePrompt-${data.targetName}-${data.promptId}`, data }),
    });
  function MockSubscriber({ handleEvent, campaignName }) {
    return React.createElement('div', { 'data-testid': 'subscriber', 'data-campaign': campaignName },
      promptEvent(handleEvent, 'trigger-aura-target', campaignName, {
        promptId: 'p-aura', targetName: 'FeyRanger', saveType: 'dex', saveDc: 12,
      }),
      promptEvent(handleEvent, 'trigger-zero-target', campaignName, {
        promptId: 'p-zero', targetName: 'ZeroBearer', saveType: 'dex', saveDc: 12,
      }),
    );
  }
  return { default: MockSubscriber };
});

// ── Re-import mocked modules ──

import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { setupDefaults, cleanupDefaults, createCharacter } from './SavePromptModal.test-utils.jsx';

// ── Helpers ──

const FEY_RANGER = createCharacter('FeyRanger');
const ZERO_BEARER = createCharacter('ZeroBearer');

function renderModal(props = {}) {
  return render(
    <SavePromptModal
      campaignName="test-campaign"
      characters={[FEY_RANGER, ZERO_BEARER]}
      activeMapName="battle-arena"
      {...props}
    />
  );
}

async function openPrompt(testId) {
  fireEvent.click(screen.getByTestId(testId));
  await waitFor(() => {
    expect(screen.getByText(/must make a/i)).toBeInTheDocument();
  });
  return within(document.querySelector('.sp-modal'));
}

async function openBreakdown(testId) {
  await openPrompt(testId);
  await waitFor(() => {
    expect(screen.getByTestId('sp-preroll-bonus')).toBeInTheDocument();
  });
  return screen.getByTestId('sp-preroll-bonus');
}

describe('SavePromptModal — pre-roll save-bonus breakdown', () => {
  beforeEach(() => {
    setupDefaults(rollD20, computeAuraBonus, getRuntimeValue);
    getAbilitySaveBonus.mockReset().mockReturnValue(2);
  });
  afterEach(cleanupDefaults);

  it('shows the base-only face when no aura applies — no aura chip, no unmeasured note', async () => {
    computeAuraBonus.mockResolvedValue({ bonus: 0, sourceName: null });
    renderModal();

    const breakdown = await openBreakdown('trigger-aura-target');
    expect(within(breakdown).getByText('DEX +2')).toBeInTheDocument();
    expect(within(breakdown).getByText('= +2')).toBeInTheDocument();
    expect(within(breakdown).queryByText(/Aura of Protection/)).not.toBeInTheDocument();
    // The unmeasured note is a SIBLING of the chip row, so the scoped query
    // above cannot see it — check the note lane directly.
    expect(screen.queryByTestId('sp-aura-unmeasured')).not.toBeInTheDocument();
  });

  it('names the aura bearer in the chip tooltip and reads the pad through the shared computeAuraBonus seam', async () => {
    computeAuraBonus.mockResolvedValue({ bonus: 5, sourceName: 'ElderPaladin' });
    renderModal();

    const breakdown = await openBreakdown('trigger-aura-target');
    const chip = within(breakdown).getByTestId('creature-badge');
    expect(chip).toHaveAttribute('title', 'Aura of Protection from ElderPaladin');
    // Same seam the resolve lane commits through — not a re-derivation. The
    // face text itself is owned by .live-breakdown's stable case.
    expect(computeAuraBonus).toHaveBeenCalledWith(expect.objectContaining({
      targetName: 'FeyRanger',
      campaignName: 'test-campaign',
      activeMapName: 'battle-arena',
    }));
  });

  // Backlog 2026-11-06 (DA): phantom-bearer display honesty. When
  // computeAuraBonus reports assumedCoPresent (active map exists, bearer has
  // no token on it, not a board member) the tooltip caveats the assumption.
  it('caveats a phantom bearer\'s tooltip with "assumed co-present (no token)"', async () => {
    computeAuraBonus.mockResolvedValue({ bonus: 5, sourceName: 'ElderPaladin', assumedCoPresent: true });
    renderModal();

    const breakdown = await openBreakdown('trigger-aura-target');
    // The caveat is display-only: pad label and total stay byte-identical to
    // the flag-absent face.
    expect(within(breakdown).getByText('+5 (Aura of Protection)')).toBeInTheDocument();
    expect(within(breakdown).getByText('= +7')).toBeInTheDocument();
    const chip = within(breakdown).getByTestId('creature-badge');
    expect(chip).toHaveAttribute('title', 'Aura of Protection from ElderPaladin — assumed co-present (no token)');
  });

  // Backlog 2026-11-06 (DB): tokened-bearer vs unpositioned-target display
  // lane. The aura bonus is NOT applied (total identical to the no-aura face)
  // — the breakdown gains an explicit note naming the bearer/aura so the
  // dropped chip is explained instead of silently vanishing, before AND after
  // the Roll commits the bonus.
  it('explains an unmeasured aura with a note instead of a chip — pre-roll and post-Roll alike', async () => {
    computeAuraBonus.mockResolvedValue({ bonus: 0, sourceName: null, targetUnpositionedBearer: 'ElderPaladin' });
    rollD20.mockReturnValue(15);
    renderModal();

    const modal = await openPrompt('trigger-aura-target');
    await waitFor(() => {
      expect(screen.getByTestId('sp-preroll-bonus')).toBeInTheDocument();
    });

    // Pre-roll: base-only total — the note explains the dropped chip, never pays it.
    const breakdown = screen.getByTestId('sp-preroll-bonus');
    expect(within(breakdown).getByText('= +2')).toBeInTheDocument();
    expect(within(breakdown).queryByTestId('creature-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('sp-aura-unmeasured')).toHaveTextContent(
      'Aura of Protection from ElderPaladin — target not positioned, unmeasured'
    );

    // Post-Roll: the committed bonus is still base-only, and the note stays visible.
    fireEvent.click(screen.getByRole('button', { name: /Roll Save/ }));
    await waitFor(() => {
      expect(modal.getByText(/SAVE (SUCCESS|FAILURE)/)).toBeInTheDocument();
    });
    expect(modal.getByText('d20 (15) + 2')).toBeInTheDocument();
    expect(screen.getByTestId('sp-aura-unmeasured')).toBeInTheDocument();
  });

  it('evicts a pending aura pad that resolves after the prompt was replaced (never stale)', async () => {
    let resolveAura;
    computeAuraBonus.mockImplementation(({ targetName }) =>
      targetName === 'FeyRanger'
        ? new Promise((resolve) => { resolveAura = resolve; })
        : Promise.resolve({ bonus: 0, sourceName: null })
    );
    renderModal();

    await openPrompt('trigger-aura-target');
    // Queue the second prompt, then advance to it BEFORE the first aura read
    // resolves.
    fireEvent.click(screen.getByTestId('trigger-zero-target'));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => {
      expect(screen.getByText('ZeroBearer')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId('sp-preroll-bonus')).toBeInTheDocument();
    });
    // The discarded read's late resolution must not land on the new prompt.
    // Async act drains the effect's microtask continuations deterministically.
    await act(async () => {
      resolveAura({ bonus: 5, sourceName: 'ElderPaladin' });
    });
    expect(screen.queryByText('+5 (Aura of Protection)')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('sp-preroll-bonus')).getByText('= +2')).toBeInTheDocument();
  });
});
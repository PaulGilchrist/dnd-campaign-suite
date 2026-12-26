// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// SavePromptModal — LIVE mid-prompt save-bonus breakdown (DG 2026-11-06 header lie).
// A mid-prompt activeBuffs change (e.g. stamping a warding_bond saveBonus on the
// victim's runtime bucket) used to be read only at roll time while the header
// kept its stale prompt-open sum ("= +16" vs an actual "+ -3"). These tests drive
// the REAL runtime-store module (vi does NOT mock useRuntimeState here): buffs
// are stamped through setRuntimeObject → notify() → the useRuntimeValue
// subscription, exactly the SSE-echo adoption path a live tab takes. The header
// must re-render BEFORE rolling, and the resolved bonus must equal it.
// Prompt-open base+aura math lives in .pre-roll-bonus; roll dispatch/queues in
// the .rolling/.actions lanes — not re-tested here.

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
  getAbilitySaveBonus: vi.fn(() => 2),
}));

// NOTE: ../../hooks/runtime/useRuntimeState.js is deliberately NOT mocked —
// these tests need the real in-memory store + notify() subscription so a
// mid-prompt buff stamp re-renders the header through the same listener the
// live SSE echo adopts.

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
  function MockSubscriber({ handleEvent, campaignName }) {
    return React.createElement('div', { 'data-testid': 'subscriber', 'data-campaign': campaignName },
      React.createElement('button', {
        'data-testid': 'trigger-live',
        onClick: () => handleEvent({
          key: `change-${campaignName}-savePrompt-FeyRanger-p-live`,
          data: { promptId: 'p-live', targetName: 'FeyRanger', saveType: 'dex', saveDc: 12 },
        }),
      }),
    );
  }
  return { default: MockSubscriber };
});

// ── Re-import mocked modules ──

import { rollD20 } from '../../services/dice/diceRoller.js';
import { sendSaveResult } from '../../services/combat/conditions/savePromptService.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import storage from '../../services/ui/storage.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { setRuntimeObject, clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';
import { createCharacter, setupGlobalEventSource, teardownGlobalEventSource } from './SavePromptModal.test-utils.jsx';

// ── Helpers ──

const FEY_RANGER = createCharacter('FeyRanger');

function renderModal(props = {}) {
  return render(
    <SavePromptModal
      campaignName="test-campaign"
      characters={[FEY_RANGER]}
      activeMapName="battle-arena"
      {...props}
    />
  );
}

async function openBreakdown() {
  fireEvent.click(screen.getByTestId('trigger-live'));
  await waitFor(() => {
    expect(screen.getByTestId('sp-preroll-bonus')).toBeInTheDocument();
  });
  return within(screen.getByTestId('sp-preroll-bonus'));
}

// Mid-prompt stamp: writes the target's activeBuffs bucket and notifies the
// runtime store — the same adoption a `change-<campaign>-<Target>` SSE echo
// performs (replaceRuntimeObject → notify) in a live tab.
function stampTargetBuffs(buffs) {
  act(() => {
    setRuntimeObject('FeyRanger', { activeBuffs: buffs });
  });
}

function breakdownModal() {
  return within(document.querySelector('.sp-modal'));
}

describe('SavePromptModal — live mid-prompt bonus breakdown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupGlobalEventSource();
    rollD20.mockReset().mockReturnValue(15);
    computeAuraBonus.mockReset().mockResolvedValue({ bonus: 5, sourceName: 'ElderPaladin' });
    getAbilitySaveBonus.mockReset().mockReturnValue(2);
  });
  afterEach(() => {
    teardownGlobalEventSource();
    clearRuntimeState('FeyRanger');
  });

  it('stable case (no mid-prompt change): prompt-open breakdown renders as before', async () => {
    renderModal();
    const breakdown = await openBreakdown();
    expect(breakdown.getByText('DEX +2')).toBeInTheDocument();
    expect(breakdown.getByText('+5 (Aura of Protection)')).toBeInTheDocument();
    expect(breakdown.getByText('= +7')).toBeInTheDocument();
    expect(breakdown.queryByText(/Warding Bond/)).not.toBeInTheDocument();
  });

  it('mid-prompt warding_bond saveBonus:-19 stamp re-renders the header BEFORE rolling', async () => {
    renderModal();
    const breakdown = await openBreakdown();
    expect(breakdown.getByText('= +7')).toBeInTheDocument();

    // DG rig reproduction: scoped PATCH lands the buff on the victim's bucket;
    // the SSE echo updates the runtime store while the prompt stays open.
    stampTargetBuffs([{ effect: 'warding_bond', saveBonus: -19, name: 'Warding Bond' }]);

    await waitFor(() => {
      expect(breakdown.getByText('-19 (Warding Bond)')).toBeInTheDocument();
    });
    // The sum moves WITHOUT reopening: 2 base + 5 aura − 19 = -12.
    expect(breakdown.getByText('= -12')).toBeInTheDocument();
    expect(breakdown.getByText('DEX +2')).toBeInTheDocument();
    expect(breakdown.getByText('+5 (Aura of Protection)')).toBeInTheDocument();
    // Debuff stamp renders with the semantic debuff class (no inline styling).
    expect(breakdown.getByText('-19 (Warding Bond)').closest('.creature-badge')).toHaveClass('effect-debuff');
  });

  it('resolved save bonus equals the live breakdown shown pre-roll (no header/record divergence)', async () => {
    getCombatSummary.mockReturnValue({ creatures: [] });
    renderModal();
    const breakdown = await openBreakdown();
    stampTargetBuffs([{ effect: 'warding_bond', saveBonus: -19, name: 'Warding Bond' }]);
    await waitFor(() => {
      expect(breakdown.getByText('= -12')).toBeInTheDocument();
    });

    // Roll: the roll seam reads the same store — d20 15 + (2 + 5 − 19) = 3 < DC 12.
    fireEvent.click(screen.getByRole('button', { name: /Roll Save/ }));
    const modal = breakdownModal();
    await waitFor(() => {
      expect(modal.getByText('SAVE FAILURE')).toBeInTheDocument();
    });
    // Post-roll panel bonus equals the pre-roll header sum (-12), and the
    // header stays honest while the result is shown.
    expect(modal.getByText('d20 (15) + -12 (+5 aura from ElderPaladin) -19 [Warding Bond]')).toBeInTheDocument();
    expect(breakdown.getByText('= -12')).toBeInTheDocument();
    // The persisted lastAttack record folds the SAME bonus the header showed
    // (d20 + bonus === total) — no 8-vs--11 under-report divergence.
    expect(storage.set).toHaveBeenCalledWith('lastAttack',
      expect.objectContaining({ bonus: -12, d20: 15, total: 3, rollType: 'save' }), 'test-campaign');

    // Done dispatches the machine-truth row: its saveBonus matches the shown
    // breakdown (AC2 — the log row can no longer say -12 beside a "+7" header).
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(sendSaveResult).toHaveBeenCalledWith('test-campaign', 'FeyRanger',
      expect.objectContaining({ promptId: 'p-live', success: false, saveBonus: -12, total: 3 }));
  });

  it('removing the buff mid-prompt restores the original sum (never sticky)', async () => {
    renderModal();
    const breakdown = await openBreakdown();
    stampTargetBuffs([{ effect: 'warding_bond', saveBonus: -19, name: 'Warding Bond' }]);
    await waitFor(() => expect(breakdown.getByText('= -12')).toBeInTheDocument());

    stampTargetBuffs([]);
    await waitFor(() => expect(breakdown.getByText('= +7')).toBeInTheDocument());
    expect(breakdown.queryByText(/Warding Bond/)).not.toBeInTheDocument();
  });

  it('mid-prompt Burst of Ingenuity stamp folds +2 and agrees with the rolled bonus', async () => {
    renderModal();
    const breakdown = await openBreakdown();
    stampTargetBuffs([{ effect: 'burst_of_ingenuity', saveBonus: 2, oneShot: true }]);
    await waitFor(() => expect(breakdown.getByText('= +9')).toBeInTheDocument());
    expect(breakdown.getByText('+2 (Burst of Ingenuity)')).toBeInTheDocument();

    // Roll consumes the one-shot: 15 + (2 + 5 + 2) = 24 ≥ DC 12 → success, and
    // the committed bonus equals the live sum shown before the click.
    fireEvent.click(screen.getByRole('button', { name: /Roll Save/ }));
    const modal = breakdownModal();
    await waitFor(() => expect(modal.getByText('SAVE SUCCESS')).toBeInTheDocument());
    expect(modal.getByText('d20 (15) + 9 (+5 aura from ElderPaladin) +2 [Burst of Ingenuity]')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(sendSaveResult).toHaveBeenCalledWith('test-campaign', 'FeyRanger',
      expect.objectContaining({ promptId: 'p-live', success: true, saveBonus: 9, total: 24 }));
  });

  it('warding_bond without saveBonus adds no chip and never changes the sum', async () => {
    renderModal();
    const breakdown = await openBreakdown();
    stampTargetBuffs([{ effect: 'warding_bond', name: 'Warding Bond' }]);
    // Let any echo settle — the sum must byte-stay at the prompt-open value.
    await Promise.resolve();
    expect(breakdown.getByText('= +7')).toBeInTheDocument();
    expect(breakdown.queryByText(/Warding Bond/)).not.toBeInTheDocument();
  });

  // fixpass#620: two-buff display-twin regression. wardingBondHandler's
  // recast-dedupe (the :95 target-store filter) keeps the handler the only
  // in-app warding_bond writer, so the shape is defense-only — but when a
  // store ever holds a saveBonus-less bond BEFORE a bonded stamp, the
  // display must skip the saveBonus-less row (the truthy gate lives inside
  // the MAX scan — owner ruling 2026-12-18, fixpass#739) and show the
  // FOLDED stamp's chip, not hide it (the bare find showed no chip while
  // the roll folded +5).
  it('two-buff warding_bond shape: the chip shows the folded stamp the roll applies (no display/roll divergence)', async () => {
    getCombatSummary.mockReturnValue({ creatures: [] });
    renderModal();
    const breakdown = await openBreakdown();
    expect(breakdown.getByText('= +7')).toBeInTheDocument();

    stampTargetBuffs([
      { effect: 'warding_bond', name: 'Warding Bond' },
      { effect: 'warding_bond', saveBonus: 5, name: 'Warding Bond' },
    ]);
    // Display: the saveBonus-less first row is SKIPPED by the MAX scan's
    // truthy gate, the second row's +5 folds — 2 base + 5 aura + 5 = +12.
    await waitFor(() => expect(breakdown.getByText('= +12')).toBeInTheDocument());
    expect(breakdown.getByText('+5 (Warding Bond)')).toBeInTheDocument();

    // Roll: the same MAX scan picks the same row — 15 + 12 = 27 ≥ DC 12.
    fireEvent.click(screen.getByRole('button', { name: /Roll Save/ }));
    const modal = breakdownModal();
    await waitFor(() => expect(modal.getByText('SAVE SUCCESS')).toBeInTheDocument());
    expect(modal.getByText('d20 (15) + 12 (+5 aura from ElderPaladin) +5 [Warding Bond]')).toBeInTheDocument();
  });

  // fixpass#739 display-twin MAX parity (owner ruling 2026-12-18, gated
  // addendum 11, verbatim): "They do not sum or take first. The highest AC
  // is used from any single warding bond." The display fold must show the
  // SAME MAX single bond the roll seam folds — was: first-truthy .find,
  // which diverged from the MAX roll readers whenever a store held more
  // than one bonded stamp (defense-only shape: wardingBondHandler's
  // recast-dedupe keeps it the only in-app writer).
  it('three-bond warding_bond shape: the display chip shows the MAX single bond the roll folds (middle wins — not first, not sum, not last)', async () => {
    getCombatSummary.mockReturnValue({ creatures: [] });
    renderModal();
    const breakdown = await openBreakdown();
    expect(breakdown.getByText('= +7')).toBeInTheDocument();

    // Three bonded stamps with the max in the MIDDLE: first=+3, sum=+9,
    // last=+1 — a first/sum/last reader shows those instead of the ruling's
    // +5 (the roll lane's three-bond discrimination lives in
    // loggedDiceRollUtils.warding-bond.test.js; this pins the display twin).
    stampTargetBuffs([
      { effect: 'warding_bond', saveBonus: 3, name: 'Warding Bond' },
      { effect: 'warding_bond', saveBonus: 5, name: 'Warding Bond' },
      { effect: 'warding_bond', saveBonus: 1, name: 'Warding Bond' },
    ]);
    // Display: the MAX single bond (+5) folds — 2 base + 5 aura + 5 = +12.
    await waitFor(() => expect(breakdown.getByText('= +12')).toBeInTheDocument());
    expect(breakdown.getByText('+5 (Warding Bond)')).toBeInTheDocument();

    // Roll: the same MAX scan folds the same +5 — 15 + 12 = 27 ≥ DC 12.
    fireEvent.click(screen.getByRole('button', { name: /Roll Save/ }));
    const modal = breakdownModal();
    await waitFor(() => expect(modal.getByText('SAVE SUCCESS')).toBeInTheDocument());
    expect(modal.getByText('d20 (15) + 12 (+5 aura from ElderPaladin) +5 [Warding Bond]')).toBeInTheDocument();
  });

  it('negative multi-bond warding_bond shape: the chip shows the honest MAX (-2 of {-2, -5}), never the most negative', async () => {
    getCombatSummary.mockReturnValue({ creatures: [] });
    renderModal();
    const breakdown = await openBreakdown();

    // Negative bonds compare honestly: the highest of {-2, -5} is -2 (a
    // "most negative wins" or first-wins reader folds -5/-2 instead).
    stampTargetBuffs([
      { effect: 'warding_bond', saveBonus: -2, name: 'Warding Bond' },
      { effect: 'warding_bond', saveBonus: -5, name: 'Warding Bond' },
    ]);
    // Display: -2 folds — 2 base + 5 aura − 2 = +5, debuff class.
    await waitFor(() => expect(breakdown.getByText('= +5')).toBeInTheDocument());
    expect(breakdown.getByText('-2 (Warding Bond)').closest('.creature-badge')).toHaveClass('effect-debuff');

    // Roll: the same honest MAX folds -2 — 15 + 5 = 20 ≥ DC 12.
    fireEvent.click(screen.getByRole('button', { name: /Roll Save/ }));
    const modal = breakdownModal();
    await waitFor(() => expect(modal.getByText('SAVE SUCCESS')).toBeInTheDocument());
    expect(modal.getByText('d20 (15) + 5 (+5 aura from ElderPaladin) -2 [Warding Bond]')).toBeInTheDocument();
  });
});

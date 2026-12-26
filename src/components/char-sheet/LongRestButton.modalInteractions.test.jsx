// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * LongRestButton.modalInteractions.test.jsx — owns the POST-MODAL lane.
 *
 * Lane ownership for LongRestButton tests:
 *  - LongRestButton.clickHandlers.test.jsx: click dispatch through handleLongRest
 *    and the modal props at the seam — including deferral of onLongRest while the
 *    modal is open and the note/targets content passed into the modal.
 *  - This file: everything AFTER the Celestial Resilience modal opens — confirm
 *    writes temp HP to the runtime store for exactly the selected allies (using
 *    allyTempHp from the rules payload), skip is inert to the runtime store, and
 *    both paths write their exact audit rows, close the modal, and complete the
 *    rest with a single zero-arg onLongRest call. Also pins the same-tick
 *    re-entry guards on both settle handlers (fixpass#520/#526).
 *  - LongRestButton.rendering.test.jsx: DOM contract (button text, title, trance
 *    suffix).
 *
 * The modal stub mirrors the real CreatureSelectionModal contract: checkboxes
 * toggle the selection, Confirm reports the selected names in click order and is
 * disabled until one is selected, Skip delegates straight to onSkip. There is no
 * close-on-overlay-click in the real modal, so that path is neither stubbed nor
 * asserted here.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import LongRestButton from './LongRestButton.jsx';

// ── Mocks ──

vi.mock('../../services/rules/effects/tranceRules.js', () => ({
  hasTranceTrait: vi.fn(() => false),
}));

vi.mock('../../services/rules/effects/restRules.js', () => ({
  applyLongRest: vi.fn(),
}));

vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Faithful stub of the CreatureSelectionModal interaction contract (see header).
vi.mock('./modals/shared/CreatureSelectionModal.jsx', async () => {
  const { useState } = await vi.importActual('react');
  return {
    default: function MockCreatureSelectionModal({ targets, confirmLabel, onConfirm, onSkip }) {
      const [selected, setSelected] = useState([]);
      const toggle = (name) =>
        setSelected((prev) =>
          prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]);
      return (
        <div data-testid="creature-selection-modal" className="sp-modal">
          {targets.map((target) => (
            <label key={target.name}>
              {target.name}
              <input
                type="checkbox"
                checked={selected.includes(target.name)}
                onChange={() => toggle(target.name)}
              />
            </label>
          ))}
          <button
            type="button"
            disabled={selected.length === 0}
            onClick={() => onConfirm(selected)}
          >
            {`${confirmLabel} (${selected.length})`}
          </button>
          <button type="button" onClick={onSkip}>Skip</button>
        </div>
      );
    },
  };
});

// ── Re-import mocks ──

import * as restRules from '../../services/rules/effects/restRules.js';
import * as tempHpService from '../../services/automation/handlers/buffs/tempHpService.js';
import * as logService from '../../services/ui/logService.js';

// ── Fixtures ──

const basePlayerStats = {
  name: 'TestCharacter',
  level: 5,
  hitPoints: 45,
  class: { name: 'Cleric' },
};

const mockCampaignName = 'test-campaign';

// Deterministic wall clock for the log timestamp — the component only reads
// Date.now(), so a fixed stub gives exact-arg log assertions (no fake timers).
const FIXED_TIMESTAMP = Date.UTC(2026, 9, 17, 12, 0, 0);

const celestialData = {
  creatureTargets: [
    { name: 'Ally1', type: 'player' },
    { name: 'Ally2', type: 'npc' },
    { name: 'Ally3', type: 'player' },
  ],
  allyTempHp: 10,
  selfTempHp: 5,
  maxTargets: 5,
};

const DECISIONS = [
  {
    decision: 'confirm',
    // Deliberate subset in click order: proves runtime-store writes are per
    // selected ally, use allyTempHp (not selfTempHp), leave Ally2 inert, and
    // #7 family conversion: ONE temp_hp row PER selected ally in selection
    // order (the temp_hp class stamps ONE recipient per row).
    selected: ['Ally1', 'Ally3'],
    expectedTempHpWrites: [
      ['Ally1', 10, mockCampaignName],
      ['Ally3', 10, mockCampaignName],
    ],
    expectedLogEntries: [
      {
        type: 'temp_hp',
        targetName: 'Ally1',
        amount: 10,
        sourceName: 'Celestial Resilience',
        description: 'TestCharacter grants 10 temporary hit points to Ally1.',
        timestamp: FIXED_TIMESTAMP,
      },
      {
        type: 'temp_hp',
        targetName: 'Ally3',
        amount: 10,
        sourceName: 'Celestial Resilience',
        description: 'TestCharacter grants 10 temporary hit points to Ally3.',
        timestamp: FIXED_TIMESTAMP,
      },
    ],
  },
  {
    decision: 'skip',
    selected: [],
    // Skipping must touch the runtime store (or grant self temp HP here) not at all.
    expectedTempHpWrites: [],
    expectedLogEntries: [
      {
        type: 'ability_use',
        characterName: 'TestCharacter',
        abilityName: 'Celestial Resilience',
        description: 'TestCharacter skipped ally selection for Celestial Resilience (long rest).',
        timestamp: FIXED_TIMESTAMP,
      },
    ],
  },
];

// ── Helpers ──

async function renderAndOpenModal(onLongRest) {
  render(
    <LongRestButton
      playerStats={basePlayerStats}
      campaignName={mockCampaignName}
      onLongRest={onLongRest}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: /Long Rest/ }));
  // The modal opens only after applyLongRest resolves.
  await screen.findByTestId('creature-selection-modal');
}

async function decide({ decision, selected }) {
  for (const name of selected) {
    fireEvent.click(screen.getByRole('checkbox', { name }));
  }
  const decisionButton = decision === 'confirm'
    ? screen.getByRole('button', { name: /Grant Resilience/ })
    : screen.getByRole('button', { name: 'Skip' });
  fireEvent.click(decisionButton);
  await waitFor(() => {
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
  });
}

// ── Tests ──

describe.each(DECISIONS)(
  'Celestial Resilience $decision flow',
  ({ decision, selected, expectedTempHpWrites, expectedLogEntries }) => {
    let nowSpy;

    beforeEach(() => {
      vi.clearAllMocks();
      restRules.applyLongRest.mockResolvedValue({ celestialResilienceAllies: celestialData });
      nowSpy = vi.spyOn(Date, 'now').mockReturnValue(FIXED_TIMESTAMP);
    });

    afterEach(() => {
      nowSpy.mockRestore();
    });

    it('writes exactly the expected temp HP and audit rows, then completes the rest once', async () => {
      const onLongRest = vi.fn();
      await renderAndOpenModal(onLongRest);

      await decide({ decision, selected });

      // Exact calls: confirm writes allyTempHp to exactly the selected allies
      // (in selection order); skip writes nothing at all.
      expect(tempHpService.setTempHp.mock.calls).toEqual(expectedTempHpWrites);
      // Exact audit rows with the full payload (per-ally temp_hp rows on
      // confirm; the single "skipped" ability_use row on skip).
      await waitFor(() => {
        expect(logService.addEntry.mock.calls).toEqual(
          expectedLogEntries.map((entry) => [mockCampaignName, entry])
        );
      });
      // The rest completes exactly once, with zero arguments, after dismissal.
      expect(onLongRest.mock.calls).toEqual([[]]);
    });
  }
);

// ── Re-entry-while-in-flight pin (fixpass#520 M4 — the partial latch made
// whole): the confirm handler IS the picker settle that releases the rest
// latch, and this lane is sync-shaped — a same-tick re-entry (raw
// double-dispatch, the #511 mutant shape: the second call runs before React
// flushes the picker unmount) arrives AFTER the first call released the latch.
// The released-latch check stands the stale entry down: exactly one grant +
// one audit row + one completion. Mutant-discriminating: without the guard the
// second entry re-runs the temp-HP loop and the log (times(2) legs).
describe('LongRestButton - Celestial Resilience confirm re-entry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    restRules.applyLongRest.mockResolvedValue({ celestialResilienceAllies: celestialData });
  });

  it('a same-tick re-entry of the confirm handler is inert — the released rest latch is the stale-entry signal', async () => {
    const onLongRest = vi.fn();
    await renderAndOpenModal(onLongRest);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ally1' }));
    const confirmBtn = screen.getByRole('button', { name: /Grant Resilience/ });
    await act(async () => {
      confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(tempHpService.setTempHp.mock.calls).toEqual([['Ally1', 10, mockCampaignName]]);
    expect(onLongRest.mock.calls).toEqual([[]]);
    // #7 family conversion: the confirm grant audit row is the temp_hp class.
    expect(logService.addEntry.mock.calls.filter(c => c[1]?.type === 'temp_hp')).toHaveLength(1);
  });
});

// ── Same-tick double-skip regression pin (fixpass#526 — the skip twin of the
// #520 M4(b) pin above): the skip handler IS the picker settle that releases
// the rest latch, and this lane is sync-shaped — a same-tick stale re-entry
// (raw double-dispatch, the #511 mutant shape) arrives AFTER the first call
// released the latch. The released-latch check stands it down: exactly ONE
// "skipped" audit row + one completion. Mutant-discriminating: without the
// guard the second entry re-logs the "skipped" row and re-fires the completion
// (the length legs fail). The settle-rearm leg stays un-wedged: the released
// latch re-arms on the next rest, and a fresh picker's skip runs again.
describe('LongRestButton - Celestial Resilience skip re-entry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    restRules.applyLongRest.mockResolvedValue({ celestialResilienceAllies: celestialData });
  });

  it('a same-tick double-skip is inert — one "skipped" audit row, one completion, and the settle re-arm stays un-wedged', async () => {
    const onLongRest = vi.fn();
    await renderAndOpenModal(onLongRest);

    const skipBtn = screen.getByRole('button', { name: 'Skip' });
    await act(async () => {
      skipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      skipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Exactly ONE "skipped" audit row + one completion (the mutant duplicates
    // both legs).
    expect(logService.addEntry.mock.calls.filter(c => c[1]?.description?.includes('skipped'))).toHaveLength(1);
    expect(onLongRest.mock.calls).toEqual([[]]);
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();

    // Settle-rearm leg (never wedged): the settle released the latch, so a
    // fresh click re-arms the flow — the fresh picker opens and its skip runs
    // (guard passes while the rest is in flight): one more "skipped" row, two
    // completions.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Long Rest/ }));
    });
    await screen.findByTestId('creature-selection-modal');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
    });

    expect(logService.addEntry.mock.calls.filter(c => c[1]?.description?.includes('skipped'))).toHaveLength(2);
    expect(onLongRest.mock.calls).toEqual([[], []]);
  });
});

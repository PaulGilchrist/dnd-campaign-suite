// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// DeathSavePromptModal — terminal finality summary rows + the RAW 0-HP contract
// (death-save-modal-terminal-no-finality-row)
//
// Locks the modal lane's roll-less summary rows: rolling to the 3rd success
// must log result:'stable' and to the 3rd failure result:'dead', field-for-
// field identical to the rows the sheet lane writes (DeathSavingThrows.jsx —
// before this fix only the sheet seam produced them, so a modal-adjudicated
// death ended the log at the roll row with no finality row). The SHEET_*
// constants below are the byte-parity source of truth for that copy.
//
// Scope after the 2026-12-12 trim:
// - stable's RAW HP contract lives HERE (no sibling rolls 'stable'):
//   stabilization commits the tracks in ONE merged batch and writes neither
//   currentHitPoints (owner decision — the creature stays at 0 HP; the sheet's
//   HP=1 write is removed; the modal never wrote it) nor isDead.
// - dead/nat20 batch wire shapes (isDead rides the SAME body as the fatal
//   tracks, nat20's restoredToHp=1 + reset tracks in one body) are pinned
//   stronger on the REAL store/wire by
//   DeathSavePromptModal.roll-single-write.test.jsx — not re-pinned at the
//   mock level here. What stays here for those legs is the log lane only:
//   dead logs its summary row; nat20 logs NOTHING (its restore stays a
//   roll-row effect only).
// - non-terminal results (success/failure/nat20) write NO finality row.
//
// Queue/roll mechanics live in DeathSavePromptModal.test.jsx; result faces in
// DeathSavePromptModal.result-tally.test.jsx; cross-tab retirement in
// DeathSavePromptModal.cross-tab.test.jsx — not repeated here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import DeathSavePromptModal from './DeathSavePromptModal.jsx';
import * as deathSaveRules from '../../services/combat/conditions/deathSaveRules.js';
import { getRuntimeValue, setRuntimeBatch } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendDeathSaveResult: vi.fn().mockResolvedValue(true),
  clearDeathSavePrompt: vi.fn(),
}));

vi.mock('../../services/combat/conditions/deathSaveRules.js', () => ({
  rollDeathSave: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  // Mount-side stale re-verdict's bucket subscription — roster absent here,
  // verdict gated off on the inert campaign fallback read.
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

let emitEvent = null;

vi.mock('./Subscriber.jsx', () => ({
  default: function MockSubscriber({ handleEvent }) {
    emitEvent = handleEvent;
    return null;
  },
}));

const CAMPAIGN = 'test-campaign';
const TARGET = 'DyingAlly';

function rollShape(overrides) {
  return {
    roll: 15,
    isNat20: false,
    isNat1: false,
    result: 'success',
    newSaves: [true, false, false],
    newFailures: [false, false, false],
    restoredToHp: null,
    ...overrides,
  };
}

async function openAndRoll(result) {
  deathSaveRules.rollDeathSave.mockReturnValue(rollShape(result));
  render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
  act(() => {
    emitEvent({
      key: `change-${CAMPAIGN}-deathSavePrompt-${TARGET}`,
      data: { promptId: `prompt-${TARGET}`, targetName: TARGET },
    });
  });
  await screen.findByText(/must make a/i);
  fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
  await screen.findByText(/^Roll:/i);
}

// The exact rows DeathSavingThrows.jsx writes for the same outcomes —
// byte-parity source of truth for the sheet lane's copy.
const SHEET_STABLE_ROW = {
  type: 'death_save',
  characterName: TARGET,
  result: 'stable',
  totalSuccesses: 3,
  totalFailures: 1,
};
const SHEET_DEAD_ROW = {
  type: 'death_save',
  characterName: TARGET,
  result: 'dead',
  totalSuccesses: 1,
  totalFailures: 3,
};

// Every non-terminal outcome the rules module can return — each must reach
// the result face WITHOUT logging a finality summary row.
const NON_TERMINAL_ROLLS = [
  { name: 'plain success', roll: { result: 'success' } },
  { name: 'plain failure', roll: { roll: 5, result: 'failure', newSaves: [false, false, false], newFailures: [true, false, false] } },
  { name: 'nat20 restore', roll: { roll: 20, isNat20: true, result: 'nat20', newSaves: [false, false, false], newFailures: [false, false, false], restoredToHp: 1 } },
];

beforeEach(() => {
  vi.clearAllMocks();
  const MockEventSource = vi.fn();
  MockEventSource.prototype.close = vi.fn();
  Object.defineProperty(globalThis, 'EventSource', {
    value: MockEventSource,
    writable: true,
    configurable: true,
  });
  getRuntimeValue.mockReturnValue(0); // target still at 0 HP: prompt is live
  emitEvent = null;
});

afterEach(() => {
  delete globalThis.EventSource;
});

describe('DeathSavePromptModal finality rows', () => {
  it('third success logs a roll-less stable summary row, field-exact with the sheet copy, and commits the RAW 0-HP contract', async () => {
    await openAndRoll({
      result: 'stable',
      newSaves: [true, true, true],
      newFailures: [true, false, false],
    });

    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, SHEET_STABLE_ROW);

    // One merged batch (sequential-bucket-POSTs fix): the terminal tracks and
    // nothing else — RAW stabilization never writes HP, and a stable roll
    // never stamps isDead.
    expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
    const [target, writes] = setRuntimeBatch.mock.calls[0];
    expect(target).toBe(TARGET);
    expect(writes.deathSaves).toEqual([true, true, true]);
    expect(writes).not.toHaveProperty('currentHitPoints');
    expect(writes).not.toHaveProperty('isDead');
  });

  it('third failure logs a roll-less dead summary row, field-exact with the sheet copy', async () => {
    await openAndRoll({
      roll: 4,
      result: 'dead',
      newSaves: [true, false, false],
      newFailures: [true, true, true],
    });

    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, SHEET_DEAD_ROW);
  });

  for (const { name, roll } of NON_TERMINAL_ROLLS) {
    it(`${name} roll writes no finality summary row`, async () => {
      await openAndRoll(roll);
      expect(addEntry).not.toHaveBeenCalled();
    });
  }
});
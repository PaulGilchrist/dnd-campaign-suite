// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:40:03
// Regression: bug-two-tab-simultaneous-roll-race-double-adjudicates-one-prompt
// (death-save family leg) — two mounted tabs clicking Roll Death Save ~3 ms
// apart both spent a save for ONE down event: two contradictory death_save
// rows for promptId qaJ-dsp-race (live-witnessed FAILURE Roll 5 vs FAILURE
// Roll 8, and a FAILURE-vs-SUCCESS fork on re-run) with the counter bucket
// taking last-writer-wins. The close is the server's first-write-wins claim:
// the loser's deathSaveResult POST 409s, sendDeathSaveResult resolves FALSE,
// and handleRoll must void LOCALLY before any commit — no 'death-save-result'
// window event (the page-singleton roll-row logger), no setRuntimeBatch
// ladder/HP write, no finality row, no result face, no prompt-key DELETE.
// Queue/null-echo lanes live in DeathSavePromptModal.cross-tab.test.jsx —
// not repeated here. The accepted receipt's full payload/face/server lanes
// are pinned stronger by the main suite (DeathSavePromptModal.test.jsx) and
// the merged-batch wire on the REAL store by .roll-single-write.test.jsx —
// the accepted-path commit assertions live only inside the double-click
// test below, as this file's contrast against the void.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import DeathSavePromptModal from './DeathSavePromptModal.jsx';
import { sendDeathSaveResult, clearDeathSavePrompt } from '../../services/combat/conditions/savePromptService.js';
import * as deathSaveRules from '../../services/combat/conditions/deathSaveRules.js';
import { addEntry } from '../../services/ui/logService.js';
import { getRuntimeValue, setRuntimeBatch } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  // Receipt-returning lane: default true = first write accepted; the
  // CAS-loss rows override with mockResolvedValueOnce(false).
  sendDeathSaveResult: vi.fn().mockResolvedValue(true),
  clearDeathSavePrompt: vi.fn(),
}));

vi.mock('../../services/combat/conditions/deathSaveRules.js', () => ({
  rollDeathSave: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../services/ui/gmHost.js', () => ({ isGmHost: vi.fn(() => false) }));

let emitEvent = null;
vi.mock('./Subscriber.jsx', () => ({
  default: function MockSubscriber({ handleEvent }) {
    emitEvent = handleEvent;
    return null;
  },
}));

const CAMPAIGN = 'test-campaign';
const ROLLER = 'DyingAlly';
const PROMPT_ID = 'race-dsp-1';

function openPrompt() {
  render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
  emitEvent({
    key: `change-${CAMPAIGN}-deathSavePrompt-${ROLLER}`,
    data: { promptId: PROMPT_ID, targetName: ROLLER },
  });
}

let dispatchedDetails;
const collectResult = (e) => dispatchedDetails.push(e.detail);

beforeEach(() => {
  vi.clearAllMocks();
  sendDeathSaveResult.mockResolvedValue(true);
  const MockEventSource = vi.fn();
  MockEventSource.prototype.close = vi.fn();
  Object.defineProperty(globalThis, 'EventSource', { value: MockEventSource, writable: true, configurable: true });
  getRuntimeValue.mockReturnValue(0); // target still at 0 HP: the prompt is live
  deathSaveRules.rollDeathSave.mockReturnValue({
    roll: 8,
    isNat20: false,
    isNat1: false,
    result: 'failure',
    newSaves: [false, false, false],
    newFailures: [true, false, false],
    restoredToHp: null,
  });
  emitEvent = null;
  dispatchedDetails = [];
  window.addEventListener('death-save-result', collectResult);
});

afterEach(() => {
  window.removeEventListener('death-save-result', collectResult);
  delete globalThis.EventSource;
});

describe('DeathSavePromptModal server-CAS loss (simultaneous two-tab roll)', () => {
  it('a refused result POST voids the roll silently: no roll-row event, no ladder write, no result face, no prompt-key DELETE', async () => {
    // The sibling tab's result POST reached the server first — our claim 409s.
    sendDeathSaveResult.mockResolvedValueOnce(false);
    openPrompt();
    await screen.findByText(/must make a/i);

    fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));

    // The entry retires like the stale-echo drop; NO result panel ever paints.
    await waitFor(() => { expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument(); });
    expect(screen.queryByText('DEATH SAVE FAILURE')).not.toBeInTheDocument();
    // Zero local commits: the logger event, the merged counter batch and the
    // prompt DELETE all stay unfired — the winner owns the single adjudication.
    expect(dispatchedDetails).toHaveLength(0);
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(clearDeathSavePrompt).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(sendDeathSaveResult).toHaveBeenCalledTimes(1);
  });

  it('an accepted receipt commits exactly once: a same-tick double click while the receipt is in flight spends one save', async () => {
    // Contrast to the void above: the in-flight lock must let the FIRST click
    // commit the full trio (event, merged batch, prompt clear) and the second
    // click spend nothing. The payload/face/server-lane detail is owned by the
    // main suite; here only the exactly-once commit is pinned.
    let resolveReceipt;
    sendDeathSaveResult.mockImplementationOnce(() => new Promise((res) => { resolveReceipt = res; }));
    openPrompt();
    await screen.findByText(/must make a/i);

    fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
    expect(deathSaveRules.rollDeathSave).toHaveBeenCalledTimes(1);

    resolveReceipt(true);
    await screen.findByText('DEATH SAVE FAILURE');
    expect(sendDeathSaveResult).toHaveBeenCalledTimes(1);
    expect(dispatchedDetails).toHaveLength(1);
    expect(setRuntimeBatch).toHaveBeenCalledWith(ROLLER, {
      deathSaves: [false, false, false],
      deathFailures: [true, false, false],
    }, CAMPAIGN);
    expect(clearDeathSavePrompt).toHaveBeenCalledWith(CAMPAIGN, ROLLER);
  });
});

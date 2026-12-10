// DeathSavePromptModal ladder face (player-experience-polish P3): the banked
// successes/failures render PRE-ROLL in the travel challenge tally's own pip
// language (TallyPips), counted with the same filter(Boolean).length
// computation the adjudication log rows run. The result face keeps its own
// post-roll tally — the pre-roll ladder yields to it (never both).
//
// Mock boundaries mirror DeathSavePromptModal.test.jsx: network send/clear,
// the rules roll, the log lane, the runtime store, and the SSE Subscriber
// (captured to inject events directly). The useRuntimeValue mock here is
// key-aware so the ladder reads real banked tracks.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import DeathSavePromptModal from './DeathSavePromptModal.jsx';
import { sendDeathSaveResult, clearDeathSavePrompt } from '../../services/combat/conditions/savePromptService.js';
import * as deathSaveRules from '../../services/combat/conditions/deathSaveRules.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendDeathSaveResult: vi.fn().mockResolvedValue(true),
  clearDeathSavePrompt: vi.fn(),
}));

vi.mock('../../services/combat/conditions/deathSaveRules.js', () => ({
  rollDeathSave: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Key-aware runtime reads: the ladder's deathSaves/deathFailures tracks come
// from the target bucket; everything else stays null (the stale re-verdict's
// HP read included — no characters roster is passed, so it stays gated off).
const ladderState = { saves: null, failures: null };

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  useRuntimeValue: vi.fn((name, key) => {
    if (key === 'deathSaves') return ladderState.saves;
    if (key === 'deathFailures') return ladderState.failures;
    return null;
  }),
}));

let emitEvent = null;

vi.mock('./Subscriber.jsx', () => ({
  default: function MockSubscriber({ handleEvent }) {
    emitEvent = handleEvent;
    return null;
  },
}));

const CAMPAIGN = 'test-campaign';
const TARGET = 'War_Cleric';

function setupEventSource() {
  const MockEventSource = vi.fn();
  MockEventSource.prototype.close = vi.fn();
  Object.defineProperty(globalThis, 'EventSource', {
    value: MockEventSource,
    writable: true,
    configurable: true,
  });
}

function emitPrompt() {
  act(() => {
    emitEvent({
      key: `change-${CAMPAIGN}-deathSavePrompt-${TARGET}`,
      data: { promptId: `p-${TARGET}` },
    });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setupEventSource();
  emitEvent = null;
  ladderState.saves = null;
  ladderState.failures = null;
  getRuntimeValue.mockReturnValue(null);
  deathSaveRules.rollDeathSave.mockReturnValue({
    roll: 12,
    isNat20: false,
    isNat1: false,
    result: 'failure',
    newSaves: [false, false, false],
    newFailures: [false, true, false],
    restoredToHp: null,
  });
});

describe('DeathSavePromptModal — pre-roll ladder face (P3)', () => {
  it('shows the banked tracks in pips + counts before the roll', async () => {
    ladderState.saves = [true, false, false];
    ladderState.failures = [false, true, false];
    render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
    emitPrompt();
    await screen.findByText(/must make a/i);

    const ladder = screen.getByTestId('deathsave-ladder');
    expect(ladder).toBeInTheDocument();
    expect(ladder).toHaveTextContent('1 / 3');
    expect(ladder).toHaveTextContent('Successes');
    expect(ladder).toHaveTextContent('Failures');
    // pip language: one filled success pip, one filled failure pip
    expect(ladder.querySelectorAll('.tally-pip-success.filled')).toHaveLength(1);
    expect(ladder.querySelectorAll('.tally-pip-fail.filled')).toHaveLength(1);
  });

  it('states the ladder stakes beside it (P1)', async () => {
    render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
    emitPrompt();
    await screen.findByText(/must make a/i);
    expect(screen.getByTestId('prompt-stakes-line')).toHaveTextContent(/three failures and War_Cleric dies/);
  });

  it('reads an empty bank honestly as 0 / 3', async () => {
    render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
    emitPrompt();
    await screen.findByText(/must make a/i);
    const ladder = screen.getByTestId('deathsave-ladder');
    expect(ladder.querySelectorAll('.tally-pip-success.filled')).toHaveLength(0);
    expect(ladder.querySelectorAll('.tally-pip-fail.filled')).toHaveLength(0);
    expect(ladder).toHaveTextContent('0 / 3');
  });

  it('yields to the result tally once rolled (never both faces)', async () => {
    ladderState.saves = [true, false, false];
    render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
    emitPrompt();
    await screen.findByText(/must make a/i);
    fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
    await screen.findByText(/DEATH SAVE FAILURE/i);
    expect(screen.queryByTestId('deathsave-ladder')).not.toBeInTheDocument();
    // the result face carries its own post-roll tally
    expect(screen.getByText(/Failures/)).toBeInTheDocument();
    expect(clearDeathSavePrompt).toHaveBeenCalled();
    expect(sendDeathSaveResult).toHaveBeenCalled();
  });
});
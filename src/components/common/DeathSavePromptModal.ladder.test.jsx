// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// DeathSavePromptModal ladder face (player-experience-polish P3): the banked
// successes/failures render PRE-ROLL in the travel challenge tally's own pip
// language (TallyPips), counted with the same filter(Boolean).length
// computation the adjudication log rows run. The result face keeps its own
// post-roll tally — the pre-roll ladder yields to it (never both).
//
// Unique surface: the pre-roll ladder face (banked + unset), the P1 stakes
// wiring, and the face handoff at roll time. The result-face tally itself,
// the roll's server/clear lanes, and the queue mechanics are owned by the
// siblings (DeathSavePromptModal.test.jsx, .result-tally.test.jsx,
// promptStakes.test.js) — NOT re-asserted here.
//
// Mock boundaries mirror DeathSavePromptModal.test.jsx: network send/clear,
// the rules roll, the log lane, the runtime store, and the SSE Subscriber
// (captured to inject events directly). The useRuntimeValue mock is
// key-aware so the ladder reads real banked tracks.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import DeathSavePromptModal from './DeathSavePromptModal.jsx';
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
// from the target bucket; everything else stays null (the void-guard HP read
// included — Number(null) || 0 keeps the roll path open).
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
  // Banked tracks AND the unset (null) bank — the real first-prompt-of-the-
  // campaign state, where useRuntimeValue has nothing stored yet. The face
  // must read both honestly: counts + filled pips, never a crash or NaN.
  const LADDER_FACES = [
    {
      label: 'banked tracks (2 successes / 1 failure)',
      saves: [true, true, false],
      failures: [false, true, false],
      successText: '2 / 3',
      failureText: '1 / 3',
      filledSuccessPips: 2,
      filledFailPips: 1,
    },
    {
      label: 'unset bank (null tracks)',
      saves: null,
      failures: null,
      successText: '0 / 3',
      failureText: '0 / 3',
      filledSuccessPips: 0,
      filledFailPips: 0,
    },
  ];

  for (const face of LADDER_FACES) {
    it(`reads the ${face.label} honestly as pips + counts before the roll`, async () => {
      ladderState.saves = face.saves;
      ladderState.failures = face.failures;
      render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
      emitPrompt();
      await screen.findByText(/must make a/i);

      const ladder = screen.getByTestId('deathsave-ladder');
      expect(ladder).toHaveTextContent('Successes');
      expect(ladder).toHaveTextContent('Failures');
      // Distinct per-row counts — with 2 vs 1, each string can only be its
      // own row's count.
      expect(ladder).toHaveTextContent(face.successText);
      expect(ladder).toHaveTextContent(face.failureText);
      // Pip language: filled pips track the banked counts (TallyPips).
      expect(ladder.querySelectorAll('.tally-pip-success.filled')).toHaveLength(face.filledSuccessPips);
      expect(ladder.querySelectorAll('.tally-pip-fail.filled')).toHaveLength(face.filledFailPips);
    });
  }

  it('states the death-save stakes with the target\'s name (P1)', async () => {
    render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
    emitPrompt();
    await screen.findByText(/must make a/i);
    expect(screen.getByTestId('prompt-stakes-line')).toHaveTextContent(/three failures and War_Cleric dies/);
  });

  it('the pre-roll ladder yields to the result face once rolled — never both faces', async () => {
    ladderState.saves = [true, false, false];
    render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
    emitPrompt();
    await screen.findByText(/must make a/i);
    // Precondition: the banked ladder is on the face before the roll…
    expect(screen.getByTestId('deathsave-ladder')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
    // …the result face (with its own post-roll tally — owned by
    // .result-tally.test.jsx) takes over, and the ladder is gone.
    await screen.findByText(/DEATH SAVE FAILURE/i);
    expect(screen.queryByTestId('deathsave-ladder')).not.toBeInTheDocument();
  });
});
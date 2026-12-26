// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-01 (run H improvement: result-face ladder tally)
// DeathSavePromptModal — the running `Failures x/3 · Successes y/3` tally on
// the result face (concentration modal's `cnp-result-total` disclosure is the
// in-app precedent). Tallies must derive from the roll result's post-roll
// ladders via the SAME `filter(Boolean).length` computation the adjudication
// log rows run (useLoggedDiceRollEventHandlers' death-save-result listener),
// so the face and the log row can never disagree — and a reload-replayed
// prompt rides the same result object with no extra counter read.
//
// Queue/echo/write lanes are owned by the sibling files in this family —
// see DeathSavePromptModal.test.jsx's header map.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import DeathSavePromptModal from './DeathSavePromptModal.jsx';
import { sendDeathSaveResult } from '../../services/combat/conditions/savePromptService.js';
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

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

// Capture the modal's SSE handler so the prompt arm can be emitted directly.
let emitEvent = null;

vi.mock('./Subscriber.jsx', () => ({
  default: function MockSubscriber({ handleEvent }) {
    emitEvent = handleEvent;
    return null;
  },
}));

const CAMPAIGN = 'test-campaign';

/**
 * Post-roll result shapes exactly as deathSaveRules.rollDeathSave returns
 * them (ladders AFTER this roll: NAT 1 gains two failures, NAT 20 resets
 * both tracks, stable/dead carry the final 3-slot fill).
 */
const SUB_FACES = [
  {
    name: 'plain SUCCESS',
    result: { roll: 14, isNat20: false, isNat1: false, result: 'success', newSaves: [true, false, false], newFailures: [false, false, false], restoredToHp: null },
    face: 'Roll: 14 · Failures 0/3 · Successes 1/3',
  },
  {
    name: 'plain SUCCESS on a 1-success ladder (tally increments)',
    result: { roll: 14, isNat20: false, isNat1: false, result: 'success', newSaves: [true, true, false], newFailures: [false, false, false], restoredToHp: null },
    face: 'Roll: 14 · Failures 0/3 · Successes 2/3',
  },
  {
    name: 'plain FAILURE',
    result: { roll: 5, isNat20: false, isNat1: false, result: 'failure', newSaves: [false, false, false], newFailures: [true, false, false], restoredToHp: null },
    face: 'Roll: 5 · Failures 1/3 · Successes 0/3',
  },
  {
    name: 'NATURAL 1 double failure',
    result: { roll: 1, isNat20: false, isNat1: true, result: 'failure', newSaves: [false, false, false], newFailures: [true, true, false], restoredToHp: null },
    face: 'Roll: 1 · Failures 2/3 · Successes 0/3',
  },
  {
    name: 'NATURAL 20 stabilize (rules reset both tracks)',
    result: { roll: 20, isNat20: true, isNat1: false, result: 'nat20', newSaves: [false, false, false], newFailures: [false, false, false], restoredToHp: 1 },
    face: 'Roll: 20 · Failures 0/3 · Successes 0/3',
  },
  {
    name: 'STABILIZED final tally',
    result: { roll: 12, isNat20: false, isNat1: false, result: 'stable', newSaves: [true, true, true], newFailures: [true, false, false], restoredToHp: null },
    face: 'Roll: 12 · Failures 1/3 · Successes 3/3',
  },
  {
    name: 'DEAD final tally',
    result: { roll: 3, isNat20: false, isNat1: false, result: 'dead', newSaves: [true, false, false], newFailures: [true, true, true], restoredToHp: null },
    face: 'Roll: 3 · Failures 3/3 · Successes 1/3',
  },
];

async function rollToFace(result) {
  deathSaveRules.rollDeathSave.mockReturnValue(result);
  render(<DeathSavePromptModal campaignName={CAMPAIGN} />);
  act(() => {
    emitEvent({
      key: `change-${CAMPAIGN}-deathSavePrompt-DownedAlly`,
      data: { promptId: 'prompt-tally' },
    });
  });
  await screen.findByText(/must make a/i);
  fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
  return screen.findByText(/^Roll:/i);
}

describe('DeathSavePromptModal result-face ladder tally', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const MockEventSource = vi.fn();
    MockEventSource.prototype.close = vi.fn();
    Object.defineProperty(globalThis, 'EventSource', {
      value: MockEventSource,
      writable: true,
      configurable: true,
    });
    // The mock Subscriber installs __dspEmit on mount; reset the HP read to
    // "still at 0" so every roll path proceeds.
    getRuntimeValue.mockImplementation((name, key) =>
      key === 'currentHitPoints' ? 0 : null
    );
  });

  afterEach(() => {
    delete globalThis.EventSource;
    emitEvent = null;
  });

  for (const { name, result, face } of SUB_FACES) {
    it(`${name} face discloses the exact tally line`, async () => {
      const faceEl = await rollToFace(result);
      expect(faceEl.textContent).toBe(face);
    });
  }

  it('face tallies equal the log row\'s filter(Boolean).length of the same result (face and log can never disagree)', async () => {
    const result = SUB_FACES[6].result; // DEAD ladder
    const dispatched = [];
    const collect = (e) => dispatched.push(e.detail);
    window.addEventListener('death-save-result', collect);

    const faceEl = await rollToFace(result);

    // The roll-row logger (useLoggedDiceRollEventHandlers) computes its
    // totals from the dispatched event detail — the same object the face
    // reads. Pin that both derivations agree.
    expect(dispatched).toHaveLength(1);
    const logFailures = dispatched[0].newFailures.filter(Boolean).length;
    const logSuccesses = dispatched[0].newSaves.filter(Boolean).length;
    expect(faceEl.textContent).toBe(
      `Roll: ${result.roll} · Failures ${logFailures}/3 · Successes ${logSuccesses}/3`
    );

    window.removeEventListener('death-save-result', collect);
  });

  it('tally rides the result object sent to the server — no extra counter read feeds the display', async () => {
    const result = SUB_FACES[3].result; // NAT 1 double failure
    await rollToFace(result);
    // sendDeathSaveResult carries the same newSaves/newFailures ladders the
    // face rendered; the only getRuntimeValue reads are the void-guard HP
    // check and the pre-roll counter read — none for the tally itself.
    expect(sendDeathSaveResult).toHaveBeenCalledWith(
      CAMPAIGN,
      'DownedAlly',
      expect.objectContaining({ newSaves: result.newSaves, newFailures: result.newFailures })
    );
    // The only runtime reads on the roll path are the #1400 void-guard HP
    // check and the pre-roll counter read feeding the roll itself — the
    // display adds none (nothing that a reload-replay could go stale on).
    const readKeys = getRuntimeValue.mock.calls.map(([, key]) => key);
    expect(new Set(readKeys)).toEqual(
      new Set(['currentHitPoints', 'deathSaves', 'deathFailures'])
    );
  });
});

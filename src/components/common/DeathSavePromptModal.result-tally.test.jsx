// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:44:57
// DeathSavePromptModal — the running `Failures x/3 · Successes y/3` tally on
// the result face. The counts must derive from THIS roll's post-roll ladders
// (NAT 20 resets both tracks, stable/dead carry the final 3-slot fill), never
// from a runtime counter read a reload-replayed prompt could go stale on.
// The exact-string pins double as a source proof: every runtime read in this
// file's mocks answers null, so a tally reading the store instead of the
// result object could only render 0/3 — every non-zero face here would fail.
//
// Not re-pinned here — owned by siblings:
// - the roll row's filter(Boolean).length derivation from the dispatched
//   event detail: useLoggedDiceRollEventHandlers.test.js (death-save-result)
// - the exact dispatch/POST payload carrying newSaves/newFailures, and the
//   outcome labels + HP-restore line: DeathSavePromptModal.test.jsx
// - stable/dead finality summary rows: .finality-rows sibling
// - pre-roll ladder face + stakes line: .ladder sibling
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
 * them (ladders AFTER this roll: NAT 20 resets both tracks, stable/dead
 * carry the final 3-slot fill). Each expected face is hand-computed as
 * filter(Boolean).length of the ladder it pairs with.
 */
const SUB_FACES = [
  {
    name: 'plain SUCCESS',
    result: { roll: 14, isNat20: false, isNat1: false, result: 'success', newSaves: [true, false, false], newFailures: [false, false, false], restoredToHp: null },
    face: 'Roll: 14 · Failures 0/3 · Successes 1/3',
  },
  {
    name: 'plain FAILURE',
    result: { roll: 5, isNat20: false, isNat1: false, result: 'failure', newSaves: [false, false, false], newFailures: [true, false, false], restoredToHp: null },
    face: 'Roll: 5 · Failures 1/3 · Successes 0/3',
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
    emitEvent = null;
    // Unset HP is the rules-true 0 baseline — the #1400 void guard lets the
    // roll proceed. Every read answering null is what makes the exact-string
    // faces a source proof: only the mocked roll result can supply a
    // non-zero tally.
    getRuntimeValue.mockReturnValue(null);
  });

  for (const { name, result, face } of SUB_FACES) {
    it(`${name} face discloses the exact tally line`, async () => {
      const faceEl = await rollToFace(result);
      expect(faceEl.textContent).toBe(face);
    });
  }
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:37:59
// Regression: bug-two-tab-simultaneous-roll-race-double-adjudicates-one-prompt —
// two mounted tabs clicking Roll Con Save ~3 ms apart both passed the PAGE-LOCAL
// resolvedPromptIdsRef/rollingPromptIdsRef guards (the SSE echo lands ~50–200 ms
// later), each committed its own face and each LOGGED its own
// concentration-save row for one promptId (live-witnessed: Total 16 vs Total 8
// for qaJ-race1). The close is the server's first-write-wins claim: the loser's
// result POST 409s, sendConcentrationResult resolves FALSE, and handleRoll must
// then void the roll silently — no 'concentration-result' window event (that is
// the logger + break-side-effects lane), no result face, no prompt-key DELETE
// (the winner's clear retires the prompt everywhere via its null echo).
// Seam/census notes: the queue/multi-hit/null-echo lanes live in
// ConcentrationPromptModal.multi-hit.test.jsx and .cross-tab.test.jsx; the
// accepted-receipt control (full payload, promptId-scoped clear,
// concentration-result dispatch) is pinned stronger in
// ConcentrationPromptModal.test.jsx — none of these repeated here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { sendConcentrationResult, clearConcentrationPrompt } from '../../services/combat/conditions/savePromptService.js';
import ConcentrationPromptModal from './ConcentrationPromptModal.jsx';

vi.mock('../../services/dice/diceRoller.js', () => ({ rollD20: vi.fn() }));

// Receipt-returning service lane: default true = first write accepted;
// the CAS-loss rows override with mockResolvedValueOnce(false).
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendConcentrationResult: vi.fn().mockResolvedValue(true),
  clearConcentrationPrompt: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

let emitEvent = null;
vi.mock('./Subscriber.jsx', () => ({
  default: function MockSubscriber({ handleEvent }) {
    emitEvent = handleEvent;
    return null;
  },
}));

const CAMPAIGN = 'test-campaign';
const ROLLER = 'testTarget';
const PROMPT_ID = 'race-prompt-1';

function openPrompt() {
  render(
    <ConcentrationPromptModal
      campaignName={CAMPAIGN}
      characters={[{ name: ROLLER, computedStats: { abilities: [{ name: 'Constitution', bonus: 3 }] } }]}
      activeMapName={null}
    />
  );
  emitEvent({
    key: `change-${CAMPAIGN}-concentrationPrompt-${ROLLER}-${PROMPT_ID}`,
    data: { promptId: PROMPT_ID, targetName: ROLLER, spellName: 'Bless', dc: 12 },
  });
}

let loggedDetails;
const collectResult = (e) => loggedDetails.push(e.detail);

beforeEach(() => {
  vi.clearAllMocks();
  sendConcentrationResult.mockResolvedValue(true);
  const MockEventSource = vi.fn();
  MockEventSource.prototype.close = vi.fn();
  Object.defineProperty(globalThis, 'EventSource', { value: MockEventSource, writable: true, configurable: true });
  vi.mocked(rollD20).mockReturnValue(10);
  emitEvent = null;
  loggedDetails = [];
  window.addEventListener('concentration-result', collectResult);
});

afterEach(() => {
  window.removeEventListener('concentration-result', collectResult);
  delete globalThis.EventSource;
});

describe('ConcentrationPromptModal server-CAS loss (simultaneous two-tab roll)', () => {
  it('a refused result POST voids the roll silently: no log/dispatch event, no result face, no prompt-key DELETE', async () => {
    // The sibling tab's result POST reached the server first — our claim 409s.
    sendConcentrationResult.mockResolvedValueOnce(false);
    openPrompt();
    await screen.findByText(/must make a/i);

    fireEvent.click(screen.getByRole('button', { name: /roll con save/i }));

    // The entry retires like the stale-echo drop; NO result panel ever paints.
    await waitFor(() => { expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument(); });
    expect(screen.queryByText(/CONCENTRATION (MAINTAINED|BROKEN)/i)).not.toBeInTheDocument();
    // The logger/break lane never fires — one save row lands, on the winner.
    expect(loggedDetails).toHaveLength(0);
    // And the loser never sweeps: no prompt-key DELETE, no re-POST.
    expect(clearConcentrationPrompt).not.toHaveBeenCalled();
    expect(sendConcentrationResult).toHaveBeenCalledTimes(1);
  });

  it('a refused roll stamps the page-local resolved set — a resurrected prompt entry is refused without a second POST', async () => {
    sendConcentrationResult.mockResolvedValueOnce(false);
    openPrompt();
    await screen.findByText(/must make a/i);

    fireEvent.click(screen.getByRole('button', { name: /roll con save/i }));
    await waitFor(() => { expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument(); });
    expect(sendConcentrationResult).toHaveBeenCalledTimes(1);

    // The winner's null-echo DELETE can interleave before the loser's local
    // queue drop, re-arming the SAME promptId in this tab's queue; the CAS
    // loser's resolved-set stamp (not the queue being merely empty) must
    // refuse the re-click — dropping the entry, never re-POSTing, never
    // painting a result face.
    emitEvent({
      key: `change-${CAMPAIGN}-concentrationPrompt-${ROLLER}-${PROMPT_ID}`,
      data: { promptId: PROMPT_ID, targetName: ROLLER, spellName: 'Bless', dc: 12 },
    });
    await screen.findByText(/must make a/i);
    fireEvent.click(screen.getByRole('button', { name: /roll con save/i }));

    await waitFor(() => { expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument(); });
    expect(sendConcentrationResult).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/CONCENTRATION (MAINTAINED|BROKEN)/i)).not.toBeInTheDocument();
    expect(loggedDetails).toHaveLength(0);
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// ConcentrationPromptModal — reload-replay adopt lane behind the run-N clear
// fence. The enter-seam snapshot itself stays mocked (this pins the ADOPT
// seam, not the single-flight lane) but `filterLiveAdoptedPrompts` runs REAL
// against a stubbed scoped `GET /api/campaigns/:c/:key`:
//  • ghost fenced: a stale snapshot replayed across an Admin clear carries an
//    armed concentrationPrompt-* key the store no longer has (the wildcard
//    answers `{ value: null }`) ⇒ NO `.cnp-overlay` ever mounts, exactly one
//    scoped existence GET, and ZERO writes — the previously-benign Done-
//    DELETE 404 can never happen because the ghost never mounts;
//  • legitimate replay UNTOUCHED: the key still exists server-side ⇒ the
//    overlay mounts through the same lane (the 56d2db595/37c12b1e4 face).
// Dedupe/queue/dismiss lanes stay owned by
// ConcentrationPromptModal.reload-replay.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ConcentrationPromptModal from './ConcentrationPromptModal.jsx';
import { readCampaignChangeData } from '../../services/campaign/changeDataSnapshot.js';

vi.mock('../../services/campaign/changeDataSnapshot.js', async (importOriginal) => ({
  ...(await importOriginal()),
  readCampaignChangeData: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendConcentrationResult: vi.fn().mockResolvedValue(true),
  clearConcentrationPrompt: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('./Subscriber.jsx', () => ({
  default: () => null,
}));

const CAMPAIGN = 'test-campaign';
const CHANGE_KEY = 'concentrationPrompt-QAProbe-qa-c-1';
const ARMED = { promptId: 'qa-c-1', targetName: 'QAProbe', spellName: 'QA Probe Concentration', dc: 12 };

function setupEventSource() {
  const MockEventSource = vi.fn();
  MockEventSource.prototype.close = vi.fn();
  Object.defineProperty(globalThis, 'EventSource', {
    value: MockEventSource,
    writable: true,
    configurable: true,
  });
}

async function drain() {
  await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 0));
}

beforeEach(() => {
  readCampaignChangeData.mockReset();
  readCampaignChangeData.mockResolvedValue({
    combatSummary: { round: 1, creatures: [] },
    [CHANGE_KEY]: ARMED,
  });
  setupEventSource();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete globalThis.EventSource;
});

describe('ConcentrationPromptModal adopt lane behind the clear fence', () => {
  it('stale snapshot whose armed key was wiped server-side adopts NOTHING — no overlay, one GET, zero writes', async () => {
    // Admin-clear window face: the wildcard scoped GET answers `{ value: null }`.
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ value: null }) }));
    vi.stubGlobal('fetch', fetchMock);

    render(<ConcentrationPromptModal campaignName={CAMPAIGN} characters={[]} activeMapName={null} />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await drain();

    // The ghost never mounts ⇒ no Done, no DELETE, no 404 — the ONLY request
    // ever made was the fence's one scoped existence GET.
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`/api/campaigns/${CAMPAIGN}/${CHANGE_KEY}`]);
    expect(document.querySelector('.cnp-overlay')).toBeNull();
    expect(screen.queryByText(/CONSTITUTION/i)).not.toBeInTheDocument();
  });

  it('armed key that still exists server-side still replays through the same adopt lane', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ [CHANGE_KEY]: ARMED }) }));
    vi.stubGlobal('fetch', fetchMock);

    render(<ConcentrationPromptModal campaignName={CAMPAIGN} characters={[]} activeMapName={null} />);

    await screen.findByText(/CONSTITUTION/i);
    expect(document.querySelector('.cnp-overlay')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Roll Con Save' })).toBeInTheDocument();
    // One scoped existence GET confirmed the live key — no repeat, no writes.
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`/api/campaigns/${CAMPAIGN}/${CHANGE_KEY}`]);
  });
});

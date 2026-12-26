// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-01
// DeathSavePromptModal — reload-replay adopt lane behind the run-N clear
// fence. Mirrors ConcentrationPromptModal.adopt-fence.test.jsx: the enter-seam
// snapshot stays mocked (this pins the ADOPT seam) but
// `filterLiveAdoptedPrompts` runs REAL against a stubbed scoped
// `GET /api/campaigns/:c/:key`:
//  • ghost fenced: a stale snapshot replayed across an Admin clear carries a
//    deathSavePrompt-* key the store no longer has (`{ value: null }`) ⇒ NO
//    `.dsp-overlay`, one scoped GET, zero writes;
//  • SAME-KEY RE-ARM (bug-adopt-fence-key-existence-admits-stale-replaced-
//    prompt): the target-wide deathSavePrompt-<Target> key is REPLACE-shaped —
//    the stale snapshot claims a d1 payload while the store holds a d2 arm
//    under the SAME key. Existence alone must not mount the dead payload: the
//    overlay mounts with the LIVE d2 value and a Roll adjudicates d2 — a POST
//    naming d1 is impossible from this tab;
//  • legitimate replay (stored value === snapshot value) mounts byte-
//    identically through the same lane (the 56d2db595 face).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DeathSavePromptModal from './DeathSavePromptModal.jsx';
import { readCampaignChangeData } from '../../services/campaign/changeDataSnapshot.js';
import { sendDeathSaveResult } from '../../services/combat/conditions/savePromptService.js';
import * as deathSaveRules from '../../services/combat/conditions/deathSaveRules.js';

vi.mock('../../services/campaign/changeDataSnapshot.js', async (importOriginal) => ({
  ...(await importOriginal()),
  readCampaignChangeData: vi.fn(),
}));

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

vi.mock('../../services/ui/gmHost.js', () => ({ isGmHost: vi.fn(() => true) }));

// No HP key answers: the mount-side re-verdict stays conservative-keep so the
// adopted prompt's normal Roll face is what the overlay census reads.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeBatch: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('./Subscriber.jsx', () => ({
  default: () => null,
}));

const CAMPAIGN = 'test-campaign';
const CHANGE_KEY = 'deathSavePrompt-QAProbe';
const STALE = { promptId: 'qa-fence-d1', targetName: 'QAProbe' };
const LIVE = { promptId: 'qa-fence-d2', targetName: 'QAProbe' };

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
    [CHANGE_KEY]: STALE,
  });
  sendDeathSaveResult.mockClear();
  deathSaveRules.rollDeathSave.mockReturnValue({
    roll: 12, isNat20: false, isNat1: false, result: 'success',
    newSaves: [true, false, false], newFailures: [false, false, false],
    restoredToHp: null,
  });
  setupEventSource();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete globalThis.EventSource;
});

describe('DeathSavePromptModal adopt lane behind the clear fence', () => {
  it('stale snapshot whose armed key was wiped server-side adopts NOTHING — no overlay, one GET, zero writes', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ value: null }) }));
    vi.stubGlobal('fetch', fetchMock);

    render(<DeathSavePromptModal campaignName={CAMPAIGN} characters={[]} />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await drain();

    expect(fetchMock.mock.calls[0][0]).toBe(`/api/campaigns/${CAMPAIGN}/${CHANGE_KEY}`);
    expect(document.querySelector('.dsp-overlay')).toBeNull();
    expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('same-key re-ARM across the stall mounts the LIVE prompt: the Roll adjudicates d2, a d1 POST is impossible', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The fence's scoped GET answers with the d2 arm under the SAME key the
    // stale snapshot claims with d1.
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ [CHANGE_KEY]: LIVE }) }));
    vi.stubGlobal('fetch', fetchMock);

    render(<DeathSavePromptModal campaignName={CAMPAIGN} characters={[]} />);
    await screen.findByText(/must make a/i);
    expect(document.querySelector('.dsp-overlay')).not.toBeNull();
    // The swap is disclosed once, naming the live pid.
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('qa-fence-d2');

    fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
    await vi.waitFor(() => expect(sendDeathSaveResult).toHaveBeenCalledTimes(1));
    const [campaign, target, payload] = sendDeathSaveResult.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);
    expect(target).toBe('QAProbe');
    expect(payload.promptId).toBe('qa-fence-d2');
    // The dead promptId can never appear on the wire from this tab.
    expect(JSON.stringify(payload)).not.toContain('qa-fence-d1');
  });

  it('a legit replay whose stored value equals the snapshot mounts byte-identically with no warning', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ [CHANGE_KEY]: STALE }) }));
    vi.stubGlobal('fetch', fetchMock);

    render(<DeathSavePromptModal campaignName={CAMPAIGN} characters={[]} />);
    await screen.findByText(/must make a/i);
    expect(document.querySelector('.dsp-overlay')).not.toBeNull();
    expect(screen.getByText('QAProbe')).toBeInTheDocument();
    expect(warnSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Roll Death Save' }));
    await vi.waitFor(() => expect(sendDeathSaveResult).toHaveBeenCalledTimes(1));
    expect(sendDeathSaveResult.mock.calls[0][2].promptId).toBe('qa-fence-d1');
  });
});

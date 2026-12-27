// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:33:56
// DeathSavePromptModal — reload-replay snapshot hydration
// (bug-deathsave-concentration-prompts-never-remount-after-reload).
//
// The server dispatches the change-data connect snapshot the MOMENT the
// shared EventSource opens (server/routes/sse.js) — while the enter gate
// still parks the tab — and sseClient keeps no late-subscriber buffer, so a
// deathSavePrompt-* armed BEFORE a reload never reached handleEvent: the key
// stayed armed server-side with no UI anywhere to answer it. The fix mirrors
// SavePromptModal's owner-ruled adopt lane (56d2db595): on mount, adopt the
// enter-seam snapshot (readCampaignChangeData, the single-GET adopt lane) and
// seed the queue through the SAME appendDeathSavePrompt dedupe gate the SSE
// echo uses. This file pins the modal seam:
//  • an armed snapshot key mounts the .dsp-overlay with NO SSE event at all,
//    and is answerable (GM Cancel → clearDeathSavePrompt, zero roll/writes);
//  • non-prompt keys and null (cleared) snapshot entries seed nothing;
//  • a prompt that already mounted live is NOT doubled by the later adopt
//    (promptId identity gate — no queue twin);
//  • a rejected snapshot read stays silent (the live SSE lane remains).
//
// The HP>0 stale re-verdict lane is owned by
// DeathSavePromptModal.stale-mount-recheck.test.jsx (which mocks this adopt
// to an empty snapshot); here the runtime mock answers NO HP key — the
// conservative keep — so adopted prompts face the normal Roll lane.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import DeathSavePromptModal from './DeathSavePromptModal.jsx';
import { readCampaignChangeData } from '../../services/campaign/changeDataSnapshot.js';
import { clearDeathSavePrompt, sendDeathSaveResult } from '../../services/combat/conditions/savePromptService.js';

// ── Mocks ──

// The ONE lane under test: mount-time adoption of the enter-seam snapshot.
vi.mock('../../services/campaign/changeDataSnapshot.js', () => ({
  readCampaignChangeData: vi.fn(),
  // Adopt-lane clear fence (run N): pass-through — every snapshot key here is
  // a genuinely-armed replay key; the fence's gone-key physics are pinned in
  // changeDataSnapshot.adopt-fence.test.js / ConcentrationPromptModal.adopt-fence.test.jsx.
  filterLiveAdoptedPrompts: vi.fn(async (_campaign, events) => events),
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
// adopted prompt's normal face is what the overlay census reads.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeBatch: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

// Capture the modal's SSE handler so the no-double-mount lane arms a prompt
// exactly as the real Subscriber delivers it; snapshot-only lanes never
// touch it (the overlay must mount with zero SSE events).
let emitEvent = null;
vi.mock('./Subscriber.jsx', () => ({
  default: function MockSubscriber({ handleEvent }) {
    emitEvent = handleEvent;
    return null;
  },
}));

// ── Helpers ──

const CAMPAIGN = 'test-campaign';

// Replay-shaped armed row: the deathSavePrompt-<Target> change-data value
// exactly as GET /change-data stores it.
const ARMED = { promptId: 'qa-d-1', targetName: 'QAProbe' };

function renderModal() {
  return render(<DeathSavePromptModal campaignName={CAMPAIGN} characters={[]} />);
}

function emitLivePrompt() {
  act(() => {
    emitEvent({
      key: `change-${CAMPAIGN}-deathSavePrompt-QAProbe`,
      data: ARMED,
    });
  });
}

// Drains the adopt lane's promise chain (snapshot read → fence → setPrompts):
// two macrotask ticks, the same shape as the adopt-fence suite's drain().
async function drainAdoptLane() {
  await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 0));
}

// ── Suite ──

describe('DeathSavePromptModal — reload-replay snapshot hydration', () => {
  beforeEach(() => {
    readCampaignChangeData.mockReset();
  });

  it('mounts a prompt armed before the reload from the adopted snapshot, with no SSE event', async () => {
    readCampaignChangeData.mockResolvedValue({
      combatSummary: { round: 1, creatures: [] },
      'deathSavePrompt-QAProbe': ARMED,
    });
    renderModal();

    await screen.findByText(/must make a/i);
    expect(readCampaignChangeData).toHaveBeenCalledWith(CAMPAIGN);
    expect(document.querySelector('.dsp-overlay')).not.toBeNull();
    expect(screen.getByText('QAProbe')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Roll Death Save' })).toBeInTheDocument();

    // The seeded row is answerable through the normal GM Cancel lane: the
    // mirror-gated clear on the prompt's target, no roll, no result POST.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(clearDeathSavePrompt).toHaveBeenCalledWith(CAMPAIGN, 'QAProbe');
    expect(sendDeathSaveResult).not.toHaveBeenCalled();
    // The advance is synchronous inside fireEvent's act — the overlay is gone.
    expect(document.querySelector('.dsp-overlay')).toBeNull();
  });

  it('seeds nothing from non-prompt keys or cleared (null) prompt entries', async () => {
    readCampaignChangeData.mockResolvedValue({
      combatSummary: { round: 2, creatures: [] },
      'deathSaveResult-QAProbe': { promptId: 'qa-d-gone', result: 'success' },
      'deathSavePrompt-QAProbe': null,
    });
    renderModal();

    await drainAdoptLane();
    expect(document.querySelector('.dsp-overlay')).toBeNull();
    expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument();
  });

  it('a prompt already mounted live via the SSE echo is NOT doubled by the later adopt', async () => {
    let resolveSnapshot;
    readCampaignChangeData.mockReturnValue(new Promise(res => { resolveSnapshot = res; }));
    renderModal();

    // Live chain wins the race: overlay mounts via the Subscriber echo.
    emitLivePrompt();
    await screen.findByText('QAProbe');

    // THEN the snapshot bytes land carrying the SAME prompt — the
    // appendDeathSavePrompt identity gate must drop it (no queue twin).
    await act(async () => {
      resolveSnapshot({ 'deathSavePrompt-QAProbe': ARMED });
    });

    // The live prompt is still the head; a queue twin would render the
    // " (1 remaining)" counter (promptQueueCounterText) — the modal renders
    // exactly ONE overlay for the head regardless, so the counter is the
    // only observable twin signal here.
    expect(screen.getByText('QAProbe')).toBeInTheDocument();
    expect(screen.queryByText(/\(\d+ remaining\)/)).not.toBeInTheDocument();
  });

  it('a rejected snapshot read stays silent (live SSE lane remains)', async () => {
    readCampaignChangeData.mockRejectedValue(new Error('change-data fetch failed (500)'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderModal();

    await drainAdoptLane();
    expect(document.querySelector('.dsp-overlay')).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();

    // The live echo lane still mounts future arms.
    emitLivePrompt();
    await screen.findByText('QAProbe');
  });
});

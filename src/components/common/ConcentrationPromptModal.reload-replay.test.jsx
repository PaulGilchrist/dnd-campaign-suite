// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:35:01
// ConcentrationPromptModal — reload-replay snapshot hydration
// (bug-deathsave-concentration-prompts-never-remount-after-reload).
//
// The server dispatches the change-data connect snapshot the MOMENT the
// shared EventSource opens (server/routes/sse.js) — while the enter gate
// still parks the tab — and sseClient keeps no late-subscriber buffer, so a
// concentrationPrompt-* armed BEFORE a reload never reached handleEvent: the
// key stayed armed server-side with no UI anywhere to answer it. The fix
// mirrors SavePromptModal's owner-ruled adopt lane (56d2db595): on mount,
// adopt the enter-seam snapshot (readCampaignChangeData, the single-GET
// adopt lane) and seed the queue through the SAME appendConcentrationPrompt
// dedupe gate the SSE echo uses. This file pins the modal seam:
//  • an armed snapshot key mounts the .cnp-overlay with NO SSE event at all,
//    and is answerable (Dismiss → promptId-scoped clearConcentrationPrompt);
//  • the target derives from the payload OR the key suffix minus the trailing
//    promptId (per-prompt key lane);
//  • non-prompt keys and null (cleared) snapshot entries seed nothing;
//  • a prompt that already mounted live is NOT doubled by the later adopt
//    (promptId identity gate — no queue twin);
//  • a rejected snapshot read stays silent (the live SSE lane remains).
//
// Queue/roll math lives in ConcentrationPromptModal.test.jsx; cross-tab
// null-echo retirement in ConcentrationPromptModal.cross-tab.test.jsx.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ConcentrationPromptModal from './ConcentrationPromptModal.jsx';
import { readCampaignChangeData } from '../../services/campaign/changeDataSnapshot.js';
import { clearConcentrationPrompt } from '../../services/combat/conditions/savePromptService.js';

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
  sendConcentrationResult: vi.fn().mockResolvedValue(true),
  clearConcentrationPrompt: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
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

// Replay-shaped armed row: the per-promptId
// concentrationPrompt-<Target>-<promptId> change-data value exactly as
// GET /change-data stores it.
const ARMED = {
  promptId: 'qa-c-1',
  targetName: 'QAProbe',
  spellName: 'QA Probe Concentration',
  dc: 12,
};

function renderModal() {
  return render(
    <ConcentrationPromptModal campaignName={CAMPAIGN} characters={[]} activeMapName={null} />
  );
}

function emitLivePrompt(data = ARMED) {
  act(() => {
    emitEvent({
      key: `change-${CAMPAIGN}-concentrationPrompt-${data.targetName}-${data.promptId}`,
      data,
    });
  });
}

async function drainMicrotasks() {
  await new Promise(resolve => setTimeout(resolve, 0));
}

// ── Suite ──

describe('ConcentrationPromptModal — reload-replay snapshot hydration', () => {
  beforeEach(() => {
    readCampaignChangeData.mockReset();
  });

  it('mounts a prompt armed before the reload from the adopted snapshot, with no SSE event', async () => {
    readCampaignChangeData.mockResolvedValue({
      combatSummary: { round: 1, creatures: [] },
      'concentrationPrompt-QAProbe-qa-c-1': ARMED,
    });
    renderModal();

    await screen.findByText(/CONSTITUTION/i);
    expect(readCampaignChangeData).toHaveBeenCalledWith(CAMPAIGN);
    expect(document.querySelector('.cnp-overlay')).not.toBeNull();
    expect(screen.getByText('QA Probe Concentration')).toBeInTheDocument();
    expect(screen.getByText('DC 12')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Roll Con Save' })).toBeInTheDocument();

    // The seeded row is answerable through the normal Dismiss lane: the
    // promptId-scoped clear of the arrival key's target/prompt.
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(clearConcentrationPrompt).toHaveBeenCalledWith(CAMPAIGN, 'QAProbe', 'qa-c-1');
    await vi.waitFor(() => expect(document.querySelector('.cnp-overlay')).toBeNull());
  });

  it('derives the target from the key suffix when the payload omits targetName', async () => {
    readCampaignChangeData.mockResolvedValue({
      'concentrationPrompt-VeraCaster-qa-c-2': {
        promptId: 'qa-c-2',
        spellName: 'Web',
        dc: 13,
      },
    });
    renderModal();

    await screen.findByText(/CONSTITUTION/i);
    expect(screen.getByText('VeraCaster')).toBeInTheDocument();
    expect(document.querySelector('.cnp-overlay')).not.toBeNull();
  });

  it('seeds nothing from non-prompt keys or cleared (null) prompt entries', async () => {
    readCampaignChangeData.mockResolvedValue({
      combatSummary: { round: 2, creatures: [] },
      'concentrationResult-QAProbe-qa-c-gone': { promptId: 'qa-c-gone', success: true },
      'concentrationPrompt-QAProbe-qa-c-gone': null,
    });
    renderModal();

    await drainMicrotasks();
    await drainMicrotasks();
    expect(document.querySelector('.cnp-overlay')).toBeNull();
    expect(screen.queryByText(/CONSTITUTION/i)).not.toBeInTheDocument();
  });

  it('a prompt already mounted live via the SSE echo is NOT doubled by the later adopt', async () => {
    let resolveSnapshot;
    readCampaignChangeData.mockReturnValue(new Promise(res => { resolveSnapshot = res; }));
    renderModal();

    // Live chain wins the race: overlay mounts via the Subscriber echo.
    emitLivePrompt();
    await screen.findByText('QAProbe');

    // THEN the snapshot bytes land carrying the SAME prompt — the
    // appendConcentrationPrompt identity gate must drop it (no queue twin).
    resolveSnapshot({ 'concentrationPrompt-QAProbe-qa-c-1': ARMED });
    await drainMicrotasks();
    await drainMicrotasks();

    // A queue twin's ONLY observable is the counter — the modal renders just
    // the head — and the family face is "(N remaining)" (the old "N of M" face
    // never renders). Assert its absence with the queue suite's regex so a
    // broken identity gate fails here instead of hiding behind a stale face.
    expect(document.querySelectorAll('.cnp-overlay')).toHaveLength(1);
    expect(screen.queryByText(/\d+ (of \d+|remaining)/)).not.toBeInTheDocument();
  });

  it('a rejected snapshot read stays silent (live SSE lane remains)', async () => {
    readCampaignChangeData.mockRejectedValue(new Error('change-data fetch failed (500)'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderModal();

    await drainMicrotasks();
    await drainMicrotasks();
    expect(document.querySelector('.cnp-overlay')).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();

    // The live echo lane still mounts future arms.
    emitLivePrompt();
    await screen.findByText('QAProbe');
  });
});

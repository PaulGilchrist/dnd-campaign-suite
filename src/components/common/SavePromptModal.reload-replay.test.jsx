// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:38:10
// SavePromptModal — reload-replay snapshot hydration
// (bug-armed-save-prompt-never-remounts-after-reload).
//
// The server writes the change-data connect snapshot the MOMENT the shared
// EventSource opens (server/routes/sse.js) — while the enter gate still parks
// the tab on "Loading campaign…". sseClient keeps no late-subscriber buffer,
// so the modal's <Subscriber> (registered only after the gate opens) never
// sees the bytes: a savePrompt-* armed BEFORE a reload stayed unanswerable
// forever. The fix adopts the enter-seam snapshot (readCampaignChangeData,
// the single-GET adopt lane) on mount and seeds the queue through the SAME
// appendSavePrompt dedupe gate the SSE echo uses. This file pins the modal
// seam:
//  • an armed snapshot key mounts the overlay with NO SSE event at all, and
//    is answerable (Dismiss → consumerless rescue + arrival-key clear);
//  • non-prompt keys and null (cleared) snapshot entries seed nothing;
//  • a prompt that already mounted live is NOT doubled by the later adopt
//    (appendSavePrompt identity gate — no queue twin);
//  • a rejected snapshot read stays silent AND the live SSE lane still works.
// The negative legs first prove the adopt lane RAN (readCampaignChangeData
// called) so they cannot pass vacuously if the effect never fires.
// Owned elsewhere, not re-pinned here: the fence's gone-key physics
// (changeDataSnapshot.adopt-fence.test.js), Dismiss/Done payload + arrival-key
// hygiene on SSE-armed prompts (.consumerless-rescue / .dismiss-hygiene),
// SSE-vs-SSE identity dedupe (.duplicate-mount), adopt-mount header hydration
// (.replay-header-hydration).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import SavePromptModal from './SavePromptModal.jsx';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { setupDefaults, cleanupDefaults } from './SavePromptModal.test-utils.jsx';
import { readCampaignChangeData } from '../../services/campaign/changeDataSnapshot.js';
import { resolveConsumerlessSavePrompt, dropPendingSavePrompt } from '../../services/automation/common/savePrompt.js';
import { clearSavePrompt } from '../../services/combat/conditions/savePromptService.js';

// ── Mocks ──

vi.mock('../../services/ui/utils.js', () => ({
  default: {
    getName: (name) => name || 'Unknown',
  },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
  clearSavePrompt: vi.fn(),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
  dropPendingSavePrompt: vi.fn(),
  resolveConsumerlessSavePrompt: vi.fn(),
}));

// The ONE lane under test: mount-time adoption of the enter-seam snapshot.
vi.mock('../../services/campaign/changeDataSnapshot.js', () => ({
  readCampaignChangeData: vi.fn(),
  // Adopt-lane clear fence (run N): pass-through — every snapshot key here is
  // a genuinely-armed replay key; the fence's gone-key physics are pinned in
  // changeDataSnapshot.adopt-fence.test.js / ConcentrationPromptModal.adopt-fence.test.jsx.
  filterLiveAdoptedPrompts: vi.fn(async (_campaign, events) => events),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilitySaveBonus: vi.fn(() => -1),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => null),
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    set: vi.fn(() => Promise.resolve()),
    get: vi.fn(() => Promise.resolve(null)),
  },
}));

// Replay-shaped armed row: the per-promptId savePrompt-<Target>-<promptId>
// change-data value exactly as GET /change-data stores it.
const ARMED = {
  promptId: 'qa-reload-1',
  targetName: 'Goblin',
  attackerName: 'EvasiveFighter',
  saveType: 'STR',
  saveDc: 17,
  dcSuccess: false,
  sourceName: 'Shield Bash',
};

// Live-echo feeder for the no-double-mount and post-rejection legs;
// snapshot-only lanes never click it (the overlay must mount with zero SSE
// events).
vi.mock('./Subscriber.jsx', () => {
  function MockSubscriber({ handleEvent, campaignName }) {
    return React.createElement('div', { 'data-testid': 'subscriber' },
      React.createElement('button', {
        'data-testid': 'subscriber-trigger',
        onClick: () => handleEvent({
          key: `change-${campaignName}-savePrompt-Goblin-qa-reload-1`,
          data: ARMED,
        }),
      }),
    );
  }
  return { default: MockSubscriber };
});

// ── Helpers ──

function renderModal() {
  return render(
    <SavePromptModal campaignName="test-campaign" characters={[]} activeMapName={null} />
  );
}

// Drains the adopt lane's promise chain (snapshot read → fence → setPrompts):
// two macrotask ticks, the same shape as the sibling reload-replay suites'
// drain. Only used AFTER the lane is proven to have run (waitFor on
// readCampaignChangeData) — never as the sole synchronizer of a negative.
async function drainAdoptLane() {
  await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 0));
}

// Proof the adopt lane fired for this campaign — the anti-vacuity anchor for
// the negative legs (a broken/never-running effect must FAIL, not pass).
async function expectAdoptLaneRan() {
  await waitFor(() => {
    expect(readCampaignChangeData).toHaveBeenCalledWith('test-campaign');
  });
}

// ── Suite ──

describe('SavePromptModal — reload-replay snapshot hydration', () => {
  beforeEach(() => {
    setupDefaults(rollD20, computeAuraBonus, getRuntimeValue);
    readCampaignChangeData.mockReset();
  });

  afterEach(cleanupDefaults);

  it('mounts a prompt armed before the reload from the adopted snapshot, with no SSE event', async () => {
    readCampaignChangeData.mockResolvedValue({
      combatSummary: { round: 1, creatures: [] },
      'savePrompt-Goblin-qa-reload-1': ARMED,
    });
    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/must make a/i)).toBeInTheDocument();
    });
    expect(readCampaignChangeData).toHaveBeenCalledWith('test-campaign');
    // The seeded row is answerable through the normal chain: Dismiss routes
    // the consumerless rescue and clears EXACTLY the arrival key the snapshot
    // key encoded (appendSavePrompt derived promptKeySuffix from it).
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(resolveConsumerlessSavePrompt).toHaveBeenCalledTimes(1);
    expect(resolveConsumerlessSavePrompt.mock.calls[0][1]).toMatchObject({
      promptId: 'qa-reload-1',
      targetName: 'Goblin',
      promptKeySuffix: 'Goblin-qa-reload-1',
    });
    expect(dropPendingSavePrompt).toHaveBeenCalledWith('test-campaign', 'qa-reload-1');
    expect(clearSavePrompt).toHaveBeenCalledWith('test-campaign', 'Goblin-qa-reload-1');
    await waitFor(() => {
      expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument();
    });
  });

  it('seeds nothing from non-prompt keys or cleared (null) prompt entries', async () => {
    readCampaignChangeData.mockResolvedValue({
      combatSummary: { round: 2, creatures: [] },
      pendingSavePrompts: { 'other-prompt': { promptId: 'other-prompt' } },
      'savePrompt-Goblin-drained-1': null,
    });
    renderModal();

    await expectAdoptLaneRan();
    await drainAdoptLane();
    expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument();
    expect(document.querySelector('.sp-overlay')).toBeNull();
  });

  it('a prompt already mounted live via the SSE echo is NOT doubled by the later adopt', async () => {
    let resolveSnapshot;
    readCampaignChangeData.mockReturnValue(new Promise(res => { resolveSnapshot = res; }));
    renderModal();

    // Live chain wins the race: overlay mounts via the Subscriber echo.
    fireEvent.click(screen.getByTestId('subscriber-trigger'));
    await waitFor(() => {
      expect(screen.getByText(/must make a/i)).toBeInTheDocument();
    });

    // THEN the snapshot bytes land carrying the SAME prompt — the
    // appendSavePrompt identity gate must drop it (no queue twin). The async
    // act flushes the whole adopt chain (read → fence → setPrompts) before
    // the assertions, so "one overlay" cannot pass on an unprocessed chain.
    await act(async () => {
      resolveSnapshot({ 'savePrompt-Goblin-qa-reload-1': ARMED });
    });

    expect(document.querySelectorAll('.sp-overlay')).toHaveLength(1);
    // A queue twin is observable ONLY through the counter: promptQueueCounterText
    // renders " (N remaining)" for prompts behind the head — the retired
    // "(x of N)" face never renders, so assert the live copy.
    expect(screen.queryByText(/\(\d+ remaining\)/)).not.toBeInTheDocument();
  });

  it('a rejected snapshot read stays silent and the live SSE lane still mounts future arms', async () => {
    readCampaignChangeData.mockRejectedValue(new Error('change-data fetch failed (500)'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderModal();

    await expectAdoptLaneRan();
    await drainAdoptLane();
    expect(screen.queryByText(/must make a/i)).not.toBeInTheDocument();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();

    // The live echo lane still mounts future arms after the failed adopt.
    fireEvent.click(screen.getByTestId('subscriber-trigger'));
    await waitFor(() => {
      expect(screen.getByText(/must make a/i)).toBeInTheDocument();
    });
  });
});

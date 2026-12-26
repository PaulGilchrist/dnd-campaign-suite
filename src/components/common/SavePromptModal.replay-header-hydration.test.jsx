// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-01
// SavePromptModal — replayed-prompt header re-derives on roster hydration
// (bug-replayed-save-prompt-header-shows-zero-modifier).
//
// A reload-replayed prompt is adopted at the enter seam BEFORE App's
// computedCharacters hydrate. The pre-roll breakdown read used to fire exactly
// once per promptId, so the armed header stayed pinned at `CHA +0 = +0` while
// the Roll seam adjudicated at the true bonus (+4 with the aura) — the modal
// displayed a materially different probability than it resolved. The fix adds
// roster-hydration freshness keys (charactersCount + resolved target bonus) to
// usePreRollSaveBreakdown's effect. This file pins the face:
//  • replay-adopt with an EMPTY roster renders the zero-default breakdown;
//  • once the target's stats hydrate the header RE-DERIVES to the base + aura
//    sum, byte-identical to the same prompt armed LIVE against a mounted
//    roster.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SavePromptModal from './SavePromptModal.jsx';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { setupDefaults, cleanupDefaults, createCharacter } from './SavePromptModal.test-utils.jsx';
import { readCampaignChangeData } from '../../services/campaign/changeDataSnapshot.js';

// ── Mocks (reload-replay family conventions) ──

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

vi.mock('../../services/campaign/changeDataSnapshot.js', () => ({
  readCampaignChangeData: vi.fn(),
  // Adopt-lane clear fence (run N): pass-through — the replay keys here are
  // genuinely armed; gone-key physics pinned in the adopt-fence suites.
  filterLiveAdoptedPrompts: vi.fn(async (_campaign, events) => events),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilitySaveBonus: vi.fn(),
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
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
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

// Live-echo feeder for the control leg only; the replay leg mounts with zero
// SSE events (enter-seam snapshot adoption).
vi.mock('./Subscriber.jsx', () => {
  function MockSubscriber({ handleEvent, campaignName }) {
    return React.createElement('div', { 'data-testid': 'subscriber' },
      React.createElement('button', {
        'data-testid': 'subscriber-trigger',
        onClick: () => handleEvent({
          key: `change-${campaignName}-savePrompt-FeyRanger-qa-hydrate-1`,
          data: ARMED,
        }),
      }),
    );
  }
  return { default: MockSubscriber };
});

// ── Fixtures ──

// Armed row shaped exactly as GET /change-data stores savePrompt-<Target>-<id>.
const ARMED = {
  promptId: 'qa-hydrate-1',
  targetName: 'FeyRanger',
  attackerName: 'ElderPaladin',
  saveType: 'CHA',
  saveDc: 19,
  sourceName: 'QA Forcecage gate',
};

const FEY_RANGER = createCharacter('FeyRanger');

function breakdownText() {
  const node = document.querySelector('[data-testid="sp-preroll-bonus"]');
  return node ? node.textContent : null;
}

// ── Suite ──

describe('SavePromptModal — replayed header re-derives on roster hydration', () => {
  beforeEach(() => {
    setupDefaults(rollD20, computeAuraBonus, getRuntimeValue);
    readCampaignChangeData.mockReset().mockResolvedValue({});
    getCombatSummary.mockReset().mockReturnValue({ creatures: [] });
    getAbilitySaveBonus.mockReset().mockReturnValue(-1);
    // Roster-aware aura read: empty roster (enter seam) finds no bearer,
    // hydrated roster pays the ElderPaladin +5 pad — mirrors the real
    // computeAuraBonus over the real characters list.
    computeAuraBonus.mockReset().mockImplementation(async ({ characters }) =>
      (characters || []).length > 0
        ? { bonus: 5, sourceName: 'ElderPaladin' }
        : { bonus: 0, sourceName: null });
  });

  afterEach(cleanupDefaults);

  it('arms live with a mounted roster: header reads CHA -1 +5 (Aura of Protection) = +4', async () => {
    const { container } = render(
      <SavePromptModal campaignName="test-campaign" characters={[FEY_RANGER]} activeMapName={null} />
    );
    fireEvent.click(screen.getByTestId('subscriber-trigger'));
    await waitFor(() => {
      expect(breakdownText()).toBe('CHA -1 +5 (Aura of Protection)= +4');
    });
    expect(container.querySelector('.sp-overlay')).toBeInTheDocument();
  });

  it('replay-adopts before hydration, then re-derives to the live-arm header once stats mount', async () => {
    readCampaignChangeData.mockResolvedValue({
      combatSummary: { round: 1, creatures: [] },
      'savePrompt-FeyRanger-qa-hydrate-1': ARMED,
    });
    const { rerender } = render(
      <SavePromptModal campaignName="test-campaign" characters={[]} activeMapName={null} />
    );

    // Enter-seam adopt: the overlay mounts with the roster still un-hydrated.
    await waitFor(() => {
      expect(screen.getByText(/must make a/i)).toBeInTheDocument();
    });
    // Pre-fix the header stayed pinned on this zero-default face forever.
    await waitFor(() => {
      expect(breakdownText()).toBe('CHA +0= +0');
    });

    // Roster hydrates (App's computedCharacters lands) — the header must
    // re-derive to EXACTLY the live-arm text pinned by the control test.
    rerender(
      <SavePromptModal campaignName="test-campaign" characters={[FEY_RANGER]} activeMapName={null} />
    );
    await waitFor(() => {
      expect(breakdownText()).toBe('CHA -1 +5 (Aura of Protection)= +4');
    });
  });
});

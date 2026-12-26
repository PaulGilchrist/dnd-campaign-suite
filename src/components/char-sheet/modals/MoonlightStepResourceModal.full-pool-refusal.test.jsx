// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Regression pin (bug-moonlightstep-restore-at-full-pool-wastes-slot-fakes-
// regain-row): the 97ba96385 Wild Resurgence vacancy law ported to this
// sibling. A regain-direction conversion that would regain NOTHING (uses pool
// at max) previously spent a level 2+ spell slot into the Math.min clamp —
// zero gain, plus a false "restored 1 use (N/N)" ability_use row. Now the
// full-pool face replaces the ladder + CTA with honest .resource-pool-blocked
// copy, the commit-time re-read refuses a mid-dwell pool fill zero-write/
// zero-log, and the honest regain path (vacancy) stays byte-unchanged
// (mirrors ResourcePoolModal.full-slot-refusal.test.jsx).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import * as useRuntimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import MoonlightStepResourceModal from './MoonlightStepResourceModal.jsx';

// ── Mocked modules ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeBatch: vi.fn(),
  addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Fixtures & helpers (mirror MoonlightStepResourceModal.test.jsx conventions) ──

// Druid template: 4/3/3/1/1 slots at levels 1-5, none higher; 2 max
// Moonlight Step uses. Default selection is level 2 (conversionRate
// 'level_2_plus' per disk).
function makePlayerStats(overrides = {}) {
  return {
    name: 'Druid1',
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spell_slots_level_3: 3,
      spell_slots_level_4: 1,
      spell_slots_level_5: 1,
      spell_slots_level_6: 0,
      spell_slots_level_7: 0,
      spell_slots_level_8: 0,
      spell_slots_level_9: 0,
    },
    _trackedResources: {
      moonlightStepUses: { max: 2 },
    },
    ...overrides,
  };
}

// Mutable client mirror (stale-dwell test idiom).
let runtime;

function renderModal(playerStats) {
  const handleClose = vi.fn();
  render(
    <MoonlightStepResourceModal
      playerStats={playerStats ?? makePlayerStats()}
      campaignName="test-campaign"
      onClose={handleClose}
    />
  );
  return { handleClose };
}

function mutateRuntime(patch) {
  Object.assign(runtime, patch);
}

function getStoredListener() {
  const call = useRuntimeState.addStorageChangeListener.mock.calls.at(-1);
  expect(call?.[0]).toBe('Druid1');
  return call[1];
}

function getConvertButton() {
  return screen.getByRole('button', { name: /Expend Level 2 Slot/i });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Pin deterministic defaults (clearAllMocks alone would leak per-test impls).
  runtime = {};
  useRuntimeState.getRuntimeValue.mockImplementation((name, key) => runtime[key] ?? null);
  useRuntimeState.addStorageChangeListener.mockImplementation(() => () => {});
  logService.addEntry.mockImplementation(() => Promise.resolve());
});

// ── Full-pool refusal: render-time gate ──

describe('MoonlightStepResourceModal restore at a full uses pool', () => {
  it('refuses the click face: explicit full-pool values show blocked copy, no ladder, no CTA, zero writes', () => {
    // Vacant slots, FULL uses pool — the exact repro state (a spent level-2
    // slot lures the press; nothing may be spent).
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 2 });
    const { handleClose } = renderModal();

    expect(screen.getByText('Current uses: 2/2')).toBeInTheDocument();
    expect(screen.getByText('Your Moonlight Step uses are already full.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expend Level \d+ Slot/i })).not.toBeInTheDocument();
    expect(document.querySelector('.resource-pool-table')).toBeNull();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('refuses the live repro face: fresh bucket (runtime null) defaults uses to max, so the CTA never renders', () => {
    // Live repro 2026-12-03: pool 3/3 = absent bucket defaulting to max.
    // Pre-fix the CTA was ENABLED on the full pool; the press spent the slot
    // (spell_slots_level_2 -> 2), the clamp ate the regain, and the row lied
    // "(3/3)". Nothing may be written or logged here.
    mutateRuntime({ spell_slots_level_2: 2 });
    const { handleClose } = renderModal();

    expect(screen.getByText('Your Moonlight Step uses are already full.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expend Level \d+ Slot/i })).not.toBeInTheDocument();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('echo filling the pool mid-dwell re-anchors the ENABLED face to the blocked copy, zero writes', () => {
    // Live adoption: vacancy render (uses 1/2, ENABLED), then another tab's
    // long rest restores the pool to max before any press.
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 1 });
    const { handleClose } = renderModal();
    expect(getConvertButton()).toBeEnabled();

    const listener = getStoredListener();
    act(() => {
      mutateRuntime({ moonlightStepUses: 2 });
      listener();
    });

    expect(screen.getByText('Your Moonlight Step uses are already full.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expend Level \d+ Slot/i })).not.toBeInTheDocument();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('commit-time re-read refuses a stale-dwell press whose pool filled before the click: zero writes, zero log, modal re-anchors blocked', () => {
    // Stale-render lane: the mirror bytes flipped (the commit-time re-read
    // sees them) before the face re-rendered — the press the fix must refuse
    // even though the button is still render-ENABLED.
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 1 });
    const { handleClose } = renderModal();
    mutateRuntime({ moonlightStepUses: 2 });

    fireEvent.click(getConvertButton());

    // Pre-fix this spent the slot and logged a false "(2/2)" restore row.
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    // The refusal re-renders to the honest blocked face.
    expect(screen.getByText('Your Moonlight Step uses are already full.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expend Level \d+ Slot/i })).not.toBeInTheDocument();
  });

  it('restores honestly when a vacancy exists (adjacent behavior intact)', () => {
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 1 });
    const { handleClose } = renderModal();

    fireEvent.click(getConvertButton());

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      {
        spell_slots_level_2: 1, // live 2 - 1
        moonlightStepUses: 2,   // live 1 + 1
      },
      'test-campaign'
    );
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'Druid1',
      abilityName: 'Moonlight Step',
      description: 'Druid1 expended a level 2 spell slot to restore 1 use of Moonlight Step (2/2).',
      timestamp: expect.any(Number),
    });
    expect(handleClose).toHaveBeenCalled();
  });
});

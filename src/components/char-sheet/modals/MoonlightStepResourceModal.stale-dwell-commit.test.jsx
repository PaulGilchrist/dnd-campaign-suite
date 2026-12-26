// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Regression pin (bug-resourcepool-siblings-stale-dwell-commit-revives-spend-
// hazards): the sibling port of the 12decd2f8 ResourcePoolModal stale-dwell
// fix. All Moonlight Step pool/slot reads were render-closure getRuntimeValue
// calls, so a mid-dwell external write (rest seam, another tab) let the next
// press commit stale arithmetic: a level 2 slot already spent to 0 was
// resurrected to stale N-1 while the conversion still claimed the spend and
// restored a use. Two lanes pinned (mirror
// ResourcePoolModal.stale-dwell-commit.test.jsx): (1) live adoption — a
// bucket echo re-anchors the face without any click; (2) the commit-time
// re-read — a press whose live predicate has lapsed refuses with zero writes /
// zero log rows (gateMonkHealCommit refuse-before-spend), and a press that
// still passes commits from the LIVE values (stomp guard on both the slot and
// the uses count).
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

// Mutable client mirror: mid-dwell external writes flip these bytes exactly
// like the change-<campaign>-<char> echo lane after a rest seam.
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

// Table lists only levels 2-9, so row index 0 is level 2.
function slotRow(level) {
  return document.querySelectorAll('.resource-pool-table tbody tr')[level - 2];
}

beforeEach(() => {
  vi.clearAllMocks();
  // Pin deterministic defaults (clearAllMocks alone would leak per-test impls).
  runtime = {};
  useRuntimeState.getRuntimeValue.mockImplementation((name, key) => runtime[key] ?? null);
  useRuntimeState.addStorageChangeListener.mockImplementation(() => () => {});
  logService.addEntry.mockImplementation(() => Promise.resolve());
});

// ── Live adoption: the dwelling face re-anchors on the bucket echo ──

describe('MoonlightStepResourceModal stale-dwell live adoption', () => {
  it('echo draining the selected slot dims the row, disables radio and button, zero writes', () => {
    // Vacancy render (repro step): level 2 shows the stored 2 / 3, ENABLED.
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 0 });
    const { handleClose } = renderModal();
    expect(getConvertButton()).toBeEnabled();

    // Mid-dwell: another tab spends the last level-2 slot and the echo
    // notify lands.
    const listener = getStoredListener();
    act(() => {
      mutateRuntime({ spell_slots_level_2: 0 });
      listener();
    });

    // The face re-anchors WITHOUT any click; nothing was ever spent.
    expect(slotRow(2).textContent).toContain('0 / 3');
    expect(slotRow(2).querySelector('input[type="radio"]').disabled).toBe(true);
    expect(getConvertButton()).toBeDisabled();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('echo restoring uses re-anchors the Current uses hint', () => {
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 0 });
    renderModal();
    expect(screen.getByText('Current uses: 0/2')).toBeInTheDocument();

    const listener = getStoredListener();
    act(() => {
      mutateRuntime({ moonlightStepUses: 2 }); // rest seam restored the pool
      listener();
    });

    expect(screen.getByText('Current uses: 2/2')).toBeInTheDocument();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });
});

// ── Commit-time re-read: refuse-before-spend + live-value commits ──

describe('MoonlightStepResourceModal stale-dwell commit', () => {
  it('refuses the press on an externally drained slot: zero writes, zero log rows, modal stays open disabled', () => {
    // Stale-render lane: the mirror bytes flipped (the commit-time re-read
    // sees them) before the face re-rendered — the exact press the bug lived.
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 0 });
    const { handleClose } = renderModal();
    mutateRuntime({ spell_slots_level_2: 0 });

    fireEvent.click(getConvertButton());

    // Pre-fix this wrote stale 2 - 1 = 1 over the live 0 (resurrecting the
    // spent slot) and restored a use with a false "expended" row.
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    // The refusal re-renders to the honest disabled face.
    expect(getConvertButton()).toBeDisabled();
  });

  it('commits from the LIVE slot value when it moved down mid-dwell', () => {
    // Live 1 (down from the stale render's 2): spends 1 -> 0, not 2 -> 1.
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 0 });
    const { handleClose } = renderModal();
    mutateRuntime({ spell_slots_level_2: 1 });

    fireEvent.click(getConvertButton());

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      {
        spell_slots_level_2: 0,
        moonlightStepUses: 1,
      },
      'test-campaign'
    );
    expect(handleClose).toHaveBeenCalled();
  });

  it('restores uses from the LIVE count so a fresher restored pool is never stomped down', () => {
    // Rest seam restored moonlightStepUses 0 -> 1 mid-dwell: the regain arm
    // must be live 1 + 1 = 2, not stale 0 + 1 = 1.
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 0 });
    const { handleClose } = renderModal();
    mutateRuntime({ moonlightStepUses: 1 });

    fireEvent.click(getConvertButton());

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      {
        spell_slots_level_2: 1, // live 2 - 1
        moonlightStepUses: 2,   // live 1 + 1, not the stale 0 + 1 = 1
      },
      'test-campaign'
    );
    expect(handleClose).toHaveBeenCalled();
  });
});

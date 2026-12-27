// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:07:01
// Regression pin (bug-resourcepool-siblings-stale-dwell-commit-revives-spend-
// hazards): the sibling port of the 12decd2f8 ResourcePoolModal stale-dwell
// fix. All Wild Companion reads were render-closure getRuntimeValue calls, so
// a mid-dwell external write (rest seam, another tab) let the next press
// commit stale arithmetic: a level-1 slot already spent to 0 was resurrected
// to stale N-1, a drained Wild Shape pool was resurrected to 1, and both
// stamped the _Wild_Companion_freeCast grant with a false "expended" log row.
// Two lanes pinned (mirror ResourcePoolModal.stale-dwell-commit.test.jsx):
// (1) live adoption — a bucket echo re-anchors the face without any click;
// (2) the commit-time re-read — a press whose live predicate has lapsed
// refuses with zero writes / zero log rows (gateMonkHealCommit refuse-before-
// spend), and a press that still passes commits from the LIVE values (stomp
// guard).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import * as useRuntimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import WildCompanionModal from './WildCompanionModal.jsx';

// ── Mocked modules ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeBatch: vi.fn(),
  addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Fixtures & helpers (mirror WildCompanionModal.test.jsx conventions) ──

// Druid template: 4/3/2/1/1 slots at levels 1-5, none higher; 2 max Wild
// Shape uses. Free-cast grant key matches consumeWildCompanionGrant.
function makePlayerStats(overrides = {}) {
  return {
    name: 'Druid1',
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spell_slots_level_3: 2,
      spell_slots_level_4: 1,
      spell_slots_level_5: 1,
      spell_slots_level_6: 0,
      spell_slots_level_7: 0,
      spell_slots_level_8: 0,
      spell_slots_level_9: 0,
    },
    _trackedResources: {
      wildShapeUses: { max: 2 },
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
    <WildCompanionModal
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

function getSlotButton() {
  return screen.getByRole('button', { name: /Expend Level 1 Slot/i });
}

function getWildShapeButton() {
  return screen.getByRole('button', { name: /Expend 1 Wild Shape/i });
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

describe('WildCompanionModal stale-dwell live adoption', () => {
  it('echo draining the level-1 slot re-anchors the table face without any click or write', () => {
    // Vacancy render (repro step): level 1 shows the stored 2 / 4, ENABLED.
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();
    expect(getSlotButton()).toBeEnabled();

    // Mid-dwell: another tab spends the last level-1 slot and the echo notify
    // lands.
    const listener = getStoredListener();
    act(() => {
      mutateRuntime({ spell_slots_level_1: 0 });
      listener();
    });

    // The face re-anchors WITHOUT any click — each assertion below flips from
    // its pre-echo state, so a face that never re-anchored fails all of them.
    expect(screen.getByText('0 / 4')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')[0]).toBeDisabled();
    expect(getSlotButton()).toBeDisabled();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('echo draining the uses shows the honest blocked copy and unmounts the affordance', () => {
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();
    expect(getWildShapeButton()).toBeInTheDocument();

    const listener = getStoredListener();
    act(() => {
      mutateRuntime({ wildShapeUses: 0 });
      listener();
    });

    expect(screen.getByText('You have no Wild Shape uses remaining.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expend 1 Wild Shape/i })).not.toBeInTheDocument();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });
});

// ── Commit-time re-read: refuse-before-spend + live-value commits ──

describe('WildCompanionModal stale-dwell slot commit', () => {
  it('refuses the press on an externally drained slot: zero writes, zero log rows, modal stays open disabled', () => {
    // Stale-render lane: the mirror bytes flipped (the commit-time re-read
    // sees them) before the face re-rendered — the exact press the bug lived.
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();
    mutateRuntime({ spell_slots_level_1: 0 });

    fireEvent.click(getSlotButton());

    // Pre-fix this wrote stale 2 - 1 = 1 over the live 0 (resurrecting the
    // spent slot), stamped the free-cast grant, and logged a false "expended"
    // row.
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    // The refusal re-renders to the honest disabled face.
    expect(getSlotButton()).toBeDisabled();
  });

  it('commits from the LIVE slot value, never the stale render closure', () => {
    // Mirror moves 2 -> 1 mid-dwell (a sibling lane spent one); a passing
    // press spends 1 -> 0, not stale 2 - 1 = 1.
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();
    mutateRuntime({ spell_slots_level_1: 1 });

    fireEvent.click(getSlotButton());

    // Pre-fix this wrote stale 2 - 1 = 1 over the live 0 (resurrecting the
    // spent slot), stamped the free-cast grant, and logged a false "expended"
    // row. ONE write from the LIVE value — a stale+live double-write (the
    // CLA-388 two-POST race) fails the times(1) pin.
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      {
        spell_slots_level_1: 0,
        _Wild_Companion_freeCast: ['Find Familiar'],
      },
      'test-campaign'
    );
    expect(handleClose).toHaveBeenCalled();
  });
});

describe('WildCompanionModal stale-dwell wild-shape commit', () => {
  it('refuses the press on an externally drained use count: zero writes, honest re-anchored copy', () => {
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();
    mutateRuntime({ wildShapeUses: 0 });

    fireEvent.click(getWildShapeButton());

    // Pre-fix this resurrected the drained pool to stale 2 - 1 = 1.
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    expect(screen.getByText('You have no Wild Shape uses remaining.')).toBeInTheDocument();
  });

  it('commits the LIVE use count minus one when it moved down mid-dwell', () => {
    // Live 1 (down from the stale render's 2): spends 1 -> 0, not 2 -> 1.
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();
    mutateRuntime({ wildShapeUses: 1 });

    fireEvent.click(getWildShapeButton());

    // ONE write from the LIVE use count (1 - 1 = 0), never the stale
    // render closure's 2 - 1 = 1; times(1) also stands down a stale+live
    // double-write.
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      {
        wildShapeUses: 0,
        _Wild_Companion_freeCast: ['Find Familiar'],
      },
      'test-campaign'
    );
    expect(handleClose).toHaveBeenCalled();
  });
});

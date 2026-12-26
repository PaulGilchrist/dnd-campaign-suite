// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Regression pin (bug-resourcepoolmodal-stale-dwell-commit-revives-full-slot-burn):
// the 97ba96385 vacancy gate policed only the render that produced the button.
// An external writer (rest seam, other tab) that refills the slot while the
// modal dwells must NOT let a press burn a Wild Shape use + the once-per-Long-
// Rest latch for a zero-gain slot or log a false "regain" row. Two lanes pinned:
// (1) live adoption — a bucket echo re-anchors the face without any click;
// (2) the commit-time re-read — a press whose live predicate has lapsed refuses
// with zero writes / zero log rows (gateMonkHealCommit refuse-before-spend),
// and a press that still passes commits from the LIVE values (stomp guard).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import * as useRuntimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import ResourcePoolModal from './ResourcePoolModal.jsx';

// ── Mocked modules ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeBatch: vi.fn(),
  addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Fixtures & helpers (mirror ResourcePoolModal.test.jsx conventions) ──

// Druid template: 4/3/2 slots at levels 1-3, none higher; 2 max Wild Shape uses.
function makePlayerStats(overrides = {}) {
  return {
    name: 'Druid1',
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spell_slots_level_3: 2,
      spell_slots_level_4: 0,
      spell_slots_level_5: 0,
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

const FWD = { conversion: 'spell_slot_to_wild_shape' };
const REV = { reverseConversion: 'wild_shape_to_spell_slot' };
const ARCH = { conversion: 'wild_shape_to_spell_slot', conversionRate: '2_levels_per_use' };

// Mutable client mirror: mid-dwell external writes flip these bytes exactly
// like the change-<campaign>-<char> echo lane after a rest seam.
let runtime;

function renderModal(automation, playerStats) {
  const handleClose = vi.fn();
  render(
    <ResourcePoolModal
      playerStats={playerStats ?? makePlayerStats()}
      campaignName="test-campaign"
      automation={automation ?? {}}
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
  return screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 1 Slot/i });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Pin deterministic defaults (clearAllMocks alone would leak per-test impls).
  runtime = {};
  useRuntimeState.getRuntimeValue.mockImplementation((name, key) => runtime[key] ?? null);
  useRuntimeState.addStorageChangeListener.mockImplementation(() => () => {});
  combatData.getCurrentCombatRound.mockReturnValue(1);
  logService.addEntry.mockImplementation(() => Promise.resolve());
});

// ── Reverse conversion: mid-dwell slot refill ──

describe('ResourcePoolModal stale-dwell reverse commit', () => {
  it('live-adopts the echo: an open vacancy-ENABLED modal re-anchors to the blocked copy with zero writes', () => {
    // Vacancy render (run-AC step 3 face): the button starts ENABLED.
    mutateRuntime({ wildShapeUses: 2, spell_slots_level_1: 3 });
    const { handleClose } = renderModal(REV);
    expect(getConvertButton()).toBeInTheDocument();

    // Mid-dwell rest seam refills level 1 to max and the echo notify lands.
    const listener = getStoredListener();
    act(() => {
      mutateRuntime({ spell_slots_level_1: 4 });
      listener();
    });

    // The face re-anchors WITHOUT any click; nothing was ever spent.
    expect(screen.getByText('Your level 1 spell slots are already full.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Convert .*Slot/i })).not.toBeInTheDocument();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('commit re-read refuses the press on a refilled slot: zero writes, zero log rows, modal stays open on the honest copy', () => {
    // Stale-render lane: the mirror bytes flipped (the commit-time re-read
    // sees them) before the face re-rendered — the exact press the bug lived.
    mutateRuntime({ wildShapeUses: 2, spell_slots_level_1: 3 });
    const { handleClose } = renderModal(REV);
    mutateRuntime({ spell_slots_level_1: 4 });

    fireEvent.click(getConvertButton());

    // Pre-fix this burned uses 2->1 + the once-per-Long-Rest latch, kept the
    // slot clamped at 4, and logged a false "regain" row.
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    // The refusal flips the section to the honest blocked copy.
    expect(screen.getByText('Your level 1 spell slots are already full.')).toBeInTheDocument();
  });

  it('commit re-read refuses when the latch was externally armed mid-dwell', () => {
    mutateRuntime({ wildShapeUses: 2, spell_slots_level_1: 3 });
    const { handleClose } = renderModal(REV);
    mutateRuntime({ wildResurgenceReversedThisRest: true });

    fireEvent.click(getConvertButton());

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    expect(screen.getByText('Already used this conversion this Long Rest.')).toBeInTheDocument();
  });

  it('commit re-read refuses when the uses were externally drained mid-dwell', () => {
    mutateRuntime({ wildShapeUses: 2, spell_slots_level_1: 3 });
    const { handleClose } = renderModal(REV);
    mutateRuntime({ wildShapeUses: 0 });

    fireEvent.click(getConvertButton());

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    expect(screen.getByText('You have no Wild Shape uses remaining.')).toBeInTheDocument();
  });

  it('commits from the LIVE bucket values, never the stale render closure', () => {
    // Mirror moves 3->2 slots and 2->1 uses mid-dwell (a sibling lane spent
    // them); a passing press must write from the fresh bytes so a fresher
    // bucket is never stomped back up by stale arithmetic.
    mutateRuntime({ wildShapeUses: 2, spell_slots_level_1: 3 });
    const { handleClose } = renderModal(REV);
    mutateRuntime({ wildShapeUses: 1, spell_slots_level_1: 2 });

    fireEvent.click(getConvertButton());

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      expect.objectContaining({
        wildShapeUses: 0, // live 1 - 1, not the stale 2 - 1 = 1
        spell_slots_level_1: 3, // live 2 + 1, not the stale 3 + 1 = 4
        wildResurgenceReversedThisRest: true,
      }),
      'test-campaign'
    );
    expect(handleClose).toHaveBeenCalled();
  });
});

// ── Forward conversion: stale-uses / stale-slot / stale-round refusals ──

describe('ResourcePoolModal stale-dwell forward commit', () => {
  it('refuses when a long rest refilled the uses mid-dwell: zero writes, honest re-anchored copy', () => {
    mutateRuntime({ wildShapeUses: 0, spell_slots_level_1: 2 });
    const { handleClose } = renderModal(FWD);
    mutateRuntime({ wildShapeUses: 2 }); // rest seam restored the pool

    fireEvent.click(screen.getByRole('button', { name: /Expend Level 1 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    expect(screen.getByText(/You have 2 Wild Shape uses remaining\. Use must be 0 to convert/i)).toBeInTheDocument();
  });

  it('refuses when a stale click would stomp a freshly gained use count upward past the gate', () => {
    // Stale forward press with live uses 0 but the selected slot drained to 0
    // by a cast in another tab — the expend must refuse, not go negative.
    mutateRuntime({ wildShapeUses: 0, spell_slots_level_1: 2 });
    const { handleClose } = renderModal(FWD);
    mutateRuntime({ spell_slots_level_1: 0 });

    fireEvent.click(screen.getByRole('button', { name: /Expend Level 1 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('refuses when another tab stamped the once-per-round key on the live round mid-dwell', () => {
    combatData.getCurrentCombatRound.mockReturnValue(2);
    mutateRuntime({ wildShapeUses: 0, spell_slots_level_1: 2 });
    const { handleClose } = renderModal(FWD);
    mutateRuntime({ wildResurgenceFwdUsedRound: 2 });

    fireEvent.click(screen.getByRole('button', { name: /Expend Level 1 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    expect(screen.getByText(/Already used this conversion this round/i)).toBeInTheDocument();
  });

  it('commits from the LIVE slot value when it moved down mid-dwell', () => {
    // Live 1 (down from the stale render's 2): spends 1 -> 0, not 2 -> 1.
    mutateRuntime({ wildShapeUses: 0, spell_slots_level_1: 2 });
    const { handleClose } = renderModal(FWD);
    mutateRuntime({ spell_slots_level_1: 1 });

    fireEvent.click(screen.getByRole('button', { name: /Expend Level 1 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      expect.objectContaining({
        spell_slots_level_1: 0,
        wildShapeUses: 1,
        wildResurgenceFwdUsedRound: 1,
      }),
      'test-campaign'
    );
    expect(handleClose).toHaveBeenCalled();
  });
});

// ── Archdruid Nature Magician: stale vacancy / stale uses refusals ──

describe('ResourcePoolModal stale-dwell archdruid commit', () => {
  it('refuses when the target level was externally refilled mid-dwell: zero writes', () => {
    mutateRuntime({ wildShapeUses: 2, spell_slots_level_2: 1 });
    const { handleClose } = renderModal(ARCH);
    mutateRuntime({ spell_slots_level_2: 3 }); // level 2 (max 3) now full

    fireEvent.click(screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 2 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
    // The re-render dims the now-full row and disables the button.
    const radio = document.querySelectorAll('.resource-pool-table tbody tr')[0].querySelector('input[type="radio"]');
    expect(radio.disabled).toBe(true);
  });

  it('refuses when the uses were externally drained below the selected count mid-dwell', () => {
    mutateRuntime({ wildShapeUses: 2, spell_slots_level_2: 1 });
    const { handleClose } = renderModal(ARCH);
    // The default selection is 1 use; a sibling lane drains the pool to 0
    // mid-dwell — the press must refuse, never write wildShapeUses: -1.
    mutateRuntime({ wildShapeUses: 0 });

    fireEvent.click(screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 2 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });
});

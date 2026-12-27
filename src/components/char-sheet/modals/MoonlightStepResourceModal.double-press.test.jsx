// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:49:12
// Regression pin (fixpass#548, CONSUMPTION-CORRUPTION pair, fourth-key class —
// MEMBER 1): MoonlightStepResourceModal handleConvert's unguarded SYNC
// setRuntimeBatch commit. A same-tick double-press re-entered against the
// stale render closure: the second press's live re-read still passed whenever
// the window held (≥2 slots at the selected level, ≥2 pool room) and
// DOUBLE-CONSUMED the spell slot while DOUBLE-RESTORING a Moonlight Step use
// (slots 2→0 + uses 0→2 from a single intended conversion). The dispatchedRef
// latch (ArcaneWardRestoreModal #528 B4 idiom, HELD verdict — nothing in the
// sync commit path can reject) is the only guard in that window: both clicks
// dispatch BEFORE React re-renders, so the render-time gates and the disabled
// face cannot stand the second press down. Harness mirrors production's
// synchronous mirror: setRuntimeBatch writes the bucket in-tick
// (useRuntimeState.js:545-552), so the mutant (guard removed) genuinely
// re-commits — times(2) + the double-spend payload. Raw-dispatchEvent
// double-press shape (#546 proven discipline).
// NAME-CONFUSION GUARD: this pins the STANDALONE modal's handleConvert — NOT
// the InlineChoiceModals moonlightStepFallback inline button (#546 member 2,
// its own file-local WeakSet lane guard, different component).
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

// ── Fixtures & helpers (mirror the stale-dwell-commit sibling conventions) ──

// Druid template: 4/3/3/1/1 slots at levels 1-5, none higher; 2 max
// Moonlight Step uses. Default selection is level 2 (conversionRate
// 'level_2_plus' per disk).
function makePlayerStats() {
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
  };
}

// Mutable client mirror. setRuntimeBatch mirror-writes in-tick exactly like
// production (useRuntimeState.js:545-552) — the #546 double-press harness:
// the second press's commit-time re-read sees the first press's writes, so
// only the latch can stand it down (mutant-discriminating).
let runtime;

function renderModal() {
  const handleClose = vi.fn();
  const utils = render(
    <MoonlightStepResourceModal
      playerStats={makePlayerStats()}
      campaignName="test-campaign"
      onClose={handleClose}
    />
  );
  return { handleClose, unmount: utils.unmount };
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
  useRuntimeState.setRuntimeBatch.mockImplementation((name, updates) => {
    Object.assign(runtime, updates);
  });
  useRuntimeState.addStorageChangeListener.mockImplementation(() => () => {});
  logService.addEntry.mockImplementation(() => Promise.resolve());
});

describe('MoonlightStepResourceModal same-tick double-press', () => {
  it('commits ONE conversion — the second press stands down on the latch', () => {
    // The corruption window: 2 slots at level 2 (the second press's re-read
    // still sees 1 > 0) and pool room for 2 restores (0 → 1 → 2).
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 0 });
    const { handleClose } = renderModal();
    const button = getConvertButton();

    act(() => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE conversion: slot 2→1 (not 2→0), uses 0→1 (not 0→2), one log row,
    // one close. Pre-latch (mutant) the second press re-committed over the
    // stale closure: times(2) + the DOUBLE-SPEND payload.
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      {
        spell_slots_level_2: 1,
        moonlightStepUses: 1,
      },
      'test-campaign'
    );
    expect(runtime.spell_slots_level_2).toBe(1);
    expect(runtime.moonlightStepUses).toBe(1);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('a refused press does not consume the latch — the re-armed press converts', () => {
    // Stale-dwell refusal first: the mirror drains mid-dwell and the press
    // refuses zero-write/zero-log. The latch is set AFTER the refuse gates,
    // so the refusal leaves the press re-armable: the echo refills, the face
    // re-enables, and the next press converts exactly once.
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 0 });
    const { handleClose } = renderModal();
    mutateRuntime({ spell_slots_level_2: 0 });

    fireEvent.click(getConvertButton());
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();

    const listener = getStoredListener();
    act(() => {
      mutateRuntime({ spell_slots_level_2: 2 });
      listener();
    });
    expect(getConvertButton()).toBeEnabled();

    fireEvent.click(getConvertButton());
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      { spell_slots_level_2: 1, moonlightStepUses: 1 },
      'test-campaign'
    );
    expect(handleClose).toHaveBeenCalledTimes(1);
    // The refused press logged nothing; the re-armed press logs exactly once
    // (no phantom refuse row, no double row).
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
  });

  it('a fresh modal instance is free by construction — reopen-and-convert stays legal', () => {
    // The scope leg a round-scoped used-key would have broken: the disk rules
    // author NO frequency limit on this conversion, so closing and reopening
    // the modal (new instance, new latch) converts again while the buckets
    // allow it.
    mutateRuntime({ spell_slots_level_2: 2, moonlightStepUses: 0 });
    const first = renderModal();
    fireEvent.click(getConvertButton());
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(first.handleClose).toHaveBeenCalledTimes(1);
    first.unmount();

    // Mirror after the first conversion: 1 slot, 1 use — still convertible.
    const second = renderModal();
    fireEvent.click(getConvertButton());
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(2);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenLastCalledWith(
      'Druid1',
      { spell_slots_level_2: 0, moonlightStepUses: 2 },
      'test-campaign'
    );
    expect(second.handleClose).toHaveBeenCalledTimes(1);
  });
});
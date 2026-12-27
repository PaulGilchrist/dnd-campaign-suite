// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:57:05
// Regression pin (fixpass#548, CONSUMPTION-CORRUPTION pair, fourth-key class —
// MEMBER 2): WildCompanionModal handleSpellSlot/handleWildShape's unguarded
// SYNC setRuntimeBatch commits. A same-tick double-press re-entered against
// the stale render closure and DOUBLE-SPENT the resource (slot 2→0 or Wild
// Shape 2→0 from one intended payment) — the `_Wild_Companion_freeCast`
// re-stamp is idempotent (a single grant, nulled by consumeWildCompanionGrant
// on cast), so the double-spend is pure loss. The SHARED dispatchedRef latch
// (ArcaneWardRestoreModal #528 B4 idiom, HELD verdict — nothing in the sync
// commit path can reject) is the only guard in that window: both clicks
// dispatch BEFORE React re-renders, so the render-time gates and the disabled
// face cannot stand the second press down. The latch is SHARED across both
// payment arms because the modal is single-payment: either arm buys the SAME
// single grant, so a cross-arm same-tick second payment is the same defect.
// Harness mirrors production's synchronous mirror: setRuntimeBatch writes the
// bucket in-tick (useRuntimeState.js:545-552), so the mutant (guard removed)
// genuinely re-commits — times(2). Raw-dispatchEvent double-press shape
// (#546 proven discipline). Family scope legs: the instance-scoped ref needs
// no explicit reopen test HERE — every test's fresh mount expects a payment,
// so a leaked latch would stand the next test's press down; the member-1
// sibling (MoonlightStepResourceModal.double-press) carries the explicit
// reopen pin.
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

// ── Fixtures & helpers (mirror the stale-dwell-commit sibling conventions) ──

// Druid template: 4/3/2/1/1 slots at levels 1-5, none higher; 2 max Wild
// Shape uses. Free-cast grant key matches consumeWildCompanionGrant.
const FREE_CAST = ['Find Familiar'];

function makePlayerStats() {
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
  };
}

// Mutable client mirror. setRuntimeBatch mirror-writes in-tick exactly like
// production (useRuntimeState.js:545-552) — the #546 double-press harness:
// the second press's commit-time re-read sees the first press's writes, so
// only the latch can stand it down (mutant-discriminating).
let runtime;

function renderModal() {
  const handleClose = vi.fn();
  render(
    <WildCompanionModal
      playerStats={makePlayerStats()}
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
  useRuntimeState.setRuntimeBatch.mockImplementation((name, updates) => {
    Object.assign(runtime, updates);
  });
  useRuntimeState.addStorageChangeListener.mockImplementation(() => () => {});
  logService.addEntry.mockImplementation(() => Promise.resolve());
});

describe('WildCompanionModal same-tick double-press', () => {
  // Both payment arms carry the identical latch contract — one parameterized
  // test pins it per arm (the main-lane sibling's two-arm convention), each
  // arm's own handler gate still exercised by its case.
  it.each([
    {
      arm: 'slot',
      getButton: getSlotButton,
      payload: { spell_slots_level_1: 1, _Wild_Companion_freeCast: FREE_CAST },
      mirrorAfter: { spell_slots_level_1: 1, wildShapeUses: 2 },
    },
    {
      arm: 'wild-shape',
      getButton: getWildShapeButton,
      payload: { wildShapeUses: 1, _Wild_Companion_freeCast: FREE_CAST },
      mirrorAfter: { spell_slots_level_1: 2, wildShapeUses: 1 },
    },
  ])('same-tick double-press on the $arm arm commits ONE payment — the second press stands down on the latch', ({ getButton, payload, mirrorAfter }) => {
    // The corruption window: 2 of the arm's resource (the second press's
    // re-read still sees 1 > 0).
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();
    const button = getButton();

    act(() => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE payment: the arm's resource 2→1 (not 2→0), the OTHER arm untouched,
    // one grant stamp, one log row, one close. Pre-latch (mutant) the second
    // press re-committed over the stale closure: times(2) + the DOUBLE-SPEND
    // payload (the mirror would show 0).
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      payload,
      'test-campaign'
    );
    expect(runtime).toMatchObject(mirrorAfter);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('cross-arm: the second payment from the OTHER arm stands down — one grant, one spend', () => {
    // Single-payment modal: either arm buys the SAME single free-cast grant,
    // so a same-tick slot + wild-shape press is the same double-spend. The
    // SHARED latch stands the second arm down (per-arm latches would not).
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();

    act(() => {
      getSlotButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
      getWildShapeButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      { spell_slots_level_1: 1, _Wild_Companion_freeCast: FREE_CAST },
      'test-campaign'
    );
    // Slot spent 2→1, Wild Shape untouched at 2 (a per-arm-latch mutant
    // would show wildShapeUses 1).
    expect(runtime).toMatchObject({ spell_slots_level_1: 1, wildShapeUses: 2 });
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('a refused press does not consume the latch — the re-armed press pays', () => {
    // Stale-dwell refusal first: the mirror drains mid-dwell and the press
    // refuses zero-write/zero-log. The latch is set AFTER the refuse gates,
    // so the refusal leaves the press re-armable: the echo refills, the face
    // re-enables, and the next press pays exactly once.
    mutateRuntime({ spell_slots_level_1: 2, wildShapeUses: 2 });
    const { handleClose } = renderModal();
    mutateRuntime({ spell_slots_level_1: 0 });

    fireEvent.click(getSlotButton());
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();

    const listener = getStoredListener();
    act(() => {
      mutateRuntime({ spell_slots_level_1: 2 });
      listener();
    });
    expect(getSlotButton()).toBeEnabled();

    fireEvent.click(getSlotButton());
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      { spell_slots_level_1: 1, _Wild_Companion_freeCast: FREE_CAST },
      'test-campaign'
    );
    expect(handleClose).toHaveBeenCalledTimes(1);
    // The refused press logged nothing; the re-armed press logs exactly once
    // (no phantom refuse row, no double row) — sibling-consistent leg.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
  });
});

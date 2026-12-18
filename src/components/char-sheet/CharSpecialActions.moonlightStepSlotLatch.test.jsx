// @maintained-by-ai 2026-12-17
// Regression pin (fixpass#558 follow-on 3 — the SECOND host of the #546
// double-consume class): CharSpecialActions handleMoonlightStepFallbackConfirm
// — the grid-hosted MoonlightStepFallbackBlock "Yes, Consume Slot" face
// (CharSpecialActionsModals.jsx). UNMOUNT-FIRST + NULLISH-GUARD-ONLY: the
// handler cleared the lane state and THEN awaited confirmTeleport, and the
// guard read the closure state — the same-tick window between the press and
// React's unmount flush leaves the button rendered and unlatched, so a
// double-press re-enters confirmTeleport against the stale closure and
// DOUBLE-CONSUMES a spell slot (consumeSpellSlot decrements the runtime store
// synchronously per dispatch). The lane-level WeakSet carrier
// (moonlightStepSlotInFlight, the InlineChoiceModals #546 idiom — same
// feature, same seam shape) is the guard: claimed synchronously before the
// await, released in finally on settle. #519 reject-trace: confirmTeleport CAN
// reject (resolveTarget / applyTeleportTokenMove / applySharedMoonlight
// awaits), but the host unmounts the modal BEFORE the dispatch and never
// re-renders it — a reject settles only after this instance is gone, so no
// observable settle exists to release against (#528 HOLDS, no catch leg), and
// a new popup builds a fresh payload object, free by construction. Mock's
// confirmTeleport stands in for the real handler 1:1 — each dispatch consumes
// ONE slot (tempTeleportHandler.consumeSpellSlot), so dispatch count =
// slot-consumption count. Raw-dispatchEvent double-press shape (#511/#521/
// #526 mutant-discriminating discipline, #548/#555 harness template;
// deferred-promise hanging-await leg per #553 — React suppresses synthetic
// clicks on re-rendered/disabled faces, so the same-tick lane is pinned with
// raw dispatchEvent inside act, honestly).
// Shared mocks must be imported BEFORE the component so every vi.mock
// registration wins the module graph (mocks-first ordering law).
import './CharSpecialActions.modalMocks.jsx';

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import CharSpecialActions from './CharSpecialActions.jsx';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { confirmTeleport } from '../../services/automation/handlers/class-warlock/tempTeleportHandler.js';

const basePlayerStats = {
  name: 'TestCharacter',
  specialActions: [],
  class: {
    fightingStyles: [],
  },
  actions: [],
  bonusActions: [],
  reactions: [],
  characterAdvancement: [],
  proficiency: 2,
};

const moonlightAction = {
  name: 'Moonlight Step',
  description: 'Teleport using Moonlight Step.',
  automation: { type: 'teleport', effect: 'moonlight_step_teleport' },
};

const sheetPlayerStats = { ...basePlayerStats, specialActions: [moonlightAction] };

// Captures setPopupHtml calls so tests can assert the popup lane.
function capturePopup() {
  const setPopupHtml = vi.fn();
  vi.mocked(useDiceRollPopup).mockReturnValue({ setPopupHtml });
  return { setPopupHtml };
}

// Mounts the sheet once; the lane opens through the real row → executeHandler
// → MODAL_DISPATCH.moonlightStepFallback lane with the GIVEN payload object.
function renderSheet() {
  render(
    <CharSpecialActions
      playerStats={sheetPlayerStats}
      campaignName="test"
    />
  );
}

function openFallbackPrompt(payload) {
  executeHandler.mockResolvedValue({
    type: 'modal',
    modalName: 'moonlightStepFallback',
    payload,
  });
  fireEvent.click(screen.getByText('Moonlight Step:'));
}

function makeLanePayload() {
  return { action: moonlightAction, playerStats: basePlayerStats, campaignName: 'test', slotLevel: 3 };
}

describe('CharSpecialActions - Moonlight Step slot-fallback latch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(mockRuntimeStore).forEach(k => delete mockRuntimeStore[k]);
  });

  it('a same-tick double-press consumes ONE slot — the second press stands down, and the claim releases on settle (never wedged)', async () => {
    const { setPopupHtml } = capturePopup();
    let resolveTeleport;
    confirmTeleport.mockImplementationOnce(() => new Promise((resolve) => { resolveTeleport = resolve; }));
    renderSheet();
    openFallbackPrompt(makeLanePayload());
    await waitFor(() => {
      expect(screen.getByText('No Moonlight Step uses remaining. Consume a level 3 spell slot to use Moonlight Step?')).toBeInTheDocument();
    });

    // Same-tick double-press: both clicks dispatch BEFORE React re-renders —
    // the prompt is still mounted (the clear lands only at the await flush)
    // and the second press re-enters the stale closure with the guard's state
    // still truthy. The WeakSet claim, set synchronously before the await, is
    // the only guard in this window. Mutant (nullish-guard + unmount-first
    // only): confirmTeleport dispatches twice — the real handler would
    // DOUBLE-CONSUME the spell slot — and the popup leg fires twice.
    const yesBtn = screen.getByRole('button', { name: /Yes, Consume Slot/i });
    act(() => {
      yesBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      yesBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE dispatch against the lane — exact slot args. The one clear is the
    // prompt's unmount (this host's setter is internal state, so the DOM face
    // is the observable clear).
    expect(confirmTeleport).toHaveBeenCalledTimes(1);
    expect(confirmTeleport).toHaveBeenCalledWith(moonlightAction, basePlayerStats, 'test', false, 3);
    expect(screen.queryByText(/Consume a level 3 spell slot/)).not.toBeInTheDocument();

    // Settle: the single pending commit lands — one popup; the finally
    // released the claim.
    resolveTeleport({ type: 'popup', payload: { name: 'Moonlight Step', description: 'Teleported.' } });
    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalledTimes(1);
    });
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('Teleported.'));
  });

  it('the settle releases the claim — a re-press against the same lane key consumes again (never wedged)', async () => {
    const { setPopupHtml } = capturePopup();
    const lanePayload = makeLanePayload();
    renderSheet();
    openFallbackPrompt(lanePayload);
    await waitFor(() => {
      expect(screen.getByText(/No Moonlight Step uses remaining/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Yes, Consume Slot/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Consume a level 3 spell slot/)).not.toBeInTheDocument();
    });
    // Settle signal: the popup leg fired — the finally's release ran in the
    // same microtask continuation (popup build → finally delete).
    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalledTimes(1);
    });
    expect(confirmTeleport).toHaveBeenCalledTimes(1);

    // Reopen the SAME lane object and consume again — a forgotten release
    // wedges this leg (the second press stands down on the same key and the
    // prompt never resolves). Production builds a FRESH payload per dispatch
    // (free by construction, and the WeakSet never accumulates), so the
    // same-object reopen is the harness device that makes the settle release
    // itself observable — the #546 precedent's "fresh press against the same
    // lane re-dispatches" leg.
    openFallbackPrompt(lanePayload);
    await waitFor(() => {
      expect(screen.getByText(/No Moonlight Step uses remaining/)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Yes, Consume Slot/i }));
    await waitFor(() => {
      expect(confirmTeleport).toHaveBeenCalledTimes(2);
    });
    expect(setPopupHtml).toHaveBeenCalledTimes(2);
  });
});
// @maintained-by-ai 2026-12-17
// Regression pin (fixpass#570 — the #526 audit-dup residual filed from the
// fixpass#568 follow-on 1 census): CharSpecialActions handleStrideConfirm —
// the StrideOfTheElementsModal onConfirm host face (CharSpecialActionsModals.jsx).
// UNMOUNT-FIRST + NULLISH-GUARD-ONLY: the handler cleared the lane state and
// THEN awaited setRuntimeValue/addEntry, and the guard read the closure state
// — the same-tick window between the press and React's unmount flush leaves
// the face rendered and unlatched, so a double-confirm re-enters against the
// stale closure. The commit is an idempotent BUFF MERGE (a same-option re-
// press maps onto the existing entry — NOT a decrement, so this is OUTSIDE
// the #546 double-consume class), but the ability_use audit row is written
// per dispatch: a same-tick double-confirm writes a DUPLICATE audit row (the
// #526 audit-dup class). The lane-keyed WeakSet carrier (strideConfirmInFlight,
// the #568 moonlightStepSlotInFlight idiom — same hook, same seam shape) is
// the guard: claimed synchronously before the await, released in finally on
// settle. #519 reject-trace: setRuntimeValue CAN reject (fetch), but the host
// unmounts the modal BEFORE the dispatch and never re-renders it — a reject
// settles only after this instance is gone, so no observable settle exists to
// release against (#528 HOLDS, no catch leg), and a fresh modal open builds a
// FRESH payload object (strideOfTheElementsHandler.js:32), free by
// construction. The mock's addEntry stands in for the log service 1:1 — each
// dispatch writes exactly ONE ability_use row, so dispatch count = audit-row
// count. Raw-dispatchEvent double-press shape (#511/#521/#526 mutant-
// discriminating discipline, #548/#555 harness template; deferred-promise
// hanging-await leg per #553 — React suppresses synthetic clicks on re-
// rendered/disabled faces, so the same-tick lane is pinned with raw
// dispatchEvent inside act, honestly).
// Shared mocks must be imported BEFORE the component so every vi.mock
// registration wins the module graph (mocks-first ordering law).
import './CharSpecialActions.modalMocks.jsx';

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import CharSpecialActions from './CharSpecialActions.jsx';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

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

const strideAction = {
  name: 'Stride of the Elements',
  description: 'Choose a stride option.',
  automation: { type: 'stride_of_the_elements' },
};

// Captures setPopupHtml calls so tests can assert the popup lane.
function capturePopup() {
  const setPopupHtml = vi.fn();
  vi.mocked(useDiceRollPopup).mockReturnValue({ setPopupHtml });
  return { setPopupHtml };
}

// Mounts the sheet once; the lane opens through the real row → executeHandler
// → MODAL_DISPATCH.strideOfTheElements with the GIVEN payload object.
function renderSheet() {
  render(
    <CharSpecialActions
      playerStats={{ ...basePlayerStats, specialActions: [strideAction] }}
      campaignName="test"
    />
  );
}

function openStrideModal(payload) {
  executeHandler.mockResolvedValue({
    type: 'modal',
    modalName: 'strideOfTheElements',
    payload,
  });
  fireEvent.click(screen.getByText('Stride of the Elements:'));
}

function makeLanePayload() {
  return { action: strideAction, playerStats: basePlayerStats, campaignName: 'test' };
}

describe('CharSpecialActions - Stride confirm latch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(mockRuntimeStore).forEach(k => delete mockRuntimeStore[k]);
  });

  it('a same-tick double-confirm writes exactly ONE ability_use audit row — the second confirm stands down, and the claim releases on settle (never wedged)', async () => {
    const { setPopupHtml } = capturePopup();
    // Hang the AUDIT dispatch itself (the first await's continuation lands in
    // act's flush): the first confirm is provably still in flight — pending
    // addEntry — when the second press lands and after the act exit.
    let resolveAudit;
    vi.mocked(addEntry).mockImplementationOnce(() => new Promise((resolve) => { resolveAudit = resolve; }));
    renderSheet();
    openStrideModal(makeLanePayload());
    await waitFor(() => {
      expect(screen.getByTestId('stride-of-the-elements-modal')).toBeInTheDocument();
    });

    // Same-tick double-press: both clicks dispatch BEFORE React re-renders —
    // the modal is still mounted (the clear lands only at the await flush) and
    // the second press re-enters the stale closure with the guard's state still
    // truthy. The WeakSet claim, set synchronously before the await, is the
    // only guard in this window. Mutant (nullish-guard + unmount-first only):
    // setRuntimeValue AND addEntry dispatch twice — the buff merge stays
    // idempotent, but the real handler would write a DUPLICATE ability_use
    // audit row (the #526 audit-dup class).
    const confirmBtn = screen.getByRole('button', { name: 'Confirm Ice Walk' });
    await act(async () => {
      confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE dispatch against the lane — one buff commit, EXACTLY ONE ability_use
    // audit row. The one clear is the modal's unmount (this host's setter is
    // internal state, so the DOM face is the observable clear).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith('test', expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestCharacter',
      abilityName: 'Stride of the Elements',
      description: expect.stringContaining('Chose Ice Walk'),
    }));
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('stride-of-the-elements-modal')).not.toBeInTheDocument();

    // Settle: the single pending audit write lands — one popup; the finally
    // released the claim.
    resolveAudit();
    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalledTimes(1);
    });
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('Ice Walk'));
  });

  it('the settle releases the claim — a reopened lane confirms again (never wedged)', async () => {
    const { setPopupHtml } = capturePopup();
    const lanePayload = makeLanePayload();
    renderSheet();
    openStrideModal(lanePayload);
    await waitFor(() => {
      expect(screen.getByTestId('stride-of-the-elements-modal')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Ice Walk' }));
    await waitFor(() => {
      expect(screen.queryByTestId('stride-of-the-elements-modal')).not.toBeInTheDocument();
    });
    // Settle signal: the popup leg fired — the finally's release ran in the
    // same microtask continuation (popup build → finally delete).
    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalledTimes(1);
    });
    expect(addEntry).toHaveBeenCalledTimes(1);

    // Reopen the SAME lane object and confirm again — a forgotten release
    // wedges this leg (the second confirm stands down on the same key and no
    // second audit row lands). Production builds a FRESH payload per open
    // (free by construction, and the WeakSet never accumulates), so the
    // same-object reopen is the harness device that makes the settle release
    // itself observable — the #546/#558 precedent's "fresh press against the
    // same lane re-dispatches" leg.
    openStrideModal(lanePayload);
    await waitFor(() => {
      expect(screen.getByTestId('stride-of-the-elements-modal')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Ice Walk' }));
    await waitFor(() => {
      expect(addEntry).toHaveBeenCalledTimes(2);
    });
    expect(setPopupHtml).toHaveBeenCalledTimes(2);
  });

  it('a second open during the first await is its own lane — both confirms commit (lane-keyed carrier, never conflated)', async () => {
    const { setPopupHtml } = capturePopup();
    // Lane A's audit write hangs — A is mid-flight when lane B opens.
    let resolveAuditA;
    vi.mocked(addEntry).mockImplementationOnce(() => new Promise((resolve) => { resolveAuditA = resolve; }));
    renderSheet();
    const lanePayloadA = makeLanePayload();
    openStrideModal(lanePayloadA);
    await waitFor(() => {
      expect(screen.getByTestId('stride-of-the-elements-modal')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Ice Walk' }));
    // A's audit call is pending (hanging) after the flush; A's modal is gone.
    await waitFor(() => {
      expect(addEntry).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('stride-of-the-elements-modal')).not.toBeInTheDocument();

    // A second DELIBERATE use during A's await: a fresh open builds a FRESH
    // payload object — its own lane key. Mutant (plain boolean ref, #561's
    // shape): the ref is still held by A's in-flight confirm, so B's confirm
    // stands down and the second audit row NEVER lands — a concurrent second
    // use silently dropped. The lane-keyed WeakSet claims B independently.
    const lanePayloadB = makeLanePayload();
    openStrideModal(lanePayloadB);
    await waitFor(() => {
      expect(screen.getByTestId('stride-of-the-elements-modal')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Speed' }));

    // BOTH audit rows land — A's (still pending) and B's (default mock
    // resolves): two deliberate uses, two rows. Only B has settled, so one
    // popup so far.
    await waitFor(() => {
      expect(addEntry).toHaveBeenCalledTimes(2);
    });
    expect(addEntry).toHaveBeenNthCalledWith(1, 'test', expect.objectContaining({
      description: expect.stringContaining('Chose Ice Walk'),
    }));
    expect(addEntry).toHaveBeenNthCalledWith(2, 'test', expect.objectContaining({
      description: expect.stringContaining('Chose +10 Speed'),
    }));
    expect(setPopupHtml).toHaveBeenCalledTimes(1);

    // Settle A: its popup lands too — the carrier never wedged either lane.
    resolveAuditA();
    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalledTimes(2);
    });
    expect(addEntry).toHaveBeenCalledTimes(2);
  });
});
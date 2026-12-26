// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression pin (fixpass#561 — ASYNC-COMMIT-FACE WITH STATE-FLAG-ONLY GUARD
// family from the #559 latch-class scan, member 2): CharSpecialActions
// handleEncouragingSongSkip — the CreatureSelectionModal picker-host onSkip
// that IS a COMMIT face: skipEncouragingSong (encouragingSongHandler.js:123)
// writes the ability_use "skipped using X" audit row. Await-before-clear: the
// modal clear ran only AFTER `await skipEncouragingSong`, and the guard was
// the state flag alone — the picker's Skip lane calls onSkip RAW (the
// zero-write-dismiss law leaves it un-latched), so a double-skip inside the
// addEntry POST window (or a same-tick raw double-dispatch — the second press
// runs the STALE closure while the picker is still mounted) wrote TWO "skipped"
// audit rows for one skip: the exact fixpass#526 double-skip mutant. The #526
// restInFlightRef latch is the guard: claimed SYNCHRONOUSLY before the await,
// released at settle. #519 reject-trace: nothing in the awaited chain can
// reject (addEntry inline-.catch'd, the popup build synchronous), so the
// settle release is unconditional — no stranding, and a reopened picker skips
// again (a second skip is a second, deliberate use). The mock's
// skipEncouragingSong stands in for the real handler 1:1 — each dispatch
// writes exactly ONE "skipped" row (pinned at the handler level in
// encouragingSongHandler.test.js), so dispatch count = audit-row count.
// Raw-dispatchEvent double-press shape (#511/#521/#526 mutant-discriminating
// discipline, #548/#555 harness template; deferred-promise hanging-await leg
// per #553).
// Shared mocks must be imported BEFORE the component so every vi.mock
// registration wins the module graph (mocks-first ordering law).
import './CharSpecialActions.modalMocks.jsx';

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import CharSpecialActions from './CharSpecialActions.jsx';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { skipEncouragingSong } from '../../services/automation/handlers/buffs/encouragingSongHandler.js';

const playerStats = {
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

const songAction = {
  name: 'Encouraging Song',
  description: 'Sing to allies.',
  automation: { type: 'heroic_inspiration_buff' },
};

// Captures setPopupHtml calls so tests can assert the popup lane.
function capturePopup() {
  const setPopupHtml = vi.fn();
  vi.mocked(useDiceRollPopup).mockReturnValue({ setPopupHtml });
  return { setPopupHtml };
}

function openSongPicker() {
  executeHandler.mockResolvedValue({
    type: 'modal',
    modalName: 'encouragingSongTarget',
    payload: {
      action: songAction,
      playerStats,
      campaignName: 'test',
      creatureTargets: [{ name: 'Ally1' }],
      maxTargets: 2,
    },
  });
  render(
    <CharSpecialActions
      playerStats={{ ...playerStats, specialActions: [songAction] }}
      campaignName="test"
    />
  );
  fireEvent.click(screen.getByText('Encouraging Song:'));
}

describe('CharSpecialActions - Encouraging Song skip latch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(mockRuntimeStore).forEach(k => delete mockRuntimeStore[k]);
  });

  it('a same-tick double-skip is inert — ONE dispatch (one audit row), one popup, picker closed', async () => {
    const { setPopupHtml } = capturePopup();
    let resolveSkip;
    const skipCommit = new Promise((r) => { resolveSkip = r; });
    vi.mocked(skipEncouragingSong).mockImplementationOnce(() => skipCommit);

    openSongPicker();
    await waitFor(() => {
      expect(screen.getByTestId('creature-selection-modal')).toBeInTheDocument();
    });

    // Same-tick double-press: both clicks dispatch BEFORE React re-renders —
    // the picker is still mounted (the clear lands only AFTER the await) and
    // the second press re-enters the stale closure. The ref latch, claimed
    // synchronously before the addEntry POST, is the only guard in this
    // window. Mutant (state-flag-only): skipEncouragingSong dispatches
    // twice — the real handler would write TWO "skipped using X" audit rows —
    // and the still-open face shows the popup twice.
    const skipBtn = screen.getByRole('button', { name: 'Skip' });
    await act(async () => {
      skipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      skipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(skipEncouragingSong).toHaveBeenCalledTimes(1);

    // Settle: the single pending commit lands — one popup, picker closed.
    await act(async () => {
      resolveSkip({ type: 'popup', payload: { name: 'Encouraging Song', description: 'Skipped.' } });
    });
    expect(skipEncouragingSong).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('Skipped.'));
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
  });

  it('the settle releases the latch — a reopened picker skips again', async () => {
    const { setPopupHtml } = capturePopup();
    openSongPicker();
    await waitFor(() => {
      expect(screen.getByTestId('creature-selection-modal')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
    });
    expect(skipEncouragingSong).toHaveBeenCalledTimes(1);

    // Reopen the same sheet lane and skip again — the released latch re-arms
    // (a forgotten release wedges this leg: the second skip stands down and
    // the picker never closes).
    fireEvent.click(screen.getByText('Encouraging Song:'));
    await waitFor(() => {
      expect(screen.getByTestId('creature-selection-modal')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
    });
    expect(skipEncouragingSong).toHaveBeenCalledTimes(2);
    // Both skips fully settled through the popup lane — a wedge that let the
    // second skip dispatch but never display its result fails here. (Single-
    // skip happy path incl. popup content is pinned stronger in
    // CharSpecialActions.modalsInline.test.jsx; not re-pinned here.)
    expect(setPopupHtml).toHaveBeenCalledTimes(2);
    expect(setPopupHtml).toHaveBeenLastCalledWith(expect.stringContaining('Skipped.'));
  });
});
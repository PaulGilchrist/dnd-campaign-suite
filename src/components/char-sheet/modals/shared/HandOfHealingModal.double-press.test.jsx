// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:54:39
// Regression pin (fixpass#549 A3, HOST-SHAPE TRACE → AWAIT-WHILE-MOUNTED):
// HandOfHealingModal runHeal awaits the host-injected confirmHeal
// (healingHandler picker commit — Focus spend + HP write + log row) with the
// picker MOUNTED, and BOTH picker doors dispatch through it (the Heal CTA via
// onTargetSelected AND `Heal self` via onSkip → runHeal(monkName) — the
// self-door is the lane a picker-CTA-only latch would miss). The modal
// unmounts only on Done→onClose, so a same-tick double-press double-dispatched
// the commit (double spend + double heal + double rows — the B2/B3/B5
// consumption-corruption shape). The #481 committed latch (dispatchedRef
// set-before-await, SHARED across both doors + the committed-face swap) is
// the guard: the ref stands the same-tick second press down; the state swaps
// the picker (which owns every face — rows, Heal CTA, `Heal self`, Cancel) for
// the family committed note.
// Release legs (#519 reject assessment): the zero-spend refusal committed
// NOTHING → the picker re-arms with its inline note ("another target can still
// be chosen" contract, refusal-note lane). The error stage (resolves-null /
// dispatch catch) is the TERMINAL face with no retry door → NO catch-release
// leg; the terminal-error-stage face itself (never a fake result, zero
// writes, working Done) is owned by .cla159.test.jsx — not restated here.
// A committed resolve (setResult) HOLDS — the result stage carries no dispatch
// face. Owned elsewhere, never restated here: the picker chrome/label set +
// zero-spend dismiss — .picker-dismiss.test.jsx; refusal-note placement + the
// refusal→recovery swap — .refusal-note.test.jsx; the exact-payload swap +
// error stage — .cla159.test.jsx; dialog tier per stage — .dialog-semantics
// .test.jsx. Raw-dispatchEvent double-press shape (#511/#521 mutant-
// discriminating discipline, #548 harness template).
// 2026-12-27 (audit trim): the refusal leg's note-CLASS probe cut — the
// .healing-restriction-note placement is refusal-note's law (pinned there via
// BOTH doors); this lane gates on note PRESENCE only. What no sibling pins
// stays here: the release is FULL (host ref AND state — a state-only release
// re-renders the picker but the stuck ref still stands the retry down) and
// the retry carries the NEWLY picked target (confirmHeal last-called-with —
// the mocked-payload heading is name-independent, so only the argument catches
// a stale-door retry). Latch-division of labor: the CTA door's single-dispatch
// leg is defense-in-depth (SecondaryTargetModal's own handleConfirm ref #550
// also stands the second press down) — this lane's discriminating power there
// is the committed-face SWAP (only the host latch REMOVES every picker face;
// the internal committed face merely disables the footer). The SELF-door
// double-press is the host latch's SOLE coverage: the shared skip face has no
// ref guard (state-only `disabled`, which jsdom dispatchEvent — #528 — and
// real re-clicks both bypass), so without dispatchedRef the second press
// re-dispatches.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import HandOfHealingModal from './HandOfHealingModal.jsx';

// Mock set mirrors HandOfHealingModal.cla159.test.jsx.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => []),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null), // display-echo subscription seam (return value unused by the heal modals)
}));

vi.mock('../../../../services/ui/utils.js', () => ({
  default: { getName: (n) => (n || '').trim() },
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';

const monkTarget = { name: 'Disciplined_Monk', type: 'player', currentHp: 171, maxHp: 183 };
const banditTarget = { name: 'Bandit 1', type: 'monster', currentHp: 1, maxHp: 11 };

// Matches the real healingHandler.performMonkHeal return shape (cla159).
const healResultPayload = {
  targetName: 'Bandit 1',
  formula: '1d12 + 7',
  rolls: [5],
  bonus: 7,
  healAmount: 12,
  actualHeal: 12,
  targetCurrentHp: 11,
  targetMaxHp: 11,
};

// The self-door's commit payload (picker-dismiss fixture shape).
const selfHealPayload = {
  targetName: 'Disciplined_Monk',
  formula: '1d12 + 7',
  rolls: [5],
  bonus: 7,
  healAmount: 12,
  actualHeal: 12,
  targetCurrentHp: 171,
  targetMaxHp: 183,
};

function makePendingProps(overrides = {}) {
  return {
    healName: 'Hand of Healing',
    monkName: 'Disciplined_Monk',
    campaignName: 'test-campaign',
    pending: true,
    creatureTargets: [monkTarget, banditTarget],
    confirmHeal: vi.fn().mockResolvedValue(healResultPayload),
    onClose: vi.fn(),
    ...overrides,
  };
}

const committedNote = () => screen.getByText(/this choice is already committed/);

describe('HandOfHealingModal same-tick double-press (committed latch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue([]);
  });

  it('dispatches the Heal commit ONCE, swaps the picker for the committed face, and holds through the settle', async () => {
    let resolveCommit;
    const commit = new Promise(r => { resolveCommit = r; });
    const confirmHeal = vi.fn(() => commit);
    render(<HandOfHealingModal {...makePendingProps({ confirmHeal })} />);

    fireEvent.click(screen.getByText('Bandit 1'));

    // Same-tick double-press: both clicks dispatch BEFORE React can re-render
    // the committed state — the ref latch is the only guard in this window.
    // Mutant-discriminating against a state-only latch (#511/#521
    // raw-dispatchEvent shape): without the ref guard the second click
    // re-dispatches (times(2) = DOUBLE Focus spend + DOUBLE heal + DOUBLE
    // rows past the payload).
    act(() => {
      const btn = screen.getByRole('button', { name: 'Heal' });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(confirmHeal).toHaveBeenCalledTimes(1);
    expect(confirmHeal).toHaveBeenCalledWith('Bandit 1');

    // Committed face: the picker is swapped out — rows, the Heal CTA,
    // `Heal self` and Cancel are ALL inert (the swap is STRONGER than
    // disabled: no face is left to press).
    expect(committedNote()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Heal' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Heal self' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByText('Choose target for Hand of Healing')).not.toBeInTheDocument();

    // The commit resolves: the HELD latch survives the settle flush — the
    // result stage carries the payload exactly, one dispatch, one heal.
    await act(async () => {
      resolveCommit(healResultPayload);
    });
    expect(screen.getByText('Healing—Bandit 1 (11 / 11 HP)')).toBeInTheDocument();
    expect(confirmHeal).toHaveBeenCalledTimes(1);
  });

  it('dispatches the `Heal self` door ONCE — the shared latch covers the lane a picker-CTA-only latch misses', async () => {
    const confirmHeal = vi.fn().mockResolvedValue(selfHealPayload);
    render(<HandOfHealingModal {...makePendingProps({ confirmHeal })} />);

    // The self-door routes onSkip → runHeal(monkName) — the SECOND dispatch
    // surface into the same awaited lane (a central CTA latch would not see
    // this press at all).
    act(() => {
      const btn = screen.getByRole('button', { name: 'Heal self' });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(confirmHeal).toHaveBeenCalledTimes(1);
    expect(confirmHeal).toHaveBeenCalledWith('Disciplined_Monk');
    expect(committedNote()).toBeInTheDocument();

    // Settle: the self-door commit swaps in the result — still one dispatch.
    expect(await screen.findByText('Healing—Disciplined_Monk (171 / 183 HP)')).toBeInTheDocument();
    expect(confirmHeal).toHaveBeenCalledTimes(1);
  });

  it('a zero-spend refusal releases the latch — the picker re-arms and the retry commits the newly picked target once more', async () => {
    const confirmHeal = vi.fn()
      .mockResolvedValueOnce({ refusal: 'Disciplined_Monk is already at full HP. No focus spent.' })
      .mockResolvedValueOnce(healResultPayload);
    render(<HandOfHealingModal {...makePendingProps({ confirmHeal })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Heal self' }));

    // Refusal: zero spend committed — the release must be FULL (host ref AND
    // state). The inline note's class/placement is refusal-note's law (pinned
    // there via both doors); presence gates the release here.
    await screen.findByText('Disciplined_Monk is already at full HP. No focus spent.');
    // Re-armed commit faces — a state-only release (stuck ref) re-renders the
    // picker but stands every retry down; these doors are pressable again.
    expect(screen.getByRole('button', { name: 'Heal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Heal self' })).toBeInTheDocument();

    // Retry: pick the wounded target + Heal commits once more — and carries
    // the NEWLY picked name (a stale refusal-door name would still render the
    // mocked-payload heading, only the argument exposes it).
    fireEvent.click(screen.getByText('Bandit 1'));
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));
    expect(await screen.findByText('Healing—Bandit 1 (11 / 11 HP)')).toBeInTheDocument();
    expect(confirmHeal).toHaveBeenCalledTimes(2);
    expect(confirmHeal).toHaveBeenLastCalledWith('Bandit 1');
  });
});
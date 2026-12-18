// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import BastionOfLawSpendModal from './BastionOfLawSpendModal.jsx';

// ── Ownership ──
// This file owns the SPEND-dice modal UI in isolation: ward dice count and
// damage-info rendering (with clamping), the Roll & Reduce seam emitting
// exactly (1, same-object roll result) without closing, Done-close, overlay
// inertness, and the committed latch + scoped settle release (fixpass#517).
// Deferred to owners:
// - CharReactions.jsx render site / CharReactions.edgeCases.test.jsx — the
//   onConfirm → executeHandler({ automation: 'bastion_of_law_spend', numDice,
//   preRollResult }) wrapper and popup/modal result handling.
// - bastionOfLawHandler.js handleSpendDice — ward die deduction, damage
//   reduction, bastionOfLawWard* runtime writes, and campaign-log entries.
// - restRules-longRest.js resetBastionOfLaw — long-rest ward reset.
// - BastionOfLawModal.test.jsx — the create-ward lane (separate component).

// ── Mocked modules ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';

// ── Helpers ──

// Live mutable store the mocked runtime reads drain from — tests mutate
// wardStore directly instead of re-mocking per scenario.
let wardStore;

// Frozen so the payload-identity assertion proves the component forwards
// rollExpression's result untouched.
const rollFixture = Object.freeze({ total: 15, rolls: [8, 7], modifier: 0, formula: '1d8' });

function makeProps(overrides = {}) {
  return {
    featureName: 'Bastion of Law',
    playerName: 'AllyWarrior',
    campaignName: 'test-campaign',
    onClose: vi.fn(),
    onConfirm: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderModal(overrides) {
  return render(<BastionOfLawSpendModal {...makeProps(overrides)} />);
}

const rollBtn = () => screen.getByRole('button', { name: 'Roll & Reduce Damage' });
const doneBtn = () => screen.getByRole('button', { name: 'Done' });

// NOTE — the parity audit's two flagged defects LANDED with fixpass#517's
// committed latch (pinned in "Committed latch during dispatch" below):
// 1. handleSpendDice now wraps the onConfirm await in try/catch — a rejected
//    confirm logs loudly and the 3-second roll-result clear runs on BOTH legs
//    (no unhandled rejection, no stale feedback forever).
// 2. The dead disabled={wardDice.length === 0} disjunct is gone — the roll
//    button's disabled face is the latch (the block still renders only when
//    wardDice.length > 0).
// The sibling's zero-pool `Number(spPool) || spMax` lie and success-path debug
// console.error leftovers are NOT shared here: no SP-pool read, no success-path
// debug logging (the latch's catch leg logs rejects — family idiom).

// ── Tests ──

describe('BastionOfLawSpendModal', () => {
  beforeEach(() => {
    wardStore = {
      bastionOfLawWardDice: ['1d8', '1d8', '1d8'],
      bastionOfLawLastAttackDamage: 20,
      bastionOfLawWardUsed: 5,
    };
    runtimeState.useRuntimeValue.mockImplementation((_player, key) => wardStore[key]);
    diceRoller.rollExpression.mockReturnValue(rollFixture);
  });

  afterEach(() => {
    runtimeState.useRuntimeValue.mockReset();
    diceRoller.rollExpression.mockReset();
    vi.useRealTimers();
  });

  // ── Rendering ──

  describe('rendering', () => {
    it('renders the header, ward prompt, dice count, and both buttons verbatim with no roll feedback yet', () => {
      renderModal();
      expect(screen.getByText('Bastion of Law')).toBeInTheDocument();
      expect(screen.getByText(
        'Your magical ward is active. When you take damage, spend dice from the ward to reduce it.'
      )).toBeInTheDocument();
      expect(screen.getByText('3d8')).toBeInTheDocument();
      expect(screen.getByText('dice remaining')).toBeInTheDocument();
      expect(rollBtn()).toBeEnabled();
      expect(doneBtn()).toBeInTheDocument();
      expect(screen.queryByText(/Remaining: \d+d8/)).not.toBeInTheDocument();
    });

    it('reads each ward runtime key once with exact arguments', () => {
      renderModal();
      expect(runtimeState.useRuntimeValue).toHaveBeenCalledTimes(3);
      expect(runtimeState.useRuntimeValue).toHaveBeenCalledWith(
        'AllyWarrior', 'bastionOfLawWardDice', 'test-campaign'
      );
      expect(runtimeState.useRuntimeValue).toHaveBeenCalledWith(
        'AllyWarrior', 'bastionOfLawLastAttackDamage', 'test-campaign'
      );
      expect(runtimeState.useRuntimeValue).toHaveBeenCalledWith(
        'AllyWarrior', 'bastionOfLawWardUsed', 'test-campaign'
      );
    });
  });

  // ── Damage info derivation ──

  describe('damage info derivation', () => {
    it.each([
      { label: 'normal split', damage: 20, used: 5, totalText: 'Total damage from last attack: 20', usedText: 'Ward already used: 5', remainingText: 'Remaining damage to ward: 15' },
      { label: 'null damage renders 0', damage: null, used: 3, totalText: 'Total damage from last attack: 0', usedText: 'Ward already used: 3', remainingText: 'Remaining damage to ward: 0' },
      { label: 'null wardUsed renders 0', damage: 25, used: null, totalText: 'Total damage from last attack: 25', usedText: 'Ward already used: 0', remainingText: 'Remaining damage to ward: 25' },
      { label: 'over-used ward clamps to 0', damage: 5, used: 10, totalText: 'Total damage from last attack: 5', usedText: 'Ward already used: 10', remainingText: 'Remaining damage to ward: 0' },
    ])('$label', ({ damage, used, totalText, usedText, remainingText }) => {
      wardStore.bastionOfLawLastAttackDamage = damage;
      wardStore.bastionOfLawWardUsed = used;
      renderModal();
      expect(screen.getByText(totalText)).toBeInTheDocument();
      expect(screen.getByText(usedText)).toBeInTheDocument();
      expect(screen.getByText(remainingText)).toBeInTheDocument();
    });
  });

  // ── Ward dice gating ──

  describe('ward dice gating', () => {
    it.each([
      { label: 'three dice', dice: ['1d8', '1d8', '1d8'], countText: '3d8', hasRoll: true },
      { label: 'single die', dice: ['1d8'], countText: '1d8', hasRoll: true },
      { label: 'empty ward', dice: [], countText: '0d8', hasRoll: false },
      { label: 'missing runtime value', dice: undefined, countText: '0d8', hasRoll: false },
    ])('shows $countText with roll button rendered ($hasRoll) for $label', ({ dice, countText, hasRoll }) => {
      wardStore.bastionOfLawWardDice = dice;
      renderModal();
      expect(screen.getByText(countText)).toBeInTheDocument();
      if (hasRoll) {
        expect(rollBtn()).toBeEnabled();
      } else {
        expect(screen.queryByRole('button', { name: 'Roll & Reduce Damage' })).not.toBeInTheDocument();
      }
    });
  });

  // ── Roll & reduce seam ──

  describe('roll & reduce seam', () => {
    it('rolls exactly 1d8 and emits (1, same-object roll result) without closing', async () => {
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose });

      await act(async () => {
        fireEvent.click(rollBtn());
      });

      expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d8');
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith(1, rollFixture);
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText('1d8: [8, 7] =')).toBeInTheDocument();
      expect(screen.getByText('15')).toBeInTheDocument();
      expect(screen.getByText('Remaining: 2d8')).toBeInTheDocument();
    });

    it('auto-clears the roll feedback after 3 seconds without re-rolling', async () => {
      vi.useFakeTimers();
      renderModal();

      await act(async () => {
        fireEvent.click(rollBtn());
      });
      expect(screen.getByText('Remaining: 2d8')).toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.queryByText('Remaining: 2d8')).not.toBeInTheDocument();
      expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
      expect(doneBtn()).toBeInTheDocument();
    });
  });

  // ── Committed latch during dispatch (fixpass#517 A3, ShieldBashChoiceModal
  // fixpass#481 family idiom + the #492 scoping law): Roll & Reduce awaits the
  // host's onConfirm (executeHandler's full ward spend) with the chooser still
  // open, and the host NEVER unmounts on success (CharReactions.jsx:259-274 —
  // the popup leg only setPopupHtml) — so the latch is scoped to ONE dispatch
  // cycle: the settle releases it (both legs) and re-arms the chooser for the
  // next die. Both #492 directions pinned: a held latch would freeze the
  // legitimately re-armed chooser; an over-eager reset would drop the latch
  // mid-dispatch (double ward-die spend).
  describe('Committed latch during dispatch', () => {
    // Deferred onConfirm: models the real dispatch window — the host's
    // executeHandler has NOT resolved yet.
    function deferred() {
      let resolve;
      const promise = new Promise(r => { resolve = r; });
      return { promise, resolve };
    }

    it('same-tick double-press on Roll & Reduce dispatches once, commits both faces inert, and the settle re-arms', async () => {
      const { promise, resolve } = deferred();
      const onConfirm = vi.fn(() => promise);
      renderModal({ onConfirm });

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state — the ref latch is the only guard in this window.
      // Mutant-discriminating against a disabled-attribute-only fix: without
      // the ref guard the second click re-dispatches (times(2) = DOUBLE
      // ward-die spend).
      await act(async () => {
        const btn = rollBtn();
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith(1, rollFixture);

      // Committed face: both buttons inert + the family committed-note.
      expect(rollBtn()).toBeDisabled();
      expect(doneBtn()).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the dispatch window — still no second dispatch.
      await act(async () => {
        fireEvent.click(rollBtn());
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);

      // The dispatch settles: the scoped latch releases — the chooser re-arms
      // for the next die (the host never unmounts on success).
      await act(async () => {
        resolve(undefined);
      });
      expect(rollBtn()).toBeEnabled();
      expect(doneBtn()).toBeEnabled();
      expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
    });

    it('the in-place payload re-injection re-arms the chooser — and unrelated mid-dispatch re-renders do not (#492 scoping law)', async () => {
      const { promise, resolve } = deferred();
      const onConfirm = vi.fn(() => promise);
      const { rerender } = renderModal({ onConfirm });

      await act(async () => {
        fireEvent.click(rollBtn());
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(rollBtn()).toBeDisabled();

      // An unrelated host re-render mid-dispatch (fresh inline closures, same
      // payload values — any CharReactions re-render) must NOT release the
      // latch: the dispatch is still in flight.
      rerender(<BastionOfLawSpendModal {...makeProps({ onConfirm })} />);
      expect(rollBtn()).toBeDisabled();
      expect(doneBtn()).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // The spend settles and the host re-injects a fresh payload object into
      // the SAME modal slot (CharReactions.jsx:270-272) — React reuses this
      // instance (no key); the settle release is what re-arms it.
      await act(async () => {
        resolve(undefined);
        rerender(<BastionOfLawSpendModal {...makeProps({ onConfirm })} />);
      });
      expect(rollBtn()).toBeEnabled();
      expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();

      // The re-armed chooser dispatches a fresh cycle for the new payload.
      await act(async () => {
        fireEvent.click(rollBtn());
      });
      expect(onConfirm).toHaveBeenCalledTimes(2);
      expect(diceRoller.rollExpression).toHaveBeenCalledTimes(2);
    });

    it('a REJECTED dispatch releases the latch and the roll feedback still auto-clears (#510 + flagged defect #1)', async () => {
      vi.useFakeTimers();
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const onConfirm = vi.fn().mockRejectedValueOnce(new Error('ward spend failed'));
      renderModal({ onConfirm });

      await act(async () => {
        fireEvent.click(rollBtn());
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);

      // Rejected = nothing committed: faces live again, loud log, and the roll
      // feedback is now scheduled to clear (the pre-#517 reject leg skipped the
      // 3-second clear forever AND leaked an unhandled rejection).
      expect(rollBtn()).toBeEnabled();
      expect(doneBtn()).toBeEnabled();
      expect(screen.getByText('Remaining: 2d8')).toBeInTheDocument();
      expect(errorSpy).toHaveBeenCalledWith('Bastion of Law ward spend failed', expect.any(Error));

      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.queryByText('Remaining: 2d8')).not.toBeInTheDocument();
      errorSpy.mockRestore();
    });
  });

  // ── Close flows ──

  describe('close flows', () => {
    it('closes once when Done is clicked without rolling or confirming', () => {
      const onClose = vi.fn();
      const onConfirm = vi.fn();
      renderModal({ onClose, onConfirm });

      fireEvent.click(doneBtn());

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    });

    it('stays inert when the overlay is clicked', () => {
      const onClose = vi.fn();
      const onConfirm = vi.fn();
      renderModal({ onClose, onConfirm });

      fireEvent.click(document.querySelector('.sp-overlay'));

      expect(onClose).not.toHaveBeenCalled();
      expect(onConfirm).not.toHaveBeenCalled();
      expect(doneBtn()).toBeInTheDocument();
      expect(screen.getByText('3d8')).toBeInTheDocument();
    });
  });
});

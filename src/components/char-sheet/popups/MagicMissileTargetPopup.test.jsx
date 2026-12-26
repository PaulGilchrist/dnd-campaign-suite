// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import MagicMissileTargetPopup from './MagicMissileTargetPopup.jsx';

describe('MagicMissileTargetPopup', () => {
  const targets = ['Goblin', 'Orc', 'Bugbear'];

  const getSummaryText = () =>
    screen.getByText(/^Assigned:/).textContent.replace(/\s+/g, ' ').trim();

  // Copy lives across a <strong>, so pin the whole paragraph from its strong node.
  const lineText = (strongText) =>
    screen.getByText(strongText).closest('p').textContent.replace(/\s+/g, ' ').trim();

  const popup = (props = {}) => (
    <MagicMissileTargetPopup
      spell={{ name: 'Magic Missile', level: 1 }}
      totalMissiles={3}
      missileDamage="1d4 + 1"
      creatureTargets={targets}
      onConfirm={vi.fn()}
      onSkip={vi.fn()}
      {...props}
    />
  );

  it('renders the spell brief, one labelled row per target, and a disabled cast when nothing is assigned', () => {
    const { rerender } = render(popup());

    expect(screen.getByRole('heading', { name: /Distribute Magic Missiles/i })).toBeInTheDocument();
    expect(lineText('Magic Missile')).toBe('Magic Missile — 3 Missiles to Assign');
    expect(lineText('1d4 + 1')).toBe('Each missile deals 1d4 + 1 Force damage. Assign all 3 missiles across targets:');
    expect(screen.getAllByRole('spinbutton')).toHaveLength(3);
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(0);
    expect(screen.getByRole('spinbutton', { name: 'Orc' })).toHaveValue(0);
    expect(screen.getByRole('spinbutton', { name: 'Bugbear' })).toHaveValue(0);
    // No "(Current)" marker when no current target is passed (positive leg pinned below).
    expect(screen.queryAllByText(/\(Current\)/)).toHaveLength(0);
    expect(getSummaryText()).toBe('Assigned: 0 / 3');
    expect(screen.getByRole('button', { name: 'Cast All Missiles' })).toBeDisabled();

    // Missing spell name falls back to "Spell"; singular copy at 1 missile.
    rerender(popup({ spell: null, totalMissiles: 1 }));
    expect(lineText('Spell')).toBe('Spell — 1 Missile to Assign');
    expect(lineText('1d4 + 1')).toBe('Each missile deals 1d4 + 1 Force damage. Assign all 1 missile across targets:');
    expect(getSummaryText()).toBe('Assigned: 0 / 1');
  });

  it('auto-assigns all missiles to the current target on mount', () => {
    render(popup({ currentTargetName: 'Orc' }));

    // Current-target marker is part of the accessible label name.
    expect(screen.getByRole('spinbutton', { name: 'Orc (Current)' })).toHaveValue(3);
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(0);
    expect(screen.getByRole('spinbutton', { name: 'Bugbear' })).toHaveValue(0);
    expect(getSummaryText()).toBe('Assigned: 3 / 3');
    expect(screen.getByRole('button', { name: 'Cast All Missiles' })).not.toBeDisabled();
  });

  it('clamps invalid input, tracks the total in the summary, and confirms once with the exact payload', () => {
    const onConfirm = vi.fn();
    render(popup({ onConfirm }));

    const goblin = screen.getByRole('spinbutton', { name: 'Goblin' });
    const cast = screen.getByRole('button', { name: 'Cast All Missiles' });

    // Negative, empty, and non-numeric input all clamp to 0.
    for (const invalid of ['-5', '', 'abc']) {
      fireEvent.change(goblin, { target: { value: invalid } });
      expect(goblin).toHaveValue(0);
      expect(getSummaryText()).toBe('Assigned: 0 / 3');
    }
    expect(cast).toBeDisabled();

    // Over-total input clamps to the max; the full assignment enables cast.
    fireEvent.change(goblin, { target: { value: '99' } });
    expect(goblin).toHaveValue(3);
    expect(getSummaryText()).toBe('Assigned: 3 / 3');
    expect(cast).not.toBeDisabled();

    // Partial distribution re-disables until every missile is assigned.
    fireEvent.change(goblin, { target: { value: '2' } });
    expect(getSummaryText()).toBe('Assigned: 2 / 3');
    expect(cast).toBeDisabled();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Orc' }), { target: { value: '1' } });
    expect(goblin).toHaveValue(2);
    expect(screen.getByRole('spinbutton', { name: 'Orc' })).toHaveValue(1);
    expect(getSummaryText()).toBe('Assigned: 3 / 3');

    fireEvent.click(screen.getByRole('button', { name: 'Cast All Missiles' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({
      distribution: { Goblin: 2, Orc: 1, Bugbear: 0 },
    });
  });

  it('preserves assigned rows, auto-assigns the full total to a newly-selected zero row, and ignores unknown current targets', () => {
    const { rerender } = render(popup());
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Goblin' }), { target: { value: '2' } });

    // Making a non-zero row current preserves its manual allocation.
    rerender(popup({ currentTargetName: 'Goblin' }));
    expect(screen.getByRole('spinbutton', { name: 'Goblin (Current)' })).toHaveValue(2);
    expect(getSummaryText()).toBe('Assigned: 2 / 3');

    // A newly-selected zero row receives the FULL total even while earlier
    // rows hold missiles — the 5 / 3 summary keeps cast disabled until fixed.
    rerender(popup({ currentTargetName: 'Orc' }));
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(2);
    expect(screen.getByRole('spinbutton', { name: 'Orc (Current)' })).toHaveValue(3);
    expect(screen.getByRole('spinbutton', { name: 'Bugbear' })).toHaveValue(0);
    expect(getSummaryText()).toBe('Assigned: 5 / 3');
    expect(screen.getByRole('button', { name: 'Cast All Missiles' })).toBeDisabled();

    // An unknown current target changes nothing: no marker, no value drift,
    // no hidden distribution key (the summary keeps the pre-rerender total),
    // and the CTA state is untouched.
    rerender(popup({ currentTargetName: 'Unknown Creature' }));
    expect(screen.queryByRole('spinbutton', { name: /\(Current\)/ })).not.toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(2);
    expect(screen.getByRole('spinbutton', { name: 'Orc' })).toHaveValue(3);
    expect(screen.getByRole('spinbutton', { name: 'Bugbear' })).toHaveValue(0);
    expect(getSummaryText()).toBe('Assigned: 5 / 3');
    expect(screen.getByRole('button', { name: 'Cast All Missiles' })).toBeDisabled();
  });

  it('calls onSkip from the Cancel button and the Escape key', () => {
    const onSkip = vi.fn();
    render(popup({ onSkip }));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onSkip).toHaveBeenCalledTimes(1);

    // The component registers a document keydown guard for Escape.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onSkip).toHaveBeenCalledTimes(2);
  });

  it('renders no target rows and keeps cast disabled when creature targets are empty', () => {
    render(popup({ creatureTargets: [] }));

    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
    expect(getSummaryText()).toBe('Assigned: 0 / 3');
    expect(screen.getByRole('button', { name: 'Cast All Missiles' })).toBeDisabled();
  });

  // ── Committed latch during the confirm dispatch (fixpass#518, the #510–#512
  // catch-release + latch family — CombatSuperiorityModal.test.jsx :278-316
  // same-tick raw-dispatch shape): the confirm awaits the host's
  // prepareSpellCast with pending still armed, so the CTA commits a latch
  // BEFORE the dispatch and a same-tick re-press is the ref's alone to block.
  // Two honest unlatches: the refusal-string transport and the host REJECT
  // (catch-release); a committed resolve HOLDS (the host clears pending and
  // unmounts this popup in production).
  describe('committed latch (fixpass#518)', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('same-tick double-press dispatches once: the ref latch is the only guard in the pre-render window', async () => {
      let release;
      const onConfirm = vi.fn(() => new Promise((resolve) => { release = resolve; }));
      render(popup({ currentTargetName: 'Goblin', onConfirm }));

      await act(async () => {
        // Both clicks dispatch BEFORE React can re-render the committed state
        // (the disabled attribute alone cannot guard this window) — the ref
        // latch is the only guard. Mutant-discriminating: without it the
        // second click re-dispatches (times(2)).
        const cast = screen.getByRole('button', { name: 'Cast All Missiles' });
        cast.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        cast.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      expect(onConfirm).toHaveBeenCalledTimes(1);
      // Committed face while the host await is in flight.
      expect(screen.getByRole('button', { name: 'Cast All Missiles' })).toBeDisabled();
      expect(screen.getByTestId('mm-committed')).toBeInTheDocument();

      // A committed resolve (undefined — the host cleared pending and unmounted
      // this popup in production): the latch HOLDS, no honest-unlatch signal.
      await act(async () => { release(undefined); });
      expect(screen.getByRole('button', { name: 'Cast All Missiles' })).toBeDisabled();
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('the unpaid refusal releases the latch: the note renders, the CTA re-arms, and a re-press re-dispatches', async () => {
      const refusal = 'No spell slot available at level 1 — Magic Missile refused.';
      const onConfirm = vi.fn().mockResolvedValue(refusal);
      render(popup({ currentTargetName: 'Goblin', onConfirm }));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Cast All Missiles' }));
      });

      // #49 (Class-C extension of B6-1): the refusal face carries the single
      // resource-neutral tail — the slot-flavored "cast again once slots are
      // available" clause is gone. The HEAD above legitimately names slots (a
      // slot-only lane: each head names its own resource, the B6-1 law), so
      // the absence checks target the tail clause only.
      const face = screen.getByTestId('mm-unpaid-refusal');
      expect(face).toHaveTextContent(refusal);
      expect(face.textContent).toContain('Nothing was spent — Cancel, or try again once the resource is available.');
      expect(face.textContent).not.toContain('cast again');
      expect(face.textContent).not.toContain('slots are available');
      const cast = screen.getByRole('button', { name: 'Cast All Missiles' });
      // Re-armed — the refusal is NOT a wedge (the #510–#512 law).
      expect(cast).not.toBeDisabled();
      expect(screen.queryByTestId('mm-committed')).not.toBeInTheDocument();

      // The retained distribution retries (the post-refill face) and the same
      // refusal transport renders again.
      await act(async () => {
        fireEvent.click(cast);
      });
      expect(onConfirm).toHaveBeenCalledTimes(2);
      expect(onConfirm).toHaveBeenLastCalledWith({ distribution: { Goblin: 3, Orc: 0, Bugbear: 0 } });
      expect(screen.getByTestId('mm-unpaid-refusal')).toBeInTheDocument();

      // Editing a retained row clears the stale refusal face.
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Goblin (Current)' }), { target: { value: '1' } });
      expect(screen.queryByTestId('mm-unpaid-refusal')).not.toBeInTheDocument();
    });

    it('a host REJECT catch-releases the latch: error face + re-armed CTA + retry, with the loud console.error', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const onConfirm = vi.fn()
        .mockRejectedValueOnce(new Error('store down'))
        .mockResolvedValueOnce(undefined);
      render(popup({ currentTargetName: 'Goblin', onConfirm }));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Cast All Missiles' }));
      });

      expect(consoleError).toHaveBeenCalledWith('Magic Missile confirm failed', expect.any(Error));
      expect(screen.getByTestId('mm-confirm-error')).toBeInTheDocument();
      const cast = screen.getByRole('button', { name: 'Cast All Missiles' });
      // Re-armed — the failed dispatch committed nothing on this leg.
      expect(cast).not.toBeDisabled();

      // The retry leg clears the error face and dispatches again.
      await act(async () => {
        fireEvent.click(cast);
      });
      expect(onConfirm).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('mm-confirm-error')).not.toBeInTheDocument();
    });
  });
});

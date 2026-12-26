// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import FlurryOfBlowsTargetPopup from './FlurryOfBlowsTargetPopup.jsx';

describe('FlurryOfBlowsTargetPopup', () => {
  const getSummaryText = () =>
    screen.getByText(/^Assigned:/).textContent.replace(/\s+/g, ' ').trim();

  it('auto-assigns all attacks to the current target on mount', () => {
    render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={3}
        creatureTargets={['Goblin', 'Orc', 'Skeleton']}
        currentTargetName="Orc"
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    // Current-target marker is part of the accessible label name.
    expect(screen.getByRole('spinbutton', { name: 'Orc (Current)' })).toHaveValue(3);
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(0);
    expect(screen.getByRole('spinbutton', { name: 'Skeleton' })).toHaveValue(0);
    expect(getSummaryText()).toBe('Assigned: 3 / 3');
    expect(screen.getByRole('button', { name: 'Strike All' })).not.toBeDisabled();
  });

  it('assigns nothing when the current target is not among the creature targets', () => {
    render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={2}
        creatureTargets={['Goblin', 'Orc']}
        currentTargetName="Unknown"
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    // No "(Current)" marker on any target (positive leg pinned in mount test).
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(0);
    expect(screen.getByRole('spinbutton', { name: 'Orc' })).toHaveValue(0);
    expect(screen.queryByRole('spinbutton', { name: /\(Current\)/ })).not.toBeInTheDocument();
    expect(getSummaryText()).toBe('Assigned: 0 / 2');
    expect(screen.getByRole('button', { name: 'Strike All' })).toBeDisabled();
  });

  it('keeps manual edits when the auto-assign effect re-runs on a prop identity change', () => {
    const { rerender } = render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={3}
        creatureTargets={['Goblin', 'Orc']}
        currentTargetName="Orc"
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    // Auto-assign seated all 3 on Orc; the player moves every attack to
    // Goblin, leaving the current target at 0 (the clobber-prone shape).
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Goblin' }), { target: { value: '3' } });
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(3);
    expect(screen.getByRole('spinbutton', { name: 'Orc (Current)' })).toHaveValue(0);

    // A fresh creatureTargets array re-runs the auto-assign effect — the
    // has-any-assigned guard must NOT clobber the manual distribution back
    // onto the current target.
    rerender(
      <FlurryOfBlowsTargetPopup
        totalAttacks={3}
        creatureTargets={['Goblin', 'Orc']}
        currentTargetName="Orc"
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(3);
    expect(screen.getByRole('spinbutton', { name: 'Orc (Current)' })).toHaveValue(0);
    expect(getSummaryText()).toBe('Assigned: 3 / 3');
    expect(screen.getByRole('button', { name: 'Strike All' })).toBeEnabled();
  });

  it('tracks manual distribution in the summary and enables Strike All once all attacks are assigned', () => {
    render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={3}
        creatureTargets={['Goblin', 'Orc']}
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    const strikeAll = screen.getByRole('button', { name: 'Strike All' });
    expect(getSummaryText()).toBe('Assigned: 0 / 3');
    expect(strikeAll).toBeDisabled();

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Goblin' }), { target: { value: '2' } });
    expect(getSummaryText()).toBe('Assigned: 2 / 3');
    expect(strikeAll).toBeDisabled();

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Orc' }), { target: { value: '1' } });
    expect(getSummaryText()).toBe('Assigned: 3 / 3');
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(2);
    expect(screen.getByRole('spinbutton', { name: 'Orc' })).toHaveValue(1);
    expect(strikeAll).not.toBeDisabled();
  });

  it('caps a manual entry at totalAttacks and claws back over-allocation from later rows', () => {
    render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={2}
        creatureTargets={['Goblin', 'Orc', 'Skeleton']}
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    // An entry above totalAttacks is capped at the input itself.
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Goblin' }), { target: { value: '5' } });
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(2);
    expect(getSummaryText()).toBe('Assigned: 2 / 2');

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Goblin' }), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Orc' }), { target: { value: '1' } });
    expect(getSummaryText()).toBe('Assigned: 2 / 2');

    // Bumping Goblin to 2 overflows: excess is clawed back from later rows.
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Goblin' }), { target: { value: '2' } });
    expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toHaveValue(2);
    expect(screen.getByRole('spinbutton', { name: 'Orc' })).toHaveValue(0);
    expect(screen.getByRole('spinbutton', { name: 'Skeleton' })).toHaveValue(0);
    expect(getSummaryText()).toBe('Assigned: 2 / 2');
  });

  it('confirms with the exact distribution payload', () => {
    const onConfirm = vi.fn();
    render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={3}
        creatureTargets={['Goblin', 'Orc']}
        onConfirm={onConfirm}
        onSkip={vi.fn()}
      />
    );

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Goblin' }), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Orc' }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Strike All' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({
      distribution: { Goblin: 1, Orc: 2 },
    });
  });

  it('calls onSkip from the Cancel button and the Escape key', () => {
    const onSkip = vi.fn();
    render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={3}
        creatureTargets={['Goblin']}
        onConfirm={vi.fn()}
        onSkip={onSkip}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onSkip).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onSkip).toHaveBeenCalledTimes(2);
  });

  it('uses singular copy for a single attack and plural copy otherwise', () => {
    const { unmount } = render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={1}
        creatureTargets={['Goblin', 'Orc']}
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    // Copy lives across a <strong>, so pin its two text parts.
    expect(screen.getByText('Heightened Flurry of Blows')).toBeInTheDocument();
    expect(screen.getByText(/^— 1 Attack to Assign$/)).toBeInTheDocument();
    expect(screen.getByText(/Assign all 1 attack across targets:/)).toBeInTheDocument();
    expect(getSummaryText()).toBe('Assigned: 0 / 1');
    unmount();

    render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={3}
        creatureTargets={['Goblin']}
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    expect(screen.getByText(/^— 3 Attacks to Assign$/)).toBeInTheDocument();
    expect(screen.getByText(/Assign all 3 attacks across targets:/)).toBeInTheDocument();
  });

  it('renders no target inputs but keeps the plural copy and disabled confirm when targets are empty', () => {
    render(
      <FlurryOfBlowsTargetPopup
        totalAttacks={3}
        creatureTargets={[]}
        onConfirm={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
    expect(screen.getByText(/^— 3 Attacks to Assign$/)).toBeInTheDocument();
    expect(getSummaryText()).toBe('Assigned: 0 / 3');
    expect(screen.getByRole('button', { name: 'Strike All' })).toBeDisabled();
  });

  // ── Committed latch during dispatch (fixpass#547; the sibling templates are
  // fixpass#532's PolymorphSelectionModal and fixpass#536's
  // AnimalShapesSelectionModal latch tests): confirm dispatches onConfirm, and
  // the host handleFlurryOfBlowsConfirm (useModalHandlers.js) nulls
  // flurryOfBlowsModal FIRST (unmount-first) and only then awaits
  // applyFlurryOfBlows — the host's stale-closure `if (!flurryPayload) return`
  // guard cannot see the first dispatch, so a same-tick double-press
  // DOUBLE-APPLIES the flurry (double applyFlurryOfBlows). The latch HOLDS:
  // the unmount-first host leaves no settle observable from this instance to
  // release against (the component comment carries the full #519 per-member
  // reject assessment).
  describe('Committed latch during dispatch', () => {
    it('same-tick double-press on Strike All dispatches once, commits both footer faces inert, and holds', () => {
      const onConfirm = vi.fn();
      render(
        <FlurryOfBlowsTargetPopup
          totalAttacks={3}
          creatureTargets={['Goblin', 'Orc']}
          currentTargetName="Orc"
          onConfirm={onConfirm}
          onSkip={vi.fn()}
        />
      );

      expect(screen.getByRole('button', { name: 'Strike All' })).toBeEnabled();

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state — the ref latch is the only guard in this window.
      // Mutant-discriminating against a disabled-attribute-only fix: without
      // the ref guard the second click re-dispatches (times(2)).
      act(() => {
        const btn = screen.getByRole('button', { name: 'Strike All' });
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith({
        distribution: { Goblin: 0, Orc: 3 },
      });

      // Committed face: both footer faces inert for the whole pending window
      // plus the family committed-note (the distribution rows stay — the host
      // owns the unmount).
      expect(screen.getByRole('button', { name: 'Strike All' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the pending window — jsdom fires click even
      // on the disabled button (#528 harness nuance), so this leg bites the
      // ref latch itself: still no second dispatch, and the held latch survives
      // the flush (the host unmount is outside this island): the committed
      // face is the terminal truth.
      fireEvent.click(screen.getByRole('button', { name: 'Strike All' }));
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });
  });
});

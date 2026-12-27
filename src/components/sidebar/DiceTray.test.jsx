// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:57:30
/* Lane: DiceTray UI behavior only.
 * Sibling lanes (not re-asserted here): decorative-glyph textContent leaks in
 * DiceTray.glyph-leak.test.jsx; the 3D stage wiring (log-on-settle, no
 * auto-hide) in Sidebar.dice-tray-log.test.jsx; the stage's own contract in
 * dice-roller/DiceStage.test.jsx; dice-engine math in the services/dice
 * tests. The value is NOT rolled by the tray — the 3D stage throws the die,
 * picks the engraved face and reports the settled value (d100 = percentile
 * pair), so the tray's whole contract is: discoverable die buttons, and each
 * click reports exactly { label }. */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import DiceTray from './DiceTray.jsx';

// Standard dice set the tray must expose (mirrors DiceTray's dice list).
const DICE = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

describe('DiceTray', () => {
  it('renders exactly one button per standard die, reachable by title and accessible name, each showing its label', () => {
    const { container } = render(<DiceTray />);
    // Complete set, no extras.
    expect(container.querySelectorAll('button')).toHaveLength(DICE.length);
    for (const label of DICE) {
      // Discoverable by BOTH affordances — and they resolve to the same button.
      expect(screen.getByTitle(`Roll ${label}`)).toBe(
        screen.getByRole('button', { name: `Roll ${label}` })
      );
      // The die's label is its visible text.
      expect(screen.getByRole('button', { name: `Roll ${label}` })).toHaveTextContent(label);
    }
  });

  it('clicking each die once reports exactly { label } to onRoll — the tray computes no value itself', () => {
    const onRoll = vi.fn();
    render(<DiceTray onRoll={onRoll} />);
    DICE.forEach((label) => {
      fireEvent.click(screen.getByRole('button', { name: `Roll ${label}` }));
    });
    // Exactly one call per click — any double-fire would shift the sequence.
    expect(onRoll).toHaveBeenCalledTimes(DICE.length);
    // Pin the wiring per die: the dN button must report dN, and the payload is
    // EXACTLY { label } — no value, no extras: the 3D stage owns the roll.
    DICE.forEach((label, i) => {
      expect(onRoll).toHaveBeenNthCalledWith(i + 1, { label });
    });
  });
});

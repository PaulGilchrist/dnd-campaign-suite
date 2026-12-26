// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* Lane: DiceTray UI behavior only.
 * Sibling lanes (not re-asserted here): decorative-glyph textContent leaks in
 * DiceTray.glyph-leak.test.jsx; the 3D stage wiring (log-on-settle, no
 * auto-hide) in Sidebar.dice-tray-log.test.jsx; the stage's own contract in
 * dice-roller/DiceStage.test.jsx; dice-engine math in the services/dice
 * tests. The value is NOT rolled by the tray anymore — the 3D stage throws
 * the die, picks the engraved face and reports the settled value (d100 =
 * percentile pair). */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import DiceTray from './DiceTray.jsx';

// Standard dice set the tray must expose (mirrors DiceTray's dice list).
const DICE = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DiceTray', () => {
  it('renders exactly one button per standard die, named "Roll dN" by title, aria-label, and text', () => {
    const { container } = render(<DiceTray />);
    // Complete set, no extras.
    expect(container.querySelectorAll('.dice-tray button')).toHaveLength(DICE.length);
    for (const label of DICE) {
      // Reachable by both affordances, and each carries its die label as text.
      expect(screen.getByTitle(`Roll ${label}`)).toHaveTextContent(label);
      expect(screen.getByRole('button', { name: `Roll ${label}` })).toHaveTextContent(label);
    }
  });

  it('clicking each die reports { label } to onRoll — the value is rolled by the 3D stage', () => {
    const onRoll = vi.fn();
    render(<DiceTray onRoll={onRoll} />);
    DICE.forEach((label, i) => {
      fireEvent.click(screen.getByRole('button', { name: `Roll ${label}` }));
      // Pin the wiring: the dN button must report dN, not just any die.
      expect(onRoll).toHaveBeenNthCalledWith(i + 1, { label });
    });
  });

  it('the tray rolls NOTHING itself — one click fires onRoll exactly once', () => {
    const onRoll = vi.fn();
    render(<DiceTray onRoll={onRoll} />);
    fireEvent.click(screen.getByRole('button', { name: 'Roll d20' }));
    expect(onRoll).toHaveBeenCalledTimes(1);
  });
});
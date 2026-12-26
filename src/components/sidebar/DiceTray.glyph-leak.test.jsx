// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/* Lane: dice-tray decorative-glyph textContent leak (backlog 2026-11-12 QR).
 * The SVG <text> digit glyphs used to concatenate into every .dice-btn
 * textContent ("4d4", "%d100"...), polluting body-text dumps. Fix: digits
 * moved out of the DOM into CSS generated content, and every decorative svg
 * is aria-hidden="true" focusable="false". Not re-asserted here: accessible
 * names ("Roll dN") and the click wiring — DiceTray.test.jsx. */
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import DiceTray from './DiceTray.jsx';

const LABELS = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

describe('DiceTray glyph leak', () => {
  it('each .dice-btn textContent is EXACTLY its die label (no digit/% glyph leak)', () => {
    const { container } = render(<DiceTray />);
    const buttons = [...container.querySelectorAll('.dice-btn')];
    expect(buttons).toHaveLength(LABELS.length);
    buttons.forEach((button, i) => {
      expect(button.textContent.trim(), `button ${i} textContent`).toBe(LABELS[i]);
    });
  });

  it('every decorative svg is aria-hidden and unfocusable, with no <text> glyphs left', () => {
    const { container } = render(<DiceTray />);
    const svgs = [...container.querySelectorAll('svg')];
    // Guard against a vacuous pass if the svgs ever disappear.
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) {
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('focusable')).toBe('false');
    }
    // The glyph source (<text> nodes) is gone: nothing can leak into text
    // even if aria conventions are later stripped.
    expect(container.querySelectorAll('svg text')).toHaveLength(0);
    // fa-solid die icons (d6/d20) keep the repo aria-hidden convention.
    const icons = [...container.querySelectorAll('i.fa-solid')];
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) {
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    }
  });
});

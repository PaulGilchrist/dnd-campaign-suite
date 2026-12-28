// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:37:39
// F7 (visual audit) print-law fix, folded into the Item 4 print pass: the
// header TV chip is screen chrome — the Exit floater already carries
// .no-print, the toggle must not out-print it. The companion light-face law
// for the TV board itself lives in Initiative.css's @media print lane
// (paper verdict proved live with page.pdf() in the Item 4 run report).
// Not covered here on purpose: click → onToggle wiring and aria-pressed
// truth against the real hook — pinned at integration level in
// Initiative.tv.test.jsx (TV toggle switches/persists/broadcasts).
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TvToggleButton from './TvToggleButton.jsx';

describe('TvToggleButton', () => {
  it('carries .no-print so the chip never prints (F7)', () => {
    render(<TvToggleButton tvMode={false} onToggle={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'TV' });
    expect(btn.className).toContain('no-print');
    expect(btn.className).toContain('tv-toggle-button');
  });

  it('puts tv-toggle-on on the TV-ON face only, and aria-pressed mirrors it', () => {
    const { rerender } = render(<TvToggleButton tvMode onToggle={vi.fn()} />);
    expect(screen.getByRole('button', { pressed: true }).className).toContain('tv-toggle-on');

    rerender(<TvToggleButton tvMode={false} onToggle={vi.fn()} />);
    expect(screen.getByRole('button', { pressed: false }).className).not.toContain('tv-toggle-on');
  });
});

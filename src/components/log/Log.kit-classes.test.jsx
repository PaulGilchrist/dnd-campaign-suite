// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
//
// .ct-* design-kit convergence (tranche 2): Log view chrome rides the shared
// App.css kit. OWNED HERE (unique) — the DOM-observable kit-class contracts:
//   - view root carries .ct-container and is the ONLY
//     [data-testid="campaign-log-view"] node (e2e probe contract);
//   - composer post button rides .ct-btn .ct-btn-primary alongside its pinned
//     .log-add-btn locator token (title/aria byte-copy law untouched);
//   - loading/empty faces ride .ct-empty-state — presence + exact copy are
//     owned by LogEntryRendering.test.jsx, not duplicated here;
//   - the filter "Clear filters" and "Load older entries" buttons ride
//     .ct-btn .ct-btn-sm and carry no retired bespoke class names
//     (.log-filter-clear / .log-load-older-btn).
// Behaviour pins (author census, filters, disabled gates, render window) stay
// in LogToolbar.test.jsx / LogFilters.test.jsx — do not duplicate them here.

import { fireEvent, screen } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { q, setup, beforeEachSetup, note } from './log-test-utils.jsx';
import { LOG_WINDOW_SIZE } from './log-utils.js';

import Log from './Log.jsx';

describe('Log .ct-* kit classes (tranche 2 convergence)', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  it('view root carries the kit scoping container and the sole stable testid', () => {
    setup(Log, []);
    const root = q('.log-view');
    expect(root).toHaveClass('ct-container');
    // Stable container hook (improvement XY 2026-11-23): the Log root is the
    // ONLY [data-testid="campaign-log-view"] node in the view — e2e probes
    // count exactly one here and zero on other views.
    expect(root).toHaveAttribute('data-testid', 'campaign-log-view');
    expect(document.querySelectorAll('[data-testid="campaign-log-view"]')).toHaveLength(1);
  });

  it('composer post button rides ct-btn ct-btn-primary alongside the pinned token', () => {
    setup(Log, []);
    const post = q('.log-add-btn');
    expect(post).toHaveClass('ct-btn', 'ct-btn-primary');
    // Pinned byte-copy law: composer face unchanged by the convergence.
    expect(post).toHaveAttribute('title', 'Post note');
    expect(post).toHaveAttribute('aria-label', 'Post note');
    // F12 (Item 7): the unlabeled `+` became a labeled primary — the visible
    // verb text carries the pinned copy too.
    expect(post.textContent).toContain('Post');
  });

  it('loading and empty faces ride ct-empty-state', () => {
    // Face presence + exact copy are pinned in LogEntryRendering.test.jsx;
    // only the kit tier is owned here.
    setup(Log, [], false);
    expect(q('.log-loading')).toHaveClass('ct-empty-state');

    setup(Log, [], true);
    expect(q('.log-empty')).toHaveClass('ct-empty-state');
  });

  it('filter clear button rides the kit tier and carries no retired bespoke class', () => {
    setup(Log, [note()]);
    fireEvent.change(q('#log-filter-text'), { target: { value: 'no-such-text' } });
    const clear = screen.getByRole('button', { name: /clear filters/i });
    expect(clear).toHaveClass('ct-btn', 'ct-btn-sm');
    expect(clear).not.toHaveClass('log-filter-clear');
  });

  it('load-older button rides the kit tier and carries no retired bespoke class', () => {
    const many = Array.from({ length: LOG_WINDOW_SIZE + 1 }, (_, i) => note({ id: `n${i}` }));
    setup(Log, many);
    const btn = screen.getByRole('button', { name: /load older/i });
    expect(btn).toHaveClass('ct-btn', 'ct-btn-sm');
    expect(btn).not.toHaveClass('log-load-older-btn');
  });
});

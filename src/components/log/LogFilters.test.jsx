// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// FILTER/WINDOW lane — Log.jsx client-side filter toolbar (accessible controls,
// facet narrowing + AND-combination, dirty Clear button, empty-match state),
// the contextual Roll type sub-facet, and render-window capping. The pure
// filter helpers (filterLogEntries/getRollTypeOptions/formatEntryTypeLabel)
// are pinned in log-utils.test.js; the composer "Post as:" author census lives
// in LogToolbar.test.jsx; entry content lanes stay in their family files.

import { screen, fireEvent, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { q, setup, note, roll, spell, beforeEachSetup } from './log-test-utils.jsx';
import { LOG_WINDOW_SIZE } from './log-utils.js';

import Log from './Log.jsx';

// Unique ids per generated batch (factories reuse fixed ids → duplicate keys).
const many = (n, factory, offset = 0) =>
  Array.from({ length: n }, (_, i) => factory({ id: `${offset}-e${i}`, noteText: `Filler ${i}`, characterName: 'Frodo' }));

const renderedEntries = () => document.querySelectorAll('.log-entries .log-entry');

describe('Log filter toolbar', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  it('renders accessible filter controls with data-derived options, and no Clear button while clean', () => {
    setup(Log, [note(), roll(), spell()]);
    expect(q('.log-filters')).toBeInTheDocument();
    expect(screen.getByLabelText('Search')).toBeInTheDocument();
    const typeSelect = screen.getByLabelText('Type');
    const charSelect = screen.getByLabelText('Character');
    // Type options are driven by the types actually present (plus All),
    // humanized with the shared label format.
    expect(within(typeSelect).getAllByRole('option').map(o => o.value))
      .toEqual(['', 'note', 'roll', 'spell']);
    expect(within(typeSelect).getAllByRole('option').map(o => o.textContent))
      .toEqual(['All types', 'Note', 'Roll', 'Spell']);
    expect(within(charSelect).getAllByRole('option').map(o => o.textContent)[0])
      .toBe('All characters');
    // A clean bar offers nothing to clear.
    expect(screen.queryByRole('button', { name: /clear filters/i })).not.toBeInTheDocument();
  });

  it('hides the filter bar entirely on an empty log', () => {
    setup(Log, []);
    expect(q('.log-filters')).not.toBeInTheDocument();
  });

  it('each facet narrows the list, facets AND-combine, and a no-match search shows the empty state', () => {
    setup(Log, [
      note({ id: 'n1', characterName: 'Frodo', noteText: 'Found a ring' }),
      note({ id: 'n2', characterName: 'Aragorn', noteText: 'Found a ring' }),
      roll({ id: 'r1', characterName: 'Frodo' }),
    ]);
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'note' } });
    expect(renderedEntries()).toHaveLength(2); // the roll row drops out
    // Any active facet marks the bar dirty.
    expect(screen.getByRole('button', { name: /clear filters/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Character'), { target: { value: 'Frodo' } });
    const narrowed = renderedEntries();
    expect(narrowed).toHaveLength(1); // AND: Aragorn's identical note drops out
    expect(narrowed[0].textContent).toContain('Frodo');

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'RING' } });
    expect(renderedEntries()).toHaveLength(1); // case-insensitive match keeps it

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'no-such-text' } });
    expect(renderedEntries()).toHaveLength(0);
    expect(q('.log-empty').textContent).toContain('No entries match the current filters');
  });
});

describe('Log Roll type sub-facet', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  const varied = () => [
    note({ id: 'n1' }),
    roll({ id: 'r1', rollType: 'attack', name: 'LS Attack' }),
    roll({ id: 'r2', rollType: 'damage', name: 'Crush', noteText: undefined }),
    roll({ id: 'r3', rollType: 'save-fireball', name: 'Fireball Save', noteText: undefined }),
    roll({ id: 'r4', rollType: undefined, name: 'Dice Tray', noteText: undefined }),
  ];

  it('is hidden until Type=Roll, then appears with derived, humanized, sorted options', () => {
    setup(Log, varied());
    expect(screen.queryByLabelText('Roll type')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'roll' } });
    const rollSelect = screen.getByLabelText('Roll type');
    // Options derived from the rollType values present on type:'roll' entries
    // (dynamic save-<spell-slug> included), sorted, humanized; entries lacking
    // rollType add no option.
    const options = within(rollSelect).getAllByRole('option');
    expect(options.map(o => o.value)).toEqual(['', 'attack', 'damage', 'save-fireball']);
    expect(options.map(o => o.textContent)).toEqual(
      ['All roll types', 'Attack', 'Damage', 'Save Fireball']
    );
    expect(rollSelect).toHaveValue('');
  });

  it('switching Type away hides the sub-facet and discards its narrowing; returning to Roll starts clean', () => {
    setup(Log, varied());
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'roll' } });
    fireEvent.change(screen.getByLabelText('Roll type'), { target: { value: 'damage' } });
    expect(renderedEntries()).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'note' } });
    expect(screen.queryByLabelText('Roll type')).not.toBeInTheDocument(); // hidden off-Roll
    expect(renderedEntries()).toHaveLength(1); // the one note, un-narrowed
    // Rolling back shows the sub-facet cleared, listing every roll again
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'roll' } });
    expect(screen.getByLabelText('Roll type')).toHaveValue('');
    expect(renderedEntries()).toHaveLength(4);
  });

  it('narrowing a rollType AND-combines with the Type facet and updates the count line', () => {
    setup(Log, varied());
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'roll' } });
    expect(renderedEntries()).toHaveLength(4);
    expect(q('.log-filter-count').textContent).toContain('Showing 4 of 4 (of 5 total)');
    fireEvent.change(screen.getByLabelText('Roll type'), { target: { value: 'save-fireball' } });
    const entries = renderedEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].textContent).toContain('Fireball Save');
    expect(q('.log-filter-count').textContent).toContain('Showing 1 of 1 (of 5 total)');
    // All roll types keeps roll entries lacking a rollType field
    fireEvent.change(screen.getByLabelText('Roll type'), { target: { value: '' } });
    expect(renderedEntries()).toHaveLength(4);
  });

  it('Clear filters resets all four facets and the dirty button disappears', () => {
    setup(Log, varied());
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'save' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'roll' } });
    fireEvent.change(screen.getByLabelText('Roll type'), { target: { value: 'save-fireball' } });
    expect(renderedEntries()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /clear filters/i }));
    expect(renderedEntries()).toHaveLength(5);
    expect(screen.getByLabelText('Search')).toHaveValue('');
    expect(screen.getByLabelText('Type')).toHaveValue('');
    expect(screen.getByLabelText('Character')).toHaveValue('');
    expect(screen.queryByLabelText('Roll type')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /clear filters/i })).not.toBeInTheDocument();
  });
});

describe('Log render window', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  it('caps initial render at LOG_WINDOW_SIZE; Load older extends it until every entry is visible', () => {
    const total = LOG_WINDOW_SIZE + 50;
    setup(Log, many(total, note));
    expect(renderedEntries()).toHaveLength(LOG_WINDOW_SIZE);
    fireEvent.click(screen.getByRole('button', { name: /load older/i }));
    expect(renderedEntries()).toHaveLength(total);
    expect(screen.queryByRole('button', { name: /load older/i })).not.toBeInTheDocument();
  });

  it('applies the cap to the FILTERED list, not the raw log', () => {
    const older = many(LOG_WINDOW_SIZE * 2, roll, 0).map((e, i) => ({ ...e, noteText: undefined, name: `Roll ${i}` }));
    const newer = many(LOG_WINDOW_SIZE, note, 1);
    setup(Log, [...older, ...newer]); // notes are newest → top of the list
    // Unfiltered: capped at window, button present
    expect(renderedEntries()).toHaveLength(LOG_WINDOW_SIZE);
    // Filtering to notes (exactly fits the window) drops the button entirely
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'note' } });
    expect(renderedEntries()).toHaveLength(LOG_WINDOW_SIZE);
    expect(document.querySelectorAll('.log-entry.log-roll')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /load older/i })).not.toBeInTheDocument();
  });

  it('changing a filter resets the window back to the base size', () => {
    const total = LOG_WINDOW_SIZE + 50;
    setup(Log, many(total, note));
    fireEvent.click(screen.getByRole('button', { name: /load older/i }));
    expect(renderedEntries()).toHaveLength(total);
    // All entries match "Filler", but the window must reset on filter change
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'Filler' } });
    expect(renderedEntries()).toHaveLength(LOG_WINDOW_SIZE);
    expect(screen.getByRole('button', { name: /load older/i })).toBeInTheDocument();
  });
});
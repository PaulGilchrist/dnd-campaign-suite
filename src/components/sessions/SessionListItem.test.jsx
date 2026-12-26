// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import SessionListItem from './SessionListItem.jsx';
import { emptyLinks } from '../../services/campaign/sessionPlannerUtils.js';

const makeSession = (overrides = {}) => ({
  name: 'Cave Raid',
  date: '',
  status: 'planned',
  summary: '',
  notes: '',
  links: emptyLinks(),
  contingencies: [],
  checklist: [],
  ...overrides,
});

function renderRow(session) {
  const onEdit = vi.fn();
  const { container } = render(<SessionListItem session={session} onEdit={onEdit} />);
  return { container, onEdit };
}

describe('SessionListItem — notes indicator dot', () => {
  it('shows an accessible notes dot for non-empty notes and passes its clicks to the row', () => {
    const { container, onEdit } = renderRow(makeSession({ notes: 'Secret DM hints' }));
    const dot = container.querySelector('.sessions-list-notes');
    expect(dot).not.toBeNull();
    expect(dot.querySelector('i').className).toContain('fa-note-sticky');
    expect(dot).toHaveAttribute('title', 'Has notes');
    expect(dot).toHaveAttribute('aria-label', 'Has notes');
    // The dot is a passive signal — never a button of its own — but the
    // click bubbles to the row, so the dot area still opens the editor.
    expect(container.querySelectorAll('button')).toHaveLength(0);
    fireEvent.click(dot);
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cave Raid' }));
  });

  it('renders no indicator when notes are empty', () => {
    // The hasNotes truth table (whitespace, undefined, non-strings) is pinned
    // in sessionPlannerUtils.test.js; here one falsy shape proves the
    // component's conditional branch omits the dot.
    const { container } = renderRow(makeSession({ notes: '' }));
    expect(container.querySelector('.sessions-list-notes')).toBeNull();
  });

  it('keeps notes private: the row shows the summary preview, never the notes text', () => {
    const { container } = renderRow(makeSession({
      summary: 'The party delves deep',
      notes: 'Secret DM hints',
    }));
    expect(container.querySelector('.ct-list-preview').textContent).toBe('The party delves deep');
    expect(container.textContent).not.toContain('Secret DM hints');
  });
});

describe('SessionListItem — AI draft badge wiring', () => {
  it('badges draft rows and never badge approved ones', () => {
    const { container: drafted } = renderRow(makeSession({ draft: true }));
    expect(drafted.querySelector('.ct-draft-flag')).toHaveTextContent('draft');

    const { container: live } = renderRow(makeSession());
    expect(live.querySelector('.ct-draft-flag')).toBeNull();
  });
});

describe('SessionListItem — keyboard activation (role="button" contract)', () => {
  it.each([
    ['Enter', false],
    [' ', true],
  ])('pressing %j opens the editor exactly once (scroll suppression: %s)', (key, suppressesDefault) => {
    const { container, onEdit } = renderRow(makeSession());
    const row = container.querySelector('.ct-list-item');
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    row.dispatchEvent(event);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cave Raid' }));
    if (suppressesDefault) {
      // Triage head #3 (2026-12-18): Space's browser page-scroll default must
      // be suppressed so a focused row opens the editor without scrolling.
      expect(event.defaultPrevented).toBe(true);
    }
  });
});

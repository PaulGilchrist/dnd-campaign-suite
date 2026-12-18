// @maintained-by-ai 2026-12-12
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
  it('signals non-empty notes with an accessible, non-interactive dot', () => {
    const { container } = renderRow(makeSession({ notes: 'Secret DM hints' }));
    const dot = container.querySelector('.sessions-list-notes');
    expect(dot).not.toBeNull();
    expect(dot.querySelector('i').className).toContain('fa-note-sticky');
    expect(dot).toHaveAttribute('title', 'Has notes');
    expect(dot).toHaveAttribute('aria-label', 'Has notes');
    // The dot is a passive signal — the row stays the only interactive element.
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it.each([
    ['an empty notes string', ''],
    ['whitespace-only notes', '   \n\t '],
    ['a row missing the notes key', undefined],
  ])('renders no indicator for %s', (_label, notes) => {
    const session = makeSession({ notes });
    if (notes === undefined) delete session.notes;
    const { container } = renderRow(session);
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

  it('clicking the dot still opens the editor (click bubbles to the row)', () => {
    const { container, onEdit } = renderRow(makeSession({ notes: 'Secret DM hints' }));
    fireEvent.click(container.querySelector('.sessions-list-notes'));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cave Raid' }));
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
  // Triage head #3 (2026-12-18): Space on a focused row must open the editor
  // WITHOUT the browser's page-scroll default riding along.
  it('Space opens the editor exactly once, preventDefault-ed (no page scroll)', () => {
    const { container, onEdit } = renderRow(makeSession());
    const row = container.querySelector('.ct-list-item');
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    row.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cave Raid' }));
  });

  it('Enter opens the editor exactly once', () => {
    const { container, onEdit } = renderRow(makeSession());
    const row = container.querySelector('.ct-list-item');
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    row.dispatchEvent(event);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cave Raid' }));
  });
});
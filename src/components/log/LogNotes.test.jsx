// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// NOTE lane — canonical home for note entry CONTENT (incl. the session-stamp
// conditional) AND the compose DISPATCH lane: exact producer-shaped payloads
// at the addEntry seam, dispatched under a real author name. Transport
// (useLog/addEntry) is mocked at its seam: we pin the FULL dispatched payload,
// never objectContaining, and count dispatches (short-circuit-0 leak watch).
// Timestamps use the house log-time presence regex, not fixed-byte claims.
//
// Not owned here (shed 2026-11-28 trim):
//  - Toolbar composer/author/type-select PRESENCE, grouped census, visitor
//    faces, and the zero-character disabled composer + hint: LogToolbar.test.jsx.
//  - Narrative row CONTENT rendering: LogNarrative.test.jsx.
//  - The .log-note routing marker byte: LogEntryRendering.test.jsx.
//  - Narrative-vs-note lane-voice COPY (placeholder/title/aria following
//    composeType) is owned here; a visitor's copy pin was dropped as
//    derivation-duplicate — copy is a pure function of composeType and the
//    type select is GM-only, so a visitor cannot reach the narrative face.
//
// 2026-11-21 author-authority law: Anonymous dispatch is DEAD — every compose
// payload names a real author (GM default on localhost, first player on a
// visitor tab). Narrative dispatch (GM type select) is owned here too.
// 2026-11-28: GM-default click dispatch trimmed as verbatim-duplicate of the
// Ctrl+Enter default-GM payload pin; disabled-click/whitespace short-circuits
// consolidated — the trim guard is proven on the KEYBOARD lane (a typed
// whitespace note re-enables the button's gate input, so Ctrl+Enter is the
// lane where `!noteText.trim()` actually decides), while the click-lane 0 is
// structural (disabled button).

import { screen, fireEvent, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { q, setup, note, beforeEachSetup, mockAddEntry, mockState } from './log-test-utils.jsx';

import Log from './Log.jsx';

const textarea = () => screen.getByPlaceholderText('Add a note to the log...');
const authorSelect = () => screen.getByLabelText('Post as:');
const typeSelect = () => screen.getByLabelText('As:');

describe('Log notes', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  // ── NOTE ENTRY CONTENT (canonical home) ──
  it('renders note entry with exact author, verbatim text, time, and comment icon', () => {
    setup(Log, [note({ characterName: 'Gandalf', noteText: 'Light!', timestamp: 1700000000000 })]);
    expect(q('.log-entry.log-note')).toBeInTheDocument();
    expect(q('.log-note-text').textContent).toBe('Light!');
    expect(q('.log-note .log-character').textContent).toBe('Gandalf');
    expect(q('.log-note .log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(q('.log-note i.fa-comment-dots')).toBeInTheDocument();
  });

  it('renders the active-session badge only when the row carries a session stamp', () => {
    setup(Log, [
      note({ id: 's1', characterName: 'Frodo', session: 'Session 3 — The Long Dark' }),
      note({ id: 's2', characterName: 'Aragorn', session: null }),
    ]);
    const badges = document.querySelectorAll('.log-entry-session');
    expect(badges).toHaveLength(1);
    expect(badges[0].textContent).toBe('Session 3 — The Long Dark');
  });

  // ── ADD-NOTE DISPATCH (author-authority law: a real name on every row) ──
  it('submits exact payload with trimmed text and selected author, then clears the textarea', async () => {
    setup(Log, []);
    fireEvent.change(textarea(), { target: { value: ' Hello ' } });
    fireEvent.change(authorSelect(), { target: { value: 'Aragorn' } });
    fireEvent.click(q('.log-add-btn'));
    await vi.waitFor(() => {
      // settle past the awaited addEntry so the post-submit clear is observed in act
      expect(mockAddEntry).toHaveBeenCalledTimes(1);
      expect(textarea()).toHaveValue('');
    });
    expect(mockAddEntry).toHaveBeenCalledWith({ type: 'note', characterName: 'Aragorn', noteText: 'Hello' });
  });

  it('visitor dispatches under the selected player only — no GM/Anonymous voice exists on a visitor tab', async () => {
    setup(Log, [], true, undefined, false);
    fireEvent.change(textarea(), { target: { value: 'by the fire' } });
    fireEvent.change(authorSelect(), { target: { value: 'Aragorn' } });
    fireEvent.click(q('.log-add-btn'));
    await vi.waitFor(() => {
      expect(mockAddEntry).toHaveBeenCalledWith({ type: 'note', characterName: 'Aragorn', noteText: 'by the fire' });
    });
  });

  it('GM posting as an Initiative-group creature dispatches under that monster name', async () => {
    mockState.combatSummary = { creatures: [{ name: 'Goblin' }] };
    setup(Log, []);
    await vi.waitFor(() => {
      expect(within(authorSelect()).getByRole('option', { name: 'Goblin' })).toBeInTheDocument();
    });
    fireEvent.change(authorSelect(), { target: { value: 'Goblin' } });
    fireEvent.change(textarea(), { target: { value: 'Goblin talks' } });
    fireEvent.click(q('.log-add-btn'));
    await vi.waitFor(() => {
      expect(mockAddEntry).toHaveBeenCalledWith({ type: 'note', characterName: 'Goblin', noteText: 'Goblin talks' });
    });
  });

  // ── NARRATIVE DISPATCH (GM type select, canonical `description` field) ──
  it('GM narrative face dispatches exact payload with type narrative and trimmed description text', async () => {
    setup(Log, []);
    fireEvent.change(typeSelect(), { target: { value: 'narrative' } });
    fireEvent.change(screen.getByPlaceholderText('Add to the story...'), { target: { value: ' The gate groans open. ' } });
    fireEvent.click(q('.log-add-btn'));
    await vi.waitFor(() => {
      expect(mockAddEntry).toHaveBeenCalledTimes(1);
    });
    expect(mockAddEntry).toHaveBeenCalledWith({ type: 'narrative', characterName: 'GM', description: 'The gate groans open.' });
  });

  // ── COMPOSER LANE COPY + ACCESSIBLE NAME (follow composeType both ways) ──
  it('composer copy and Post-button name switch to story-voice on Narrative and back to note-voice on Note', () => {
    setup(Log, []);
    const noteArea = textarea();
    expect(noteArea).toHaveAttribute('placeholder', 'Add a note to the log...');
    let btn = q('.log-add-btn');
    expect(btn).toHaveAttribute('title', 'Post note');
    expect(btn).toHaveAttribute('aria-label', 'Post note');

    fireEvent.change(typeSelect(), { target: { value: 'narrative' } });
    const storyArea = screen.getByPlaceholderText('Add to the story...');
    expect(storyArea).toBeInTheDocument();
    expect(noteArea).toBe(storyArea); // same element, placeholder attribute swapped
    btn = q('.log-add-btn');
    expect(btn).toHaveAttribute('title', 'Post narrative');
    expect(btn).toHaveAttribute('aria-label', 'Post narrative');

    fireEvent.change(typeSelect(), { target: { value: 'note' } });
    expect(textarea()).toHaveAttribute('placeholder', 'Add a note to the log...');
    btn = q('.log-add-btn');
    expect(btn).toHaveAttribute('title', 'Post note');
    expect(btn).toHaveAttribute('aria-label', 'Post note');
  });

  // ── SHORT-CIRCUITS + DISABLE-UNTIL-VALID (`.ct-*` Save canon) ──
  it('whitespace-only note short-circuits on the keyboard lane: zero dispatches, draft preserved', () => {
    // Ctrl+Enter bypasses the button's disabled gate, so this is the lane that
    // really proves the `!noteText.trim()` guard in handleAddNote.
    setup(Log, []);
    fireEvent.change(textarea(), { target: { value: '   ' } });
    fireEvent.keyDown(textarea(), { key: 'Enter', ctrlKey: true });
    expect(mockAddEntry).not.toHaveBeenCalled();
    expect(textarea()).toHaveValue('   ');
  });

  it('post button is disabled until the draft has non-whitespace text', () => {
    setup(Log, []);
    const btn = q('.log-add-btn');
    expect(btn).toBeDisabled();
    fireEvent.change(textarea(), { target: { value: '   ' } });
    expect(btn).toBeDisabled();
    fireEvent.change(textarea(), { target: { value: 'note' } });
    expect(btn).not.toBeDisabled();
    fireEvent.change(textarea(), { target: { value: '' } });
    expect(btn).toBeDisabled();
  });

  it('plain Enter never submits; Ctrl+Enter submits exact payload as the default GM author', async () => {
    setup(Log, []);
    const box = textarea();
    fireEvent.change(box, { target: { value: 'x' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(mockAddEntry).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
    await vi.waitFor(() => {
      expect(mockAddEntry).toHaveBeenCalledTimes(1);
    });
    expect(mockAddEntry).toHaveBeenCalledWith({ type: 'note', characterName: 'GM', noteText: 'x' });
  });
});

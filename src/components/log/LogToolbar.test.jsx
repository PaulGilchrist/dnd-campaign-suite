// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// TOOLBAR lane — Log.jsx toolbar + composer PRESENCE contracts: heading,
// composer chrome, and the author census (grouping/dedup/default faces by
// origin). Not owned here: dispatch payloads/short-circuits/copy (#885
// LogNotes), entry rendering + containers (#876-#887, pins at
// LogEntryRendering.test.jsx), entry routing (#879), the filter bar and
// render window (LogFilters.test.jsx).
//
// 2026-11-21 author-authority law (owner ruling): no Anonymous in the compose
// lane. GM tab census = ['GM', ...players, ...initiative creatures] defaulting
// to 'GM'; visitor census = players only (no GM select, no Note|Narrative
// type select); a visitor in a character-less campaign gets a disabled
// composer + hint instead of an anonymous voice.
// 2026-11-21 grouping improvement (owner ruling): on the GM tab the census
// renders THREE labeled optgroups — GM / Characters / Initiative — with empty
// groups omitted and Initiative deduped against the roster; a monster spawned
// into initiative appears ONLY under Initiative. A visitor tab stays FLAT:
// zero optgroups, roster options only (TargetSelect.jsx conditional-group
// idiom).
//
// 2026-12-25 trim: the standalone type-select test consolidated into the GM
// composer test (its default-to-Note is also behaviorally pinned by the
// LogNotes note-dispatch payload); duplicate flat-option assertions dropped
// where groupCensus already proves the same options AND their group
// structure; the composer-presence test no longer re-pins button/textarea
// presence that the LogNotes dispatch tests already prove by using them.

import { screen, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { setup, beforeEachSetup, mockState } from './log-test-utils.jsx';

import Log from './Log.jsx';

const authorSelect = () => screen.getByLabelText('Post as:');
const typeSelect = () => screen.getByLabelText('As:');
const groupCensus = () =>
  [...authorSelect().querySelectorAll('optgroup')].map(g => [g.label, [...g.querySelectorAll('option')].map(o => o.textContent)]);
const flatOptions = () => within(authorSelect()).getAllByRole('option').map(o => o.textContent);
const postBtn = () => screen.getByRole('button', { name: 'Post note' });

describe('Log toolbar', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  it('GM tab: composer chrome present, census defaults to GM under GM/Characters groups, type select defaults to Note', () => {
    setup(Log, []);
    expect(screen.getByRole('heading', { name: 'Log' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Add a note to the log...')).toBeInTheDocument();
    expect(authorSelect()).toHaveValue('GM');
    expect(groupCensus()).toEqual([
      ['GM', ['GM']],
      ['Characters', ['Frodo', 'Aragorn']]
    ]);
    expect(typeSelect()).toHaveValue('note');
  });

  it('GM tab: initiative creatures join under an Initiative group, deduped against the roster', async () => {
    mockState.combatSummary = { creatures: [{ name: 'Goblin' }, { name: 'Orc' }, { name: 'Frodo' }] };
    setup(Log, []);
    // Frodo appears ONLY under Characters — the roster name is not duplicated
    // as a monster-tier option.
    await vi.waitFor(() => {
      expect(groupCensus()).toEqual([
        ['GM', ['GM']],
        ['Characters', ['Frodo', 'Aragorn']],
        ['Initiative', ['Goblin', 'Orc']]
      ]);
    });
  });

  it('visitor: flat census even with initiative creatures — players only, no GM, no type select', () => {
    // A live combatSummary must NOT leak monster options or optgroup chrome
    // onto the visitor tab (the creature lane is GM-only).
    mockState.combatSummary = { creatures: [{ name: 'Goblin' }] };
    setup(Log, [], true, undefined, false);
    expect(authorSelect()).toHaveValue('Frodo');
    expect(flatOptions()).toEqual(['Frodo', 'Aragorn']);
    expect(authorSelect().querySelectorAll('optgroup')).toHaveLength(0);
    expect(screen.queryByLabelText('As:')).toBeNull();
  });

  it('GM tab with no characters: only the GM group (no empty Characters optgroup)', () => {
    setup(Log, [], true, []);
    expect(groupCensus()).toEqual([['GM', ['GM']]]);
  });

  it('visitor with zero characters: no selects, composer disabled with a plain-English hint', () => {
    setup(Log, [], true, [], false);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Add a note to the log...')).toBeDisabled();
    expect(postBtn()).toBeDisabled();
    expect(screen.getByText(/must exist in this campaign before you can post/)).toBeInTheDocument();
  });
});
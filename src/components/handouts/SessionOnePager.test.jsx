// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Item 4 session one-pager contract: the GM screen on paper reads the saved
// row + link expansions — linked encounters annotated with their saved XP,
// linked notes expanded in full (the rumour lane) while unlinked notes are
// never expanded, the prep checklist with its honest progress line (null rows
// dropped once at the section boundary), contingencies with branch labels,
// and the party XP-threshold guide. The expansion lanes are mocked in the
// WRAPPED shape the real services resolve ({encounters:[]} / {notes:[]}), and
// mount is READ-only — a real fetch spy pins that nothing is ever written.
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

vi.mock('../../services/encounters/encountersService.js', () => ({
  loadEncounters: vi.fn(),
}));
vi.mock('../../services/campaign/notesService.js', () => ({
  loadNotes: vi.fn(),
}));

import { loadEncounters } from '../../services/encounters/encountersService.js';
import { loadNotes } from '../../services/campaign/notesService.js';
import SessionOnePager from './SessionOnePager.jsx';

const session = {
  name: 'Session 7: Smuggler’s Cave',
  date: '2026-11-30',
  status: 'planned',
  summary: 'The party **descends** into the cave.',
  notes: 'Remember the salt-water trap wording',
  links: {
    maps: ['Smuggler Cave'],
    encounters: ['Goblin Ambush'],
    npcs: ['Cap Drill Sergeant'],
    quests: ['The Lost Artifact'],
    settlements: [],
    notes: ['n-1'],
  },
  contingencies: [
    { id: 'c1', ifText: 'They sneak in', thenText: 'the guard dogs react', branch: 'alternate' },
  ],
  checklist: [
    { id: 'a1', label: 'Smuggler Cave set as active map', auto: true, done: true },
    { id: 'u1', label: 'Print the map handout', auto: false, done: false },
  ],
};

const characters = [
  { name: 'FixtureFighter5e', level: 3 },
  { name: 'FixtureLandDruid', level: 3 },
];

describe('SessionOnePager', () => {
  beforeEach(() => {
    // Production shapes: the encounters route answers {encounters:[...]} and
    // the notes entity router answers {notes:[...]} — the mocks hand the
    // component exactly what the real services resolve.
    loadEncounters.mockResolvedValue({ encounters: [{ name: 'Goblin Ambush', effectiveXP: 400 }] });
    loadNotes.mockResolvedValue({ notes: [{ id: 'n-1', description: '# Rumours\nDockmaster swears the caves are **haunted**.' }] });
  });
  afterEach(cleanup);

  const renderPager = (props = {}) => render(
    <SessionOnePager session={session} characters={characters} campaignName="test-campaign" {...props} />
  );

  it('prints the saved row: identity, paper date, status, summary markdown and GM notes', () => {
    // Synchronous face — no lane has resolved yet, which is the "the sheet
    // still prints its core without the async extras ever landing" contract.
    const { container } = renderPager();
    expect(screen.getByText('Session: Session 7: Smuggler’s Cave')).toBeInTheDocument();
    expect(container.textContent).toContain('30 Nov 2026');
    expect(container.textContent).toContain('Planned');
    // The summary rides the same sanitized markdown sink as the notes lane.
    expect(container.querySelector('.handout-session-summary strong')).toHaveTextContent('descends');
    expect(container.textContent).toContain('Remember the salt-water trap wording');
  });

  it('expands linked resources, annotating the linked encounter with its saved XP', async () => {
    const { container } = renderPager();
    // The XP annotation only exists once the wrapped-shape lane resolves.
    await waitFor(() => expect(container.textContent).toContain('Goblin Ambush (400 XP)'));
    // The campaign name threads into BOTH read lanes (wrong campaign = wrong data).
    expect(loadEncounters).toHaveBeenCalledWith('test-campaign');
    expect(loadNotes).toHaveBeenCalledWith('test-campaign');
    expect(container.textContent).toContain('Maps');
    expect(container.textContent).toContain('Smuggler Cave');
    expect(container.textContent).toContain('Cap Drill Sergeant');
    expect(container.textContent).toContain('The Lost Artifact');
  });

  it('expands the linked note in full — the rumour lane — and never expands an unlinked one', async () => {
    loadNotes.mockResolvedValue({
      notes: [
        { id: 'n-1', description: '# Rumours\nDockmaster swears the caves are **haunted**.' },
        { id: 'n-2', description: 'Unlinked private scribble' },
      ],
    });
    const { container } = renderPager();
    await waitFor(() => expect(container.querySelector('.handout-linked-note')).not.toBeNull());
    expect(container.textContent).toContain('Dockmaster swears the caves are haunted.');
    // Sanitized markdown really rendered (the ONE sink): the heading survived.
    expect(container.querySelector('.handout-linked-note h1')).not.toBeNull();
    expect(container.textContent).not.toContain('Unlinked private scribble');
  });

  it('prints contingencies with their branch labels', () => {
    const { container } = renderPager();
    expect(container.textContent).toContain('They sneak in');
    expect(container.textContent).toContain('the guard dogs react');
    expect(container.textContent).toContain('Alternate route');
  });

  it('prints the prep checklist with its honest progress line and tick states', () => {
    const { container } = renderPager();
    expect(container.textContent).toContain('1 of 2 ready');
    expect(container.textContent).toContain('Print the map handout');
    // Tick states are print output: the done row prints ☑, the open row ☐.
    expect(container.textContent).toContain('☑');
    expect(container.textContent).toContain('☐');
  });

  it('drops null/undefined checklist rows without crashing the print face — progress and rows derive from the clean list', () => {
    // Regression (Cat-2 sibling of the mergeChecklist/checklistProgress boundary
    // fixes): the one-pager reads the RAW saved row — no mergeChecklist seeding
    // lane — so a null row inside session.checklist used to dereference item.id
    // in the render map and take down the whole print preview. Rows are dropped
    // once at the section boundary: nulls print nothing and count toward neither
    // done nor total (this render throws outright if the guard is ever removed).
    const withNulls = {
      ...session,
      checklist: [null, { id: 'a1', label: 'Smuggler Cave set as active map', auto: true, done: true }, undefined],
    };
    const { container } = renderPager({ session: withNulls });
    expect(container.textContent).toContain('1 of 1 ready');
    expect(container.querySelectorAll('.handout-checklist-item')).toHaveLength(1);
    expect(container.textContent).toContain('Smuggler Cave set as active map');
  });

  it('prints the party XP budget guide from the party rows', () => {
    const { container } = renderPager();
    expect(container.textContent).toContain('XP Budget Guide');
    expect(container.textContent).toContain('3, 3');
    // ENCOUNTER_CONFIG rows are level-indexed from 0: level 3 → [75,150,225,
    // 400] × 2 PCs = 150 / 300 / 450 / 800. The formula itself is pinned in
    // encounterGenerator.test.js — this proves the sheet wires it live.
    expect(container.textContent).toContain('150 XP');
    expect(container.textContent).toContain('800 XP');
  });

  it('a bare session prints honest empties, and mount never writes', () => {
    // Real spy: the setup's inert fetch is a plain function, so a
    // global.fetch?.mock census would be vacuous. Any non-GET the sheet makes
    // on mount is caught — the print face must stay read-only.
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const { container } = render(
        <SessionOnePager session={{ name: 'Blank', links: {}, checklist: [], contingencies: [] }} characters={[]} campaignName="test-campaign" />
      );
      expect(container.textContent).toContain('Nothing linked to this session yet.');
      // Empty-section guards: an empty checklist, no contingencies and no party
      // rows each hide their whole section (an all-null checklist rides the
      // same total-0 guard as the empty one).
      expect(container.textContent).not.toContain('Prep Checklist');
      expect(container.textContent).not.toContain('Contingencies');
      expect(container.textContent).not.toContain('XP Budget Guide');
      const writes = fetchSpy.mock.calls.filter(([, options]) => (options?.method || 'GET') !== 'GET');
      expect(writes).toHaveLength(0);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('missing session renders an honest empty face', () => {
    const { container } = render(<SessionOnePager session={null} />);
    expect(container.textContent).toContain('No session selected to print');
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:24:11
// Chronicle compose model (backlog Item 2): the deliberate include/exclude
// entry-type set, session grouping, forward-time ordering, the unsessioned
// bucket, session section dating, and the Markdown export built from the SAME
// composed model. Pure logic — no DOM, no fetch.
import { describe, it, expect } from 'vitest';
import {
  chronicleBeatFor,
  composeChronicle,
  chronicleToMarkdown,
  chronicleFileName,
  formatChronicleDate,
  UNSESSIONED_TITLE,
} from './chronicleService.js';

const T = (day, minute = 0) => new Date(2026, 10, day, 10, minute).getTime();

// ── row factories mirroring real producer shapes (log.js stamps `session`) ──
const narrative = (o = {}) => ({
  id: 'n1', type: 'narrative', characterName: 'GM', timestamp: T(1),
  description: 'The gate groans open.', session: null, ...o,
});
// recapSession (the SUBJECT) is deliberately DIFFERENT from the session stamp
// (the WHEN) so tests pin the documented law: the recap title keys off
// recapSession, never the session bucket.
const recap = (o = {}) => ({
  id: 'rc1', type: 'session_recap', characterName: 'GM', timestamp: T(1),
  description: '## The siege ends\nThe party **prevails**.', recapSession: 'The Siege of Doran', session: 'Session 1', ...o,
});
const played = (o = {}) => ({
  id: 'sp1', type: 'session-played', timestamp: T(1),
  text: 'Session “Session 1” marked as played — the dragon fled', session: 'Session 1', ...o,
});
const enc = (o = {}) => ({
  id: 'e1', type: 'encounter', action: 'started', encounterName: 'Orc Ambush',
  monsters: ['Goblin', 'Orc'], xpPerChar: 0, timestamp: T(1), session: null, ...o,
});
const loot = (o = {}) => ({
  id: 'l1', type: 'loot', xpPerChar: 1200, lootItems: ['Bag of Holding'], timestamp: T(1), session: null, ...o,
});
const rest = (o = {}) => ({
  id: 'r1', type: 'long_rest', message: 'The party rests at camp | HP restored', timestamp: T(1), session: null, ...o,
});
// Travel rows carry the canonical {col, row} hex — the same bytes HexMap's
// logTravel writes and LogTravelEntry renders; a stale shape here would mask
// a producer/reader mismatch instead of pinning one.
const travel = (o = {}) => ({
  id: 't1', type: 'travel', action: 'arrived', hex: { col: 3, row: -7 }, terrain: 'Hills',
  weather: 'Clear', timestamp: T(1), session: null, ...o,
});

describe('chronicleBeatFor — the include list', () => {
  it('narrative rows become prose beats carrying markdown + author', () => {
    const beat = chronicleBeatFor(narrative({ name: 'Veer', description: 'Rain lashes the **road**.' }));
    expect(beat).toMatchObject({ kind: 'prose', author: 'GM', speaker: 'Veer', isRecap: false });
    expect(beat.markdown).toBe('Rain lashes the **road**.');
  });

  it('session_recap rows become prose beats titled by recapSession (the SUBJECT, not the session stamp)', () => {
    const beat = chronicleBeatFor(recap());
    expect(beat).toMatchObject({ kind: 'prose', isRecap: true });
    // factory stamps session: 'Session 1' — reading the bucket instead of the
    // subject would surface 'Session 1' here and fail.
    expect(beat.recapSession).toBe('The Siege of Doran');
  });

  it('session-played rows become milestone beats read through the lane-local text field', () => {
    const beat = chronicleBeatFor(played());
    expect(beat).toMatchObject({ kind: 'milestone', label: 'Session Played' });
    expect(beat.text).toContain('marked as played');
  });

  it('encounter started/completed seams become beats; joined/loot_awarded do not', () => {
    expect(chronicleBeatFor(enc())).toMatchObject({ kind: 'encounter', action: 'started', encounterName: 'Orc Ambush', monsters: ['Goblin', 'Orc'] });
    // each seam carries only its own field: the started seam never awards XP,
    // the completed seam never re-lists monsters.
    expect(chronicleBeatFor(enc({ id: 'e3', action: 'started', xpPerChar: 500 }))).toMatchObject({ xpPerChar: 0 });
    expect(chronicleBeatFor(enc({ id: 'e2', action: 'completed', xpPerChar: 900 }))).toMatchObject({ action: 'completed', xpPerChar: 900, monsters: [] });
    expect(chronicleBeatFor(enc({ action: 'joined' }))).toBeNull();
    expect(chronicleBeatFor(enc({ action: 'loot_awarded' }))).toBeNull();
  });

  it('loot rows become beats; an award with neither items nor XP is noise', () => {
    expect(chronicleBeatFor(loot())).toMatchObject({ kind: 'loot', xpPerChar: 1200, lootItems: ['Bag of Holding'] });
    expect(chronicleBeatFor(loot({ xpPerChar: 0, lootItems: [] }))).toBeNull();
  });

  it('rests become beats with the long/short label', () => {
    expect(chronicleBeatFor(rest())).toMatchObject({ kind: 'rest', long: true, label: 'Long Rest' });
    expect(chronicleBeatFor(rest({ id: 'r2', type: 'short_rest' }))).toMatchObject({ long: false, label: 'Short Rest' });
  });

  it('story travel legs become beats; event-menu/cancel plumbing does not', () => {
    expect(chronicleBeatFor(travel())).toMatchObject({ kind: 'travel', label: 'Arrived at', hex: '(3, -7)', terrain: 'Hills', weather: 'Clear' });
    // the label map mirrors the Log view's TravelActionConfig phrasing
    expect(chronicleBeatFor(travel({ id: 't5', action: 'camp' }))).toMatchObject({ label: 'Camped at' });
    // The camp night watch (owner ask 2027-01-02): the fired night encounter's
    // own label — the chronicle mirrors the Log view's TravelActionConfig.
    expect(chronicleBeatFor(travel({ id: 't6', action: 'camp_encounter', eventTitle: 'Wolves at Camp', eventType: 'combat' })))
      .toMatchObject({ kind: 'travel', label: 'Night encounter at', eventTitle: 'Wolves at Camp', eventType: 'combat' });
    // Producers pass hex: null when the path ends (arrived-at-end bytes,
    // HexMap.travel.test) — the beat renders no coordinates, never invents them.
    expect(chronicleBeatFor(travel({ id: 't3', hex: null }))).toMatchObject({ kind: 'travel', hex: null });
    expect(chronicleBeatFor(travel({ id: 't2', action: 'advance_with_event', eventTitle: 'Bandar', eventType: 'ambush' }))).toMatchObject({ eventTitle: 'Bandar', eventType: 'ambush' });
    // Owner 2026-12-27 (Chronicle-as-story): the fired event's OWN words ride
    // the beat (the exported Chronicle carries the story, not just titles).
    expect(chronicleBeatFor(travel({
      id: 't4', action: 'advance_with_event', eventTitle: 'Fresh Campsite', eventType: 'discovery',
      eventDescription: 'A ring of blackened stones.',
    }))).toMatchObject({ eventTitle: 'Fresh Campsite', eventDescription: 'A ring of blackened stones.' });
    for (const action of ['event_accept', 'event_skip', 'event_reroll', 'cancel']) {
      expect(chronicleBeatFor(travel({ id: action, action }))).toBeNull();
    }
  });

  it('prose rows with no readable text never become beats', () => {
    expect(chronicleBeatFor(narrative({ description: '   ' }))).toBeNull();
    expect(chronicleBeatFor({ id: 'x', type: 'session-played', timestamp: T(1) })).toBeNull();
  });
});

describe('chronicleBeatFor — the exclude list (mechanics noise stays out)', () => {
  const NOISE = [
    { type: 'note', characterName: 'Frodo', noteText: 'I look for traps.' },
    { type: 'roll', rollType: 'attack', message: 'Frodo attacks: 20' },
    { type: 'hp_change', message: 'Gimli takes 5 damage' },
    { type: 'healing', message: 'Frodo heals 10' },
    { type: 'healing_pool', message: 'pool' },
    { type: 'death_save', message: 'save' },
    { type: 'condition', message: 'charmed applied' },
    { type: 'spell', message: 'Fireball cast' },
    { type: 'spell_effect', message: 'Bless on Party' },
    { type: 'buff', message: 'Blessing added' },
    { type: 'ability_use', message: 'Rage used' },
    { type: 'save_result', message: 'save passed' },
    { type: 'summons', message: 'Spider summoned' },
    { type: 'metamagic', message: 'Empowered' },
    { type: 'metamagic_use', message: 'Empowered' },
    { type: 'psionic_sorcery', message: 'psionic' },
    { type: 'automation', description: 'feat fired' },
    { type: 'automation_info', description: 'info' },
    { type: 'action_complete', message: 'done' },
    { type: 'concentration_lost', message: 'lost' },
    { type: 'material_consumed', message: 'used' },
    { type: 'ward_absorbed', message: 'absorbed' },
    { type: 'info', text: 'sidebar info' },
    { type: 'inventory_transfer', message: 'item moved' },
    { type: 'session_active', message: 'session started' },
    { type: 'session_phase', message: 'phase' },
    { type: 'music', message: 'mood' },
    { type: 'write_rejected', message: 'refused' },
    { type: 'enforcement_denied', message: 'denied' },
    { type: 'enforcement_clock_expired', message: 'expired' },
    { type: 'enforcement_cover', message: 'cover' },
    { type: 'enforcement_triggered', message: 'triggered' },
    { type: 'ai_world', message: 'AI proposed a thing' },
    { type: 'ai_world_applied', message: 'applied' },
    { type: 'ai_director', message: 'directed' },
    { type: 'ai_designer', message: 'designed' },
    { type: 'ai_refine', message: 'refined' },
    { type: 'ai_dress', message: 'dressed' },
    { type: 'ai_authoring', message: 'authored' },
    { type: 'ai_ruling', message: 'ruled' },
    { type: 'ai_ruling_applied', message: 'ruled' },
    { type: 'ai_director_applied', message: 'directed' },
    { type: 'ai_draft_approved', message: 'approved' },
    { type: 'ai_draft_rejected', message: 'rejected' },
    { type: 'adventure_regenerated', message: 'regen' },
    { type: 'map_regenerated', message: 'regen' },
    { type: 'something_else', message: 'future type defaults OUT' },
  ];
  // One loop, not 48 it() cases: every row rides the SAME code path (a
  // whitelist miss → null), so all rows are asserted with identical strength
  // while the suite stays at minimum count. A leak names the offending types.
  it('every mechanics-noise / audit / chatter row type composes to null', () => {
    const leaks = NOISE
      .filter((row) => chronicleBeatFor({ id: 'x', timestamp: T(1), ...row }) !== null)
      .map((row) => row.type);
    expect(leaks).toEqual([]);
  });
});

describe('composeChronicle — grouping and ordering', () => {
  it('groups rows by the server session stamp, sections forward by first beat', () => {
    const { sections, beatCount } = composeChronicle([
      narrative({ id: 'a', timestamp: T(2, 30), session: 'Session 2' }),
      narrative({ id: 'b', timestamp: T(1, 5), session: 'Session 1' }),
      narrative({ id: 'c', timestamp: T(1, 1), session: 'Session 1' }),
    ]);
    expect(beatCount).toBe(3);
    expect(sections.map(s => s.name)).toEqual(['Session 1', 'Session 2']);
    expect(sections[0].startTimestamp).toBe(T(1, 1));
  });

  // (forward-time ordering INSIDE a section is pinned by Chronicle.test.jsx —
  // same fixture, rendered order — not duplicated here.)

  it('unsessioned stamps (null, undefined, whitespace-only) collect in a trailing name:null section', () => {
    const { sections } = composeChronicle([
      narrative({ id: 'u', timestamp: T(9), session: null }),
      narrative({ id: 's', timestamp: T(1), session: 'Session 1' }),
      narrative({ id: 'u2', timestamp: T(10), session: undefined }),
      narrative({ id: 'u3', timestamp: T(11), session: '   ' }),
    ]);
    expect(sections.map(s => s.name)).toEqual(['Session 1', null]);
    expect(sections[1].beats.map(b => b.id)).toEqual(['u', 'u2', 'u3']);
  });

  // (empty-log composition is pinned end-to-end by the empty-export test
  // below; noise→null by the exhaustive exclude list above.)

  it('formatChronicleDate renders the section date with month, day and year', () => {
    const out = formatChronicleDate(T(25));
    // month + day + year as three exact tokens, whatever the locale's order/punctuation
    const tokens = out.trim().split(/[\s,]+/);
    expect(tokens).toHaveLength(3);
    expect(tokens).toContain('2026');
    expect(tokens).toContain('25');
  });
});

describe('chronicleToMarkdown — export from the same composed model', () => {
  const seeded = [
    narrative({ id: 'n1', timestamp: T(1, 1), description: 'The gate groans **open**.', session: 'Session 1' }),
    enc({ id: 'e1', timestamp: T(1, 2), session: 'Session 1' }),
    loot({ id: 'l1', timestamp: T(1, 3), xpPerChar: 1200, lootItems: ['Bag of Holding'], session: 'Session 1' }),
    enc({ id: 'e2', action: 'completed', xpPerChar: 900, timestamp: T(1, 8), session: 'Session 1' }),
    { ...rest(), timestamp: T(1, 4), session: 'Session 1' },
    recap({ id: 'rc1', timestamp: T(1, 5) }),
    played({ id: 'sp1', timestamp: T(1, 6) }),
    travel({ id: 't1', timestamp: T(2, 0), session: null }),
    // Owner 2026-12-27 (Chronicle-as-story): a described event row seeds the
    // export fixture — the event's OWN words ride the exported markdown.
    travel({
      id: 't5', timestamp: T(2, 1), session: null,
      action: 'advance_with_event', eventTitle: 'Fresh Campsite', eventType: 'discovery',
      eventDescription: 'A ring of blackened stones.',
    }),
    { type: 'roll', id: 'x', message: 'Frodo hits for 12', timestamp: T(1, 7), session: 'Session 1' },
  ];

  it('title, session header with date, forward-ordered beats, and noise exclusion', () => {
    const md = chronicleToMarkdown('test-campaign', composeChronicle(seeded));
    expect(md.startsWith('# test-campaign — Chronicle')).toBe(true);
    expect(md).toContain(`## Session 1 — ${formatChronicleDate(T(1))}`);
    expect(md).toContain(`## ${UNSESSIONED_TITLE}`);
    // prose markdown survives verbatim
    expect(md).toContain('The gate groans **open**.');
    // milestone/seam/loot/rest lines render
    expect(md).toContain('- **Encounter Started** — Orc Ambush (Goblin, Orc)');
    expect(md).toContain('- **Encounter Completed** — Orc Ambush — 900 XP per character');
    expect(md).toContain('- **Loot Awarded** — 1,200 XP per character\n  - Bag of Holding');
    expect(md).toContain('- **Long Rest** — The party rests at camp | HP restored');
    expect(md).toContain('- **Session Played** — Session “Session 1” marked as played — the dragon fled');
    // recap gets its titled section — keyed by the SUBJECT (recapSession),
    // while the section header carries the session bucket + date
    expect(md).toContain('### Session Recap — The Siege of Doran');
    expect(md).toContain('The party **prevails**.');
    // travel beat under Campaign-span
    expect(md).toContain('- **Arrived at** (3, -7) · Hills · Clear');
    // the event's OWN words follow the title line (Chronicle-as-story)
    expect(md).toContain('- Event: discovery — Fresh Campsite');
    expect(md).toContain('    - A ring of blackened stones.');
    // mechanics noise NEVER appears
    expect(md).not.toContain('Frodo hits for 12');
    // forward order: the gate prose precedes the encounter seam
    expect(md.indexOf('The gate groans')).toBeLessThan(md.indexOf('Encounter Started'));
  });

  it('an empty chronicle exports just the title (never a stray heading)', () => {
    const md = chronicleToMarkdown('test-campaign', composeChronicle([]));
    expect(md.trim()).toBe('# test-campaign — Chronicle');
  });
});

describe('chronicleFileName', () => {
  it('slugs the campaign into one .md filename per campaign export', () => {
    expect(chronicleFileName('test-campaign')).toBe('test-campaign-chronicle.md');
    expect(chronicleFileName('Frostfall: The Long Winter')).toBe('frostfall-the-long-winter-chronicle.md');
    expect(chronicleFileName('')).toBe('campaign-chronicle.md');
  });
});

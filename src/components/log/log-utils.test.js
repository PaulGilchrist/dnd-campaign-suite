// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Unit tests for the pure log helpers in log-utils.js: filterLogEntries
// (AND-semantics facets + rollType sub-facet contract), getEntrySearchText
// (recursive string harvest, ids/non-strings skipped; scoped AI-audit
// one-liner fold), getEntryText (canonical message → description → noteText →
// summary → text accessor), getRollTypeOptions, formatEntryTypeLabel.
//
// Coverage deliberately lives elsewhere: the filter UI wiring + render window
// (LogFilters.test.jsx), the compose-lane author census (LogToolbar.test.jsx),
// formatAiAuditLine rendered wording for every ai_* producer shape
// (LogAiAudit.test.jsx), roll icons (LogRoll.test.jsx), generic/summary row
// rendering (LogGeneric.test.jsx). This file pins the pure-function contracts
// the UI suites cannot reach precisely: facet trimming, rollType-on-non-roll
// pass-through, fold SEARCHABILITY, the text precedence chain, nullish guards.

import {
  filterLogEntries,
  formatEntryTypeLabel,
  getEntrySearchText,
  getEntryText,
  getRollTypeOptions
} from './log-utils.js';

const entry = (o = {}) => ({
  id: 'x1',
  type: 'note',
  characterName: 'Frodo',
  timestamp: 1700000000000,
  noteText: 'Quest begins.',
  ...o
});

const ids = list => list.map(e => e.id);

describe('filterLogEntries', () => {
  const entries = [
    entry({ id: 'a', noteText: 'Quest begins.' }),
    entry({ id: 'b', characterName: 'Aragorn', noteText: 'Ambush at dawn' }),
    entry({ id: 'c', type: 'roll', characterName: 'Frodo', noteText: undefined, name: 'Longsword Attack', rolls: [19] }),
    entry({ id: 'd', type: 'spell', characterName: 'Gandalf', noteText: undefined, spellName: 'Fireball' }),
  ];

  it('treats absent and empty facets as "no constraint" — every entry passes', () => {
    expect(filterLogEntries(entries)).toHaveLength(4);
    expect(filterLogEntries(entries, {})).toHaveLength(4);
    expect(filterLogEntries(entries, { text: '', type: '', character: '', rollType: '' })).toHaveLength(4);
  });

  it('filters each facet independently (exact type/character; case-insensitive trimmed text over per-type fields)', () => {
    expect(ids(filterLogEntries(entries, { type: 'note' }))).toEqual(['a', 'b']);
    expect(ids(filterLogEntries(entries, { character: 'Frodo' }))).toEqual(['a', 'c']);
    expect(ids(filterLogEntries(entries, { text: 'QUEST' }))).toEqual(['a']);
    expect(ids(filterLogEntries(entries, { text: '  quest BegIns  ' }))).toEqual(['a']);
    expect(ids(filterLogEntries(entries, { text: 'fireball' }))).toEqual(['d']);  // spellName field
    expect(ids(filterLogEntries(entries, { text: 'longsword' }))).toEqual(['c']); // roll name field
    expect(ids(filterLogEntries(entries, { text: 'zzz-no-match' }))).toEqual([]);
    expect(ids(filterLogEntries(entries, { type: 'loot' }))).toEqual([]);
  });

  it('combines facets with AND semantics', () => {
    expect(ids(filterLogEntries(entries, { character: 'Frodo', type: 'note' }))).toEqual(['a']);
    expect(ids(filterLogEntries(entries, { character: 'Frodo', type: 'note', text: 'ambush' }))).toEqual([]);
    expect(ids(filterLogEntries(entries, { character: 'Aragorn', type: 'note', text: 'ambush' }))).toEqual(['b']);
  });

  describe('rollType sub-facet', () => {
    const rollEntries = [
      entry({ id: 'ra', type: 'roll', noteText: undefined, name: 'Attack', rollType: 'attack' }),
      entry({ id: 'rd', type: 'roll', noteText: undefined, name: 'Damage', rollType: 'damage' }),
      entry({ id: 'rs', type: 'roll', noteText: undefined, name: 'Save', rollType: 'save-fireball' }),
      entry({ id: 'rn', type: 'roll', noteText: undefined, name: 'Legacy roll' }), // no rollType field
      entry({ id: 'rb', type: 'note', noteText: 'A note', rollType: 'attack' }),  // rollType on a non-roll
    ];

    it('constrains only type:roll entries — non-matching and rollType-less rolls drop, every other type passes', () => {
      expect(filterLogEntries(rollEntries)).toHaveLength(5);
      expect(filterLogEntries(rollEntries, { rollType: '' })).toHaveLength(5);
      expect(ids(filterLogEntries(rollEntries, { rollType: 'attack' }))).toEqual(['ra', 'rb']);
      expect(ids(filterLogEntries(rollEntries, { rollType: 'damage' }))).toEqual(['rd', 'rb']);
      expect(ids(filterLogEntries(rollEntries, { rollType: 'save-fireball' }))).toEqual(['rs', 'rb']);
    });

    it('AND-combines with the type/text/character facets', () => {
      expect(ids(filterLogEntries(rollEntries, { type: 'roll', rollType: 'attack' }))).toEqual(['ra']);
      expect(ids(filterLogEntries(rollEntries, { type: 'note', rollType: 'attack' }))).toEqual(['rb']);
      expect(ids(filterLogEntries(rollEntries, { rollType: 'attack', character: 'Frodo' }))).toEqual(['ra', 'rb']);
      expect(ids(filterLogEntries(rollEntries, { rollType: 'attack', character: 'Aragorn' }))).toEqual([]);
      expect(ids(filterLogEntries(rollEntries, { rollType: 'attack', text: 'attack' }))).toEqual(['ra', 'rb']);
    });
  });
});

describe('getRollTypeOptions', () => {
  it('derives distinct sorted rollTypes from type:roll entries only (dynamic save-<slug> values included)', () => {
    const options = [
      entry({ type: 'roll', noteText: undefined, rollType: 'save-ottos-dance' }),
      entry({ type: 'roll', noteText: undefined, rollType: 'save' }),
      entry({ type: 'roll', noteText: undefined, rollType: 'attack' }),
      entry({ type: 'roll', noteText: undefined, rollType: 'save' }), // dupe
      entry({ type: 'roll', noteText: undefined }),                   // no rollType — adds no option
      entry({ type: 'note', rollType: 'initiative' }),                // non-roll — ignored
    ];
    expect(getRollTypeOptions(options)).toEqual(['attack', 'save', 'save-ottos-dance']);
    expect(getRollTypeOptions([])).toEqual([]);
  });
});

describe('getEntrySearchText', () => {
  it('harvests nested strings lowercased, skipping ids and non-string values (exact contract pin)', () => {
    expect(getEntrySearchText({
      id: 'abc123',
      type: 'summons',
      characterName: 'Wizard',
      timestamp: 1700000000000,
      summonedCreatures: ['Small Spider', 'Weasel'],
      nested: { deep: 'Hollow Bytes' },
    })).toBe('summons wizard small spider weasel hollow bytes');
  });

  // Real ai_refine shape from server/services/ai/authoring/refine.js — no
  // message/description, so the outcome words only exist in the rendered
  // one-liner folded into the search text. The wording itself is owned by
  // LogAiAudit.test.jsx; this pins the fold's SEARCHABILITY and its scope.
  describe('AI audit one-liner fold', () => {
    const refineEntry = {
      id: 'aud1', type: 'ai_refine', characterName: 'AI refine', timestamp: 1700000000000,
      kind: 'npc', instruction: 'Make him more menacing', attempts: 1,
    };
    const auditEntries = [
      refineEntry,
      { ...refineEntry, id: 'aud5', noOp: true },                  // echo no-op
      { ...refineEntry, id: 'aud2', attempts: 0 },                 // refusal
      { id: 'aud3', type: 'ai_designer', characterName: 'AI designer', timestamp: 1700000000000,
        stage: 'batch', error: 'validation failed', attempts: 0 }, // gave up
    ];
    const found = text => ids(filterLogEntries(auditEntries, { text }));

    it('folds rendered outcome phrases into the searchable text (pure addition over raw fields)', () => {
      expect(found('proposed a replacement')).toEqual(['aud1']);
      expect(found('no change proposed')).toEqual(['aud5']); // honest no-op wording, never the replacement phrase
      expect(found('refused')).toEqual(['aud2']);
      expect(found('gave up after retries')).toEqual(['aud3']);
      expect(found('menacing')).toEqual(['aud1', 'aud5', 'aud2']); // raw instruction still searchable on every refine row
    });

    it('skips the fold when the row carries direct text, and never for non-audit types', () => {
      const withMessage = { ...refineEntry, id: 'aud4', message: 'Refined the npc' };
      const text = getEntrySearchText(withMessage);
      expect(text).toContain('refined the npc');
      expect(text).not.toContain('proposed a replacement');
      // Non-audit rows stay raw harvest — exact strings, no folded prose.
      expect(getEntrySearchText(entry({ noteText: 'Ambush at dawn' }))).toBe('note frodo ambush at dawn');
      expect(getEntrySearchText(entry({ noteText: undefined, summary: 'Restored 5 hp' }))).toBe('note frodo restored 5 hp');
    });
  });
});

describe('getEntryText (canonical entry-text accessor)', () => {
  // Backlog 2026-11-20 AAA: human text is split by producing lane — chip-commit
  // roll/hp_change rows stamp `message`, join initiative/automation rows carry
  // `description`. ONE documented precedence: message → description → noteText →
  // summary → text. The trailing `text` slot (owner log law 2027-01-01) exists
  // because two producer families carry their human line THERE: the info-lane
  // attack-block rows (attackBlockers.js) and the session-played milestone rows
  // (Sessions.jsx / chronicleService.js). Keeping `text` out of the chain — the
  // old documented precedence — painted a raw JSON excerpt onto the human face
  // for every row in both families (the session-played incident); the law wins.
  it('resolves the first present canonical field, in precedence order', () => {
    expect(getEntryText({ message: 'm', description: 'd', noteText: 'n', summary: 's' })).toBe('m');
    expect(getEntryText({ description: 'd', noteText: 'n', summary: 's' })).toBe('d');
    expect(getEntryText({ noteText: 'n', summary: 's' })).toBe('n');
    expect(getEntryText({ summary: 's', text: 'lane-local' })).toBe('s');
    // Producer-lane reality: the stamped message wins even beside a description.
    expect(getEntryText({ type: 'roll', message: 'Goblin attacks: MISS', description: 'join-row text' })).toBe('Goblin attacks: MISS');
  });

  it('resolves the trailing text slot for the text-carrying families', () => {
    // session-played milestone rows + info-lane attack-block rows carry their
    // human line in `text` and nothing else.
    expect(getEntryText({ type: 'session-played', text: 'Session “QA Loose Threads” marked as played' }))
      .toBe('Session “QA Loose Threads” marked as played');
    expect(getEntryText({ type: 'info', text: 'Forcecage blocked the attack.' })).toBe('Forcecage blocked the attack.');
    // Every canonical field still beats `text`.
    expect(getEntryText({ message: 'm', text: 't' })).toBe('m');
    expect(getEntryText({ description: 'd', text: 't' })).toBe('d');
  });

  it('returns null when no canonical field carries text, or the entry is nullish', () => {
    expect(getEntryText({ type: 'hp_change', delta: -5, targetName: 'ElderPaladin' })).toBeNull();
    expect(getEntryText({ message: undefined, description: null, noteText: {}, summary: [] })).toBeNull();
    expect(getEntryText(null)).toBeNull();
    expect(getEntryText(undefined)).toBeNull();
  });
});

describe('formatEntryTypeLabel', () => {
  it('splits hyphen/underscore types into per-word capitalised labels, correcting known initialisms', () => {
    expect(formatEntryTypeLabel('gm-note')).toBe('GM Note');
    expect(formatEntryTypeLabel('hp_change')).toBe('Hp Change');
    expect(formatEntryTypeLabel('save_result')).toBe('Save Result');
    expect(formatEntryTypeLabel('death_save')).toBe('Death Save');
    expect(formatEntryTypeLabel('ai_designer')).toBe('AI Designer');
    expect(formatEntryTypeLabel('ai_dress')).toBe('AI Dress');
    expect(formatEntryTypeLabel('note')).toBe('Note');
    expect(formatEntryTypeLabel('unknown')).toBe('Unknown');
  });

  // Owner law 2027-01-01: log text is human English in ANY casing — camelCase
  // and PascalCase humps split into words, never glued identifiers.
  it('splits camelCase and PascalCase humps into words (owner law: no code identifiers)', () => {
    expect(formatEntryTypeLabel('partyJoinedInitiative')).toBe('Party Joined Initiative');
    expect(formatEntryTypeLabel('ManualTakeover')).toBe('Manual Takeover');
    expect(formatEntryTypeLabel('parseHPAmount')).toBe('Parse HP Amount');
    expect(formatEntryTypeLabel('party_joined_initiative')).toBe('Party Joined Initiative');
    // The initialism correction still applies after hump splitting.
    expect(formatEntryTypeLabel('aiAuditRow')).toBe('AI Audit Row');
  });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:59:51
// SANITIZE-AT-SINK lane (backlog 2026-10-30-AO log-description-raw-html-sink-audit) —
// the four log sinks that render entry.description via dangerouslySetInnerHTML
// (AbilityUseEntry, SpellEntry, SaveResultEntry, SummonsEntry) must route the
// string through services/ui/sanitize.js BEFORE injection: producers interpolate
// GM-authored strings (custom NPC display names, custom-NPC action text) into
// descriptions, so the sink is the security boundary.
//
// Like popup.test.jsx, sanitize.js is intentionally NOT mocked — jsdom runs the
// real DOMPurify here, so each pin proves the component actually routes through
// it: attack legs go inert AND the legitimate automation-markup leg (paragraph/
// bold/italic/link used by existing rows) still renders as live formatting,
// never double-escaped. Module-level allow-list law lives in
// services/ui/sanitize.test.js; LogSpell.test.jsx independently pins the spell
// sink's element survival and LogMiscEntries.test.jsx the save/summons
// description fields — this file owns the per-sink routing boundary for all
// four. NoteEntry's plain-text {noteText} is owned by LogNotes.

import { beforeEach, it, describe, expect } from 'vitest';
import {
  spell, saveResult, summons,
  q, setup, beforeEachSetup,
} from './log-test-utils.jsx';

import Log from './Log.jsx';

// ability_use has no shared factory in log-test-utils (leaf lanes inline it).
const abilityUse = (o = {}) => ({
  id: 'au', type: 'ability_use', characterName: 'Frodo', abilityName: 'Rage',
  timestamp: 1700000000000, ...o,
});

// Mirrors the sink selector map: [label, entry factory, description span class].
const SINKS = [
  ['ability_use', abilityUse, '.log-ability-description'],
  ['spell', spell, '.log-spell-description'],
  ['save_result', saveResult, '.log-save-result-description'],
  ['summons', summons, '.log-summons-description'],
];

// One payload carrying both contracts: the attack legs (script + event-handler
// img) must go inert, and the allowed-markup leg (p/b/em/a) must survive as
// live formatting — proving the sink routes through DOMPurify without
// escape-everything over-sanitization. The exact inert textContent assertion
// covers both directions at once: no attack bytes leak as text, and no escaped
// bytes (&lt; / literal tags) leak as visible text.
const PAYLOAD = '<script>alert(1)</script><img src=x onerror=alert(1)>'
  + '<p>SAFE text <b>bold</b> <em>italic</em> <a href="https://example.com">link</a></p>';

describe('log description sinks sanitize entry.description before injection', () => {
  beforeEach(beforeEachSetup);

  it.each(SINKS)('%s: attack legs inert, allowed markup survives as formatting',
    (_label, makeEntry, selector) => {
      setup(Log, [makeEntry({ description: PAYLOAD })]);
      const sink = q(selector);
      expect(sink).toBeInTheDocument();
      // Attack nodes never reach the DOM at all.
      expect(sink.querySelector('script')).toBeNull();
      expect(sink.querySelector('img')).toBeNull();
      // The allowed-markup leg survives as live elements, not escaped text.
      expect(sink.querySelector('p')).toBeInTheDocument();
      expect(sink.querySelector('b')).toHaveTextContent('bold');
      expect(sink.querySelector('em')).toHaveTextContent('italic');
      expect(sink.querySelector('a')).toHaveAttribute('href', 'https://example.com');
      // Exact inert text: nothing escaped, nothing live beyond the allow-list.
      expect(sink.textContent).toBe('SAFE text bold italic link');
    });
});
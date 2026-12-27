// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:10:48
// HpChangeEntry header separator law (backlog 2026-12-04): the spell note
// segment must never glue onto the source paren — 'No HP Change
// (FixtureLandDruid)Cure Wounds' mashed AT hears as one token. rowAriaLabel
// idiom (comma-separated segments, CreatureSelectionModal.jsx law): every
// header segment is comma+space separated, the separator is a plain text node
// so the note span keeps the authored bytes verbatim, and the row carries no
// aria-label — its accessible name IS this textContent, screen-reader-safe by
// construction. This file SOLELY owns the ZERO-face header arms: the
// spell-sourced no-change row (separator law on the neutral face — no other
// suite pins a zero delta carrying sourceName+note) and the source-only
// no-change/heal faces (exact historical bytes, no dangling comma / double
// space — subsumed by the exact byte pins below). The heal-side separator with
// a note is owned by LogHpHealing.test.jsx (leg-rich row), the damage-side
// separator + note-span bytes by LogHpChange.test.jsx, and the bare no-source
// faces ('Healed' / 'No HP Change') by those same two files — trimmed here
// 2026-12-26 to remove the duplicate rows and the regex assertions the exact
// textContent pins already make redundant.
import { beforeEach } from 'vitest';
import { hp, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const FIXED_TS = 1700000000000;

describe('Log > HpChangeEntry header separators (rowAriaLabel idiom)', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  it.each([
    ['spell-sourced no-change (full-HP refusal) — note rides as its own comma segment',
      { delta: 0, currentHp: 25, sourceName: 'FixtureLandDruid', note: 'Cure Wounds' },
      'No HP Change (FixtureLandDruid), Cure Wounds'],
    ['source-only no-change — no dangling comma',
      { delta: 0, currentHp: 25, sourceName: 'FixtureLandDruid' },
      'No HP Change (FixtureLandDruid)'],
    ['source-only heal — no dangling comma',
      { delta: 5, currentHp: 20, sourceName: 'FixtureLandDruid' },
      'Healed (FixtureLandDruid)'],
  ])('renders %s header byte-exact', (_label, overrides, name) => {
    setup(Log, [hp({ timestamp: FIXED_TS, ...overrides })]);
    const header = q('.log-name');
    // Exact bytes also rule out the mashed '(<source>)<note>' seam, a dangling
    // comma and a double space — no extra regex pins needed.
    expect(header.textContent).toBe(name);
    // No aria-label on the header: the accessible name is this textContent, so
    // the separated segments reach the screen reader verbatim.
    expect(header.getAttribute('aria-label')).toBeNull();
    if (overrides.note) {
      // The separator is a plain text node — the note keeps the authored bytes
      // verbatim inside its own span (#1348 source/note distinguishability).
      expect([...header.querySelectorAll('.log-dice-formula')].map((n) => n.textContent))
        .toEqual([overrides.note]);
    }
  });
});
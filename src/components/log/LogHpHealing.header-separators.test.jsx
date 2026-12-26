// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-04
// HpChangeEntry header segment separator law (backlog 2026-12-04): the spell
// note segment must never glue onto the source paren — 'Healed
// (FixtureLandDruid)Cure Wounds' mashed AT hears as one token. rowAriaLabel
// idiom (comma-separated segments, CreatureSelectionModal.jsx law): every
// header segment is comma+space separated. This file owns the separator pins
// for the spell-sourced heal/no-change faces and the byte-identical no-note
// faces (source-only and no-source rows keep their exact historical bytes —
// no dangling comma, no double space). The row has no aria-label, so its
// accessible name IS this textContent — screen-reader-safe by construction.
import { beforeEach } from 'vitest';
import { hp, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const FIXED_TS = 1700000000000;

describe('Log > HpChangeEntry header separators (rowAriaLabel idiom)', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  // Spell-sourced rows (spellCastService/execution/index.js authors
  // sourceName: <caster>, note: <spell.name>): heal and the honest
  // clamp-at-full-HP zero arm both carry ', <Spell>' as its own segment.
  it.each([
    ['spell-sourced heal', { delta: 5, currentHp: 20 }, 'Healed (FixtureLandDruid), Cure Wounds'],
    ['spell-sourced no-change (full-HP refusal)', { delta: 0, currentHp: 25 }, 'No HP Change (FixtureLandDruid), Cure Wounds'],
  ])('renders %s header comma-separated', (_label, overrides, name) => {
    setup(Log, [hp({ timestamp: FIXED_TS, sourceName: 'FixtureLandDruid', note: 'Cure Wounds', ...overrides })]);
    const header = q('.log-name');
    expect(header.textContent).toBe(name);
    // Mashed-shape absence pins: no word character glued directly after a
    // closing paren (the `(<source>)<spell>` zero-whitespace seam).
    expect(header.textContent).not.toMatch(/\)\w/);
    expect(header.textContent).not.toContain(')Cure');
    // No aria-label exists on the header, so the accessible name is this
    // textContent — separated segments reach the screen reader verbatim.
    expect(header.getAttribute('aria-label')).toBeNull();
  });

  // Rows WITHOUT a spell segment keep their historical bytes exactly — the
  // separator law only fires when a note segment rides along.
  it.each([
    ['source-only heal', { delta: 5, currentHp: 20, sourceName: 'FixtureLandDruid' }, 'Healed (FixtureLandDruid)'],
    ['source-only no-change', { delta: 0, currentHp: 25, sourceName: 'FixtureLandDruid' }, 'No HP Change (FixtureLandDruid)'],
    ['no-source heal', { delta: 5, currentHp: 20 }, 'Healed'],
    ['no-source no-change', { delta: 0, currentHp: 25 }, 'No HP Change'],
  ])('renders %s byte-identical (no dangling comma, no double space)', (_label, overrides, name) => {
    setup(Log, [hp({ timestamp: FIXED_TS, ...overrides })]);
    const header = q('.log-name');
    expect(header.textContent).toBe(name);
    expect(header.textContent).not.toMatch(/,\s*$|\s{2}/);
  });

  // The note span keeps the authored bytes verbatim (separator is a sibling
  // text node) and the details lane is untouched by the header fix.
  it('keeps the note span bytes verbatim and the details lane unchanged', () => {
    setup(Log, [hp({
      timestamp: FIXED_TS, delta: 5, currentHp: 20, maxHp: 25,
      sourceName: 'FixtureLandDruid', note: 'Cure Wounds', formula: '2d8+3',
    })]);
    const notes = [...q('.log-name').querySelectorAll('.log-dice-formula')].map((n) => n.textContent);
    expect(notes).toEqual(['Cure Wounds']);
    expect(q('.log-hp-details').textContent).toBe('+5 HP 20/25 remaining2d8+3');
  });
});

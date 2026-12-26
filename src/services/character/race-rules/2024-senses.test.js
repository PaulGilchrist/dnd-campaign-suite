// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * LANE (family seam map in 2024-immunities.test.js header): getSenses only —
 * computePassiveSkills merge, darkvision/tremorsense trait regex, Feral
 * Senses → Blindsight 30 ft., Blind Fighting → Blindvision 10 ft., and the
 * Drow/Deep Gnome Darkvision-120 minimum. Other aspects live in 2024-traits /
 * -resistances / -immunities / -race; 5e mirror is 5e-senses.
 *
 * NEIGHBOR LANES (do not re-pin here):
 *  - computePassiveSkills arms (skill>ability, fallback, sort, copy) →
 *    src/services/shared/computePassiveSkills.test.js (direct unit lane);
 *    this lane only pins the wiring via the combine test.
 *  - resolveElfishLineage CLA-118 precedence (lineage > subrace > runtime) →
 *    elfishLineageHandler.test.js ('resolveElfishLineage (CLA-118 precedence)');
 *    resolveGnomishLineage channel order (runtime outranks subrace — the
 *    asymmetry) → 2024-traits.test.js lineage-channel precedence table.
 *    This lane pins only the SENSES EFFECT of a resolved Drow/Deep Gnome.
 *
 * CONSUMERS (liveness): rules-senses.js:11/23 assign output to
 * playerStats.senses for display + sense checks, so exact entry shapes
 * ({ name, value: 'N ft.' | 'N' }) and the final localeCompare sort are the
 * contract; every test pins exact sets, not contain*.
 *
 * RUNTIME SEAM: getRuntimeValue is mocked to a () => null baseline. No test
 * here sets a lineage selection (the resolver lanes above own those channels);
 * the mock only keeps the resolver's runtime fallback deterministic and
 * off-store.
 *
 * DISK ANCHOR: public/data/2024/races.json (verified 2026-10-16) — trait
 * wording is case-split across species: Elf/Dwarf 'darkvision', Gnome/
 * Tiefling/Aasimar/Orc 'Darkvision'; ranges are 60 ft (most) and 120 ft
 * (Dwarf, Orc). The only disk tremorsense is Dwarf 'Stonecunning' (verbatim,
 * capital T, inside longer Bonus-Action text) — excluded by the name guard,
 * so passive tremorsense fixtures are labeled synthetic. No 2024 disk trait
 * uses shorthand like 'Darkvision 120 ft.' — pinned as a regex non-match.
 * 'Deep Gnome' is absent from races.json AND from the handler roster (struck
 * 2026-12-14, owner ruling B; S305 FACE 3 retired the last carrier) — its
 * Darkvision honor lane below is the only surviving surface.
 */
import { describe, it, expect, vi } from 'vitest';
import raceRules from './2024.js';

// Mutable runtime-store seam; default null = nothing selected. No test here
// drives a selection (resolver lanes own those channels), so the mock needs
// no handle — only 2024.js consumes it, via this factory.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null)
}));

// public/data/2024/races.json — Dwarf > Stonecunning, verbatim. Matches the
// tremorsense regex but must be excluded by the trait-name guard (it is a
// limited-use Bonus Action, not a passive sense).
const DWARF_STONECUNNING = {
  name: 'Stonecunning',
  description: 'As a Bonus Action, you gain Tremorsense with a range of 60 feet for 10 minutes. You must be on a stone surface or touching a stone surface to use this Tremorsense. The stone can be natural or worked.<br/>You can use this Bonus Action a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest.'
};

const darkvision60Trait = { description: 'You have darkvision with a range of 60 feet.' }; // Elf verbatim

describe('raceRules 2024 - getSenses', () => {
  it('returns [] for empty/missing inputs (no senses, race, abilities, class)', () => {
    expect(raceRules.getSenses({})).toEqual([]);
    expect(raceRules.getSenses({ senses: [], race: { traits: [] } })).toEqual([]);
    // abilities present but no Wisdom/Intelligence → no passives derived
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [] },
      abilities: [{ name: 'Strength', bonus: 2, skills: [] }]
    })).toEqual([]);
    // level 18 without the Feral Senses feature grants nothing...
    expect(raceRules.getSenses({ senses: [], race: { traits: [] }, class: { class_levels: [{ level: 18 }] } })).toEqual([]);
    // ...and a fighting style other than Blind Fighting grants nothing
    expect(raceRules.getSenses({ senses: [], race: { traits: [] }, class: { fightingStyles: ['Dueling'] } })).toEqual([]);
  });

  it('extracts Darkvision feet from trait text case-insensitively; shorthand does not match (disk-anchored)', () => {
    const cases = [
      // verbatim disk rows: lowercase (Elf/Dwarf), capitalised (Gnome et al.)
      ['You have darkvision with a range of 60 feet.', '60 ft.'],
      ['You have darkvision with a range of 120 feet.', '120 ft.'],
      ['You have Darkvision with a range of 60 feet.', '60 ft.'],
      // distance number is genuinely extracted, not hardcoded
      ['You have darkvision with a range of 90 feet.', '90 ft.']
    ];
    for (const [description, value] of cases) {
      expect(raceRules.getSenses({ senses: [], race: { traits: [{ description }] } }))
        .toEqual([{ name: 'Darkvision', value }]);
    }
    // keyword present but the "with a range of N feet" phrase absent → nothing
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [{ description: 'Darkvision 120 ft. + Dancing Lights cantrip.' }] }
    })).toEqual([]);
  });

  it('first matching trait wins and existing senses are preserved, never mutated', () => {
    const input = {
      senses: [{ name: 'Normal Vision', value: '60 ft.' }, { name: 'Darkvision', value: '120 ft.' }],
      race: { traits: [darkvision60Trait, { description: 'You have darkvision with a range of 120 feet.' }] }
    };
    // sheet-darkvision outranks traits; traits dedupe first-wins; output sorted
    expect(raceRules.getSenses(input)).toEqual([
      { name: 'Darkvision', value: '120 ft.' },
      { name: 'Normal Vision', value: '60 ft.' }
    ]);
    // input senses untouched (server-first state must not be mutated)
    expect(input.senses).toEqual([
      { name: 'Normal Vision', value: '60 ft.' },
      { name: 'Darkvision', value: '120 ft.' }
    ]);
  });

  it('extracts tremorsense from passive traits but never from Dwarf Stonecunning (disk-anchored)', () => {
    // Stonecunning text matches the regex — the name guard is the only defense
    expect(raceRules.getSenses({ senses: [], race: { traits: [DWARF_STONECUNNING] } })).toEqual([]);
    // synthetic: 2024 disk has no passive-tremorsense trait; number extracted
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [{ name: 'Burrow Sense', description: 'You have tremorsense with a range of 30 feet.' }] }
    })).toEqual([{ name: 'Tremorsense', value: '30 ft.' }]);
    // first matching trait wins, second ignored
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [
        { description: 'You have tremorsense with a range of 60 feet.' },
        { description: 'You have tremorsense with a range of 30 feet.' }
      ] }
    })).toEqual([{ name: 'Tremorsense', value: '60 ft.' }]);
  });

  it('grants Blindsight 30 ft. for Feral Senses, preserving any existing value', () => {
    const feral = { class_levels: [{ level: 18, features: [{ name: 'Feral Senses' }] }] };
    expect(raceRules.getSenses({ senses: [], race: { traits: [] }, class: feral }))
      .toEqual([{ name: 'Blindsight', value: '30 ft.' }]);
    // existing value wins and is not duplicated (level field is not consulted)
    const result = raceRules.getSenses({
      senses: [{ name: 'Blindsight', value: '60 ft.' }],
      race: { traits: [] },
      class: { class_levels: [{ features: [{ name: 'Feral Senses' }] }] }
    });
    expect(result).toEqual([{ name: 'Blindsight', value: '60 ft.' }]);
  });

  it('grants Blindvision 10 ft. only for the Blind Fighting style, preserving existing', () => {
    expect(raceRules.getSenses({ senses: [], race: { traits: [] }, class: { fightingStyles: ['Blind Fighting'] } }))
      .toEqual([{ name: 'Blindvision', value: '10 ft.' }]);
    expect(raceRules.getSenses({ senses: [{ name: 'Blindvision', value: '30 ft.' }], race: { traits: [] }, class: { fightingStyles: ['Blind Fighting'] } }))
      .toEqual([{ name: 'Blindvision', value: '30 ft.' }]);
    expect(raceRules.getSenses({ senses: [], race: { traits: [] }, class: { fightingStyles: [] } }))
      .toEqual([]);
  });

  it('applies Darkvision minimum 120 ft. when lineage resolves to Drow (upgrade, add, never downgrade)', () => {
    // existing 60 ft. trait is upgraded to the minimum
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [darkvision60Trait], lineage: 'Drow' }
    })).toEqual([{ name: 'Darkvision', value: '120 ft.' }]);
    // no darkvision trait at all → one is added
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [], lineage: 'Drow' }
    })).toEqual([{ name: 'Darkvision', value: '120 ft.' }]);
    // minimum never downgrades superior darkvision
    expect(raceRules.getSenses({
      senses: [{ name: 'Darkvision', value: '240 ft.' }],
      race: { traits: [], lineage: 'Drow' }
    })).toEqual([{ name: 'Darkvision', value: '240 ft.' }]);
    // Wood Elf lineage never fires (negative control)
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [darkvision60Trait], lineage: 'Wood Elf' }
    })).toEqual([{ name: 'Darkvision', value: '60 ft.' }]);
  });

  it('applies Darkvision minimum 120 ft. when lineage resolves to Deep Gnome', () => {
    // 'Deep Gnome' is absent from races.json AND from the handler roster (owner
    // ruling B, 2026-12-14; S305 FACE 3) — this honor lane is its only surface
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [darkvision60Trait], lineage: 'Deep Gnome' }
    })).toEqual([{ name: 'Darkvision', value: '120 ft.' }]);
    // negative control: a non-Deep Gnome selection changes nothing
    expect(raceRules.getSenses({
      senses: [],
      race: { traits: [darkvision60Trait], subrace: { name: 'Forest Gnome' } }
    })).toEqual([{ name: 'Darkvision', value: '60 ft.' }]);
  });

  it('combines all lanes into one exact, localeCompare-sorted senses list (disk-shaped Dwarf)', () => {
    // order is part of the contract: localeCompare on name
    expect(raceRules.getSenses({
      senses: [{ name: 'Normal Vision', value: '60 ft.' }],
      race: { traits: [
        { name: 'Darkvision', description: 'You have darkvision with a range of 120 feet.' }, // Dwarf verbatim
        DWARF_STONECUNNING
      ] },
      abilities: [{ name: 'Wisdom', bonus: 2, skills: [{ name: 'Perception', bonus: 5 }] }]
    })).toEqual([
      { name: 'Darkvision', value: '120 ft.' },
      { name: 'Normal Vision', value: '60 ft.' },
      { name: 'Passive Insight', value: '12' }, // Wisdom-derived, ability-bonus fallback
      { name: 'Passive Perception', value: '15' }
    ]);
  });
});

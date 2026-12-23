// @maintained-by-ai 2026-12-11
// getPreSelectedSpells — spells auto-granted by class/subclass, race/subrace, and feats.
// Fixtures are anchored to the real disk data (public/data/[2024/]classes|races|feats.json)
// and outputs are pinned exactly, so fabricated rules can never sneak back in.
// Production caller is useWizardSpells; its own test mocks this module, so the
// extraction behavior is covered only here.
// One row per distinct code path or disk-fact pin; duplicate-path rows are
// intentionally absent (see 2026-12-11 trim).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getPreSelectedSpells } from './getPreSelectedSpells.js';

vi.mock('../ui/dataLoader.js', () => ({
  loadClassData: vi.fn(),
  loadRaceData: vi.fn(),
  loadFeatData: vi.fn(),
}));

import { loadClassData, loadRaceData, loadFeatData } from '../ui/dataLoader.js';

import classes5e from '../../../public/data/classes.json';
import races5e from '../../../public/data/races.json';
import feats5e from '../../../public/data/feats.json';
import classes2024 from '../../../public/data/2024/classes.json';
import races2024 from '../../../public/data/2024/races.json';
import feats2024 from '../../../public/data/2024/feats.json';

describe('getPreSelectedSpells', () => {
  beforeEach(() => {
    // Version-discriminating loaders: every rules:'2024' row below only passes if
    // the module forwards the ruleset correctly to each data loader.
    loadClassData.mockImplementation(v => Promise.resolve(v === '2024' ? classes2024 : classes5e));
    loadRaceData.mockImplementation(v => Promise.resolve(v === '2024' ? races2024 : races5e));
    loadFeatData.mockImplementation(v => Promise.resolve(v === '2024' ? feats2024 : feats5e));
  });

  it('returns [] for formData without any spell-granting selection', async () => {
    for (const input of [null, undefined, {}, { rules: '5e' }, { rules: '2024' }, { level: '5' }, { feats: null }, { feats: [] }]) {
      expect(await getPreSelectedSpells(input), `input: ${JSON.stringify(input)}`).toEqual([]);
    }
  });

  // Real 5e disk data: Cleric → Light Domain has bonus spell tiers at cleric 1
  // (Burning Hands, Faerie Fire), cleric 3 (Flaming Sphere, Scorching Ray),
  // cleric 5 (Daylight, Fireball). Wizard subclasses have NO spells arrays on disk.
  describe.each([
    { label: 'defaults to level 1 when level is missing', formData: { rules: '5e', class: { name: 'Cleric', subclass: { name: 'Light' } } }, expected: ['Burning Hands', 'Faerie Fire'] },
    { label: 'level 0 falls back to level 1', formData: { rules: '5e', level: 0, class: { name: 'Cleric', subclass: { name: 'Light' } } }, expected: ['Burning Hands', 'Faerie Fire'] },
    { label: 'level 2 stays at the cleric-1 tier', formData: { rules: '5e', level: 2, class: { name: 'Cleric', subclass: { name: 'Light' } } }, expected: ['Burning Hands', 'Faerie Fire'] },
    { label: 'string level "3" parses and hits the cleric-3 tier boundary', formData: { rules: '5e', level: '3', class: { name: 'Cleric', subclass: { name: 'Light' } } }, expected: ['Burning Hands', 'Faerie Fire', 'Flaming Sphere', 'Scorching Ray'] },
    { label: 'resolves class and subclass by lowercase index', formData: { rules: '5e', level: 3, class: { name: 'cleric', subclass: { name: 'light' } } }, expected: ['Burning Hands', 'Faerie Fire', 'Flaming Sphere', 'Scorching Ray'] },
    { label: 'level 5 adds the cleric-5 tier', formData: { rules: '5e', level: 5, class: { name: 'Cleric', subclass: { name: 'Light' } } }, expected: ['Burning Hands', 'Faerie Fire', 'Flaming Sphere', 'Scorching Ray', 'Daylight', 'Fireball'] },
    { label: 'class without subclass grants no spells', formData: { rules: '5e', level: 5, class: { name: 'Cleric' } }, expected: [] },
    { label: 'Wizard subclasses carry no authored spells on disk', formData: { rules: '5e', level: 5, class: { name: 'Wizard', subclass: { name: 'Evocation' } } }, expected: [] },
    { label: 'unknown class resolves to nothing', formData: { rules: '5e', level: 5, class: { name: 'NonExistentClass', subclass: { name: 'NonExistent' } } }, expected: [] },
  ])('5e class/subclass (%s)', ({ formData, expected }) => {
    it('returns exactly the spells available at that level', async () => {
      expect(await getPreSelectedSpells(formData)).toEqual(expected);
    });
  });

  // Race extraction pulls spell names from <em> markup, "know/learn X cantrip"
  // phrases, and definite prepared grants ("always have the X spell prepared" —
  // 2024 Forest Gnome) in real disk trait text. "know/learn <count> cantrips of
  // your choice" grants are PLAYER choices and pre-select nothing (the old regex
  // fabricated the count word itself as a spell name); choice prepared grants
  // ("that/those spell(s) prepared") never match the capture shape; definite
  // grants surface the canonical disk-cased spell name.
  // Ruling 5.5(2): the 5e SUBRACE trait lane is STRUCTURED — the racial_traits
  // `spells` face (min_character_level-gated) is the only grant carrier there;
  // trait prose is never parsed (the guard faces below pin the dead inference).
  // S57 (fixpass #1175): the RACE-level traits lane mirrors the validation
  // lane's structured reader (collectTraitSpellGrants) — the 5e Tiefling
  // "Infernal Legacy" ladder is the carrier; the prose arm still parses
  // alongside it (deduped by canonical name).
  describe.each([
    {
      label: '5e Tiefling level 1: the Infernal Legacy ladder\'s ungated rung (Thaumaturgy) — the structured face AND the "know the thaumaturgy cantrip" prose arm both resolve it, deduped to one (S57 mirror)',
      formData: { rules: '5e', level: 1, race: { name: 'Tiefling' } },
      expected: ['Thaumaturgy'],
    },
    // S57 (fixpass #1175): the race-level structured mirror — the wizard now
    // pre-checks the book-granted ladder at char 3/5 (the prose never matched
    // the "you can cast the X spell" copy; the races.json:1126-1140 `spells`
    // face is the carrier, min_character_level-gated). The level-1 pin above
    // stays green: the gate holds one level below the boundary.
    {
      label: '5e Tiefling level 2: still only Thaumaturgy (the min_character_level 3 gate holds one level below the boundary)',
      formData: { rules: '5e', level: 2, race: { name: 'Tiefling' } },
      expected: ['Thaumaturgy'],
    },
    {
      label: '5e Tiefling level 3: the Hellish Rebuke ladder rung enters (spells bucket precedes cantrips in the merge order)',
      formData: { rules: '5e', level: 3, race: { name: 'Tiefling' } },
      expected: ['Hellish Rebuke', 'Thaumaturgy'],
    },
    {
      label: '5e Tiefling level 5: both ladder rungs (Hellish Rebuke + Darkness) alongside Thaumaturgy',
      formData: { rules: '5e', level: 5, race: { name: 'Tiefling' } },
      expected: ['Hellish Rebuke', 'Darkness', 'Thaumaturgy'],
    },
    {
      label: '5e Elf+High Elf: the Cantrip trait is a CHOICE menu (trait_specific.spell_options) — pre-selects nothing (the menu is never a grant; ruling 5.5(2))',
      formData: { rules: '5e', level: 1, race: { name: 'Elf', subrace: { name: 'High Elf' } } },
      expected: [],
    },
    {
      label: '5e Elf+Dark Elf Drow Magic structured `spells` face (ruling 5.5(2)): level 1 grants the ungated Dancing Lights only — the prose lane that resolved this before is dead',
      formData: { rules: '5e', level: 1, race: { name: 'Elf', subrace: { name: 'Dark Elf' } } },
      expected: ['Dancing Lights'],
    },
    {
      label: '5e Elf+Dark Elf at level 2: still no Faerie Fire (the min_character_level 3 gate holds one level below the boundary)',
      formData: { rules: '5e', level: 2, race: { name: 'Elf', subrace: { name: 'Dark Elf' } } },
      expected: ['Dancing Lights'],
    },
    {
      label: '5e Elf+Dark Elf at level 3: the Faerie Fire ladder grant enters (spells bucket precedes cantrips in the merge order)',
      formData: { rules: '5e', level: 3, race: { name: 'Elf', subrace: { name: 'Dark Elf' } } },
      expected: ['Faerie Fire', 'Dancing Lights'],
    },
    {
      label: '5e Elf+Dark Elf at level 5: both ladder grants (Faerie Fire + Darkness) alongside Dancing Lights',
      formData: { rules: '5e', level: 5, race: { name: 'Elf', subrace: { name: 'Dark Elf' } } },
      expected: ['Faerie Fire', 'Darkness', 'Dancing Lights'],
    },
    {
      label: '5e Genasi+Earth Genasi Merge With Stone structured grant: Pass Without Trace (no character-level gate; the "cast the X spell" prose the old lane never matched)',
      formData: { rules: '5e', level: 1, race: { name: 'Genasi', subrace: { name: 'Earth Genasi' } } },
      expected: ['Pass Without Trace'],
    },
    {
      label: '5e Gnome+Forest Gnome Natural Illusionist structured grant: Minor Illusion (now data-driven)',
      formData: { rules: '5e', level: 1, race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } },
      expected: ['Minor Illusion'],
    },
    {
      label: '5e Dwarf+Hill Dwarf: racial_traits carry NO structured spell face — honest absence attributes nothing',
      formData: { rules: '5e', level: 1, race: { name: 'Dwarf', subrace: { name: 'Hill Dwarf' } } },
      expected: [],
    },
    {
      label: '2024 Tiefling: the Fiendish Legacies table rides the selection lane (ruling 5.5(1)) — an unchosen legacy attributes NOTHING; only the unconditional Otherworldly Presence pre-selects (the old em-table pull of all three legacies is dead)',
      formData: { rules: '2024', level: 1, race: { name: 'Tiefling' } },
      expected: ['Thaumaturgy'],
    },
    {
      label: '2024 Tiefling + Abyssal chosen: the lineage lane is structured (Elf-style) — pre-selection still surfaces nothing but Thaumaturgy; the chosen legacy\'s grants ride the sheet/validation lanes, the table prose never leaks',
      formData: { rules: '2024', level: 1, race: { name: 'Tiefling', subrace: { name: 'Abyssal' } } },
      expected: ['Thaumaturgy'],
    },
    {
      label: '2024 Gnome: prepared grant "always have the Speak with Animals spell prepared" captures the spell, and "Mending and Prestidigitation cantrips" splits into both disk-cased cantrips (both subrace descriptions are scanned regardless of selection — separate selection quirk, reported)',
      formData: { rules: '2024', level: 1, race: { name: 'Gnome' } },
      expected: ['Speak with Animals', 'Minor Illusion', 'Mending', 'Prestidigitation'],
    },
    {
      label: '2024 Forest Gnome subrace selection pre-selects the prepared grant Speak with Animals (subrace-lane regression pin; the scan-both-subraces quirk adds Rock Gnome\'s cantrips too)',
      formData: { rules: '2024', level: 1, race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } },
      expected: ['Speak with Animals', 'Minor Illusion', 'Mending', 'Prestidigitation'],
    },
    {
      label: '2024 Elf traits surface nothing (Elfish Lineage table holds <em>Dancing Lights</em>/<em>Faerie Fire</em> — the lineage-skip guard is the only thing keeping them out)',
      formData: { rules: '2024', level: 1, race: { name: 'Elf' } },
      expected: [],
    },
  ])('race/subrace extraction (%s)', ({ formData, expected }) => {
    it('returns exactly the disk-derived spell list', async () => {
      expect(await getPreSelectedSpells(formData)).toEqual(expected);
    });
  });

  // Ruling 5.5(2) guard faces the disk cannot exercise: prose-alone inference
  // stays DEAD (a subrace trait with spell prose but NO structured face grants
  // nothing — silently: absence is honest), and a malformed structured face is
  // loud and grants nothing (a malformed min_character_level refuses its row —
  // never grants it ungated; no-fallback law).
  describe('5e subrace structured-grant guard faces (STRUCT fixtures)', () => {
    const structRaceWith = (racialTraits) => [{
      name: 'STRUCT Race',
      traits: [],
      subraces: [{ name: 'STRUCT Sub', description: '', racial_traits: racialTraits }],
    }];
    const structFormData = { rules: '5e', level: 5, race: { name: 'STRUCT Race', subrace: { name: 'STRUCT Sub' } } };

    it('prose alone no longer grants: spell prose without the structured face attributes nothing, silently', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      loadRaceData.mockResolvedValue(structRaceWith([
        { index: 'prose-only', name: 'Prose Only Magic', description: 'You know the Fire Bolt cantrip and can cast the Faerie Fire spell once.' },
      ]));
      const result = await getPreSelectedSpells(structFormData);
      expect(result).toEqual([]);
      expect(errorSpy).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('a malformed spells face (not an array) is loud and grants nothing', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      loadRaceData.mockResolvedValue(structRaceWith([
        { index: 'bad-shape', name: 'Bad Shape', description: '', spells: 'Fire Bolt' },
      ]));
      const result = await getPreSelectedSpells(structFormData);
      expect(result).toEqual([]);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('unexpected spells shape'));
      errorSpy.mockRestore();
    });

    it('a malformed min_character_level refuses its row — never grants it ungated (no-fallback law)', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      loadRaceData.mockResolvedValue(structRaceWith([
        { index: 'bad-gate', name: 'Bad Gate', description: '', spells: [{ name: 'Faerie Fire', min_character_level: 'three' }] },
      ]));
      const result = await getPreSelectedSpells(structFormData);
      expect(result).toEqual([]);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('malformed min_character_level'));
      errorSpy.mockRestore();
    });
  });

  // 2024 Barbarian Path of the Wild Heart majors spell tiers on disk:
  // Speak with Animals (lvl 1), Beast Sense (lvl 2), Commune with Nature (lvl 10).
  describe.each([
    { level: 1, expected: ['Speak with Animals'] },
    { level: 2, expected: ['Speak with Animals', 'Beast Sense'] },
    { level: 9, expected: ['Speak with Animals', 'Beast Sense'] },
    { level: 10, expected: ['Speak with Animals', 'Beast Sense', 'Commune with Nature'] },
  ])('2024 Path of the Wild Heart majors at level %s', ({ level, expected }) => {
    it('gates major spells by their disk level, exactly', async () => {
      expect(await getPreSelectedSpells({ rules: '2024', level, class: { name: 'Barbarian', major: { name: 'Path of the Wild Heart' } } })).toEqual(expected);
    });
  });

  it('does not pull spells from other majors of the same class', async () => {
    expect(await getPreSelectedSpells({ rules: '2024', level: 10, class: { name: 'Barbarian', major: { name: 'Path of the Berserker' } } })).toEqual([]);
  });

  describe.each([
    { label: '2024 Druid gets Druidic (Speak with Animals)', formData: { rules: '2024', level: 1, class: { name: 'Druid' } }, expected: ['Speak with Animals'] },
    { label: '5e Druid does not', formData: { rules: '5e', level: 1, class: { name: 'Druid' } }, expected: [] },
    { label: '2024 non-Druid classes do not', formData: { rules: '2024', level: 1, class: { name: 'Wizard' } }, expected: [] },
    { label: '2024 Fey Touched grants exactly Misty Step', formData: { rules: '2024', level: 1, feats: ['Fey Touched'] }, expected: ['Misty Step'] },
    { label: '2024 Shadow Touched grants exactly Invisibility', formData: { rules: '2024', level: 1, feats: ['Shadow Touched'] }, expected: ['Invisibility'] },
    { label: '2024 Magic Initiate pre-selects nothing — "learn two cantrips of your choice" is a player choice, never the fabricated count word "two" (chosen spells arrive via magicInitiateInstances)', formData: { rules: '2024', level: 1, feats: ['Magic Initiate'] }, expected: [] },
    { label: '5e Magic Initiate contributes nothing (disk descriptions are string arrays, extraction gate never fires)', formData: { rules: '5e', level: 1, feats: ['Magic Initiate'] }, expected: [] },
    { label: '5e feats scope is version-correct: Fey Touched does not exist in 5e disk data', formData: { rules: '5e', level: 1, feats: ['Fey Touched'] }, expected: [] },
  ])('hardcoded and feat grants (%s)', ({ formData, expected }) => {
    it('returns exactly the granted spell list', async () => {
      expect(await getPreSelectedSpells(formData)).toEqual(expected);
    });
  });

  it('reports loudly and pre-selects nothing for an unresolvable cantrip-grant phrase', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    loadFeatData.mockResolvedValue([{
      name: 'Homebrew Spark',
      description: 'You know the Flibbertigibbet cantrip.',
    }]);
    const result = await getPreSelectedSpells({ rules: '5e', level: 1, feats: ['Homebrew Spark'] });
    expect(result).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Flibbertigibbet'));
    errorSpy.mockRestore();
  });

  // Order proof: class spells, then race (spells before cantrips), then feats.
  // Aasimar (2024) supplies the race leg's Light cantrip; the duplicated feat
  // exercises dedupe (an exact-array toEqual fails if duplicates survive).
  it('merges class, race, and feat sources in order, deduplicated', async () => {
    const formData = {
      rules: '2024',
      level: 3,
      class: { name: 'Barbarian', major: { name: 'Path of the Wild Heart' } },
      race: { name: 'Aasimar' },
      feats: ['Fey Touched', 'Fey Touched'],
    };
    const result = await getPreSelectedSpells(formData);
    expect(result).toEqual(['Speak with Animals', 'Beast Sense', 'Light', 'Misty Step']);
  });
});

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
  describe.each([
    {
      label: '5e Tiefling Infernal Legacy "know the thaumaturgy cantrip" resolves to the disk-cased Thaumaturgy',
      formData: { rules: '5e', level: 1, race: { name: 'Tiefling' } },
      expected: ['Thaumaturgy'],
    },
    {
      label: '5e Elf+High Elf "know one cantrip of your choice" is a player choice — pre-selects nothing (never the count word "one")',
      formData: { rules: '5e', level: 1, race: { name: 'Elf', subrace: { name: 'High Elf' } } },
      expected: [],
    },
    {
      label: '5e Elf+Dark Elf Drow Magic "know the dancing lights cantrip" resolves to disk-cased Dancing Lights',
      formData: { rules: '5e', level: 1, race: { name: 'Elf', subrace: { name: 'Dark Elf' } } },
      expected: ['Dancing Lights'],
    },
    {
      label: '2024 Tiefling em-table legacies + Otherworldly Presence surface disk-cased names (em-table pull of all three legacies is a separate subrace-selection quirk, not a capture bug)',
      formData: { rules: '2024', level: 1, race: { name: 'Tiefling' } },
      expected: ['Darkness', 'Poison Spray', 'Chill Touch', 'Fire Bolt', 'Thaumaturgy'],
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

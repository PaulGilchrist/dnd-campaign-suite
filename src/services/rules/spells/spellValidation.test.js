// @maintained-by-ai 2026-12-14
// spellValidation.js contract suite — REAL disk rules data (both rulesets) served through a
// version-aware dataLoader mock; expectations are byte-exact against disk so every row is
// falsifiable.
//
// MODULE SPLIT vs spellLimits.js: spellValidation.js is the creation-wizard advisory layer —
// it extracts spell-granting sources (race/background/feat/class) and reports "outside class
// spell list" warnings. Cap/limit violation strings live in spellLimits.js — never regrown
// here (spellValidation.js disclaims limit checks in-source). Consumer: WizardStepSpells.jsx
// imports getSpellValidationInfo, hasMagicalSecretsAccess, MAGICAL_SECRETS_CLASS_LISTS;
// validateSpells is reached in production only via getSpellValidationInfo.
//
// SIBLING SPLIT: spellValidation.prose-stoplist.test.js owns the catalog-drop CHANNEL split
// (stoplisted quantifiers -> console.debug, real catalog misses -> console.error, both
// versions, with call-count/order assertions). This file keeps only drop-free extraction
// behavior (canonicalization, conjunction/slash splits) plus the quantifier-drop evidence
// the feat-parse rows need as proof their parser ran.
//
// Dead-export census: getClassSpellList has ZERO production callers — reported for owner
// removal; its tripwire rows were pruned with this pass.
//
// Pinned quirks (spellValidation.js file:line):
//  - :454 hasMagicalSecretsAccess is a pure level-number gate (Bard+2024, lv>=10, parseInt
//    coercion); it does NOT read class_levels.
//
// Fixture integrity: all rules data imported from public/data at load (drift throws);
// synthetic inputs appear ONLY as clearly-labeled STRUCT* fixtures for arms disk cannot
// exercise, and impersonate no real entity. No fabricated class-list spell rows.
// Mock census: spellValidation.js:7 imports exactly 5 dataLoader exports -> mock is exact-of-5.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../../ui/dataLoader.js', () => ({
  loadClassData: vi.fn(),
  loadRaceData: vi.fn(),
  loadBackgroundData: vi.fn(),
  loadFeatData: vi.fn(),
  loadSpells: vi.fn(),
}));

import * as dataLoader from '../../ui/dataLoader.js';
import {
  getSpellSources,
  validateSpells,
  getSpellValidationInfo,
  hasMagicalSecretsAccess,
  MAGICAL_SECRETS_CLASS_LISTS,
} from './spellValidation.js';

// --- REAL disk law (drift throws at import) ---
const disk = (p) => JSON.parse(readFileSync(resolve(process.cwd(), 'public', p), 'utf8'));
const classes5e = disk('data/classes.json');
const classes2024 = disk('data/2024/classes.json');
const races5e = disk('data/races.json');
const races2024 = disk('data/2024/races.json');
const feats5e = disk('data/feats.json');
const feats2024 = disk('data/2024/feats.json');
const spells5e = disk('data/spells.json');
const spells2024 = disk('data/2024/spells.json');
const backgrounds2024 = disk('data/2024/backgrounds.json');
// 5e backgrounds.json does not exist; the real loader marks it optional (dataLoader.js)
// and resolves [] — served honestly below.

// Violation string literals, chokepointed once (spellValidation.js producers):
const notFound = (name) => `Spell "${name}" not found in spell database.`;
const OUTSIDE_ONE = 'Spell (1) chosen outside of the class spell list.';
const OUTSIDE_TWO = 'Spell(s) (2) chosen outside of the class spell list.';

let consoleError;
let consoleDebug;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(dataLoader.loadClassData).mockImplementation(async (version = '5e') =>
    version === '2024' ? classes2024 : classes5e,
  );
  vi.mocked(dataLoader.loadRaceData).mockImplementation(async (version = '5e') =>
    version === '2024' ? races2024 : races5e,
  );
  vi.mocked(dataLoader.loadBackgroundData).mockImplementation(async (version = '5e') =>
    version === '2024' ? backgrounds2024 : [],
  );
  vi.mocked(dataLoader.loadFeatData).mockImplementation(async (version = '5e') =>
    version === '2024' ? feats2024 : feats5e,
  );
  vi.mocked(dataLoader.loadSpells).mockImplementation(async (version = '5e') =>
    version === '2024' ? spells2024 : spells5e,
  );
  // Drop channels: console.error is the real-validation-failure path; benign prose
  // quantifiers ('two'/'another') go to console.debug. Spy both to keep lane output
  // clean and let the feat-parse rows assert the exact drop evidence.
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  consoleDebug = vi.spyOn(console, 'debug').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('spellValidation', () => {
  describe('getSpellSources — disk-backed extraction', () => {
    it('extracts the full 2024 sources shape for Wizard + Gnome, byte-exact arrays', async () => {
      const result = await getSpellSources(
        { class: { name: 'Wizard' }, race: { name: 'Gnome' } },
        '2024',
      );

      expect(result).toStrictEqual({
        class: { name: 'Wizard', spellList: ['Wizard'], isSpellcaster: true },
        race: {
          name: 'Gnome',
          // #47 (was the cross-contamination pin — this pin literally listed BOTH
          // lineages' grants in one set): the Gnomish Lineage trait is a choose-one
          // table. Its prose lists EVERY lineage's row and its automation.options
          // lane grants only the CHOSEN option's row; no subrace selected attributes
          // nothing ("Choose one of the following options" grants nothing until one
          // is chosen), and no subrace description is parsed.
          spells: [],
          cantrips: [],
        },
        background: { name: '', spells: [], cantrips: [] },
        feats: { grantedSpells: [], grantedCantrips: [], spellListAccess: [] },
      });
      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleDebug).not.toHaveBeenCalled();
      // unchosen lineage lane: the spell catalog is never touched
      expect(dataLoader.loadSpells).not.toHaveBeenCalled();
    });

    it('#47: Rock Gnome gets the Rock Gnome table ONLY — Forest Gnome grants excluded', async () => {
      const sources = await getSpellSources(
        { class: { name: 'Wizard' }, race: { name: 'Gnome', subrace: { name: 'Rock Gnome' } } },
        '2024',
      );

      // S293 data-fidelity migration: the 2024 PHB Gnomish Lineage has NO level
      // ladder — Rock Gnome is cantrips-only ("You know the Mending and
      // Prestidigitation cantrips" + the clockwork device). The retired
      // fabricated level3Spell 'Prestidigitation' / level5Spell 'Protection from
      // Energy' option rows are GONE, so the leveled-spell set is empty; both
      // cantrips enter through the option's `cantrips` ARRAY face (S305 FACE 1
      // — the disk now authors BOTH, matching the book: "You know the Mending
      // and Prestidigitation cantrips", PHB 2024; the chosen subrace's prose
      // dedupes against the structured face).
      expect(sources.race.spells).toStrictEqual([]);
      expect(sources.race.cantrips).toStrictEqual(['Mending', 'Prestidigitation']);
      // the cross-contamination closure, byte-exact: the Forest Gnome lineage's
      // grants are absent from a Rock Gnome's allowed set
      expect(sources.race.cantrips).not.toContain('Minor Illusion');
      expect(sources.race.spells).not.toContain('Speak with Animals');
      expect(sources.race.spells).not.toContain('Call Lightning');
      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleDebug).not.toHaveBeenCalled();
      // catalog loaded exactly once (module-level cache; first 2024 load in the file —
      // the unchosen-lane row above never touches it)
      expect(dataLoader.loadSpells).toHaveBeenCalledTimes(1);
      expect(dataLoader.loadSpells).toHaveBeenCalledWith('2024');
    });

    it('#47: Forest Gnome gets the Forest Gnome table ONLY — Rock Gnome grants excluded', async () => {
      const sources = await getSpellSources(
        { class: { name: 'Wizard' }, race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } },
        '2024',
      );

      // S293 data-fidelity migration: Speak with Animals is the LEVEL-1 grant
      // (level1Spell — "You also always have the Speak with Animals spell
      // prepared", PHB 2024); the retired fabricated level5Spell 'Call Lightning'
      // is GONE (no 2024 PHB face grants it to Gnomes).
      expect(sources.race.spells).toStrictEqual(['Speak with Animals']);
      expect(sources.race.cantrips).toStrictEqual(['Minor Illusion']);
      // the mirror exclusion: the Rock Gnome lineage's grants are absent
      expect(sources.race.spells).not.toContain('Protection from Energy');
      expect(sources.race.cantrips).not.toContain('Mending');
      expect(sources.race.cantrips).not.toContain('Prestidigitation');
      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleDebug).not.toHaveBeenCalled();
    });

    it('#47 family: the Elf lineage lane filters identically (Drow table only)', async () => {
      const sources = await getSpellSources(
        { class: { name: 'Wizard' }, race: { name: 'Elf', subrace: { name: 'Drow' } } },
        '2024',
      );

      expect(sources.race.spells).toStrictEqual(['Faerie Fire', 'Darkness']);
      expect(sources.race.cantrips).toStrictEqual(['Dancing Lights']);
      // High Elf / Wood Elf grants excluded
      expect(sources.race.cantrips).not.toContain('Prestidigitation');
      expect(sources.race.cantrips).not.toContain('Druidcraft');
      expect(sources.race.spells).not.toContain('Detect Magic');
      expect(sources.race.spells).not.toContain('Misty Step');
      expect(sources.race.spells).not.toContain('Longstrider');
      expect(sources.race.spells).not.toContain('Pass Without Trace');
      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleDebug).not.toHaveBeenCalled();
    });

    // B1 — 2024 Tiefling Fiendish-Legacy lane (the LINEAGE_OPTION_SPELL_FIELDS
    // contract-revisit evidence): the chosen legacy's ladder + the Otherworldly
    // Presence Thaumaturgy prose ALL enter the allowed set — the wizard's
    // validation lane never false-warns the book-granted race spells. The chosen
    // spellcasting ability is NOT a spell token: the contract at :48 keeps
    // reading only the cantrips array + level1/3/5Spell scalars, unchanged by B1
    // (the data edit removed a fabricated ability field from the DERIVED cantrip
    // face — a face this lane never reads for grants; its prose is untouched).
    it('B1: 2024 Tiefling Infernal — legacy ladder + Thaumaturgy all allowed, zero false warnings on a non-caster', async () => {
      const formData = { class: { name: 'Fighter' }, race: { name: 'Tiefling', subrace: { name: 'Infernal' } } };
      const sources = await getSpellSources(formData, '2024');

      // the chosen legacy's option-lane fields (cantrip / level3 / level5, disk-level
      // bucketed) + the Otherworldly Presence prose cantrip (case-fold catalog rescue)
      expect(sources.race.spells).toStrictEqual(['Hellish Rebuke', 'Darkness']);
      expect(sources.race.cantrips).toStrictEqual(['Fire Bolt', 'Thaumaturgy']);
      // rival legacies excluded (Abyssal / Chthonic grants absent)
      expect(sources.race.cantrips).not.toContain('Poison Spray');
      expect(sources.race.cantrips).not.toContain('Chill Touch');
      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleDebug).not.toHaveBeenCalled();

      // end-to-end: selecting all four book grants on a non-caster host warns nothing
      const validation = await validateSpells(formData, ['Fire Bolt', 'Hellish Rebuke', 'Darkness', 'Thaumaturgy'], spells2024, '2024');
      expect(validation.warnings).toEqual([]);
      expect(validation.valid).toBe(true);
    });

    it('<em> grants OUTSIDE the old hardcoded list extract via the catalog, level-bucketed (STRUCT fixture)', async () => {
      // Pre-fix discriminator: 'Cure Wounds' (level 1) and 'Fire Bolt' (level 0) sit in
      // NEITHER old hardcoded arm list and were silently missed; '<em>light</em>' is
      // case-fold rescued to the disk title; 'Mend' is a plausible miss that drops loud.
      // No 'know/learn ... cantrip' phrasing, so only the <em> arm can fire.
      vi.mocked(dataLoader.loadRaceData).mockResolvedValue([
        {
          name: 'STRUCT Race',
          traits: [{
            description: 'Your lineage grants you the <em>Cure Wounds</em> spell and the <em>Fire Bolt</em> cantrip. You also carry <em>light</em> and <em>Mend</em> magic.',
          }],
        },
      ]);
      const sources = await getSpellSources(
        { class: { name: 'Wizard' }, race: { name: 'STRUCT Race' } },
        '5e',
      );
      expect(sources.race.spells).toStrictEqual(['Cure Wounds']);
      expect(sources.race.cantrips).toStrictEqual(['Fire Bolt', 'Light']);
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('dropping non-spell token "Mend" captured from feature text (not in 5e spell catalog)'),
      );
      expect(consoleDebug).not.toHaveBeenCalled();
    });

    it.each([
      [
        '2024',
        ['Magic Initiate', 'Fey Touched', 'Shadow Touched', 'Telepathy', 'Not A Feat'],
        {
          grantedSpells: ['Misty Step', 'Invisibility', 'Detect Thoughts'],
          // disk MI prose "You learn two cantrips" captures 'two'; the quantifier is
          // catalog-refused and never reaches the granted lists. 'Not A Feat' is a
          // silent find-miss.
          grantedCantrips: [],
          spellListAccess: ['Any class (chosen by player)'],
        },
      ],
      [
        '5e',
        ['Magic Initiate'],
        // 5e feat descriptions are ARRAYS on disk; the joinDescription coercion feeds them
        // through the same catalog-validated parser. The debug-dropped 'two' is the proof
        // the parse arm ran at all (pre-coercion the element-check gate bypassed parsing).
        { grantedSpells: [], grantedCantrips: [], spellListAccess: ['Any class (chosen by player)'] },
      ],
    ])('%s feats %j aggregate exactly', async (version, feats, expected) => {
      const result = await getSpellSources({ class: { name: 'Wizard' }, feats }, version);

      expect(result.feats).toStrictEqual(expected);
      if (version === '5e') {
        expect(consoleDebug).toHaveBeenCalledWith(expect.stringContaining('"two"'));
        expect(consoleError).not.toHaveBeenCalled();
      }
    });

    it('a 5e ARRAY feat description parses through the catalog-validated path (STRUCT fixture)', async () => {
      vi.mocked(dataLoader.loadFeatData).mockResolvedValue([
        {
          name: 'STRUCT Feat',
          description: [
            'You gain spellcasting. You know the <em>Light</em> cantrip,',
            'and you learn the Guidance cantrip.',
          ],
        },
      ]);
      const sources = await getSpellSources(
        { class: { name: 'Wizard' }, feats: ['STRUCT Feat'] },
        '5e',
      );
      // em-arm (catalog-validated, level-bucketed) + catalog pattern-arm both fire on the
      // joined text: pre-coercion this row extracted NOTHING (element-check gate -> early
      // bypass).
      expect(sources.feats.grantedCantrips).toStrictEqual(['Light', 'Guidance']);
      expect(sources.feats.grantedSpells).toStrictEqual([]);
    });

    it('guards absent sources and refuses off-disk/non-caster classes', async () => {
      const empty = await getSpellSources({}, '5e');
      expect(empty).toStrictEqual({
        class: { name: '', spellList: [], isSpellcaster: false },
        race: { name: '', spells: [], cantrips: [] },
        background: { name: '', spells: [], cantrips: [] },
        feats: { grantedSpells: [], grantedCantrips: [], spellListAccess: [] },
      });
      expect(dataLoader.loadClassData).not.toHaveBeenCalled();
      expect(dataLoader.loadRaceData).not.toHaveBeenCalled();
      expect(dataLoader.loadBackgroundData).not.toHaveBeenCalled();
      expect(dataLoader.loadFeatData).not.toHaveBeenCalled();

      // Named-but-off-disk class + anonymous race/background entries: only the class
      // loader runs, spellList is empty, and isSpellcaster is FALSE — the disk table has
      // no rows to admit the name. Anonymous entries carry '' names and never reach
      // their loaders.
      const offDisk = await getSpellSources(
        { class: { name: 'Artificer' }, race: {}, background: {}, feats: [] },
        '5e',
      );
      expect(offDisk.class).toStrictEqual({ name: 'Artificer', spellList: [], isSpellcaster: false });
      expect(offDisk.race).toStrictEqual({ name: '', spells: [], cantrips: [] });
      expect(dataLoader.loadClassData).toHaveBeenCalledTimes(1);
      expect(dataLoader.loadRaceData).not.toHaveBeenCalled();
      expect(dataLoader.loadBackgroundData).not.toHaveBeenCalled();
      expect(dataLoader.loadFeatData).not.toHaveBeenCalled();
    });

    it.each([
      // no spellcasting row on disk -> not a caster (barbarian/monk share this arm)
      ['5e Fighter lv1 — zero spellcasting rows at every level', 'Fighter', '5e', null, 1, false],
      // ungated lv1 row -> caster
      ['5e Wizard lv1 — disk lv1 spellcasting row', 'Wizard', '5e', null, 1, true],
      // subclass rows gate on level (EK rows start lv3)
      ['5e Fighter lv2 + Eldritch Knight — subclass rows start lv3', 'Fighter', '5e', 'Eldritch Knight', 2, false],
      ['5e Fighter lv3 + Eldritch Knight — subclass row reaches level', 'Fighter', '5e', 'Eldritch Knight', 3, true],
      // 2024 required_major gating (both directions; 2024 Fighter/Rogue share the arm)
      ['2024 Rogue lv3 no major — required_major mismatch', 'Rogue', '2024', null, 3, false],
      ['2024 Rogue lv3 + Arcane Trickster — required_major match', 'Rogue', '2024', 'Arcane Trickster', 3, true],
    ])('disk-table caster oracle: %s', async (_label, name, version, major, level, expected) => {
      const formData = { class: { name, major: major ? { name: major } : undefined }, level };
      const sources = await getSpellSources(formData, version);
      expect(sources.class.isSpellcaster).toBe(expected);
    });

    it('joins array descriptions identically in BOTH version arms (STRUCT fixture)', async () => {
      // Same two-element array description through both version arms: BOTH coerce via the
      // shared joinDescription and the catalog-validated parser captures. Pre-fix the 2024
      // arm read the array raw and string-coercion inserted a comma that broke the \s+
      // gate -> no capture (retired disk-inert quirk; extractor-family consistency — the
      // feat/background extractors always join).
      // #47: the subrace arm now parses only the CHOSEN subrace — the fixture names
      // it and the formData selects it, so both arms still feed the shared join.
      const structRace = {
        name: 'STRUCT Race',
        traits: [{ description: ['You know the Guidance', 'cantrip.'] }],
        subraces: [{ name: 'STRUCT Subrace', description: ['You know the Light', 'cantrip.'] }],
      };
      vi.mocked(dataLoader.loadRaceData).mockResolvedValue([structRace]);

      const formData = { class: { name: 'Wizard' }, race: { name: 'STRUCT Race', subrace: { name: 'STRUCT Subrace' } } };
      const expectedRace = { name: 'STRUCT Race', spells: [], cantrips: ['Guidance', 'Light'] };
      expect((await getSpellSources(formData, '5e')).race).toStrictEqual(expectedRace);
      expect((await getSpellSources(formData, '2024')).race).toStrictEqual(expectedRace);
    });

    it.each([
      ['features', [{ description: ['You know the <em>Guidance</em> cantrip.'] }]],
      ['traits', [{ description: 'You know the Produce Flame cantrip' }]], // features||traits fallback
    ])('extracts background spells via the %s key (STRUCT fixture)', async (key, entries) => {
      vi.mocked(dataLoader.loadBackgroundData).mockResolvedValue([
        { name: 'STRUCT Background', [key]: entries },
      ]);
      const formData = { class: { name: 'Wizard' }, background: { name: 'STRUCT Background' } };

      const sources = await getSpellSources(formData, '5e');
      // row 1's <em> capture and row 2's pattern-arm capture both land cantrip-bucket via
      // the disk catalog and are canonicalized to disk titles
      expect(sources.background.spells).toEqual([]);
      expect(sources.background.cantrips).toEqual(key === 'features' ? ['Guidance'] : ['Produce Flame']);

      // same grant flows through validateSpells' allowed set (off both Wizard and Fighter)
      const fighter = await validateSpells(
        { ...formData, class: { name: 'Fighter' } },
        key === 'features' ? ['Guidance'] : ['Produce Flame'],
        spells5e,
        '5e',
      );
      expect(fighter.warnings).toEqual([]);
      expect(fighter.valid).toBe(true);
    });
  });

  describe('#1530 catalog-backed capture filter', () => {
    it('5e Tiefling disk prose "thaumaturgy" is canonicalized to titled, zero junk dropped', async () => {
      const sources = await getSpellSources(
        { class: { name: 'Fighter' }, race: { name: 'Tiefling' } },
        '5e',
      );
      expect(sources.race.cantrips).toStrictEqual(['Thaumaturgy']); // case-fold rescue, titled bytes
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('slash-joined prose fragments split before catalog matching', async () => {
      vi.mocked(dataLoader.loadRaceData).mockResolvedValue([
        { name: 'STRUCT Race', traits: [{ description: 'You know the light/thaumaturgy cantrip.' }] },
      ]);
      const sources = await getSpellSources(
        { class: { name: 'Wizard' }, race: { name: 'STRUCT Race' } },
        '5e',
      );
      expect(sources.race.cantrips).toStrictEqual(['Light', 'Thaumaturgy']);
    });
  });

  describe('validateSpells', () => {
    it.each([
      ['empty array', []],
      ['null', null],
    ])('short-circuits %s with zero loader round-trips', async (_label, selection) => {
      const result = await validateSpells({ class: { name: 'Wizard' } }, selection, spells5e, '5e');

      expect(result).toStrictEqual({ warnings: [], valid: true });
      expect(dataLoader.loadClassData).not.toHaveBeenCalled();
      expect(dataLoader.loadRaceData).not.toHaveBeenCalled();
    });

    it('warns per unknown spell, byte-exact, not-found before the consolidated off-list warning', async () => {
      const single = await validateSpells(
        { class: { name: 'Wizard' } },
        ['Not A Spell'],
        spells5e,
        '5e',
      );
      expect(single.valid).toBe(false);
      expect(single.warnings).toStrictEqual([{ message: notFound('Not A Spell'), type: 'warning' }]);

      const mixed = await validateSpells(
        { class: { name: 'Wizard' } },
        ['Not A Spell', 'Cure Wounds'], // Cure Wounds: found, but off the Wizard list
        spells5e,
        '5e',
      );
      expect(mixed.valid).toBe(false);
      // not-found fires per-spell during iteration; off-list consolidates after (count order)
      expect(mixed.warnings).toStrictEqual([
        { message: notFound('Not A Spell'), type: 'warning' },
        { message: OUTSIDE_ONE, type: 'warning' },
      ]);
    });

    it.each([
      [['guidance'], OUTSIDE_ONE], // found via s.index arm; if that arm dies this flips to not-found bytes
      [['Cure Wounds', 'Guidance'], OUTSIDE_TWO], // consolidated single warning, plural form
    ])('%j off the Wizard disk list -> one consolidated warning', async (selection, expected) => {
      const result = await validateSpells(
        { class: { name: 'Wizard' } },
        selection,
        spells5e,
        '5e',
      );

      expect(result.valid).toBe(false);
      expect(result.warnings).toStrictEqual([{ message: expected, type: 'warning' }]);
    });

    it.each([
      ['Fighter', ['Fireball'], []], // half-caster proxy: Wizard-list spells allowed
      ['Rogue', ['Fireball'], []],
      ['Fighter', ['Guidance'], [OUTSIDE_ONE]], // Guidance is Cleric/Druid — proxy must not widen
      ['Monk', ['Darkness'], []], // hardcoded monk name list (Darkness is off every monk disk list)
      ['Monk', ['Guidance'], [OUTSIDE_ONE]],
    ])('%s selects %j', async (className, selection, expected) => {
      const result = await validateSpells({ class: { name: className } }, selection, spells5e, '5e');

      expect(result.warnings.map((w) => w.message)).toEqual(expected);
      expect(result.valid).toBe(expected.length === 0);
    });

    it.each([
      ['bare Cleric', {}, ['Darkness'], [OUTSIDE_ONE]], // disk: Darkness = Sorcerer/Warlock/Wizard
      // Ruling 5.5(1): the Fiendish Legacies table rides the selection lane — an
      // unchosen Tiefling attributes NO legacy grants (Darkness is off the Cleric
      // disk list; the old em-table pull leaked ALL THREE legacies into this set).
      // The selection picks are all off the Cleric disk list, so each row is
      // falsifiable by the grant lane alone — the chosen legacy's grants pass,
      // a rival legacy's are refused (the Gnome cross-contamination idiom above).
      // Hold Person is deliberately absent: it is the ONE legacy spell ON the
      // Cleric disk list (classes.json 2024), so it is not grant-lane falsifiable.
      ['Tiefling without a legacy selects nothing', { race: { name: 'Tiefling' } }, ['Darkness'], [OUTSIDE_ONE]],
      ['Tiefling Abyssal own cantrip grant', { race: { name: 'Tiefling', subrace: { name: 'Abyssal' } } }, ['Poison Spray'], []],
      ['Tiefling Abyssal own level-3 grant', { race: { name: 'Tiefling', subrace: { name: 'Abyssal' } } }, ['Ray of Sickness'], []],
      ['Tiefling Abyssal cannot reach the Chthonic cantrip', { race: { name: 'Tiefling', subrace: { name: 'Abyssal' } } }, ['Chill Touch'], [OUTSIDE_ONE]],
      ['Tiefling Abyssal cannot reach the Infernal level-5 grant', { race: { name: 'Tiefling', subrace: { name: 'Abyssal' } } }, ['Darkness'], [OUTSIDE_ONE]],
      ['Tiefling Chthonic own cantrip grant', { race: { name: 'Tiefling', subrace: { name: 'Chthonic' } } }, ['Chill Touch'], []],
      ['Tiefling Chthonic own level-3 grant', { race: { name: 'Tiefling', subrace: { name: 'Chthonic' } } }, ['False Life'], []],
      ['Tiefling Chthonic cannot reach the Abyssal cantrip', { race: { name: 'Tiefling', subrace: { name: 'Chthonic' } } }, ['Poison Spray'], [OUTSIDE_ONE]],
      ['Tiefling Infernal own cantrip grant', { race: { name: 'Tiefling', subrace: { name: 'Infernal' } } }, ['Fire Bolt'], []],
      ['Tiefling Infernal own level-5 grant', { race: { name: 'Tiefling', subrace: { name: 'Infernal' } } }, ['Darkness'], []],
      ['Tiefling Infernal cannot reach the Chthonic level-5 grant', { race: { name: 'Tiefling', subrace: { name: 'Infernal' } } }, ['Ray of Enfeeblement'], [OUTSIDE_ONE]],
      ['Tiefling with an unknown subrace attributes nothing', { race: { name: 'Tiefling', subrace: { name: 'Nonexistent' } } }, ['Darkness'], [OUTSIDE_ONE]],
      // #47: only the CHOSEN subrace's lineage row reaches the allowed set. The
      // selection picks are all off the Cleric disk list (Minor Illusion /
      // Prestidigitation / Speak with Animals), so each row is falsifiable by the
      // grant lane alone — the chosen lineage's grants pass, the other lineage's
      // are refused (the cross-contamination closure), and an unchosen Gnome has
      // no grants at all.
      ['Forest Gnome own cantrip grant', { race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } }, ['Minor Illusion'], []],
      ['Forest Gnome own level-3 grant', { race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } }, ['Speak with Animals'], []],
      ['Rock Gnome own cantrip grant', { race: { name: 'Gnome', subrace: { name: 'Rock Gnome' } } }, ['Prestidigitation'], []],
      ['Rock Gnome cannot reach the Forest Gnome cantrip', { race: { name: 'Gnome', subrace: { name: 'Rock Gnome' } } }, ['Minor Illusion'], [OUTSIDE_ONE]],
      ['Rock Gnome cannot reach the Forest Gnome level-3 grant', { race: { name: 'Gnome', subrace: { name: 'Rock Gnome' } } }, ['Speak with Animals'], [OUTSIDE_ONE]],
      ['Forest Gnome cannot reach the Rock Gnome cantrip', { race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } }, ['Prestidigitation'], [OUTSIDE_ONE]],
      ['Gnome without a subrace attributes no lineage grants', { race: { name: 'Gnome' } }, ['Minor Illusion'], [OUTSIDE_ONE]],
    ])('2024 Cleric %s', async (_label, extra, selection, expected) => {
      const result = await validateSpells(
        { class: { name: 'Cleric' }, ...extra },
        selection,
        spells2024,
        '2024',
      );

      expect(result.warnings.map((w) => w.message)).toEqual(expected);
    });

    // Ruling 5.5(2): the 5e subrace structured spell faces (races.json disk rows —
    // Drow Magic / Merge With Stone / Natural Illusionist `spells` arrays + the
    // High Elf `spell_options` menu) enter the allowed set through the CHOSEN
    // subrace's racial_traits. Cleric is the falsifying class (every pick below is
    // off the Cleric disk list — app catalog: Faerie Fire is Druid-only, so even
    // the Dark Elf lv3 grant is grant-lane falsifiable), mirroring the #989 rows.
    it.each([
      ['Dark Elf own cantrip grant', { race: { name: 'Elf', subrace: { name: 'Dark Elf' } } }, ['Dancing Lights'], []],
      ['Dark Elf own level-3 grant', { race: { name: 'Elf', subrace: { name: 'Dark Elf' } } }, ['Faerie Fire'], []],
      ['Dark Elf own level-5 grant', { race: { name: 'Elf', subrace: { name: 'Dark Elf' } } }, ['Darkness'], []],
      ['Earth Genasi own grant', { race: { name: 'Genasi', subrace: { name: 'Earth Genasi' } } }, ['Pass Without Trace'], []],
      ['Forest Gnome own cantrip grant', { race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } }, ['Minor Illusion'], []],
      // The High Elf choice menu (spell_options.from) — the book-true 14-entry
      // wizard list: Fire Bolt + Poison Spray were the two truncated off disk
      // (the SRD's own Choose-1 list carries all 14); the rows below pin the
      // restored pool. Vicious Mockery (Bard-only cantrip, off every wizard
      // list) is the falsifying rival the menu must refuse.
      ['High Elf menu cantrip Fire Bolt', { race: { name: 'Elf', subrace: { name: 'High Elf' } } }, ['Fire Bolt'], []],
      ['High Elf menu cantrip Poison Spray', { race: { name: 'Elf', subrace: { name: 'High Elf' } } }, ['Poison Spray'], []],
      ['High Elf menu refuses a non-wizard cantrip', { race: { name: 'Elf', subrace: { name: 'High Elf' } } }, ['Vicious Mockery'], [OUTSIDE_ONE]],
      // Cross-subrace rivals: only the CHOSEN subrace's face attributes.
      ['Dark Elf cannot reach the Earth Genasi grant', { race: { name: 'Elf', subrace: { name: 'Dark Elf' } } }, ['Pass Without Trace'], [OUTSIDE_ONE]],
      ['Earth Genasi cannot reach the Dark Elf cantrip', { race: { name: 'Genasi', subrace: { name: 'Earth Genasi' } } }, ['Dancing Lights'], [OUTSIDE_ONE]],
      ['Elf without a subrace attributes no subrace grants', { race: { name: 'Elf' } }, ['Dancing Lights'], [OUTSIDE_ONE]],
      ['Elf with an unknown subrace attributes nothing', { race: { name: 'Elf', subrace: { name: 'Nonexistent' } } }, ['Dancing Lights'], [OUTSIDE_ONE]],
      // S55: the race-level Infernal Legacy face — the 5e Tiefling's structured
      // `spells` array (#1121, the first race-level row) now enters the allowed
      // set. Both picks are off the Cleric disk list (Hellish Rebuke =
      // Warlock-only; Darkness = Sorcerer/Warlock/Wizard), so each row is
      // falsifiable by the grant lane alone. Thaumaturgy is deliberately absent
      // from these rows: it sits ON the Cleric disk list, so it is not
      // grant-lane falsifiable through this class (the sources-level pin below
      // carries it).
      ['Tiefling own level-1 grant', { race: { name: 'Tiefling' } }, ['Hellish Rebuke'], []],
      ['Tiefling own level-5 grant', { race: { name: 'Tiefling' } }, ['Darkness'], []],
    ])('5e Cleric %s', async (_label, extra, selection, expected) => {
      const result = await validateSpells(
        { class: { name: 'Cleric' }, ...extra },
        selection,
        spells5e,
        '5e',
      );

      expect(result.warnings.map((w) => w.message)).toEqual(expected);
    });

    // Byte-exact disk faces of the same lane at the sources level — if the
    // structured read dies, the exact arrays below empty and every row flips.
    it.each([
      ['Dark Elf', { race: { name: 'Elf', subrace: { name: 'Dark Elf' } } },
        { name: 'Elf', spells: ['Faerie Fire', 'Darkness'], cantrips: ['Dancing Lights'] }],
      ['Earth Genasi', { race: { name: 'Genasi', subrace: { name: 'Earth Genasi' } } },
        { name: 'Genasi', spells: ['Pass Without Trace'], cantrips: [] }],
      ['Forest Gnome', { race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } } },
        { name: 'Gnome', spells: [], cantrips: ['Minor Illusion'] }],
      ['High Elf (the 14-entry menu, disk order)', { race: { name: 'Elf', subrace: { name: 'High Elf' } } },
        { name: 'Elf', spells: [], cantrips: ['Light', 'Mage Hand', 'Mending', 'Message', 'Minor Illusion', 'Acid Splash', 'Prestidigitation', 'Ray of Frost', 'Shocking Grasp', 'True Strike', 'Chill Touch', 'Dancing Lights', 'Fire Bolt', 'Poison Spray'] }],
      // S55: the race-level Infernal Legacy face — the Tiefling row carries NO
      // subrace (the face rides the race row's traits); disk face order buckets
      // Thaumaturgy (level 0) to cantrips and the two ladder spells to spells.
      ['Tiefling (the race-level Infernal Legacy face)', { race: { name: 'Tiefling' } },
        { name: 'Tiefling', spells: ['Hellish Rebuke', 'Darkness'], cantrips: ['Thaumaturgy'] }],
    ])('5e getSpellSources race source — %s', async (_label, extra, expectedRace) => {
      const sources = await getSpellSources(
        { class: { name: 'Fighter' }, ...extra },
        '5e',
      );
      expect(sources.race).toStrictEqual(expectedRace);
    });

    // S55: the validation-lane race-grant allow-set gap, end to end. The
    // reproduction: a 5e TIEFLING WIZARD — the class the gap was surfaced
    // through (Hellish Rebuke is Warlock-only on disk, so it was never
    // class-allowed and the race grant was invisible to the allow set) —
    // selecting the book-granted Infernal Legacy ladder. All three race grants
    // warn nothing; a non-grant spell on the same character STILL warns (the
    // race face does not widen to everything).
    it('S55: 5e Tiefling race-level grants — the wizard reproduction is clean, non-grants still warn', async () => {
      const wizard = await validateSpells(
        { class: { name: 'Wizard' }, race: { name: 'Tiefling' } },
        ['Hellish Rebuke', 'Darkness', 'Thaumaturgy'],
        spells5e,
        '5e',
      );
      expect(wizard).toStrictEqual({ warnings: [], valid: true });

      const fighter = await validateSpells(
        { class: { name: 'Fighter' }, race: { name: 'Tiefling' } },
        ['Cure Wounds'], // disk 5e: Bard/Cleric/Druid/Paladin/Ranger — off Fighter, not a race grant
        spells5e,
        '5e',
      );
      expect(fighter.warnings).toStrictEqual([{ message: OUTSIDE_ONE, type: 'warning' }]);
      expect(fighter.valid).toBe(false);
    });

    it('#1530: the thaumaturgy case trail is FIXED — titled allowed, lowercase refused', async () => {
      const formData = { class: { name: 'Fighter' }, race: { name: 'Tiefling' } };

      // disk prose "You know the thaumaturgy cantrip" is canonicalized to 'Thaumaturgy'
      // via the catalog, so the TITLED spell selection is now allowed by the race grant:
      const titled = await validateSpells(formData, ['Thaumaturgy'], spells5e, '5e');
      expect(titled).toStrictEqual({ warnings: [], valid: true });

      // the lowercase pseudo-name is no longer admitted into the allowed set; it still
      // resolves as a spell via s.index but is off the Fighter list -> consolidated warn:
      const lowered = await validateSpells(formData, ['thaumaturgy'], spells5e, '5e');
      expect(lowered).toStrictEqual({ warnings: [{ message: OUTSIDE_ONE, type: 'warning' }], valid: false });
    });

    it('feat grants widen the allowed set off the Cleric list (2024 Fey Touched)', async () => {
      const result = await validateSpells(
        { class: { name: 'Cleric' }, feats: ['Fey Touched'] },
        ['Misty Step'], // disk 2024: Sorcerer/Warlock/Wizard — allowed only via feat grant
        spells2024,
        '2024',
      );

      expect(result).toStrictEqual({ warnings: [], valid: true });
    });

    it('grantedSpells argument and magicInitiate/fey/shadow formData fields widen for a Ranger', async () => {
      const wizard = await validateSpells(
        { class: { name: 'Wizard' } },
        ['Command'], // disk 5e: Cleric/Paladin — off Wizard without the argument
        spells5e,
        '5e',
        ['Command'],
      );
      expect(wizard).toStrictEqual({ warnings: [], valid: true });

      const rangerFormData = {
        class: { name: 'Ranger' },
        level: 1,
        magicInitiateInstances: [
          { cantrips: ['Guidance', 'Produce Flame'], level1Spell: 'Burning Hands' },
          { cantrips: ['Light'] }, // sparse instance: cantrips[1]/level1Spell absent (?-arms)
        ],
        feyTouchedSpell: 'Command',
        shadowTouchedSpell: 'False Life',
      };
      const ranger = await validateSpells(
        rangerFormData,
        ['Guidance', 'Produce Flame', 'Burning Hands', 'Light', 'Command', 'False Life'],
        spells5e,
        '5e',
      );
      expect(ranger).toStrictEqual({ warnings: [], valid: true });
    });
  });

  describe('2024 Bard Magical Secrets (CLA-221 cannot-regress)', () => {
    it('pins the four-list const and the pure level-number gate', () => {
      // CLA-221 manifest expectedBehavior: "Bard, Cleric, Druid, and Wizard spell lists"
      expect(MAGICAL_SECRETS_CLASS_LISTS).toStrictEqual(['Bard', 'Cleric', 'Druid', 'Wizard']);
      expect(hasMagicalSecretsAccess('Bard', '2024', 10)).toBe(true);
      expect(hasMagicalSecretsAccess('Bard', '2024', '20')).toBe(true); // string level (form input)
      expect(hasMagicalSecretsAccess('Bard', '2024', 9)).toBe(false);
      expect(hasMagicalSecretsAccess('Bard', '2024', undefined)).toBe(false);
      expect(hasMagicalSecretsAccess('Bard', '5e', 20)).toBe(false);
      expect(hasMagicalSecretsAccess('Cleric', '2024', 20)).toBe(false);
    });

    it.each([
      ['2024', 10, ['Cure Wounds', 'Fireball', 'Guidance'], []], // lv>=10 opens every level of the four-list pool
      ['2024', 9, ['Guidance'], [OUTSIDE_ONE]], // Guidance disk: Cleric/Druid (off Bard)
      ['5e', 20, ['Guidance'], [OUTSIDE_ONE]], // version gate: 5e bards never widen
    ])('%s Bard lv%u gate through validateSpells', async (version, level, selection, expected) => {
      const result = await validateSpells(
        { class: { name: 'Bard' }, level },
        selection,
        version === '2024' ? spells2024 : spells5e,
        version,
      );

      expect(result.warnings.map((w) => w.message)).toEqual(expected);
      expect(result.valid).toBe(expected.length === 0);
    });
  });

  describe('getSpellValidationInfo (WizardStepSpells.jsx consumer)', () => {
    it('returns the exact key set, embedded validation, and loads sources exactly once', async () => {
      const formData = { class: { name: 'Wizard' } };

      const result = await getSpellValidationInfo(formData, ['Fireball', 'Not A Spell'], spells5e, '5e');

      expect(Object.keys(result).sort()).toEqual([
        'classSpellList',
        'isSpellcaster',
        'sources',
        'spellCount',
        'valid',
        'warnings',
      ]);
      expect(result.spellCount).toBe(2);
      expect(result.classSpellList).toEqual(['Wizard']);
      expect(result.isSpellcaster).toBe(true); // disk lv1 spellcasting row admits Wizard
      expect(result.valid).toBe(false);
      expect(result.warnings).toStrictEqual([{ message: notFound('Not A Spell'), type: 'warning' }]);
      expect(result.sources).toStrictEqual({
        class: { name: 'Wizard', spellList: ['Wizard'], isSpellcaster: true },
        race: { name: '', spells: [], cantrips: [] },
        background: { name: '', spells: [], cantrips: [] },
        feats: { grantedSpells: [], grantedCantrips: [], spellListAccess: [] },
      });
      // one shared getSpellSources load feeds validation + info (no double load)
      expect(dataLoader.loadClassData).toHaveBeenCalledTimes(1);

      vi.clearAllMocks();
      const nullSelection = await getSpellValidationInfo(formData, null, [], '5e');
      expect(nullSelection.spellCount).toBe(0);
      expect(nullSelection.valid).toBe(true);
      expect(dataLoader.loadClassData).toHaveBeenCalledTimes(1); // wrapper loads; core loop runs empty
    });
  });
});
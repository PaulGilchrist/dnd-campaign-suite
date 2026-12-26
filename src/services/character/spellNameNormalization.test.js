// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Canonical unit pins for the character-ingest boundary normalizer (PP23 /
// held item #25, owner ruling SESSION 10 2026-12-15; W19(a) SESSION 25
// 2026-12-18; Q14 2026-12-19). This file owns the normalizer's OWN laws at
// the strongest level: the fold matrix, byte-identical passthrough (unknown /
// canonical / non-string), per-shape-class normalization of the five
// spell-name fields (`spells` + `ritualMasterSpells` arrays, `shadowTouched-
// Spell` + `feyTouchedSpell` single strings, `magicInitiateInstances` nested
// objects), the exact-byte ruleset-selection idiom, one-load-per-call, the
// no-op law, per-field shape gating, and fail-safe on a degraded master list.
// The hook wiring (wizard / management lanes) is pinned in
// src/hooks/{wizard,management}/*.spell-normalization.test.js — do NOT
// duplicate integration here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../ui/dataLoader.js', () => ({
  loadSpells: vi.fn(),
}));

import { loadSpells } from '../ui/dataLoader.js';
import {
  buildSpellCanonicalIndex,
  normalizeSpellName,
  normalizeSpellNames,
  normalizeMagicInitiateInstances,
  normalizeCharacterSpellList,
} from './spellNameNormalization.js';

// Fixture master lists mirror the real ruleset split (census 2026-12-15):
// 'Fire Bolt' is 5e-only and 'Aura of Vitality' is 2024-only in
// public/data/**, so the per-ruleset decision stays pinnable.
const SPELLS_5E = [
  { name: 'Fireball' },
  { name: 'Fire Bolt' },
  { name: 'Mage Hand' },
];
const SPELLS_2024 = [
  { name: 'Fireball' },
  { name: 'Mage Hand' },
  { name: 'Aura of Vitality' },
];

const index5e = () => buildSpellCanonicalIndex(SPELLS_5E);

describe('spellNameNormalization.js', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadSpells.mockImplementation(async (version) => (version === '2024' ? SPELLS_2024 : SPELLS_5E));
  });

  describe('buildSpellCanonicalIndex', () => {
    it('indexes valid rows under their folded name and skips malformed rows', () => {
      const index = buildSpellCanonicalIndex([null, undefined, {}, { name: 42 }, { name: 'Fireball' }]);
      expect(index.size).toBe(1);
      // A folded-key lookup is the only lookup the Map does — retrieving
      // 'fireball' from 'Fireball' pins the fold-key contract.
      expect(index.get('fireball')).toBe('Fireball');
      expect(index.get('unknown spell')).toBeUndefined();
    });
  });

  describe('normalizeSpellName — the single-name leg', () => {
    it('maps drift to the canonical spelling; unknown, empty, and non-string values pass through untouched', () => {
      const index = index5e();
      expect(normalizeSpellName('  FIRE   BOLT ', index)).toBe('Fire Bolt');
      expect(normalizeSpellName('Fireball', index)).toBe('Fireball');
      expect(normalizeSpellName('Boom Dagger', index)).toBe('Boom Dagger');
      expect(normalizeSpellName('', index)).toBe('');
      expect(normalizeSpellName(undefined, index)).toBeUndefined();
      expect(normalizeSpellName(null, index)).toBeNull();
      expect(normalizeSpellName(42, index)).toBe(42);
      const array = ['fireball'];
      expect(normalizeSpellName(array, index)).toBe(array); // same reference — no element-wise map
    });
  });

  describe('normalizeSpellNames — the array leg', () => {
    it('folds case and whitespace drift to the canonical spelling', () => {
      expect(
        normalizeSpellNames(['fireball', '  mage   hand  ', 'FIRE BOLT', 'mage \t hand'], index5e()),
      ).toEqual(['Fireball', 'Mage Hand', 'Fire Bolt', 'Mage Hand']);
      // An extra space the canonical name does NOT carry is a different name,
      // not whitespace drift — it stays unknown and passes through untouched.
      expect(normalizeSpellNames(['fire  ball'], index5e())).toEqual(['fire  ball']);
    });

    it('unknown/homebrew and already-canonical names pass through BYTE-IDENTICAL — no fuzzy closest-match, no invented correction', () => {
      const entered = ['Boom Dagger', 'Fire Ball', 'Fireball', 'Mage Hand'];
      const out = normalizeSpellNames(entered, index5e());
      expect(out).toEqual(entered);
      entered.forEach((name, i) => expect(out[i]).toBe(name));
    });

    it('shape tolerance: non-array input and non-string entries pass through untouched; an empty array stays empty', () => {
      expect(normalizeSpellNames(undefined, index5e())).toBeUndefined();
      expect(normalizeSpellNames(null, index5e())).toBeNull();
      expect(normalizeSpellNames('Fireball', index5e())).toBe('Fireball');
      expect(normalizeSpellNames({ 0: 'fireball' }, index5e())).toEqual({ 0: 'fireball' });
      expect(normalizeSpellNames([], index5e())).toEqual([]);
      expect(normalizeSpellNames([null, 42, { name: 'Fireball' }, 'fireball'], index5e())).toEqual([
        null,
        42,
        { name: 'Fireball' },
        'Fireball',
      ]);
    });
  });

  describe('normalizeMagicInitiateInstances — the nested-object element-map', () => {
    it('census instance shape: cantrips ride the array leg, level1Spell the single-name leg; every other key (class) is untouched', () => {
      const index = index5e();
      const entered = [
        { class: 'Wizard', cantrips: ['fire bolt', null], level1Spell: '  mage   hand ' },
        // 'BOOM DAGGER' + 'light' are unknown to the fixture list —
        // BYTE-IDENTICAL passthrough INSIDE the nested cantrips array.
        { class: 'Cleric', cantrips: ['BOOM DAGGER', 'light'], level1Spell: 'Fireball' },
      ];
      expect(normalizeMagicInitiateInstances(entered, index)).toEqual([
        { class: 'Wizard', cantrips: ['Fire Bolt', null], level1Spell: 'Mage Hand' },
        { class: 'Cleric', cantrips: ['BOOM DAGGER', 'light'], level1Spell: 'Fireball' },
      ]);
    });

    it('non-array input and non-object elements pass through BYTE-IDENTICAL — the normalizer acts on names, never shapes', () => {
      const index = index5e();
      expect(normalizeMagicInitiateInstances(undefined, index)).toBeUndefined();
      expect(normalizeMagicInitiateInstances(null, index)).toBeNull();
      expect(normalizeMagicInitiateInstances('firebolt', index)).toBe('firebolt');
      const entered = ['fireball', null, 42, ['mage hand']];
      const out = normalizeMagicInitiateInstances(entered, index);
      expect(out).toEqual(entered);
      entered.forEach((inst, i) => expect(out[i]).toBe(inst));
    });

    it('nested fields normalize only in canonical shape: absent stays absent; non-array cantrips / non-string level1Spell pass through', () => {
      const index = index5e();
      const [noNested, shapeDrift, slotDrift] = normalizeMagicInitiateInstances(
        [
          { class: 'Cleric' },
          { class: 'Cleric', cantrips: 'fire bolt', level1Spell: null },
          { class: 'Cleric', cantrips: ['fire bolt'], level1Spell: 42 },
        ],
        index,
      );
      expect(noNested).toEqual({ class: 'Cleric' });
      expect('cantrips' in noNested).toBe(false);
      expect('level1Spell' in noNested).toBe(false);
      expect(shapeDrift).toEqual({ class: 'Cleric', cantrips: 'fire bolt', level1Spell: null });
      // The cantrips ARRAY leg still maps element-wise; the non-string
      // level1Spell rides untouched.
      expect(slotDrift).toEqual({ class: 'Cleric', cantrips: ['Fire Bolt'], level1Spell: 42 });
    });
  });

  describe('normalizeCharacterSpellList — the ingest seam', () => {
    it('all five fields normalize in ONE call against the ruleset list — drift repairs, unknown rides byte-identical, input never mutated, exactly ONE master load', async () => {
      const character = {
        name: 'Liora',
        rules: '5e',
        spells: ['fireball', '  mage   hand  ', 'Boom Dagger'],
        shadowTouchedSpell: '  mage   hand ',
        ritualMasterSpells: ['fire bolt', null, 'Boom Dagger'],
        feyTouchedSpell: 'FIRE BOLT',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['aura of vitality', null], level1Spell: 'mage hand' }],
      };
      const out = await normalizeCharacterSpellList(character);
      expect(out).not.toBe(character);
      expect(out.name).toBe('Liora');
      expect(out.spells).toEqual(['Fireball', 'Mage Hand', 'Boom Dagger']);
      expect(out.shadowTouchedSpell).toBe('Mage Hand');
      expect(out.ritualMasterSpells).toEqual(['Fire Bolt', null, 'Boom Dagger']);
      expect(out.feyTouchedSpell).toBe('Fire Bolt');
      // 'aura of vitality' is unknown to the 5e fixture — it rides
      // byte-identical inside the nested cantrips array.
      expect(out.magicInitiateInstances).toEqual([
        { class: 'Wizard', cantrips: ['aura of vitality', null], level1Spell: 'Mage Hand' },
      ]);
      // The seam payload stays honest: the input is never mutated.
      expect(character.spells).toEqual(['fireball', '  mage   hand  ', 'Boom Dagger']);
      expect(character.magicInitiateInstances).toEqual([
        { class: 'Wizard', cantrips: ['aura of vitality', null], level1Spell: 'mage hand' },
      ]);
      // The index builds once per call, never per name or per field.
      expect(loadSpells).toHaveBeenCalledTimes(1);
      expect(loadSpells).toHaveBeenCalledWith('5e');
    });

    it('selects the master list by the exact-byte ruleset idiom AND normalizes end-to-end against its OWN ruleset list', async () => {
      // Selection: missing/5e/drifted → '5e'; exact-byte '2024' → '2024'.
      await normalizeCharacterSpellList({ rules: '5e', spells: ['Fireball'] });
      expect(loadSpells).toHaveBeenLastCalledWith('5e');

      await normalizeCharacterSpellList({ rules: '2024', spells: ['Fireball'] });
      expect(loadSpells).toHaveBeenLastCalledWith('2024');

      await normalizeCharacterSpellList({ spells: ['Fireball'] });
      expect(loadSpells).toHaveBeenLastCalledWith('5e');

      // '2024 ' (trailing space) reads as 5e everywhere in the engine
      // (is2024 is exact-byte) — normalization follows the same selection.
      await normalizeCharacterSpellList({ rules: '2024 ', spells: ['Fireball'] });
      expect(loadSpells).toHaveBeenLastCalledWith('5e');

      // End-to-end, not just the loader argument: 'Aura of Vitality' exists
      // in the 2024 fixture list only. Under '2024' every field repairs;
      // under '5e' the same name is ruleset-foreign and rides BYTE-IDENTICAL
      // across all five fields — the character normalizes against its OWN
      // list only.
      const fields = {
        spells: ['aura of vitality'],
        shadowTouchedSpell: 'aura of vitality',
        ritualMasterSpells: ['aura of vitality'],
        feyTouchedSpell: 'aura of vitality',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['aura of vitality', null], level1Spell: 'aura of vitality' }],
      };
      expect(await normalizeCharacterSpellList({ rules: '2024', ...fields })).toEqual({
        rules: '2024',
        spells: ['Aura of Vitality'],
        shadowTouchedSpell: 'Aura of Vitality',
        ritualMasterSpells: ['Aura of Vitality'],
        feyTouchedSpell: 'Aura of Vitality',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['Aura of Vitality', null], level1Spell: 'Aura of Vitality' }],
      });
      expect(await normalizeCharacterSpellList({ rules: '5e', ...fields })).toEqual({ rules: '5e', ...fields });
    });

    it('a character with NO field in canonical shape is returned AS-IS — same object, ZERO loader calls (the no-op law)', async () => {
      const bare = { name: 'Test', rules: '5e' };
      expect(await normalizeCharacterSpellList(bare)).toBe(bare);

      // Every field malformed (right key, wrong shape): the guard sees no
      // canonical shape at all — the wizard-picker / spell-less-upload law.
      const allMalformed = {
        name: 'Merry',
        rules: '5e',
        spells: 'fireball',
        shadowTouchedSpell: ['fireball'],
        ritualMasterSpells: 'fire bolt',
        feyTouchedSpell: 42,
        magicInitiateInstances: { class: 'Wizard' },
      };
      expect(await normalizeCharacterSpellList(allMalformed)).toBe(allMalformed);
      expect(loadSpells).not.toHaveBeenCalled();
    });

    it('shape gating is per field: a valid field normalizes while malformed siblings ride untouched', async () => {
      const out = await normalizeCharacterSpellList({
        rules: '5e',
        spells: ['fireball'],
        shadowTouchedSpell: ['fireball'],
        ritualMasterSpells: 'fire bolt',
        feyTouchedSpell: 42,
        magicInitiateInstances: { class: 'Wizard' },
      });
      expect(out.spells).toEqual(['Fireball']);
      expect(out.shadowTouchedSpell).toEqual(['fireball']);
      expect(out.ritualMasterSpells).toBe('fire bolt');
      expect(out.feyTouchedSpell).toBe(42);
      expect(out.magicInitiateInstances).toEqual({ class: 'Wizard' });
      expect(loadSpells).toHaveBeenCalledTimes(1);
    });

    it('a feat field WITHOUT a spells array fires the loader and never invents a spells key', async () => {
      const out = await normalizeCharacterSpellList({ rules: '5e', shadowTouchedSpell: 'mage  hand' });
      expect(out.shadowTouchedSpell).toBe('Mage Hand');
      expect('spells' in out).toBe(false);
      expect(loadSpells).toHaveBeenCalledTimes(1);
    });

    it('a degraded master-list load ([]) fails safe — every field rides byte-identical', async () => {
      loadSpells.mockResolvedValueOnce([]);
      const fields = {
        spells: ['fireball'],
        shadowTouchedSpell: 'mage hand',
        ritualMasterSpells: ['fire bolt'],
        feyTouchedSpell: 'mage hand',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['fire bolt', null], level1Spell: 'mage hand' }],
      };
      const out = await normalizeCharacterSpellList({ rules: '5e', ...fields });
      expect(out).toEqual({ rules: '5e', ...fields });
    });
  });
});
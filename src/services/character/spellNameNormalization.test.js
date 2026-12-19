// PP23 / held item #25 unit pins (owner ruling SESSION 10, 2026-12-15):
// the ONE canonical boundary normalizer every character-ingest seam calls.
// Strongest-form matrix: case-drift → canonical, space-drift (leading/
// trailing + internal runs) → canonical, unknown/homebrew BYTE-IDENTICAL
// passthrough, already-canonical BYTE-IDENTICAL, malformed/missing-list
// robustness, the exact-byte ruleset-selection idiom (rules === '2024' →
// the 2024 list, everything else → 5e), ruleset-foreign names passing
// through untouched, and fail-safe passthrough when the master list load
// degrades to []. The async wrapper pins: no-spells → the SAME object with
// ZERO loader calls (the wizard-picker no-op law) and ONE load per call
// (the index builds once, never per name).
//
// The W19(a) block (owner ruling SESSION 25, 2026-12-18 — Wave 19, backlog
// :47) extends the pins to the feat-granted spell fields in their CENSUSED
// shapes: `shadowTouchedSpell` = a SINGLE name string, `ritualMasterSpells`
// = an ARRAY of name strings — same boundary, same laws (byte-identical
// passthrough, never-invent, one-load-per-call, fail-safe on a degraded
// master list), plus the shape-tolerance refusal: a field in a NON-canonical
// shape passes through untouched (the normalizer acts on names, never shapes).
//
// The Q14 block (owner ruling 2026-12-19 — fixpass#700 follow-on, batch item
// 6) closes the same gap for the remaining feat-granted fields, one per
// shape class: `feyTouchedSpell` (the EXACT string-field twin of
// shadowTouchedSpell) and `magicInitiateInstances` (the nested-OBJECT shape
// class — an ARRAY of `{ class, cantrips: [name|null, name|null],
// level1Spell }` instance objects; the element-map pins cantrips via the
// array leg + level1Spell via the single-name leg, every other key — `class`
// included — untouched, absent nested fields never invented).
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

// Small stand-ins for the master lists (the real ones — 341 × 5e, 394 × 2024
// — were censused 2026-12-15: no duplicate names, no fold collisions, no
// whitespace-dirty names). 'Aura of Vitality' is 2024-only in the real data;
// 'Fire Bolt' is 5e-only there too — the fixtures mirror that split so the
// per-ruleset decision is pinnable.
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
    it('maps every master name fold-key (case + trim + collapsed runs) to its canonical spelling', () => {
      const index = buildSpellCanonicalIndex([
        { name: 'Fireball' },
        { name: 'Mage Hand' },
        { name: 'Aura of Vitality' },
      ]);
      // Keys are the folded form itself — case-insensitivity and space
      // folding are applied to the ENTERED name by normalizeSpellNames, never
      // stored twice (a raw folded-form lookup is the only lookup the Map does).
      expect([...index.keys()]).toEqual(['fireball', 'mage hand', 'aura of vitality']);
      expect(index.get('fireball')).toBe('Fireball');
      expect(index.get('mage hand')).toBe('Mage Hand');
      expect(index.get('unknown spell')).toBeUndefined();
    });

    it('skips rows without a string name (malformed master rows never enter the index)', () => {
      const index = buildSpellCanonicalIndex([null, undefined, {}, { name: 42 }, { name: 'Fireball' }]);
      expect(index.size).toBe(1);
      expect(index.get('fireball')).toBe('Fireball');
    });
  });

  describe('normalizeSpellNames — pure fold matrix', () => {
    it('case-drift maps to the canonical spelling', () => {
      expect(normalizeSpellNames(['fireball'], index5e())).toEqual(['Fireball']);
      expect(normalizeSpellNames(['FIRE BOLT', 'mAgE hAnD'], index5e())).toEqual(['Fire Bolt', 'Mage Hand']);
    });

    it('space-drift collapses leading/trailing whitespace and internal runs to the canonical spelling', () => {
      expect(normalizeSpellNames(['  fireball  '], index5e())).toEqual(['Fireball']);
      expect(normalizeSpellNames(['fire   bolt'], index5e())).toEqual(['Fire Bolt']);
      expect(normalizeSpellNames(['mage \t hand'], index5e())).toEqual(['Mage Hand']);
      expect(normalizeSpellNames(['  mage   hand  '], index5e())).toEqual(['Mage Hand']);
      // A space the canonical name does NOT carry is a different name, not
      // whitespace drift — it stays unknown and passes through untouched.
      expect(normalizeSpellNames(['fire  ball'], index5e())).toEqual(['fire  ball']);
    });

    it('unknown/homebrew names pass through BYTE-IDENTICAL — no fuzzy closest-match, no invented correction', () => {
      const homebrew = ['Boom Dagger', 'Fire Ball', 'Fireball+', ''];
      const out = normalizeSpellNames(homebrew, index5e());
      expect(out).toEqual(homebrew);
      homebrew.forEach((name, i) => expect(out[i]).toBe(name));
    });

    it('already-canonical names pass through BYTE-IDENTICAL', () => {
      const canonical = ['Fireball', 'Mage Hand'];
      const out = normalizeSpellNames(canonical, index5e());
      expect(out).toEqual(canonical);
      canonical.forEach((name, i) => expect(out[i]).toBe(name));
    });

    it('non-string entries pass through untouched (the array shape is the seam contract)', () => {
      const mixed = [null, 42, { name: 'Fireball' }, 'fireball'];
      expect(normalizeSpellNames(mixed, index5e())).toEqual([null, 42, { name: 'Fireball' }, 'Fireball']);
    });

    it('non-array input passes through untouched — absence is not a list to normalize', () => {
      expect(normalizeSpellNames(undefined, index5e())).toBeUndefined();
      expect(normalizeSpellNames(null, index5e())).toBeNull();
      expect(normalizeSpellNames('Fireball', index5e())).toBe('Fireball');
      expect(normalizeSpellNames({ 0: 'fireball' }, index5e())).toEqual({ 0: 'fireball' });
    });

    it('an empty array normalizes to an empty array', () => {
      expect(normalizeSpellNames([], index5e())).toEqual([]);
    });
  });

  describe('normalizeCharacterSpellList — the ingest-seam entry point', () => {
    it('normalizes drifted names against the 5e master list and returns a shallow copy', async () => {
      const character = { name: 'Test', rules: '5e', spells: ['fireball', '  mage   hand  ', 'Boom Dagger'] };
      const out = await normalizeCharacterSpellList(character);
      expect(out).not.toBe(character);
      expect(out.name).toBe('Test');
      expect(out.spells).toEqual(['Fireball', 'Mage Hand', 'Boom Dagger']);
      // The input is never mutated (the seam payload stays honest).
      expect(character.spells).toEqual(['fireball', '  mage   hand  ', 'Boom Dagger']);
    });

    it('selects the master list by the character ruleset — exact-byte idiom (missing/5e/drifted → 5e, "2024" → 2024)', async () => {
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
    });

    it('a ruleset-foreign name passes through untouched — the character is normalized against its OWN list only', async () => {
      // 'Aura of Vitality' exists in the 2024 list only: a 2024 character's
      // drift normalizes; the same name on a 5e character is unknown to the
      // 5e list and passes through byte-identical (it would fail safe to a
      // bare row either way — normalization never invents a correction).
      const out2024 = await normalizeCharacterSpellList({ rules: '2024', spells: ['aura of vitality'] });
      expect(out2024.spells).toEqual(['Aura of Vitality']);

      const out5e = await normalizeCharacterSpellList({ rules: '5e', spells: ['aura of vitality'] });
      expect(out5e.spells).toEqual(['aura of vitality']);
    });

    it('no spells array → the SAME object, ZERO loader calls (the wizard-picker no-op law)', async () => {
      const withoutSpells = { name: 'Test', rules: '5e' };
      expect(await normalizeCharacterSpellList(withoutSpells)).toBe(withoutSpells);
      expect(loadSpells).not.toHaveBeenCalled();

      const malformed = { name: 'Test', spells: 'fireball' };
      expect(await normalizeCharacterSpellList(malformed)).toBe(malformed);
      expect(loadSpells).not.toHaveBeenCalled();
    });

    it('builds the canonical index ONCE per call — one load regardless of list size', async () => {
      await normalizeCharacterSpellList({
        rules: '5e',
        spells: ['fireball', 'fire  bolt', 'mage hand', 'boom dagger', 'Fireball'],
      });
      expect(loadSpells).toHaveBeenCalledTimes(1);
    });

    it('a degraded master-list load ([]) fails safe — every name passes through byte-identical', async () => {
      loadSpells.mockResolvedValueOnce([]);
      const entered = ['fireball', 'Boom Dagger'];
      const out = await normalizeCharacterSpellList({ rules: '5e', spells: entered });
      expect(out.spells).toEqual(entered);
      entered.forEach((name, i) => expect(out.spells[i]).toBe(name));
    });
  });

  describe('normalizeSpellName — the single-name twin (W19(a) string-field leg)', () => {
    it('maps one entered name through the SAME fold matrix as the array leg', () => {
      const index = index5e();
      expect(normalizeSpellName('  FIRE   BOLT ', index)).toBe('Fire Bolt');
      expect(normalizeSpellName('Fireball', index)).toBe('Fireball');
      // Unknown/homebrew and empty-string names pass through BYTE-IDENTICAL.
      expect(normalizeSpellName('Boom Dagger', index)).toBe('Boom Dagger');
      expect(normalizeSpellName('', index)).toBe('');
    });

    it('non-string values pass through untouched — shape tolerance is NOT the normalizer\'s job', () => {
      const index = index5e();
      expect(normalizeSpellName(undefined, index)).toBeUndefined();
      expect(normalizeSpellName(null, index)).toBeNull();
      expect(normalizeSpellName(42, index)).toBe(42);
      const array = ['fireball'];
      expect(normalizeSpellName(array, index)).toBe(array); // same reference, no element-wise map
    });
  });

  describe('normalizeMagicInitiateInstances — the nested-object element-map (Q14)', () => {
    it('census instance shape: cantrips ride the array leg, level1Spell the single-name leg; every other key (class) is untouched', () => {
      const index = index5e();
      const out = normalizeMagicInitiateInstances(
        [{ class: 'Wizard', cantrips: ['fire bolt', null], level1Spell: '  mage   hand ' }],
        index,
      );
      expect(out).toEqual([{ class: 'Wizard', cantrips: ['Fire Bolt', null], level1Spell: 'Mage Hand' }]);
      // An empty instances array normalizes to an empty array.
      expect(normalizeMagicInitiateInstances([], index)).toEqual([]);
    });

    it('non-array input passes through untouched — absence is not a list to normalize', () => {
      const index = index5e();
      expect(normalizeMagicInitiateInstances(undefined, index)).toBeUndefined();
      expect(normalizeMagicInitiateInstances(null, index)).toBeNull();
      expect(normalizeMagicInitiateInstances('firebolt', index)).toBe('firebolt');
    });

    it('non-object elements pass through BYTE-IDENTICAL — the normalizer acts on names, never shapes', () => {
      const index = index5e();
      const entered = ['fireball', null, 42, ['mage hand']];
      const out = normalizeMagicInitiateInstances(entered, index);
      expect(out).toEqual(entered);
      entered.forEach((inst, i) => expect(out[i]).toBe(inst));
    });

    it('absent nested fields stay absent — never fabricated', () => {
      const index = index5e();
      const [out] = normalizeMagicInitiateInstances([{ class: 'Cleric' }], index);
      expect(out).toEqual({ class: 'Cleric' });
      expect('cantrips' in out).toBe(false);
      expect('level1Spell' in out).toBe(false);
    });

    it('non-canonical nested values pass through BYTE-IDENTICAL — non-array cantrips, non-string level1Spell (null slot, junk)', () => {
      const index = index5e();
      const [shapeDrift, slotDrift] = normalizeMagicInitiateInstances(
        [
          { class: 'Cleric', cantrips: 'fire bolt', level1Spell: null },
          { class: 'Cleric', cantrips: ['fire bolt'], level1Spell: 42 },
        ],
        index,
      );
      expect(shapeDrift).toEqual({ class: 'Cleric', cantrips: 'fire bolt', level1Spell: null });
      // The cantrips ARRAY leg still maps element-wise at any length.
      expect(slotDrift).toEqual({ class: 'Cleric', cantrips: ['Fire Bolt'], level1Spell: 42 });
    });
  });

  describe('W19(a) — feat-granted spell fields at the ingest seam (shadowTouchedSpell + ritualMasterSpells)', () => {
    it('shadowTouchedSpell is a SINGLE STRING (the census shape): drift canonicalizes like ONE name, not a list', async () => {
      const character = { name: 'CelestialWarlock', rules: '5e', shadowTouchedSpell: '  mage   hand ' };
      const out = await normalizeCharacterSpellList(character);
      expect(out).not.toBe(character);
      expect(out.shadowTouchedSpell).toBe('Mage Hand');
      // The input is never mutated (the seam payload stays honest).
      expect(character.shadowTouchedSpell).toBe('  mage   hand ');
    });

    it('shadowTouchedSpell unknown/homebrew and already-canonical names pass through BYTE-IDENTICAL', async () => {
      const homebrew = await normalizeCharacterSpellList({ rules: '5e', shadowTouchedSpell: 'Boom Dagger' });
      expect(homebrew.shadowTouchedSpell).toBe('Boom Dagger');
      const canonical = await normalizeCharacterSpellList({ rules: '5e', shadowTouchedSpell: 'Fireball' });
      expect(canonical.shadowTouchedSpell).toBe('Fireball');
    });

    it('shadowTouchedSpell in a NON-STRING shape passes through untouched — no element-wise map, no coercion', async () => {
      const drifted = { rules: '5e', shadowTouchedSpell: ['fireball'] };
      const out = await normalizeCharacterSpellList(drifted);
      expect(out.shadowTouchedSpell).toEqual(['fireball']);
    });

    it('shadowTouchedSpell fires the loader WITHOUT a spells array — and never invents one', async () => {
      const out = await normalizeCharacterSpellList({ rules: '5e', shadowTouchedSpell: 'mage  hand' });
      expect(loadSpells).toHaveBeenCalledTimes(1);
      expect(out.shadowTouchedSpell).toBe('Mage Hand');
      expect('spells' in out).toBe(false);
    });

    it('a character whose ONLY field is a malformed shadowTouchedSpell gets the no-op law (SAME object, ZERO loads)', async () => {
      const malformed = { name: 'Merry', rules: '5e', shadowTouchedSpell: ['fireball'] };
      expect(await normalizeCharacterSpellList(malformed)).toBe(malformed);
      expect(loadSpells).not.toHaveBeenCalled();
    });

    it('ritualMasterSpells is an ARRAY of strings (the census shape): element-wise canonicalization', async () => {
      const entered = ['fireball', '  mage   hand  ', 'Boom Dagger', null];
      const character = { name: 'HexWarlock', rules: '5e', ritualMasterSpells: entered };
      const out = await normalizeCharacterSpellList(character);
      expect(out).not.toBe(character);
      expect(out.ritualMasterSpells).toEqual(['Fireball', 'Mage Hand', 'Boom Dagger', null]);
      // The input is never mutated (the seam payload stays honest).
      expect(character.ritualMasterSpells).toEqual(entered);
    });

    it('ritualMasterSpells in a NON-ARRAY shape (the historical string drift) passes through untouched — no coercion, no normalization', async () => {
      const drifted = { rules: '5e', ritualMasterSpells: 'firebolt' };
      const out = await normalizeCharacterSpellList(drifted);
      // Shape repair is not normalization: the string stays a drifted string.
      expect(out.ritualMasterSpells).toBe('firebolt');
      expect(Array.isArray(out.ritualMasterSpells)).toBe(false);
    });

    it('ritualMasterSpells fires the loader WITHOUT a spells array — and never invents one', async () => {
      const out = await normalizeCharacterSpellList({ rules: '5e', ritualMasterSpells: ['fire bolt'] });
      expect(loadSpells).toHaveBeenCalledTimes(1);
      expect(out.ritualMasterSpells).toEqual(['Fire Bolt']);
      expect('spells' in out).toBe(false);
    });

    it('the extension fields normalize against the character\'s OWN ruleset list (2024-only name; 5e passes it through)', async () => {
      const out2024 = await normalizeCharacterSpellList({
        rules: '2024',
        shadowTouchedSpell: 'aura of vitality',
        ritualMasterSpells: ['aura of vitality'],
      });
      expect(out2024.shadowTouchedSpell).toBe('Aura of Vitality');
      expect(out2024.ritualMasterSpells).toEqual(['Aura of Vitality']);

      const out5e = await normalizeCharacterSpellList({
        rules: '5e',
        shadowTouchedSpell: 'aura of vitality',
        ritualMasterSpells: ['aura of vitality'],
      });
      expect(out5e.shadowTouchedSpell).toBe('aura of vitality');
      expect(out5e.ritualMasterSpells).toEqual(['aura of vitality']);
    });

    it('all three fields normalize against ONE master-list load (the index builds once per call, never per field)', async () => {
      await normalizeCharacterSpellList({
        rules: '5e',
        spells: ['fireball'],
        shadowTouchedSpell: 'mage hand',
        ritualMasterSpells: ['fire bolt'],
      });
      expect(loadSpells).toHaveBeenCalledTimes(1);
      expect(loadSpells).toHaveBeenLastCalledWith('5e');
    });

    it('a degraded master-list load ([]) fails safe on the extension fields too', async () => {
      loadSpells.mockResolvedValueOnce([]);
      const out = await normalizeCharacterSpellList({
        rules: '5e',
        shadowTouchedSpell: 'mage hand',
        ritualMasterSpells: ['fire bolt'],
      });
      expect(out.shadowTouchedSpell).toBe('mage hand');
      expect(out.ritualMasterSpells).toEqual(['fire bolt']);
    });
  });

  describe('Q14 — feat-granted spell fields, second wave (feyTouchedSpell + magicInitiateInstances)', () => {
    it('feyTouchedSpell is a SINGLE STRING (the census shape): drift canonicalizes like ONE name, not a list', async () => {
      // Census: Testing G1/elarielle.json carries "Detect Evil and Good" —
      // the fixture list stands in for the master-list lookup.
      const character = { name: 'Elarielle', rules: '5e', feyTouchedSpell: '  mage   hand ' };
      const out = await normalizeCharacterSpellList(character);
      expect(out).not.toBe(character);
      expect(out.feyTouchedSpell).toBe('Mage Hand');
      // The input is never mutated (the seam payload stays honest).
      expect(character.feyTouchedSpell).toBe('  mage   hand ');
    });

    it('feyTouchedSpell unknown/homebrew and already-canonical names pass through BYTE-IDENTICAL', async () => {
      const homebrew = await normalizeCharacterSpellList({ rules: '5e', feyTouchedSpell: 'Boom Dagger' });
      expect(homebrew.feyTouchedSpell).toBe('Boom Dagger');
      const canonical = await normalizeCharacterSpellList({ rules: '5e', feyTouchedSpell: 'Fireball' });
      expect(canonical.feyTouchedSpell).toBe('Fireball');
    });

    it('feyTouchedSpell in a NON-STRING shape passes through untouched — no element-wise map, no coercion', async () => {
      const drifted = { rules: '5e', feyTouchedSpell: ['fireball'] };
      const out = await normalizeCharacterSpellList(drifted);
      expect(out.feyTouchedSpell).toEqual(['fireball']);
    });

    it('feyTouchedSpell fires the loader WITHOUT a spells array — and never invents one', async () => {
      const out = await normalizeCharacterSpellList({ rules: '5e', feyTouchedSpell: 'mage  hand' });
      expect(loadSpells).toHaveBeenCalledTimes(1);
      expect(out.feyTouchedSpell).toBe('Mage Hand');
      expect('spells' in out).toBe(false);
    });

    it('a character whose ONLY field is a malformed feyTouchedSpell gets the no-op law (SAME object, ZERO loads)', async () => {
      const malformed = { name: 'Merry', rules: '5e', feyTouchedSpell: ['fireball'] };
      expect(await normalizeCharacterSpellList(malformed)).toBe(malformed);
      expect(loadSpells).not.toHaveBeenCalled();
    });

    it('magicInitiateInstances is an ARRAY of instance objects (the census shape): nested cantrips[0..1] + level1Spell canonicalize, every other key untouched', async () => {
      const entered = [
        { class: 'Wizard', cantrips: ['fire bolt', null], level1Spell: '  mage   hand ' },
        { class: 'Cleric', cantrips: ['BOOM DAGGER', 'light'], level1Spell: 'Fireball' },
      ];
      const character = { name: 'Liora', rules: '5e', magicInitiateInstances: entered };
      const out = await normalizeCharacterSpellList(character);
      expect(out).not.toBe(character);
      expect(out.magicInitiateInstances).toEqual([
        { class: 'Wizard', cantrips: ['Fire Bolt', null], level1Spell: 'Mage Hand' },
        // 'BOOM DAGGER' + 'light' are unknown/homebrew to the fixture list —
        // BYTE-IDENTICAL passthrough INSIDE the nested cantrips array.
        { class: 'Cleric', cantrips: ['BOOM DAGGER', 'light'], level1Spell: 'Fireball' },
      ]);
      // The input is never mutated (the seam payload stays honest).
      expect(character.magicInitiateInstances).toEqual(entered);
    });

    it('magicInitiateInstances in a NON-ARRAY shape passes through untouched — no coercion, no normalization', async () => {
      const drifted = { rules: '5e', magicInitiateInstances: 'Cleric' };
      const out = await normalizeCharacterSpellList(drifted);
      // Shape repair is not normalization: the string stays a drifted string.
      expect(out.magicInitiateInstances).toBe('Cleric');
      expect(Array.isArray(out.magicInitiateInstances)).toBe(false);
    });

    it('magicInitiateInstances fires the loader WITHOUT a spells array — and never invents one', async () => {
      const out = await normalizeCharacterSpellList({
        rules: '5e',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['mage hand', 'fire bolt'], level1Spell: 'fireball' }],
      });
      expect(loadSpells).toHaveBeenCalledTimes(1);
      expect(out.magicInitiateInstances).toEqual([
        { class: 'Wizard', cantrips: ['Mage Hand', 'Fire Bolt'], level1Spell: 'Fireball' },
      ]);
      expect('spells' in out).toBe(false);
    });

    it('a character whose ONLY field is a malformed magicInitiateInstances gets the no-op law (SAME object, ZERO loads)', async () => {
      const malformed = { name: 'Grommok', rules: '5e', magicInitiateInstances: 'fire bolt' };
      expect(await normalizeCharacterSpellList(malformed)).toBe(malformed);
      expect(loadSpells).not.toHaveBeenCalled();
    });

    it('the Q14 fields normalize against the character\'s OWN ruleset list (2024-only name; 5e passes it through)', async () => {
      const out2024 = await normalizeCharacterSpellList({
        rules: '2024',
        feyTouchedSpell: 'aura of vitality',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['aura of vitality', null], level1Spell: 'aura of vitality' }],
      });
      expect(out2024.feyTouchedSpell).toBe('Aura of Vitality');
      expect(out2024.magicInitiateInstances).toEqual([
        { class: 'Wizard', cantrips: ['Aura of Vitality', null], level1Spell: 'Aura of Vitality' },
      ]);

      const out5e = await normalizeCharacterSpellList({
        rules: '5e',
        feyTouchedSpell: 'aura of vitality',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['aura of vitality', null], level1Spell: 'aura of vitality' }],
      });
      expect(out5e.feyTouchedSpell).toBe('aura of vitality');
      expect(out5e.magicInitiateInstances).toEqual([
        { class: 'Wizard', cantrips: ['aura of vitality', null], level1Spell: 'aura of vitality' },
      ]);
    });

    it('all five fields normalize against ONE master-list load (the index builds once per call, never per field)', async () => {
      await normalizeCharacterSpellList({
        rules: '5e',
        spells: ['fireball'],
        shadowTouchedSpell: 'mage hand',
        ritualMasterSpells: ['fire bolt'],
        feyTouchedSpell: 'fire bolt',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['mage hand', null], level1Spell: 'fireball' }],
      });
      expect(loadSpells).toHaveBeenCalledTimes(1);
      expect(loadSpells).toHaveBeenLastCalledWith('5e');
    });

    it('a degraded master-list load ([]) fails safe on the Q14 fields too', async () => {
      loadSpells.mockResolvedValueOnce([]);
      const out = await normalizeCharacterSpellList({
        rules: '5e',
        feyTouchedSpell: 'mage hand',
        magicInitiateInstances: [{ class: 'Wizard', cantrips: ['fire bolt', null], level1Spell: 'mage hand' }],
      });
      expect(out.feyTouchedSpell).toBe('mage hand');
      expect(out.magicInitiateInstances).toEqual([
        { class: 'Wizard', cantrips: ['fire bolt', null], level1Spell: 'mage hand' },
      ]);
    });
  });
});
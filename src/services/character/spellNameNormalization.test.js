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
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../ui/dataLoader.js', () => ({
  loadSpells: vi.fn(),
}));

import { loadSpells } from '../ui/dataLoader.js';
import {
  buildSpellCanonicalIndex,
  normalizeSpellNames,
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
});
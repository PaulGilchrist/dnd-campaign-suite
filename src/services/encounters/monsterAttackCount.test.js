// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:43:20
// Attacks-per-turn derivation for bestiary rows — three lanes:
//   1. GRAMMAR lane: synthetic Multiattack descriptions pinning every clause
//      shape the parser claims (named base, and-additions, comma lists,
//      explicit totals, OR-alternatives, replace clauses, uses-N-times,
//      twice/thrice, digit counts, the Hydra variable shape, refusals).
//   2. ROW lane: the derivation branches on small fixtures — Multiattack
//      lookup, attack-action detection, the 0-vs-null honesty faces, the
//      loud/silent refusals, and the qty-weighted sum.
//   3. DISK CENSUS lane: the real public/data/monsters.json parsed
//      end-to-end — the zero-refusal + distribution pins ARE the data
//      contract for the Atk column; the curated per-row pins name the
//      honesty faces and the unique real shapes. A new/edited monster row
//      that changes the shape landscape fails HERE first (review the row,
//      then update the pins in the same change — never relax the
//      zero-error bar). Shapes shared verbatim with the grammar lane are
//      not repeated in the census — the aggregate pins cover every row.
import { describe, it, expect, vi, afterEach } from 'vitest';
import monstersData from '../../../public/data/monsters.json';
import {
  parseMultiattackCount,
  getMonsterAttacksPerTurn,
  totalMonsterAttacks,
  isVariableMultiattackDescription,
} from './monsterAttackCount.js';

const byIndex = Object.fromEntries(monstersData.map((m) => [m.index, m]));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parseMultiattackCount — grammar lane (synthetic, verbatim disk shapes)', () => {
  it.each([
    ['a named base', 'The griffon makes two Rend attacks.', 2],
    ['a named base with an and-addition', 'Apep makes two Bite attacks and one Constrict attack.', 3],
    ['a comma list of one-attacks', 'The chimera makes one Ram attack, one Bite attack, and one Claw attack. It can replace the Claw attack with a use of Fire Breath if available.', 3],
    ['an explicit total with a colon elaboration', 'The dragon turtle makes three attacks: one with its bite and two with its claws. It can make one tail attack in place of its two claw attacks.', 3],
    ['an explicit total with a using-clause', 'The guard makes two attacks, using Javelin or Longsword in any combination.', 2],
    ['an OR-alternative (the scan stops at "or")', 'The duodrone makes two fist attacks or two javelin attacks.', 2],
    ['additions before an OR-alternative', 'The medusa makes two Claw attacks and one Snake Hair attack, or it makes three Poison Ray attacks.', 3],
    ['a replace clause in a SECOND sentence (never adds)', 'The dragon makes three Rend attacks. It can replace one attack with a use of Spellcasting to cast Shatter.', 3],
    ['a trailing "and uses X" (not an attack enumeration)', 'The marilith makes six Pact Blade attacks and uses Constrict.', 6],
    ['the uses-N-times family', 'The beholder uses Eye Rays three times.', 3],
    ['the twice multiplier', 'The beholder zombie uses Eye Rays twice.', 2],
    ['the thrice multiplier', 'The spectator uses Eye Rays thrice.', 3],
    ['digit counts', 'The modron makes 4 Slam attacks.', 4],
    ['HTML markup stripped before matching', 'The <strong>golem</strong> makes <em>two</em> Slam attacks.', 2],
    ['a leading qualification before "makes"', 'The yeti can use its Chilling Gaze and makes two attacks, using Claw or Ice Throw in any combination.', 2],
  ])('parses %s', (_name, description, expected) => {
    expect(parseMultiattackCount(description)).toBe(expected);
  });

  it.each([
    ['no count shape at all', 'The monster does something vague.'],
    ['an empty description', ''],
    ['a missing description', undefined],
    ['markup-only text', '<strong></strong>'],
    ['a zero count — never fabricated as 0', 'The construct makes 0 Slam attacks.'],
  ])('refuses (%s) with null instead of guessing', (_name, description) => {
    expect(parseMultiattackCount(description)).toBeNull();
  });

  it('recognizes the Hydra variable shape and refuses it as uncountable', () => {
    const description = 'The hydra makes as many Bite attacks as it has heads.';
    expect(isVariableMultiattackDescription(description)).toBe(true);
    expect(parseMultiattackCount(description)).toBeNull();
    expect(isVariableMultiattackDescription('The griffon makes two Rend attacks.')).toBe(false);
  });
});

describe('getMonsterAttacksPerTurn — row lane', () => {
  it('returns the Multiattack count when the row has one', () => {
    expect(getMonsterAttacksPerTurn({
      name: 'Griffon',
      actions: [
        { name: 'Multiattack', description: 'The griffon makes two Rend attacks.' },
        { name: 'Bite', description: 'Melee Attack Roll: +4, reach 5 ft.', attack_bonus: 4 },
      ],
    })).toBe(2);
  });

  it('matches a suffixed Multiattack name ("Multiattack (Lizardfolk Form Only)")', () => {
    expect(getMonsterAttacksPerTurn({
      name: 'Lizard King/Queen',
      actions: [{ name: 'Multiattack (Lizardfolk Form Only)', description: 'The lizardfolk makes two attacks: one with its bite and one with its claws.' }],
    })).toBe(2);
  });

  it('counts 1 for a row with an attack action and no Multiattack (numeric bonus)', () => {
    expect(getMonsterAttacksPerTurn({
      name: 'Goblin',
      actions: [{ name: 'Scimitar', description: 'Melee Weapon Attack: +4 to hit, reach 5 ft.', attack_bonus: 4 }],
    })).toBe(1);
  });

  it('counts 1 for a spell-attack row (attack_bonus null, "Spell Attack:" description)', () => {
    expect(getMonsterAttacksPerTurn({
      name: 'Aberrant Spirit (Beholderkin)',
      actions: [{ name: 'Eye Ray', description: 'Ranged Spell Attack: +spell attack modifier, range 150 ft.', attack_bonus: null }],
    })).toBe(1);
  });

  it.each([
    ['every action is save-based or non-attack', {
      name: 'Shrieker',
      actions: [{ name: 'Shriek', description: 'When bright light or a creature is within 30 feet, it emits a shriek.' }],
    }],
    ['actions array is explicitly empty (the authored zero — Sea Horse)', { name: 'Sea Horse', actions: [] }],
  ])('counts 0 when %s', (_name, monster) => {
    expect(getMonsterAttacksPerTurn(monster)).toBe(0);
  });

  it('refuses a stub row (no actions array at all) with null — unknown, not zero', () => {
    expect(getMonsterAttacksPerTurn({ index: 'gone', name: 'Gone', qty: 2 })).toBeNull();
    expect(getMonsterAttacksPerTurn(null)).toBeNull();
  });

  it('refuses an unparseable Multiattack loudly (console.error) with null', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = getMonsterAttacksPerTurn({
      name: 'Homebrew Horror',
      actions: [{ name: 'Multiattack', description: 'It does something the grammar has never seen.' }],
    });
    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0].join(' ')).toContain('Homebrew Horror');
  });

  it('refuses the Hydra variable shape WITHOUT an error log (null by design)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(getMonsterAttacksPerTurn(byIndex.hydra)).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe('totalMonsterAttacks', () => {
  it('multiplies each row by qty and sums', () => {
    const { total, unknown } = totalMonsterAttacks([
      { ...byIndex.goblin, qty: 2 },   // 1 × 2
      { ...byIndex.archmage, qty: 1 }, // 4 × 1
    ]);
    expect({ total, unknown }).toEqual({ total: 6, unknown: 0 });
  });

  it('excludes unknown rows from the total and reports them through unknown', () => {
    const { total, unknown } = totalMonsterAttacks([
      { ...byIndex.goblin, qty: 2 },
      { ...byIndex.hydra, qty: 1 }, // variable → null → unknown
      { index: 'gone', name: 'Gone', qty: 3 }, // stub → null → unknown
    ]);
    expect({ total, unknown }).toEqual({ total: 2, unknown: 2 });
  });

  it('returns the honest zero for a missing or empty selection', () => {
    expect(totalMonsterAttacks(null)).toEqual({ total: 0, unknown: 0 });
    expect(totalMonsterAttacks([])).toEqual({ total: 0, unknown: 0 });
  });
});

describe('disk census — the real public/data/monsters.json', () => {
  it('parses every row with ZERO parse refusals (the one null is the authored Hydra)', () => {
    const nulls = monstersData.filter((m) => getMonsterAttacksPerTurn(m) === null);
    expect(nulls.map((m) => m.index)).toEqual(['hydra']);
  });

  it('pins the attacks-per-turn distribution (review + re-pin in the same change as any data edit)', () => {
    const distribution = {};
    for (const monster of monstersData) {
      const count = getMonsterAttacksPerTurn(monster);
      if (count === null) continue;
      distribution[count] = (distribution[count] || 0) + 1;
    }
    expect(distribution).toEqual({ 0: 4, 1: 281, 2: 207, 3: 132, 4: 7, 5: 3, 6: 1 });
  });

  // Curated real-row diagnostics: one representative per honesty face plus
  // the disk shapes the grammar lane does not carry verbatim.
  it.each([
    ['goblin', 1],            // no Multiattack, numeric attack_bonus — the plain 1 face
    ['archmage', 4],          // "makes four Arcane Burst attacks" — word-four named base
    ['spectator', 2],         // "uses Eye Rays twice" — the multiplier family on disk
    ['orcus', 3],             // "three Wand of Orcus, Tail, or Necrotic Bolt attacks" — OR INSIDE the base enumeration
    ['sun-wukong', 3],        // "three attacks … or one attack and two hair-clone strikes" — explicit total; the tail never adds
    ['sea-horse', 0],         // actions: [] — the authored zero
    ['shrieker', 0],          // Shriek is not an attack
    ['aberrant-spirit-beholderkin', 1], // spell-attack row, attack_bonus null
  ])('pins %s at %d attacks per turn', (index, expected) => {
    expect(getMonsterAttacksPerTurn(byIndex[index])).toBe(expected);
  });
});
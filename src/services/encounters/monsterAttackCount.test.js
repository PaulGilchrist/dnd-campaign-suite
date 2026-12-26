// Attacks-per-turn derivation for bestiary rows — two lanes:
//   1. GRAMMAR lane: synthetic Multiattack descriptions pinning every clause
//      shape the parser claims (named base, and-additions, comma lists,
//      explicit totals, OR-alternatives, replace clauses, uses-N-times,
//      twice/thrice, the Hydra variable shape, refusals).
//   2. DISK CENSUS lane: the real public/data/monsters.json parsed end-to-end
//      — the distribution pin and the zero-error requirement make this file
//      the data contract for the Atk column. A new/edited monster row that
//      changes the shape landscape fails HERE first (review the row, then
//      update the pins in the same change — never relax the zero-error bar).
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

describe('getMonsterAttacksPerTurn', () => {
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

  it('counts 0 when every action is save-based or non-attack', () => {
    expect(getMonsterAttacksPerTurn({
      name: 'Shrieker',
      actions: [{ name: 'Shriek', description: 'When bright light or a creature is within 30 feet, it emits a shriek.' }],
    })).toBe(0);
  });

  it('counts 0 for an explicit empty actions array (the authored zero — Sea Horse)', () => {
    expect(getMonsterAttacksPerTurn({ name: 'Sea Horse', actions: [] })).toBe(0);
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

  it.each([
    ['an empty selection', []],
    ['a missing selection', null],
  ])('returns the honest zero for %s', (_name, selection) => {
    expect(totalMonsterAttacks(selection)).toEqual({ total: 0, unknown: 0 });
  });
});

describe('disk census — the real public/data/monsters.json', () => {
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  it('parses every row with ZERO parse refusals (the one null is the authored Hydra)', () => {
    const nulls = monstersData.filter((m) => getMonsterAttacksPerTurn(m) === null);
    expect(nulls.map((m) => m.index)).toEqual(['hydra']);
    expect(errorSpy).not.toHaveBeenCalled();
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

  it.each([
    ['goblin', 1],            // single Scimitar/Shortbow action, no Multiattack
    ['wolf', 1],              // single Bite
    ['guard', 1],             // single Spear
    ['archmage', 4],          // "makes four Arcane Burst attacks"
    ['marilith', 6],          // "makes six Pact Blade attacks and uses Constrict"
    ['beholder', 3],          // "uses Eye Rays three times"
    ['beholder-zombie', 2],   // "uses Eye Rays twice"
    ['spectator', 2],         // "uses Eye Rays twice"
    ['clay-golem', 2],        // "two Slam attacks, or three … if Hasten" → base 2
    ['medusa', 3],            // "two Claw and one Snake Hair, or three Poison Ray" → 3
    ['duodrone', 2],          // "two fist attacks or two javelin attacks" → 2
    ['chimera', 3],           // "one Ram, one Bite, and one Claw"
    ['dragon-turtle', 3],     // "three attacks: one bite and two claws" → explicit total
    ['orcus', 3],             // "three Wand of Orcus, Tail, or Necrotic Bolt attacks"
    ['guard-captain', 2],     // "two attacks, using Javelin or Longsword"
    ['barbed-devil', 2],      // "one Claws and one Tail, or two Hurl Flame" → 2
    ['adult-black-dragon', 3], // "three Rend attacks. It can replace one attack…"
    ['sun-wukong', 3],        // "three attacks … or one attack and two hair-clone strikes"
    ['drider', 3],            // "three attacks, either with its longsword or its longbow"
    ['sea-horse', 0],         // actions: [] — the authored zero
    ['shrieker', 0],          // Shriek is not an attack
    ['seahorse', 0],          // Bubble Dash is self-movement, no attack roll
    ['aberrant-spirit-beholderkin', 1], // spell-attack row, attack_bonus null
  ])('pins %s at %d attacks per turn', (index, expected) => {
    expect(getMonsterAttacksPerTurn(byIndex[index])).toBe(expected);
  });
});

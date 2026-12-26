// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Pact Magic effective-cast popup copy — maintained 2026-12-13, trimmed from
 * 10 to 7 tests (generic rung-copy family and silent-null family
 * consolidated; every source branch in pactMagicCastCopy.js still pinned).
 *
 * The warlock spell-detail popup must disclose the slot level a ladder spell
 * ACTUALLY resolves at (Armor of Agathys for a lv5-slot warlock → 25 temp HP),
 * derived from the spell row's own damage_at_slot_level ladder.
 * Disk anchor read BY-name like the CreatureTargetPopups.animal-shapes-copy
 * precedent — the copy template quotes the row's Cold damage type.
 * (Component-side gating lives in SpellDetailPopup.pactMagicNotice.test.jsx.)
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { getPactMagicEffectiveCastCopy } from './pactMagicCastCopy.js';

const AGATHYS_2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'))
  .find(s => s.name === 'Armor of Agathys');

// Minimal ladder fixture (mirrors the disk shape).
const LADDER_SPELL = (overrides = {}) => ({
  name: 'Test Ladder',
  level: 1,
  damage: {
    damage_type: 'Cold',
    damage_at_slot_level: { '1': '5', '2': '10', '5': '25' },
  },
  ...overrides,
});

describe('pactMagicCastCopy — warlock effective-cast popup line', () => {
  afterEach(() => vi.restoreAllMocks());

  it('disk anchor: the 2024 Armor of Agathys row keeps the lv1→5 / lv5→25 Cold ladder the copy reads', () => {
    expect(AGATHYS_2024).toBeDefined();
    expect(AGATHYS_2024.level).toBe(1);
    expect(AGATHYS_2024.damage.damage_type).toBe('Cold');
    expect(AGATHYS_2024.damage.damage_at_slot_level['1']).toBe('5');
    expect(AGATHYS_2024.damage.damage_at_slot_level['5']).toBe('25');
  });

  it('Armor of Agathys at slot level 5: names the level-5 casting and 25 temporary hit points', () => {
    const copy = getPactMagicEffectiveCastCopy(AGATHYS_2024, 5);
    expect(copy).toBe(
      'Cast at slot level 5: you gain 25 temporary hit points and creatures that hit you with a melee attack take 25 Cold damage.',
    );
    expect(copy).not.toMatch(/\b5 temporary\b/);
  });

  it('generic ladder: the resolved rung is disclosed verbatim — exact rung, highest-below fallback, dice formulas', () => {
    const cases = [
      ['exact rung', LADDER_SPELL(), 5,
        'Cast at slot level 5: 25 instead of the base level-1 5.'],
      // Ladder has 1/2/5 — level 4 resolves from the level-2 rung.
      ['highest-below fallback', LADDER_SPELL(), 4,
        'Cast at slot level 4: 10 instead of the base level-1 5.'],
      ['dice formulas pass through (no numeric coercion)',
        LADDER_SPELL({ damage: { damage_at_slot_level: { '1': '3d6+1', '3': '5d6+1' } } }), 3,
        'Cast at slot level 3: 5d6+1 instead of the base level-1 3d6+1.'],
    ];
    for (const [label, spell, slot, expected] of cases) {
      expect(getPactMagicEffectiveCastCopy(spell, slot), label).toBe(expected);
    }
  });

  it('base-level rung missing: discloses the resolved rung alone (Summon Undead face)', () => {
    // Mirrors the disk row: level 3, ladder authored 4..9 as prose rungs —
    // no base-level rung to compare against.
    const summon = {
      name: 'Summon Undead',
      level: 3,
      upcast_at_slot_level: { 4: 'Uses stat block for level 4', 5: 'Uses stat block for level 5' },
    };
    expect(getPactMagicEffectiveCastCopy(summon, 5))
      .toBe('Cast at slot level 5: Uses stat block for level 5 at that level.');
  });

  it('equal-rung ladder: silent null — every slot level resolves to the base value (2024 Hex)', () => {
    // Realistic 2024 Hex shape: 1d6 authored at EVERY rung; the real upcast
    // is a concentration-duration change in higher_level prose, not the
    // ladder, so the popup has nothing to disclose at slot level 5.
    const hex2024Like = {
      name: 'Hex',
      level: 1,
      damage: {
        damage_type: 'Necrotic',
        damage_at_slot_level: {
          1: '1d6', 2: '1d6', 3: '1d6', 4: '1d6', 5: '1d6',
          6: '1d6', 7: '1d6', 8: '1d6', 9: '1d6',
        },
      },
    };
    expect(getPactMagicEffectiveCastCopy(hex2024Like, 5)).toBeNull();
  });

  it('silent null whenever there is nothing to disclose — gate, invalid input, or ladder shape', () => {
    const cases = [
      ['slot equals base level', LADDER_SPELL(), 1],
      ['slot below base level', LADDER_SPELL({ level: 5 }), 2],
      ['cantrip', LADDER_SPELL({ level: 0 }), 5],
      ['missing spell', null, 5],
      // undefined hits the Number.isFinite guard (NaN); null coerces to 0 and
      // falls out of the escalation comparison — both must stay silent.
      ['undefined slot level', LADDER_SPELL(), undefined],
      ['null slot level', LADDER_SPELL(), null],
      // No slot ladder at all: paid from a higher slot, it still resolves at
      // base level — nothing to disclose (also the summon-HP-ladder face that
      // passes the component gate with no slot ladder).
      ['no slot ladder (flat damage)', { name: 'Magic Missile', level: 1, damage: {} }, 5],
    ];
    for (const [label, spell, slot] of cases) {
      expect(getPactMagicEffectiveCastCopy(spell, slot), label).toBeNull();
    }
  });

  it('unresolvable effective rung: LOUD console.error and no copy (MA-1215: never fabricate)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const spell = LADDER_SPELL({ damage: { damage_at_slot_level: {} } });
    // Empty ladder is not even a ladder → silent null; a ladder BELOW the
    // effective level with no at-or-below rung is the loud hole.
    expect(getPactMagicEffectiveCastCopy(spell, 5)).toBeNull();
    expect(errSpy).not.toHaveBeenCalled();
    const belowOnly = { name: 'Below', level: 1, heal_at_slot_level: { '3': '1d4' } };
    expect(getPactMagicEffectiveCastCopy(belowOnly, 2)).toBeNull();
    expect(errSpy).toHaveBeenCalledWith(
      '[pactMagicCastCopy] Slot ladder has no value at the effective cast level',
      expect.objectContaining({ spellName: 'Below', effectiveLevel: 2 }),
    );
  });
});

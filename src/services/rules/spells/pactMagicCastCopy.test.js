// @maintained-by-ai 2026-11-30
/**
 * Improvement 2026-11-30 run C — Pact Magic effective-cast popup copy.
 * The warlock spell-detail popup must disclose the slot level a ladder spell
 * ACTUALLY resolves at (Armor of Agathys for a lv5-slot warlock → 25 temp HP),
 * derived from the spell row's own damage_at_slot_level ladder.
 * Disk anchor read BY-name like the CreatureTargetPopups.animal-shapes-copy
 * precedent — the copy template quotes the row's Cold damage type.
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

  it('generic ladder spell: discloses the resolved rung against the base-level value', () => {
    expect(getPactMagicEffectiveCastCopy(LADDER_SPELL(), 5))
      .toBe('Cast at slot level 5: 25 instead of the base level-1 5.');
  });

  it('dice-formula ladders pass through verbatim (no numeric coercion)', () => {
    const spell = LADDER_SPELL({
      damage: { damage_at_slot_level: { '1': '3d6+1', '3': '5d6+1' } },
    });
    expect(getPactMagicEffectiveCastCopy(spell, 3))
      .toBe('Cast at slot level 3: 5d6+1 instead of the base level-1 3d6+1.');
  });

  it('highest-below fallback: an unauthored rung resolves to the highest level at or below it', () => {
    // Ladder has 1/2/5 — level 4 resolves from the level-2 rung.
    expect(getPactMagicEffectiveCastCopy(LADDER_SPELL(), 4))
      .toBe('Cast at slot level 4: 10 instead of the base level-1 5.');
  });

  it('no disclosure when there is nothing escalated: equal/lower level, cantrip, missing spell', () => {
    expect(getPactMagicEffectiveCastCopy(LADDER_SPELL(), 1)).toBeNull();
    expect(getPactMagicEffectiveCastCopy(LADDER_SPELL({ level: 5 }), 2)).toBeNull();
    expect(getPactMagicEffectiveCastCopy(LADDER_SPELL({ level: 0 }), 5)).toBeNull();
    expect(getPactMagicEffectiveCastCopy(null, 5)).toBeNull();
    expect(getPactMagicEffectiveCastCopy(LADDER_SPELL(), null)).toBeNull();
  });

  it('non-ladder spells stay silent — a higher-slot payment does not scale them', () => {
    const flat = { name: 'Magic Missile', level: 1, damage: {} };
    expect(getPactMagicEffectiveCastCopy(flat, 5)).toBeNull();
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

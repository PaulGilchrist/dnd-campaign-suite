// @maintained-by-ai 2026-12-10
// CLA-322 Spell Breaker and Psychic Spells damage-type override — cast-payload behavior.
// Casting-time display is covered in SpellDetailPopup.spellBreaker.test.jsx;
// the registry helper in services/ui/spellSectionUtils.spellBreaker.test.js;
// the cantrip psychic path in SpellDetailPopup.castCantrip.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SpellDetailPopup from './SpellDetailPopup.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../../services/ui/sanitize.js', () => ({
  sanitizeHtml: (html) => html,
}));

// damageUtils/combatData entered the same graph for the armed-target lookup;
// this lane pins no picker wiring — silence both seams.
vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

// blockChecks entered the SpellDetailPopup graph with the pre-pay MM ward warning
// (2026-12-04 run AJ) — this lane does not exercise it; silence the leaf here.
vi.mock('../../../services/rules/spells/spellCastService/execution/blockChecks.js', () => ({
  getCastBlockReason: vi.fn(async () => null),
}));

vi.mock('../../../services/automation/handlers/class-wizard/overchannelHandler.js', () => ({
  getOverchannelNecroticDamage: vi.fn(() => null),
}));

vi.mock('../../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

// The component calls these synchronously — return plain booleans.
// (A Promise is truthy, which would silently make every cast possible.)
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  spentPerSpellFreeCastFeature: vi.fn(() => null),
  perSpellFreeCastLatchKey: vi.fn(() => null),
}));

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
}));

const CAMPAIGN = 'test-campaign';

const makeStats = (overrides = {}) => {
  const level = overrides.level || 5;
  return {
    name: 'Elara',
    level,
    class: { name: 'Sorcerer', major: { name: 'Sorcerer' } },
    abilities: [{ name: 'Charisma', bonus: 3 }],
    // THEME 2.5 unification (owner ruling 2026-12-21): SpellDetailPopup reads
    // the TRUNK proficiency (playerStats.proficiency). The fixture mirrors the
    // trunk's level-derived PB, so a level override carries the matching PB;
    // an explicit proficiency override (the Ioun-Stone face below) wins.
    proficiency: Math.floor((level - 1) / 4 + 2),
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spell_slots_level_3: 2,
      spells: [],
    },
    automation: { passives: [], actions: [] },
    ...overrides,
  };
};

const makeSpell = (overrides = {}) => ({
  name: 'Magic Missile',
  level: 1,
  description: 'A spell with an explicit description.',
  casting_time: '1 action',
  range: '120 feet',
  duration: 'Instantaneous',
  school: 'Evocation',
  damage: null,
  ...overrides,
});

const renderPopup = (spell, playerStats, onCast = vi.fn()) =>
  render(
    <SpellDetailPopup
      spell={spell}
      playerStats={playerStats}
      campaignName={CAMPAIGN}
      onClose={vi.fn()}
      onCast={onCast}
    />,
  );

const castSpellButton = () => screen.getByRole('button', { name: /Cast Spell/ });

describe('SpellDetailPopup — special feature cast payloads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Spell Breaker — dispelAbilityCheckBonus on cast (CLA-322)', () => {
    const SPELL_BREAKER = {
      type: 'spell_breaker',
      name: 'Spell Breaker',
      bonusActionSpells: ['Dispel Magic'],
      slotRetentionSpells: ['Counterspell', 'Dispel Magic'],
    };

    const spellBreakerStats = (overrides = {}) =>
      makeStats({ automation: { passives: [SPELL_BREAKER], actions: [] }, ...overrides });

    const dispelMagic = () =>
      makeSpell({ name: 'Dispel Magic', level: 3, school: 'Abjuration' });

    // THEME 2.5: the bonus reads the TRUNK proficiency (playerStats.proficiency),
    // which the fixture derives from level (mirroring the trunk). These cases pin
    // the RAW proficiency-bonus ladder floor((level-1)/4)+2 — a hard-coded
    // proficiency or a mis-tiered fixture ladder would fail (the expectedBonus
    // values are independent of the fixture derivation).
    it.each([
      { level: 1, expectedBonus: 2 },
      { level: 4, expectedBonus: 2 },
      { level: 5, expectedBonus: 3 },
      { level: 9, expectedBonus: 4 },
    ])('passes proficiency bonus $expectedBonus as dispelAbilityCheckBonus for Dispel Magic at player level $level', ({ level, expectedBonus }) => {
      const onCast = vi.fn();
      renderPopup(dispelMagic(), spellBreakerStats({ level }), onCast);

      fireEvent.click(castSpellButton());

      expect(onCast).toHaveBeenCalledTimes(1);
      const [castSpell, metaCtx] = onCast.mock.calls[0];
      expect(castSpell.name).toBe('Dispel Magic');
      expect(metaCtx.dispelAbilityCheckBonus).toBe(expectedBonus);
    });

    // THEME 2.5 UNIFORMITY (sheet-roll-button family): the component reads the
    // TRUNK proficiency, NOT a level re-derivation. Level 5 would derive PB 3;
    // the fixture's proficiency is 4 — exactly the Ioun Stone of Mastery fold
    // (bonuses.proficiency_bonus +1 over the level base). The bonus must be 4:
    // a component still deriving from level would read 3 and fail here.
    it('reads the TRUNK proficiency, not a level re-derivation (Ioun Stone +1 face)', () => {
      const onCast = vi.fn();
      renderPopup(dispelMagic(), spellBreakerStats({ level: 5, proficiency: 4 }), onCast);

      fireEvent.click(castSpellButton());

      expect(onCast).toHaveBeenCalledTimes(1);
      const [castSpell, metaCtx] = onCast.mock.calls[0];
      expect(castSpell.name).toBe('Dispel Magic');
      expect(metaCtx.dispelAbilityCheckBonus).toBe(4);
    });

    // CLA-322 is registry-driven at the payload seam too: the bonus must ride
    // ANY spell listed in bonusActionSpells. A hard-coded spell.name ===
    // 'Dispel Magic' check would pass the ladder cases above and fail here.
    // (Level 9 → PB 4.)
    it('grants the bonus to any spell listed in bonusActionSpells, not just Dispel Magic', () => {
      const onCast = vi.fn();
      const stats = makeStats({
        level: 9,
        automation: {
          passives: [{ ...SPELL_BREAKER, bonusActionSpells: ['Counterspell'] }],
          actions: [],
        },
      });
      renderPopup(
        makeSpell({ name: 'Counterspell', level: 3, casting_time: '1 reaction', school: 'Abjuration' }),
        stats,
        onCast,
      );

      fireEvent.click(castSpellButton());

      expect(onCast).toHaveBeenCalledTimes(1);
      const [castSpell, metaCtx] = onCast.mock.calls[0];
      expect(castSpell.name).toBe('Counterspell');
      expect(metaCtx.dispelAbilityCheckBonus).toBe(4);
    });

    it.each([
      {
        label: 'the spell is outside bonusActionSpells (Counterspell sits only in slotRetentionSpells)',
        spell: makeSpell({ name: 'Counterspell', level: 3, casting_time: '1 reaction', school: 'Abjuration' }),
        stats: spellBreakerStats(),
      },
      {
        label: 'the caster lacks the Spell Breaker passive',
        spell: dispelMagic(),
        stats: makeStats(),
      },
    ])('omits dispelAbilityCheckBonus when $label', ({ spell, stats }) => {
      const onCast = vi.fn();
      renderPopup(spell, stats, onCast);

      fireEvent.click(castSpellButton());

      expect(onCast).toHaveBeenCalledTimes(1);
      expect(onCast.mock.calls[0][1]).not.toHaveProperty('dispelAbilityCheckBonus');
    });
  });

  describe('Psychic Spells — damage type override (spell path)', () => {
    const PSYCHIC_PASSIVE = { type: 'psychic_spells' };

    const warlockStats = (passives = [PSYCHIC_PASSIVE]) =>
      makeStats({
        class: { name: 'Warlock', major: { name: 'Warlock' } },
        automation: { passives, actions: [] },
      });

    const burningHands = () =>
      makeSpell({
        name: 'Burning Hands',
        damage: { damage_at_slot_level: { '1': '3d4' } },
      });

    const psychicCheckbox = () =>
      screen.getByRole('checkbox', { name: /Change damage type to Psychic/ });

    // Opt-in contract: the checkbox exists for an eligible caster, defaults to
    // unchecked, and its state always travels in the payload as an explicit
    // boolean (spellCastService.psychic-optin relies on false ≠ missing).
    it.each([
      { toggleOn: true, expected: true, label: 'checked' },
      { toggleOn: false, expected: false, label: 'left unchecked' },
    ])('passes usePsychicDamage:$expected when the checkbox is $label', ({ toggleOn, expected }) => {
      const onCast = vi.fn();
      renderPopup(burningHands(), warlockStats(), onCast);

      expect(psychicCheckbox()).not.toBeChecked();
      if (toggleOn) {
        fireEvent.click(psychicCheckbox());
        expect(psychicCheckbox()).toBeChecked();
      }

      fireEvent.click(castSpellButton());

      expect(onCast).toHaveBeenCalledTimes(1);
      expect(onCast.mock.calls[0][0]).toMatchObject({
        name: 'Burning Hands',
        usePsychicDamage: expected,
      });
    });

    // canChangeDamageType requires ALL of: Warlock class, psychic_spells passive, damaging spell.
    it.each([
      {
        label: 'a non-Warlock caster holding the passive',
        spell: burningHands(),
        stats: makeStats({ automation: { passives: [PSYCHIC_PASSIVE], actions: [] } }),
      },
      {
        label: 'a Warlock without the psychic_spells passive',
        spell: burningHands(),
        stats: warlockStats([]),
      },
      {
        label: 'a spell that deals no damage',
        spell: makeSpell({ name: 'Shield', casting_time: '1 reaction', school: 'Abjuration' }),
        stats: warlockStats(),
      },
    ])('hides the Psychic damage checkbox for $label', ({ spell, stats }) => {
      renderPopup(spell, stats);
      expect(
        screen.queryByRole('checkbox', { name: /Change damage type to Psychic/ }),
      ).not.toBeInTheDocument();
    });
  });
});

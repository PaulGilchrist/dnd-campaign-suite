// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * SpellDetailPopup — consumed-material row and MOD resolution in the upcast selector.
 *
 * materialComponents.js is intentionally NOT mocked here: it is a pure registry +
 * backpack lookup whose unit behavior (registry rows, hasMaterial exact-name
 * matching incl. case/substring/absent misses) is already covered by
 * src/services/rules/spells/materialComponents.test.js. Running it REAL lets these
 * tests pin the popup's actual contract (a registry spell arms the Material row with
 * the registry's item + requirement text; the warning toggles on the backpack hit)
 * instead of only proving the component echoes whatever a mock returned. Near-miss
 * name semantics are NOT re-tested here — they live in the unit file above.
 *
 * Selector visibility, radio enabling, and selection state are covered by the
 * sibling SpellDetailPopup.rendering / .psionicCanCast / .freeCast test files.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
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

const CAMPAIGN = 'test-campaign';

const createPlayerStats = ({ spellAbilities, ...rest } = {}) => ({
  name: 'Elara',
  level: 5,
  class: { name: 'Sorcerer', major: { name: 'Sorcerer' } },
  abilities: [{ name: 'Charisma', bonus: 3 }],
  proficiency: 3,
  spellAbilities: {
    spell_slots_level_1: 4,
    spell_slots_level_2: 3,
    spell_slots_level_3: 2,
    spells: [],
    ...(spellAbilities || {}),
  },
  automation: { passives: [], actions: [] },
  ...rest,
});

const createSpell = (overrides = {}) => ({
  name: 'Magic Missile',
  level: 1,
  description: 'Three darts of force strike a creature.',
  casting_time: '1 action',
  range: '120 feet',
  duration: 'Instantaneous',
  school: 'Evocation',
  ...overrides,
});

// Revivify is in the real MATERIAL_REGISTRY: Diamond (300 gp), spell-consumed.
const createRevivify = () =>
  createSpell({
    name: 'Revivify',
    level: 3,
    description: 'You touch a living creature that has died.',
  });

/** Build the popup's upcast rows from the spell's own damage ladder (single source). */
const upcastLevelsFrom = (spell, availableSlots = 4) =>
  Object.entries(spell.damage.damage_at_slot_level).map(([level, formula]) => ({
    level: Number(level),
    formula,
    availableSlots,
  }));

const renderPopup = (spell, playerStats, extraProps = {}) =>
  render(
    <SpellDetailPopup
      spell={spell}
      playerStats={playerStats}
      campaignName={CAMPAIGN}
      onClose={vi.fn()}
      {...extraProps}
    />,
  );

const renderUpcast = (ladder, statsOverrides = {}) => {
  const spell = createSpell({ damage: { damage_at_slot_level: ladder } });
  renderPopup(spell, createPlayerStats(statsOverrides), { upcastLevels: upcastLevelsFrom(spell) });
};

/**
 * Every expected formula must render in its OWN "Level n" row, and the raw
 * MOD placeholder must never leak anywhere in the popup.
 */
const expectResolvedRows = (expectedByLevel) => {
  Object.entries(expectedByLevel).forEach(([level, text]) => {
    const formula = screen.getByText(text);
    expect(formula.closest('label')).toHaveTextContent(`Level ${level}`);
  });
  expect(screen.queryByText(/MOD/)).not.toBeInTheDocument();
};

describe('SpellDetailPopup', () => {
  describe('Consumed material row', () => {
    // Backpack shape varies; the warning visibility is the behavior under test.
    it.each([
      { label: 'an empty backpack', backpack: undefined, warned: true },
      { label: 'the exact item', backpack: ['Diamond (300 gp)'], warned: false },
    ])('shows the material for $label', ({ backpack, warned }) => {
      const stats = backpack
        ? createPlayerStats({ inventory: { backpack } })
        : createPlayerStats();

      renderPopup(createRevivify(), stats);

      expect(screen.getByText('Material:')).toBeInTheDocument();
      expect(screen.getByText(/Diamond \(300 gp\)/)).toBeInTheDocument();
      expect(screen.getByText(/diamond worth 300\+ GP/)).toBeInTheDocument();
      expect(!!screen.queryByText('(not found in backpack)')).toBe(warned);
    });

    it('renders no material row for a spell with no consumed material', () => {
      renderPopup(createSpell(), createPlayerStats());

      expect(screen.queryByText(/Material:/)).not.toBeInTheDocument();
    });
  });

  describe('Upcast formula MOD resolution', () => {
    // Positive substitution at every MOD position (start, mid, repeated), the
    // spaced shape kept intact, and MOD-free rows left untouched. A broken
    // always-fold would fail this too ('1d8 + 2' would become '1d8 - 2').
    it('substitutes a positive modifier at every MOD position and leaves MOD-free rows untouched', () => {
      renderUpcast(
        { '1': 'MOD+2d6', '2': '1d8 + MOD', '3': '2d6+MOD+MOD', '4': '3d4+1' },
        { spellAbilities: { modifier: 2 } },
      );

      expectResolvedRows({ 1: '2+2d6', 2: '1d8 + 2', 3: '2d6+2+2', 4: '3d4+1' });
    });

    it('defaults MOD to 0 when the character has no spellAbilities at all', () => {
      const stats = createPlayerStats();
      delete stats.spellAbilities;
      const spell = createSpell({ damage: { damage_at_slot_level: { '1': '1d8+MOD', '2': '2d8+MOD' } } });

      renderPopup(spell, stats, { upcastLevels: upcastLevelsFrom(spell) });

      expectResolvedRows({ 1: '1d8+0', 2: '2d8+0' });
    });

    // fixpass#392: every disk MOD ladder is the SPACED shape ("NdM + MOD" —
    // public/data/spells.json, both rulesets); the negative fold must consume
    // the authored '+' WITH its spacing, never leave '1d8 + -1' or a doubled
    // gap behind.
    it('folds the authored + into the sign on the real-disk spaced ladder shape', () => {
      renderUpcast({ '1': '1d8 + MOD', '2': '2d8 + MOD' }, { spellAbilities: { modifier: -1 } });

      expectResolvedRows({ 1: '1d8 - 1', 2: '2d8 - 1' });
    });
  });
});
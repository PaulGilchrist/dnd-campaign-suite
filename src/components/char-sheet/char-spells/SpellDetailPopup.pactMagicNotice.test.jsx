// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * SpellDetailPopup Pact Magic effective-cast notice lane — maintained
 * 2026-12-25, trimmed from 4 to 3 tests (the flat/non-upcastable face is
 * redundant: with !isUpcastable gateSpellLevel falls back to spell.level, so
 * the base-level gate already forces silence — the same observable result the
 * warlock base-level test pins; its Slots-Remaining assertion lives in
 * SpellDetailPopup.warlockSlots.test.jsx).
 *
 * A warlock (NO-CHOICE caster) opening a ladder spell popup gets a
 * "Pact Magic — Cast at slot level N" line beside the base-level description;
 * casters WITH a slot-level choice and base-level casts render no notice.
 * The copy builder itself is unit-tested in
 * src/services/rules/spells/pactMagicCastCopy.test.js; the warlock selector
 * collapse (pre-selected Pact row, payable-row-only) in
 * SpellDetailPopup.warlockUpcastCollapse.test.jsx.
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

// Disk-shaped Armor of Agathys row (2024 spells.json): lv1 ladder spell whose
// temp-HP/Cold values scale by slot level.
const AGATHYS = {
  name: 'Armor of Agathys',
  level: 1,
  description: ['Protective magical frost surrounds you. You gain 5 Temporary Hit Points.'],
  casting_time: 'Bonus Action',
  range: 'Self',
  duration: '1 hour',
  school: 'Abjuration',
  components: ['V', 'S', 'M'],
  damage: {
    damage_type: 'Cold',
    damage_at_slot_level: { '1': '5', '2': '10', '3': '15', '4': '20', '5': '25' },
  },
};

const makeStats = (name, className, slotMaxes) => ({
  name,
  level: 9,
  class: { name: className },
  abilities: [{ name: 'Charisma', bonus: 5 }],
  proficiency: 4,
  spellAbilities: {
    ...Object.fromEntries(
      Object.entries(slotMaxes).map(([lvl, max]) => [`spell_slots_level_${lvl}`, max])
    ),
    spells: [],
  },
  automation: { passives: [], actions: [] },
});

// HexWarlock fixture shape: ONLY level-5 slots (2 of them).
const WARLOCK_LV5 = makeStats('HexWarlock', 'Warlock', { 5: 2 });
// A full caster WITH a slot-level choice: lv1 slots available.
const CLERIC = makeStats('FullCaster', 'Cleric', { 1: 2, 2: 1 });

// Mirrors useSpellUpcastFlow.buildUpcastLevels for the Agathys row.
const LADDER_LEVELS = (slotMaxes) =>
  [1, 2, 3, 4, 5].map(level => ({
    level,
    formula: AGATHYS.damage.damage_at_slot_level[String(level)],
    availableSlots: slotMaxes[level] || 0,
  }));

const NOTICE = 'Cast at slot level 5: you gain 25 temporary hit points and creatures that hit you with a melee attack take 25 Cold damage.';

const renderPopup = (spell, playerStats, upcastLevels) => render(
  <SpellDetailPopup
    spell={spell}
    playerStats={playerStats}
    campaignName={CAMPAIGN}
    onClose={vi.fn()}
    onCast={vi.fn()}
    upcastLevels={upcastLevels}
    playerLevel={playerStats.level}
  />
);

// Vacuity guard for the negative faces: the popup must actually render.
const expectPopupRendered = () =>
  expect(screen.getByRole('heading', { name: 'Armor of Agathys' })).toBeInTheDocument();

describe('SpellDetailPopup — Pact Magic effective-cast notice', () => {
  it('warlock with only level-5 slots: the effective level-5 cast (25 temp HP) is disclosed beside the still-visible base prose', () => {
    renderPopup(AGATHYS, WARLOCK_LV5, LADDER_LEVELS({ 5: 2 }));

    // Echo, not replace: the base-level description still renders.
    expect(screen.getByText(/Protective magical frost/)).toBeInTheDocument();
    expect(screen.getByText(NOTICE, { exact: false })).toBeInTheDocument();
  });

  it('caster WITH a slot-level choice (upcast selector flow): no Pact Magic notice', () => {
    renderPopup(AGATHYS, CLERIC, LADDER_LEVELS({ 1: 2, 2: 1 }));

    expectPopupRendered();
    expect(screen.queryByText('Pact Magic —', { exact: false })).not.toBeInTheDocument();
  });

  it('warlock WITH a base-level slot available: cast resolves at base level — no notice', () => {
    renderPopup(AGATHYS, makeStats('Lv1Warlock', 'Warlock', { 1: 1 }), LADDER_LEVELS({ 1: 1 }));

    expectPopupRendered();
    expect(screen.queryByText('Pact Magic —', { exact: false })).not.toBeInTheDocument();
  });
});

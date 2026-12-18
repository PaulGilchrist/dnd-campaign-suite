// @maintained-by-ai 2026-11-30
/**
 * Improvement 2026-11-30 run C — SpellDetailPopup Pact Magic effective-cast
 * notice lane. A warlock (NO-CHOICE caster) opening a ladder spell popup gets
 * a "Cast at slot level N" line beside the base-level description; the same
 * popup for a caster WITH a slot-level choice (the upcast selector flow) and
 * for base-level casts renders no notice.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SpellDetailPopup from './SpellDetailPopup.jsx';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js';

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

describe('SpellDetailPopup — Pact Magic effective-cast notice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(null);
    vi.mocked(getActiveBuffs).mockReturnValue([]);
  });

  it('warlock with only level-5 slots: popup names the level-5 cast / 25 temp HP beside the base prose', () => {
    renderPopup(AGATHYS, WARLOCK_LV5, LADDER_LEVELS({ 5: 2 }));

    expect(screen.getByText(NOTICE, { exact: false })).toBeInTheDocument();
    // The selector flow is unchanged for the warlock too: level 5 pre-selected.
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
  });

  it('full caster WITH a slot-level choice: no Pact Magic notice — selector behavior unchanged', () => {
    renderPopup(AGATHYS, CLERIC, LADDER_LEVELS({ 1: 2, 2: 1 }));

    expect(screen.queryByText('Pact Magic —', { exact: false })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
  });

  it('warlock WITH a base-level slot available: cast resolves at base level — no notice', () => {
    renderPopup(AGATHYS, makeStats('Lv1Warlock', 'Warlock', { 1: 1 }), LADDER_LEVELS({ 1: 1 }));

    expect(screen.queryByText('Pact Magic —', { exact: false })).not.toBeInTheDocument();
  });

  it('base-level-only ladder (single slot-level entry) is NOT upcastable — the notice stays silent via the !isUpcastable gate before any slot payment', () => {
    const flat = { ...AGATHYS, damage: { damage_type: 'Force', damage_at_slot_level: { '1': '3d4+1' } } };
    renderPopup(flat, WARLOCK_LV5, []);

    expect(screen.queryByText('Pact Magic —', { exact: false })).not.toBeInTheDocument();
    expect(screen.getByText('Slots Remaining:').closest('span'))
      .toHaveTextContent('2 slots');
  });
});

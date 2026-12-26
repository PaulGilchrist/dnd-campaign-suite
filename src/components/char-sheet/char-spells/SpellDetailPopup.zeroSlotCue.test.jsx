// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Improvement 2026-12-03 run AE backlog — zero-slot upcast rungs must say WHY.
// Pre-fix, a rung with availableSlots === 0 rendered an EMPTY slot segment
// (row read `Level N · <formula>`) and the radio silently disabled itself —
// no "0 slots" cue. Faces pinned here:
//  (a) a zero-slot disabled rung renders the literal `0 slots`, its radio is
//      disabled, and clicking it does not select the row;
//  (b) nonzero rungs are byte-unchanged: `N slots` plural / `1 slot` singular;
//  (c) an SP-covered zero-slot row keeps the SP affordance visible
//      (`0 slots or N SP`) and stays ENABLED (the psionic payment option is
//      never hidden or disabled by the new cue);
//  (d) the nonzero + SP join (`N slots or M SP`) is unchanged.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

// Disk-shaped Magic Missile row (level 1, damage ladder 1-3).
const SPELL = {
  name: 'Magic Missile',
  level: 1,
  description: '<p>Three darts of force strike a creature.</p>',
  casting_time: 'Action',
  range: '120 feet',
  duration: 'Instantaneous',
  school: 'Evocation',
  damage: {
    damage_type: 'Force',
    damage_at_slot_level: { '1': '3d4+1', '2': '4d4+1', '3': '5d4+1' },
  },
};

const ladderRows = (slotsByLevel) =>
  [1, 2, 3].map(level => ({
    level,
    formula: SPELL.damage.damage_at_slot_level[String(level)],
    availableSlots: slotsByLevel[level] || 0,
  }));

// Multi-tier full caster (non-warlock: the whole ladder renders).
const makeFullCasterStats = (overrides = {}) => ({
  name: 'FixtureLandDruid',
  rules: '2024',
  level: 5,
  class: { name: 'Druid' },
  abilities: [{ name: 'Wisdom', bonus: 3 }],
  proficiency: 3,
  spellAbilities: {
    spell_slots_level_1: 4,
    spell_slots_level_2: 3,
    spell_slots_level_3: 2,
    spells: [],
  },
  automation: { actions: [], bonusActions: [], passives: [], specialActions: [] },
  ...overrides,
});

// Psionic Sorcery Sorcerer (metamagic predicates run REAL).
const makePsionicSorcererStats = () => ({
  ...makeFullCasterStats({ name: 'AberrantSorcerer', class: { name: 'Sorcerer' } }),
  automation: {
    actions: [],
    bonusActions: [],
    specialActions: [],
    passives: [{ type: 'psionic_sorcery', psionicSpells: ['Magic Missile'] }],
  },
});

const renderPopup = (playerStats, upcastLevels) => {
  const onCast = vi.fn();
  render(
    <SpellDetailPopup
      spell={SPELL}
      playerStats={playerStats}
      campaignName={CAMPAIGN}
      onClose={vi.fn()}
      onCast={onCast}
      upcastLevels={upcastLevels}
    />
  );
  return onCast;
};

const radioFor = (level) =>
  screen.getAllByRole('radio').find(r => r.value === String(level));
const slotsSpanFor = (level) =>
  radioFor(level).closest('.spell-detail-upcast-level').querySelector('.spell-detail-upcast-slots');

describe('SpellDetailPopup — zero-slot upcast rung text cue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(null);
    vi.mocked(getActiveBuffs).mockReturnValue([]);
  });

  it('a zero-slot rung renders "0 slots" and its radio is disabled; clicking it does not select the row', async () => {
    // lv1 exhausted — the selector defaults to lv2 (first payable rung).
    renderPopup(makeFullCasterStats(), ladderRows({ 1: 0, 2: 2, 3: 1 }));

    expect(slotsSpanFor(1)).toHaveTextContent('0 slots');
    expect(radioFor(1)).toBeDisabled();
    expect(radioFor(2)).toBeChecked();

    // userEvent honors the disabled guard (fireEvent would bypass it and
    // flip jsdom's native checked property).
    await userEvent.click(radioFor(1));
    expect(radioFor(1)).not.toBeChecked();
    expect(radioFor(2)).toBeChecked();
  });

  it('nonzero rungs render "N slots" / "1 slot" exactly as before', () => {
    renderPopup(makeFullCasterStats(), ladderRows({ 1: 0, 2: 2, 3: 1 }));

    expect(slotsSpanFor(2)).toHaveTextContent('2 slots');
    expect(slotsSpanFor(3)).toHaveTextContent('1 slot');
    expect(radioFor(2)).toBeEnabled();
    expect(radioFor(3)).toBeEnabled();
  });

  it('an SP-covered zero-slot row keeps the SP affordance visible and stays enabled', () => {
    vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
      key === 'sorceryPoints' ? 6 : null
    );

    // Every rung at zero slots, 6 SP on hand — SP pays, nothing is hidden.
    renderPopup(makePsionicSorcererStats(), ladderRows({}));

    expect(slotsSpanFor(1)).toHaveTextContent('0 slots or 6 SP');
    expect(slotsSpanFor(3)).toHaveTextContent('0 slots or 6 SP');
    expect(radioFor(1)).toBeEnabled();
    expect(radioFor(3)).toBeEnabled();
  });

  it('a nonzero + SP-covered row still joins as "N slots or M SP"', () => {
    vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
      key === 'sorceryPoints' ? 6 : null
    );

    renderPopup(makePsionicSorcererStats(), ladderRows({ 2: 2 }));

    expect(slotsSpanFor(2)).toHaveTextContent('2 slots or 6 SP');
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:49:04
// Trim 2026-12-26 — this lane owns ONE surface: the per-rung slot-count text
// in the upcast ladder (`spell-detail-upcast-slots`), which must never
// silently drop the zero case (pre-fix an exhausted rung rendered an EMPTY
// segment and its radio disabled itself with no cue). Two faces:
//  (a) plain caster: an exhausted rung renders the literal "0 slots", its
//      radio is disabled and a userEvent click cannot select it (userEvent
//      honors the disabled guard — fireEvent would bypass it), while payable
//      rungs keep "N slots" / "1 slot" and the first payable rung is the
//      default selection;
//  (b) Psionic Sorcerer with SP on hand: every rung joins the Sorcery Point
//      balance — the zero-slot rung keeps the SP affordance visible
//      ("0 slots or 6 SP") and stays ENABLED (the psionic payment option is
//      never hidden or disabled by the cue), and the plural/singular joins
//      ("2 slots or 6 SP", "1 slot or 6 SP") are unchanged.
// Not duplicated here (verified 2026-12-26): radio enabling/disabling by SP
// balance → SpellDetailPopup.psionicCanCast.test.jsx; the warlock zero-slot
// ladder → SpellDetailPopup.warlockSlots.test.jsx; plural per-rung text →
// SpellDetailPopup.rendering.test.jsx; singular per-rung text through the
// real disk pipeline → SpellDetailPopup.blindnessDeafnessLadder.test.jsx.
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

const renderPopup = (playerStats, upcastLevels) =>
  render(
    <SpellDetailPopup
      spell={SPELL}
      playerStats={playerStats}
      campaignName={CAMPAIGN}
      onClose={vi.fn()}
      onCast={vi.fn()}
      upcastLevels={upcastLevels}
    />
  );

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

  it('an exhausted rung says "0 slots" and its radio cannot be clicked into selection; payable rungs keep their counts and stay enabled', async () => {
    // lv1 exhausted — the selector defaults to lv2, the first payable rung.
    renderPopup(makeFullCasterStats(), ladderRows({ 1: 0, 2: 2, 3: 1 }));

    expect(slotsSpanFor(1)).toHaveTextContent('0 slots');
    expect(radioFor(1)).toBeDisabled();
    expect(radioFor(2)).toBeChecked();

    // userEvent honors the disabled guard (fireEvent would bypass it and
    // flip jsdom's native checked property).
    await userEvent.click(radioFor(1));
    expect(radioFor(1)).not.toBeChecked();
    expect(radioFor(2)).toBeChecked();

    expect(slotsSpanFor(2)).toHaveTextContent('2 slots');
    expect(slotsSpanFor(3)).toHaveTextContent('1 slot');
    expect(radioFor(2)).toBeEnabled();
    expect(radioFor(3)).toBeEnabled();
  });

  it('with SP on hand every rung joins the balance — the zero-slot rung stays enabled and plural/singular join too', () => {
    vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
      key === 'sorceryPoints' ? 6 : null
    );

    // Mixed ladder (zero / plural / singular rungs); SP=6 covers every level.
    renderPopup(makePsionicSorcererStats(), ladderRows({ 2: 2, 3: 1 }));

    expect(slotsSpanFor(1)).toHaveTextContent('0 slots or 6 SP');
    expect(slotsSpanFor(2)).toHaveTextContent('2 slots or 6 SP');
    expect(slotsSpanFor(3)).toHaveTextContent('1 slot or 6 SP');
    // The zero-slot rung stays payable through SP — never hidden or disabled.
    expect(radioFor(1)).toBeEnabled();
    expect(radioFor(2)).toBeEnabled();
    expect(radioFor(3)).toBeEnabled();
  });
});

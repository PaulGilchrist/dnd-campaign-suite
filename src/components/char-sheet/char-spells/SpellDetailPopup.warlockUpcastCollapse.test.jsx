// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Improvement 2026-12-02 run Y — warlock "Cast at Level" selector collapse.
// A Pact Magic warlock is a NO-CHOICE caster: every slot sits at one Pact
// level, so the popup must render ONLY the payable Pact row — the never-payable
// ladder rows are GONE, not merely disabled. Faces pinned here:
//  (a) warlock ladder spell: one row (the Pact tier), pre-selected, paid cast;
//  (b) level-fixed free-cast grant (Shadow Magic False Life): BOTH the base
//      row (selected, enabled at zero slots, Free Cast line) and the Pact row
//      render — no regression of the resolved bug-feat-daily-free-cast fix
//      (its own suite is SpellDetailPopup.featFreeCastBaseLevel.test.jsx);
//  (c) non-warlock multi-tier caster: every ladder row renders, unchanged;
//  (d) spent warlock (no payable row, no grant): full disabled ladder fallback
//      — the selector never renders empty, the no-slots face still shows.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SpellDetailPopup from './SpellDetailPopup.jsx';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../../services/ui/sanitize.js', () => ({
  sanitizeHtml: (html) => html,
}));

const CAMPAIGN = 'test-campaign';
const freeCastText = 'Free Cast — no spell slot consumed';
const NO_SLOTS_TEXT = 'No spell slots available for this level.';

// Disk-shaped Hex row (level 1, damage ladder 1-9).
const HEX = {
  name: 'Hex',
  level: 1,
  description: '<p>You place an enchantment on one creature you can see.</p>',
  casting_time: 'Bonus Action',
  range: '90 feet',
  duration: 'Concentration, up to 1 hour',
  school: 'Enchantment',
  damage: {
    damage_type: 'Necrotic',
    damage_at_slot_level: {
      '1': '1d6', '2': '2d6', '3': '3d6', '4': '4d6', '5': '5d6',
      '6': '6d6', '7': '7d6', '8': '8d6', '9': '9d6',
    },
  },
};

// Disk-faithful False Life row (2024 spells.json: level 1, heal ladder 1-9).
const FALSE_LIFE = {
  name: 'False Life',
  level: 1,
  description: '<p>You gain 2d4 + 4 Temporary Hit Points.</p>',
  casting_time: 'Action',
  range: 'Self',
  duration: 'Instantaneous',
  school: 'Necromancy',
  heal_at_slot_level: {
    '1': '2d4 + 4', '2': '2d4 + 9', '3': '2d4 + 14', '4': '2d4 + 19', '5': '2d4 + 24',
    '6': '2d4 + 29', '7': '2d4 + 34', '8': '2d4 + 39', '9': '2d4 + 44',
  },
};

const ladderRows = (spell, slotMaxes) =>
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(level => ({
    level,
    formula: (spell.damage?.damage_at_slot_level || spell.heal_at_slot_level)[String(level)],
    availableSlots: slotMaxes[level] || 0,
  }));

// HexWarlock lv20 2024 shape: Pact Magic — NO slots below level 5, four at 5.
const makeWarlockStats = (overrides = {}) => ({
  name: 'HexWarlock',
  rules: '2024',
  level: 20,
  class: { name: 'Warlock', major: { name: 'The Hex' } },
  abilities: [{ name: 'Charisma', bonus: 5 }],
  proficiency: 6,
  spellAbilities: {
    spell_slots_level_1: 0,
    spell_slots_level_5: 4,
    spells: [],
  },
  automation: { actions: [], bonusActions: [], passives: [], specialActions: [] },
  ...overrides,
});

// A multi-tier caster (FixtureLandDruid shape: lv1-5 slots at real maxes).
const makeFullCasterStats = () => ({
  name: 'FixtureLandDruid',
  rules: '2024',
  level: 17,
  class: { name: 'Druid' },
  abilities: [{ name: 'Wisdom', bonus: 5 }],
  proficiency: 6,
  spellAbilities: {
    spell_slots_level_1: 4,
    spell_slots_level_2: 3,
    spell_slots_level_3: 3,
    spell_slots_level_4: 2,
    spell_slots_level_5: 2,
    spells: [],
  },
  automation: { actions: [], bonusActions: [], passives: [], specialActions: [] },
});

const renderPopup = (spell, playerStats, upcastLevels) => {
  const onCast = vi.fn();
  render(
    <SpellDetailPopup
      spell={spell}
      playerStats={playerStats}
      campaignName={CAMPAIGN}
      onClose={vi.fn()}
      onCast={onCast}
      upcastLevels={upcastLevels}
    />
  );
  return onCast;
};

const radioValues = () => screen.getAllByRole('radio').map(r => r.value);

describe('SpellDetailPopup — warlock Cast-at-Level selector collapse', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(null);
  });

  it('warlock ladder spell: ONLY the Pact tier row renders, pre-selected, and the cast pays it', () => {
    const onCast = renderPopup(HEX, makeWarlockStats(), ladderRows(HEX, { 5: 4 }));

    // Eight never-payable rungs are GONE, not merely disabled.
    expect(radioValues()).toEqual(['5']);
    const pactRow = screen.getByRole('radio', { name: /Level 5/ });
    expect(pactRow).toBeChecked();
    expect(pactRow).toBeEnabled();
    expect(screen.getByText('5d6')).toBeInTheDocument();
    expect(screen.getByText('4 slots')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));
    expect(onCast).toHaveBeenCalledTimes(1);
    const payload = onCast.mock.calls[0][0];
    expect(payload.isUpcast).toBe(true);
    expect(payload.upcastLevel).toBe(5);
    expect(payload.freeCastAuthorized).toBe(false);
    // The popup only authorizes — consumption happens downstream.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('level-fixed free-cast grant: base row (selected, enabled, Free Cast line) AND Pact row both render', () => {
    const warlock = makeWarlockStats({
      spellAbilities: {
        ...makeWarlockStats().spellAbilities,
        spells: [{ name: 'False Life', level: 1, prepared: 'Always' }],
      },
      automation: {
        actions: [], bonusActions: [], passives: [],
        specialActions: [{
          type: 'free_spell',
          spell: ['False Life', 'Invisibility'],
          name: 'Shadow Magic',
          uses: 1,
          recharge: 'long_rest',
          perSpellTracking: true,
        }],
      },
    });
    const onCast = renderPopup(FALSE_LIFE, warlock, ladderRows(FALSE_LIFE, { 5: 4 }));

    // Collapsed to exactly the two honest rows — base + Pact tier.
    expect(radioValues()).toEqual(['1', '5']);
    // Resolved bug-fix semantics: base level default, enabled at zero slots.
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeEnabled();
    expect(screen.getByText(freeCastText)).toBeInTheDocument();

    // Manual escalation to the Pact row revokes the free line and pays.
    fireEvent.click(screen.getByRole('radio', { name: /Level 5/ }));
    expect(screen.queryByText(freeCastText)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));
    const payload = onCast.mock.calls[0][0];
    expect(payload.freeCastAuthorized).toBe(false);
    expect(payload.upcastLevel).toBe(5);
  });

  it('non-warlock multi-tier caster: every ladder row still renders, unchanged', () => {
    renderPopup(HEX, makeFullCasterStats(), ladderRows(HEX, { 1: 4, 2: 3, 3: 3, 4: 2, 5: 2 }));

    expect(radioValues()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    // Same default as before: first row with slots (Level 1).
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Level 6/ })).toBeDisabled();
  });

  it('spent warlock with no grant: falls back to the full disabled ladder — never an empty selector', () => {
    vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
      (key === 'spell_slots_level_5' ? 0 : null));
    const spent = makeWarlockStats();
    spent.spellAbilities.spell_slots_level_5 = 0;

    renderPopup(HEX, spent, ladderRows(HEX, {}));

    expect(radioValues()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    expect(screen.getAllByRole('radio').every(r => r.disabled)).toBe(true);
    expect(screen.getByRole('button', { name: /Cast Spell/ })).toBeDisabled();
    expect(screen.getByText(NO_SLOTS_TEXT)).toBeInTheDocument();
  });
});

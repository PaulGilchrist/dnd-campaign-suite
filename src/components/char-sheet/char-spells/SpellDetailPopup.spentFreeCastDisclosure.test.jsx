// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Run-Z backlog improvement — spent-grant disclosure. Pre-change face: once the
// per-spell free-cast grant (FT-070 free_spell perSpellTracking / CLA-252
// Phantasmal Creatures twin) is consumed for the day, the `.spell-detail-free-cast`
// line silently VANISHES and the selector re-anchors to the paid row with no
// explanation. The popup now renders a spent-state line in the same slot naming
// the feature, the Long Rest re-arm, and the honest slot payment. These tests pin:
//   - spent latch (0) → spent line, live free lines ABSENT, selector/payment faces
//     byte-unchanged from the run-Z consumed-latch census (baseFreeCastAuthorized
//     false → default jumps to the first payable row, cast payload pays);
//   - available latch (null / >=1) → the run-Z-verified live lines render verbatim,
//     spent line ABSENT (no regression to the available-state faces).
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
const FREE_CAST_TEXT = 'Free Cast — no spell slot consumed';
const SPENT_TEXT = 'Shadow Magic free cast of False Life is spent until your next Long Rest — this cast will use a spell slot.';
const PHANTASMAL_SPENT_TEXT = 'Phantasmal Creatures free cast of Summon Beast is spent until your next Long Rest — this cast will use a spell slot.';

// Disk-faithful False Life row (2024 spells.json: level 1, heal ladder 1-9) —
// the exact spell the run-Z live census rode on the warlock perSpellTracking lane.
const FALSE_LIFE = {
  name: 'False Life',
  level: 1,
  description: '<p>You gain 2d4 + 4 Temporary Hit Points.</p>',
  casting_time: 'Action',
  range: 'Self',
  duration: 'Instantaneous',
  school: 'Necromancy',
  concentration: false,
  heal_at_slot_level: {
    '1': '2d4 + 4', '2': '2d4 + 9', '3': '2d4 + 14', '4': '2d4 + 19', '5': '2d4 + 24',
    '6': '2d4 + 29', '7': '2d4 + 34', '8': '2d4 + 39', '9': '2d4 + 44',
  },
};

// CLA-252 twin fixture: a Phantasmal Creatures carrier's Summon Beast row
// (summon_spirit automation HP ladder arms the upcast selector, SP-015).
const SUMMON_BEAST = {
  name: 'Summon Beast',
  level: 2,
  description: '<p>Spectral beast.</p>',
  casting_time: 'Action',
  range: '60 feet',
  duration: 'Concentration, up to 1 hour',
  school: 'Conjuration',
  automation: { type: 'summon_spirit', hpPerLevelAbove: 5 },
  damage: { damage_at_slot_level: { '2': 'basal', '3': 'basal', '4': 'basal' } },
};

// HexWarlock lv20 2024 shape: Pact Magic — NO slots below level 5, four at 5,
// Shadow Magic perSpellTracking grant on the specialActions copy (disk-faithful).
const makeWarlockStats = () => ({
  name: 'HexWarlock',
  rules: '2024',
  level: 20,
  class: { name: 'Warlock', major: { name: 'The Hex' } },
  abilities: [{ name: 'Charisma', bonus: 5 }],
  proficiency: 6,
  spellAbilities: {
    spell_slots_level_1: 0,
    spell_slots_level_5: 4,
    spells: [{ name: 'False Life', level: 1, prepared: 'Always' }],
  },
  automation: {
    actions: [],
    bonusActions: [],
    passives: [],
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

// Non-warlock CLA-252 carrier for the Phantasmal Creatures twin lane.
const makeDivinationStats = () => ({
  name: 'DivinationWizard',
  rules: '2024',
  level: 9,
  class: { name: 'Wizard', subclass: { name: 'Illusionist' } },
  abilities: [{ name: 'Intelligence', bonus: 4 }],
  proficiency: 5,
  spellAbilities: {
    spell_slots_level_2: 3,
    spells: [{ name: 'Summon Beast', level: 2, prepared: 'Always' }],
  },
  automation: {
    actions: [],
    bonusActions: [],
    specialActions: [],
    passives: [{
      type: 'phantasmal_creatures',
      name: 'Phantasmal Creatures',
      freeCastSpells: ['Summon Beast', 'Summon Fey'],
      usesMax: 1,
      recharge: 'long_rest',
    }],
  },
});

const healLadderLevels = () =>
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(level => ({
    level,
    formula: FALSE_LIFE.heal_at_slot_level[String(level)],
    availableSlots: level === 5 ? 4 : 0,
  }));

const summonLadderLevels = () =>
  [2, 3, 4].map(level => ({
    level,
    formula: '+5 HP per slot level above 2',
    availableSlots: level === 2 ? 3 : 0,
  }));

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

const seedRuntime = (map = {}) => {
  getRuntimeValue.mockImplementation((_characterKey, key) => (key in map ? map[key] : null));
};

describe('SpellDetailPopup — spent per-spell free-cast grant discloses its spent state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedRuntime();
  });

  it('consumed perSpellTracking latch (0): spent line renders, live free lines absent', () => {
    seedRuntime({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    renderPopup(FALSE_LIFE, makeWarlockStats(), healLadderLevels());

    expect(screen.getByText(SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
  });

  it('spent line rides the SAME .spell-detail-free-cast slot', () => {
    seedRuntime({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    const { container } = render(
      <SpellDetailPopup
        spell={FALSE_LIFE}
        playerStats={makeWarlockStats()}
        campaignName={CAMPAIGN}
        onClose={vi.fn()}
        onCast={vi.fn()}
        upcastLevels={healLadderLevels()}
      />
    );
    const lines = [...container.querySelectorAll('.spell-detail-free-cast')];
    expect(lines.length).toBe(1);
    expect(lines[0].textContent).toContain('spent until your next Long Rest');
  });

  it('spent latch: selector default and payment face unchanged (run-Z consumed census)', () => {
    seedRuntime({ '_Shadow_Magic_False_Life_freeCastCount': 0 });
    const onCast = renderPopup(FALSE_LIFE, makeWarlockStats(), healLadderLevels());

    // baseFreeCastAuthorized stays false → run-Z collapse: the selector shows ONLY
    // the payable Pact-level row (the zero-slot base row is filtered out).
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /Level 1/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));
    const payload = onCast.mock.calls[0][0];
    expect(payload.freeCastAuthorized).toBe(false);
    expect(payload.isUpcast).toBe(true);
    expect(payload.upcastLevel).toBe(5);
    // The popup only discloses — it never consumes or writes latches.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('available grant (fresh null latch): live lines verbatim, spent line absent', () => {
    renderPopup(FALSE_LIFE, makeWarlockStats(), healLadderLevels());

    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(SPENT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
  });

  it('available grant (count >= 1): live lines verbatim, spent line absent', () => {
    seedRuntime({ '_Shadow_Magic_False_Life_freeCastCount': 1 });
    renderPopup(FALSE_LIFE, makeWarlockStats(), healLadderLevels());

    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(SPENT_TEXT)).not.toBeInTheDocument();
  });

  it('CLA-252 twin: consumed Phantasmal counter discloses the spent line, spectral free lines absent', () => {
    seedRuntime({ '_Phantasmal_Creatures_Summon_Beast_freeCastCount': 0 });
    renderPopup(SUMMON_BEAST, makeDivinationStats(), summonLadderLevels());

    expect(screen.getByText(PHANTASMAL_SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(/Phantasmal Creatures free cast — spectral/)).not.toBeInTheDocument();
  });

  it('CLA-252 twin: fresh counter keeps the live disclosure lines, spent line absent', () => {
    renderPopup(SUMMON_BEAST, makeDivinationStats(), summonLadderLevels());

    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(screen.getByText('Phantasmal Creatures free cast — spectral Illusion version, half HP')).toBeInTheDocument();
    expect(screen.queryByText(PHANTASMAL_SPENT_TEXT)).not.toBeInTheDocument();
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:02:30
// CLA-312 feat-lane popup face (component-level): a fixed-level feat free cast
// (Shadow Touched's Shadow Magic perSpellTracking entry) must pair the
// "Free Cast" banner with the SPELL'S BASE level — never the warlock's highest
// slot tier. Live bug face: on the lv20 warlock (4 pact slots, all level 5) the
// False Life popup DEFAULTED to Level 5 ("Level 5 · 2d4 + 24 · 4 slots") with
// "Free Cast — no spell slot consumed" beneath it, and the cast landed free at
// level 5 (30 temp HP, spellLevel 5, slot bucket unmoved). The service now
// revokes the grant past the base level (spellPreparationService.
// featFreeCastBaseLevel.test.js owns the channel); this file pins the component
// contract as one continuous warlock-lane journey:
//   • mount face — the selector defaults to the BASE level and the zero-slot
//     base row stays selectable/enabled while the grant is live (or the daily
//     free cast is unreachable), and casting there reports freeCastAuthorized:true
//     without the popup paying;
//   • manual escalation past the base level revokes the banner and pays the slot
//     (the effective-level gate itself, other channels, is pinned in
//     SpellDetailPopup.freeCast.test.jsx).
// The spent-latch face is owned by SpellDetailPopup.spentFreeCastDisclosure.
// test.jsx; live latch flips while the popup is open are owned by
// SpellDetailPopup.freeCastLiveAdoption.test.jsx.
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

// Disk-faithful False Life row (2024 spells.json: level 1, heal ladder 1-9).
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

// HexWarlock lv20 2024 shape: Pact Magic — NO slots below level 5, four at 5.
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

// buildUpcastLevels shape for a heal-ladder spell on this warlock: every
// ladder row, slots only at level 5 (the live Run-Y face).
const warlockUpcastLevels = () =>
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(level => ({
    level,
    formula: FALSE_LIFE.heal_at_slot_level[String(level)],
    availableSlots: level === 5 ? 4 : 0,
  }));

describe('SpellDetailPopup — feat free cast rides the spell base level on a pact warlock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(null);
  });

  it('defaults to the base level and casts FREE there; manual escalation to Level 5 revokes the grant and pays the slot', () => {
    const onCast = vi.fn();
    render(
      <SpellDetailPopup
        spell={FALSE_LIFE}
        playerStats={makeWarlockStats()}
        campaignName={CAMPAIGN}
        onClose={vi.fn()}
        onCast={onCast}
        upcastLevels={warlockUpcastLevels()}
      />
    );

    // Bug face: the mount default must be the spell's BASE level (Level 1),
    // never the warlock's only slot tier (Level 5).
    expect(screen.getByText(freeCastText)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Level 5/ })).not.toBeChecked();
    // A NO-CHOICE warlock has zero lv1 slots — the fixed base row must stay
    // selectable while the grant is live, or the daily free cast is unreachable.
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeEnabled();

    // Cast at the base level: authorized free, no upcast, popup never pays.
    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));
    expect(onCast).toHaveBeenCalledTimes(1);
    let payload = onCast.mock.calls[0][0];
    expect(payload.freeCastAuthorized).toBe(true);
    expect(payload.isUpcast).toBe(false);
    expect(payload.upcastLevel).toBeUndefined();

    // Manual escalation past the base level revokes the grant…
    fireEvent.click(screen.getByRole('radio', { name: /Level 5/ }));
    expect(screen.queryByText(freeCastText)).not.toBeInTheDocument();

    // …and the escalated cast pays: it reports as a level-5 upcast instead.
    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));
    expect(onCast).toHaveBeenCalledTimes(2);
    payload = onCast.mock.calls[1][0];
    expect(payload.freeCastAuthorized).toBe(false);
    expect(payload.isUpcast).toBe(true);
    expect(payload.upcastLevel).toBe(5);

    // The popup only authorizes — consumption happens downstream, never here.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});
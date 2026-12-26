// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// SpellDetailPopup — Psionic Sorcery canCast lane (component level).
// Proves that a Sorcerer whose spell is in the Psionic Sorcery list can cast
// with NO spell slots when the runtime SP balance covers the spell-level cost:
//   - the SP ≥ spell-level truth table (seeded 0 / short / exact boundary),
//     with the seeded-0 row also pinning the nullish default: a STORED 0 is
//     honored, never defaulted to the book-granted pool (the mirror face of
//     the absent-bucket S279 pin below);
//   - the SP total echoed on the "Slots Remaining" line;
//   - Rage still blocks an SP-covered cast (canonical home per the rage suite);
//   - the channel is denied for spells outside the list, for non-Sorcerers,
//     and for Sorcerers lacking the passive (all three gate branches);
//   - upcast radios unlock per-level with SP, and an SP-selected upcast
//     reaches onCast with the level carried (payment enforced downstream).
// The metamagic predicates run REAL; only the runtime store, buffs, and
// sanitize are mocked. The payment checkbox lane lives in
// SpellDetailPopup.psionicPayment.test.jsx; slot-based Rage blocking in
// SpellDetailPopup.rageRestriction.test.jsx; the per-rung "0 slots or N SP"
// text in SpellDetailPopup.zeroSlotCue.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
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

const baseMockPlayerStats = {
  name: 'Elara',
  level: 5,
  // The book-granted pool of 5 (getClassFeatures.maxSorceryPoints via
  // class_levels) — the fallback an ABSENT sorceryPoints bucket defaults to,
  // and the value a STORED 0 balance must never default to.
  class: {
    name: 'Sorcerer',
    major: { name: 'Sorcerer' },
    class_levels: [{ level: 5, class_specific: { sorcery_points: 5 } }],
  },
  abilities: [{ name: 'Charisma', bonus: 3 }],
  proficiency: 3,
  spellAbilities: {
    spell_slots_level_1: 4,
    spell_slots_level_2: 3,
    spell_slots_level_3: 2,
    spells: [],
  },
  automation: { passives: [], actions: [] },
};

const mockCampaignName = 'test-campaign';

const baseMockSpell = {
  name: 'Magic Missile',
  level: 1,
  description: 'Three darts of force strike a creature.',
  casting_time: '1 action',
  range: '120 feet',
  duration: 'Instantaneous',
  damage: {
    damage_at_slot_level: {
      '1': '3d4+1',
      '2': '4d4+1',
      '3': '5d4+1',
    },
  },
  school: 'Evocation',
};

const NO_SLOTS_TEXT = 'No spell slots available for this level.';

const renderPopup = (extraProps = {}, playerStats = baseMockPlayerStats) =>
  render(
    <SpellDetailPopup
      spell={baseMockSpell}
      playerStats={playerStats}
      campaignName={mockCampaignName}
      onClose={vi.fn()}
      {...extraProps}
    />,
  );

// Sorcerer with the Psionic Sorcery passive over the given spell list.
const createPsionicStats = (psionicSpellNames = ['Magic Missile']) => ({
  ...baseMockPlayerStats,
  automation: {
    passives: [{ type: 'psionic_sorcery', psionicSpells: psionicSpellNames }],
    actions: [],
  },
});

// A spell with a single-slot-level damage ladder — never shows the upcast
// selector, so canCast falls through to the base-slot / Psionic-Sorcery check.
const flatSpell = (level) => ({
  ...baseMockSpell,
  level,
  damage: { damage_at_slot_level: { [String(level)]: '4d4+1' } },
});

const castButton = () => screen.getByRole('button', { name: /Cast Spell/ });

const withRuntime = (values) =>
  vi.mocked(getRuntimeValue).mockImplementation((_name, key) =>
    key in values ? values[key] : null
  );

describe('SpellDetailPopup - Psionic Sorcery canCast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(null);
    vi.mocked(getActiveBuffs).mockReturnValue([]);
  });

  describe('SP enabling casting', () => {
    // Truth table for the SP ≥ spell-level gate at zero spell slots. The
    // fixture carries the book pool of 5, so the seeded-0 row is the mirror
    // of the absent-bucket pin below: a stored 0 must stay 0, never default
    // to the pool (a falsy-`||` regression would fabricate 5 SP and enable).
    it.each([
      { level: 1, sp: 0, enabled: false, note: 'a stored 0 balance stays 0 — never the book pool' },
      { level: 2, sp: 1, enabled: false, note: 'short of the level-2 cost' },
      { level: 2, sp: 2, enabled: true, note: 'exactly covers the cost' },
    ])(
      'level $level spell with SP:$sp — $note',
      ({ level, sp, enabled }) => {
        withRuntime({ sorceryPoints: sp, [`spell_slots_level_${level}`]: 0 });

        renderPopup({ spell: flatSpell(level) }, createPsionicStats());

        if (enabled) {
          expect(castButton()).toBeEnabled();
          expect(screen.queryByText(NO_SLOTS_TEXT)).not.toBeInTheDocument();
          // The SP total is echoed on the Slots Remaining line.
          expect(screen.getByText('Slots Remaining:').parentElement)
            .toHaveTextContent(`${sp} SP`);
        } else {
          expect(castButton()).toBeDisabled();
          expect(screen.getByText(NO_SLOTS_TEXT)).toBeInTheDocument();
        }
      },
    );

    // S279 census pin (the S276 SP fleet canon): an ABSENT sorceryPoints
    // bucket is the legitimate unseeded state (#1317 mid-session add), so the
    // canCast gate defaults to the book-granted pool — never the `?? 0` floor
    // that showed "No spell slots" and disabled Cast for an unseeded Psionic
    // Sorcerer whose SP balance covers the cost.
    it('enables casting when the sorceryPoints bucket is ABSENT (unseeded book-full pool — S279 mid-session-add face)', () => {
      withRuntime({ spell_slots_level_1: 0 }); // sorceryPoints deliberately absent → null
      // The fixture's class_levels book pool of 5 is the default this face
      // must land on (see baseMockPlayerStats).

      renderPopup({ spell: flatSpell(1) }, createPsionicStats());

      expect(castButton()).toBeEnabled();
      expect(screen.queryByText(NO_SLOTS_TEXT)).not.toBeInTheDocument();
    });

    it('blocks casting while raging even when SP covers the cost', () => {
      withRuntime({ sorceryPoints: 5, spell_slots_level_1: 0 });
      vi.mocked(getActiveBuffs).mockReturnValue([{ name: 'Rage' }]);

      renderPopup({ spell: flatSpell(1) }, createPsionicStats());

      expect(castButton()).toBeDisabled();
    });

    // The channel is gated on class, spell list AND the passive — each row
    // kills exactly one of the three gate branches of the
    // psionic-availability probe (SpellDetailPopup.jsx _psionicSorceryAvailable).
    it.each([
      {
        note: 'the spell is not in the Psionic Sorcery list',
        makeStats: () => createPsionicStats(['Shield']),
      },
      {
        note: 'the caster is not a Sorcerer',
        makeStats: () => ({
          ...createPsionicStats(),
          class: { name: 'Wizard', major: { name: 'Wizard' } },
        }),
      },
      {
        note: 'the Sorcerer lacks the Psionic Sorcery passive',
        makeStats: () => baseMockPlayerStats,
      },
    ])('does not let SP enable casting when $note', ({ makeStats }) => {
      withRuntime({ sorceryPoints: 5, spell_slots_level_1: 0 });

      renderPopup({ spell: flatSpell(1) }, makeStats());

      expect(castButton()).toBeDisabled();
      expect(screen.getByText(NO_SLOTS_TEXT)).toBeInTheDocument();
    });
  });

  describe('upcast casting with SP', () => {
    const upcastSpellLevel2 = {
      ...baseMockSpell,
      level: 2,
      damage: {
        damage_at_slot_level: {
          '2': '4d4+1',
          '3': '5d4+1',
        },
      },
    };
    const upcastLevelsNoSlots = [
      { level: 2, formula: '4d4+1', availableSlots: 0 },
      { level: 3, formula: '5d4+1', availableSlots: 0 },
    ];

    it('unlocks each upcast radio only when the SP balance covers that level', () => {
      // SP=2 covers the level-2 step exactly but not the level-3 step —
      // one fixture discriminates both branches of the per-level check.
      withRuntime({ sorceryPoints: 2, spell_slots_level_2: 0, spell_slots_level_3: 0 });

      renderPopup(
        { spell: upcastSpellLevel2, upcastLevels: upcastLevelsNoSlots },
        createPsionicStats(),
      );

      expect(screen.getByRole('radio', { name: /Level 2/ })).toBeEnabled();
      expect(screen.getByRole('radio', { name: /Level 3/ })).toBeDisabled();
      expect(castButton()).toBeEnabled();
    });

    it('passes the selected upcast level to onCast when switching to a higher SP-covered level', () => {
      const onCast = vi.fn();
      withRuntime({ sorceryPoints: 4, spell_slots_level_2: 0, spell_slots_level_3: 0 });

      renderPopup(
        { spell: upcastSpellLevel2, upcastLevels: upcastLevelsNoSlots, onCast },
        createPsionicStats(),
      );

      fireEvent.click(screen.getByRole('radio', { name: /Level 3/ }));
      fireEvent.click(castButton());

      expect(onCast).toHaveBeenCalledTimes(1);
      const passedSpell = onCast.mock.calls[0][0];
      expect(passedSpell.isUpcast).toBe(true);
      expect(passedSpell.upcastLevel).toBe(3);
      expect(passedSpell.usePsionicPayment).toBe(false);
    });
  });
});

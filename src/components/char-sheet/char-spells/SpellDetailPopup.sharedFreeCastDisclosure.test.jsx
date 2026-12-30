// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:00:26
// SpellDetailPopup — spent SHARED-pool free-cast grant disclosure (component contract).
// The channel logic (shared-pool spent scan, spell scoping, the feature-keyed latch
// key) is owned by spellPreparationService.spentFreeCastDisclosure.test.js; the
// per-spell lane's spent/available faces, the cast-pays payload, the selector
// collapse and BOTH live flip directions are owned by the sibling
// SpellDetailPopup.spentFreeCastDisclosure / .freeCast / .freeCastLiveAdoption
// files. This file pins only what is UNIQUE to the shared pool — a
// non-perSpellTracking free_spell entry keyed by the feature latch (Magic
// Initiate's `Level 1 Spell [Instance 1]` → `_Level_1_Spell_[Instance_1]_freeCastCount`):
//   - spent shared latch (0) → the FEATURE-SCOPED spent line (no "of <Spell>"
//     segment — SpentFreeCastNotice's object-disclosure branch), the free line
//     SUPPRESSED, both riding the single .spell-detail-free-cast slot;
//   - available shared latch (fresh null) → the `Free Cast` line, the base row
//     selected AND still payable at zero slots, no spent line;
//   - a shared grant NOT listing the opened spell → neither line (scope control);
//   - live flip while OPEN (fresh → spent) on the shared latch key: the popup
//     adopts via the store subscription and never POSTs.
// The REAL runtime store is mounted on purpose (fetch stays the inert global):
// the flip under test IS the store notification the SSE echo lane drives.
import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SpellDetailPopup from './SpellDetailPopup.jsx';
import { setRuntimeValue, clearRuntimeState } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../services/ui/sanitize.js', () => ({
  sanitizeHtml: (html) => html,
}));

const CAMPAIGN = 'test-campaign';
const SHARED_LATCH_KEY = '_Level_1_Spell_[Instance_1]_freeCastCount';
const FREE_CAST_TEXT = 'Free Cast — no spell slot consumed';
const SHARED_SPENT_TEXT = 'Magic Initiate free cast is spent until your next Long Rest — this cast will use a spell slot.';

// Disk-faithful Burning Hands row (level 1, damage ladder scales with slot level) —
// the exact spell run AA live-seeded on HexWarlock's Magic Initiate shared pool.
const BURNING_HANDS = {
  name: 'Burning Hands',
  level: 1,
  description: '<p>Flames roll out from you.</p>',
  casting_time: 'Action',
  range: '15 feet',
  duration: 'Instantaneous',
  school: 'Evocation',
  concentration: false,
  damage: {
    damage_at_slot_level: { '1': '3d6', '2': '4d6', '3': '5d6', '4': '6d6', '5': '7d6' },
  },
};

// Control spell NOT on the shared grant (run AA's negative control).
const CHARM_PERSON = {
  name: 'Charm Person',
  level: 1,
  description: '<p>Magically charm.</p>',
  casting_time: 'Action',
  range: '30 feet',
  duration: '1 hour',
  school: 'Enchantment',
  concentration: true,
};

// HexWarlock lv20 2024 shape: Pact Magic — NO slots below level 5, four at 5,
// Magic Initiate's Level 1 Spell instance on specialActions with its SHARED
// feature-keyed counter (no perSpellTracking — disk-faithful).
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
    spells: [
      { name: 'Burning Hands', level: 1, prepared: 'Always' },
      { name: 'Charm Person', level: 1, prepared: 'Always' },
    ],
  },
  automation: {
    actions: [],
    bonusActions: [],
    passives: [],
    specialActions: [{
      type: 'free_spell',
      spell: 'Burning Hands',
      name: 'Level 1 Spell [Instance 1]',
      uses: 1,
      recharge: 'long_rest',
    }],
  },
});

const damageLadderLevels = () =>
  [1, 2, 3, 4, 5].map(level => ({
    level,
    formula: BURNING_HANDS.damage.damage_at_slot_level[String(level)],
    availableSlots: level === 5 ? 4 : 0,
  }));

describe('SpellDetailPopup — spent SHARED-pool free-cast grant discloses its spent state', () => {
  let fetchSpy;

  beforeEach(() => {
    clearRuntimeState('HexWarlock');
    // Census-proof POST counter: the inert global fetch swapped for a spy so the
    // ONLY /api calls in a test are the explicit test seeds (the popup must add zero).
    fetchSpy = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) }));
    vi.stubGlobal('fetch', fetchSpy);
  });

  const renderPopup = (spell = BURNING_HANDS) => {
    render(
      <SpellDetailPopup
        spell={spell}
        playerStats={makeWarlockStats()}
        campaignName={CAMPAIGN}
        onClose={vi.fn()}
        onCast={vi.fn()}
        upcastLevels={damageLadderLevels()}
      />
    );
  };

  it('spent shared latch (0): feature-scoped spent line renders, free line suppressed', async () => {
    // Awaited-act form required: setRuntimeValue hands back its write receipt
    // promise (uniform with the campaign-key lane — bug-symbol-second-glyph-
    // arm-silently-dropped receipt contract), and act() around a thenable-
    // returning callback must be awaited or its flush interleaves with the
    // next render's scope.
    await act(async () => { setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 0, CAMPAIGN); });
    renderPopup();

    expect(screen.getByText(SHARED_SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    // The disclosure rides the SAME .spell-detail-free-cast slot — and its very
    // presence proves the spent pool denies authorization (the notice is gated
    // on !freeCastAuthorized, so a wrongly-authorized cast cannot hide it).
    const lines = [...document.querySelectorAll('.spell-detail-free-cast')];
    expect(lines.length).toBe(1);
    expect(lines[0].textContent).toContain('spent until your next Long Rest');
  });

  it('available shared latch (fresh null): free line shows, base row selected and payable at zero slots', () => {
    renderPopup();

    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(SHARED_SPENT_TEXT)).not.toBeInTheDocument();
    // CLA-312: the level-fixed grant defaults the selector to the base row and
    // keeps it selectable at zero slots, or the daily free cast is unreachable.
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeEnabled();
  });

  it('a shared grant NOT covering the opened spell shows neither line (control)', async () => {
    // Awaited-act form required — see the first test's note (receipt contract).
    await act(async () => { setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 0, CAMPAIGN); });
    renderPopup(CHARM_PERSON);

    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(SHARED_SPENT_TEXT)).not.toBeInTheDocument();
  });

  it('live adoption while OPEN: fresh shared latch → 0 mounts the spent line, free line goes', async () => {
    renderPopup();
    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled(); // mount POSTs nothing

    // Awaited-act form required — see the first test's note (receipt contract).
    await act(async () => { setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 0, CAMPAIGN); });

    expect(screen.getByText(SHARED_SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
    // The single POST is the flip itself — the popup adds zero.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

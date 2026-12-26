// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Run-AA backlog improvement — live latch adoption while OPEN. Pre-change face: the
// whole SpellDetailPopup was a mount-time snapshot of the runtime bucket, so a
// scoped PATCH re-arm/consume of the per-spell free-cast latch (the Shadow Magic
// False Life lane) flipped NEITHER the disclosure lines NOR the collapsed selector
// until close+re-open. The popup now mounts a READ-ONLY useRuntimeValue trigger on
// the per-spell latch key (perSpellFreeCastLatchKey), mirroring the Quick Ritual /
// Overchannel echo-adoption pattern. These tests pin:
//   - mount faces are byte-identical to the disclosure era (spent → spent line +
//     collapsed single payable Level-5 row; fresh → free line + Level 1 pre-selected);
//   - open spent popup + latch → null: spent line unmounts, the Free Cast line
//     mounts, the ladder re-expands with the base row selected — NO close/re-open;
//   - the reverse face: open fresh popup + latch → 0: spent line mounts live, the
//     free line goes, the selector collapses to the consumed face;
//   - server-first: the popup adopts via the store subscription and never POSTs —
//     every /api call in the census is a test seed, none from the popup.
// The REAL runtime store is mounted on purpose (fetch stays the inert global):
// the flip under test IS the store notification the SSE echo lane drives.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SpellDetailPopup from './SpellDetailPopup.jsx';
import { setRuntimeValue, clearRuntimeState } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../services/ui/sanitize.js', () => ({
  sanitizeHtml: (html) => html,
}));

const CAMPAIGN = 'test-campaign';
const LATCH_KEY = '_Shadow_Magic_False_Life_freeCastCount';
const FREE_CAST_TEXT = 'Free Cast — no spell slot consumed';
const SPENT_TEXT = 'Shadow Magic free cast of False Life is spent until your next Long Rest — this cast will use a spell slot.';

// Disk-faithful False Life row (2024 spells.json: level 1, heal ladder 1-9) —
// the exact spell the run-AA live snapshot-law rig rode on the warlock lane.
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

const healLadderLevels = () =>
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(level => ({
    level,
    formula: FALSE_LIFE.heal_at_slot_level[String(level)],
    availableSlots: level === 5 ? 4 : 0,
  }));

describe('SpellDetailPopup — live per-spell free-cast latch adoption while open', () => {
  let fetchSpy;

  beforeEach(() => {
    clearRuntimeState('HexWarlock');
    // Census-proof POST counter: the inert global fetch swapped for a spy so the
    // ONLY /api calls in a test are the explicit test seeds (the popup must add zero).
    fetchSpy = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) }));
    vi.stubGlobal('fetch', fetchSpy);
  });

  const renderPopup = () => {
    const onCast = vi.fn();
    render(
      <SpellDetailPopup
        spell={FALSE_LIFE}
        playerStats={makeWarlockStats()}
        campaignName={CAMPAIGN}
        onClose={vi.fn()}
        onCast={onCast}
        upcastLevels={healLadderLevels()}
      />
    );
    return onCast;
  };

  it('mount census is byte-identical: spent latch seeds the spent face + collapsed Level-5 row', () => {
    act(() => setRuntimeValue('HexWarlock', LATCH_KEY, 0, CAMPAIGN));
    renderPopup();

    expect(screen.getByText(SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
    // Exactly the seed's own full-store POST — mounting the popup POSTs nothing.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('re-arm while OPEN (latch 0 → null): spent line unmounts, free line mounts, ladder re-expands to the base row — no close/re-open', () => {
    act(() => setRuntimeValue('HexWarlock', LATCH_KEY, 0, CAMPAIGN));
    renderPopup();
    expect(screen.getByText(SPENT_TEXT)).toBeInTheDocument();

    act(() => setRuntimeValue('HexWarlock', LATCH_KEY, null, CAMPAIGN));

    expect(screen.queryByText(SPENT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    // CLA-312 default re-anchors live exactly as a close+re-open would: the armed
    // level-fixed grant selects the base row and keeps it payable at zero slots.
    const rows = screen.getAllByRole('radio');
    expect(rows).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeEnabled();
    // Seed + flip = 2 POSTs, both issued by the test — the popup never writes back.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('spend while OPEN (fresh → latch 0): spent line mounts, free line goes, selector collapses to the consumed face', () => {
    renderPopup();
    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(fetchSpy).not.toHaveBeenCalled(); // mount POSTs nothing

    act(() => setRuntimeValue('HexWarlock', LATCH_KEY, 0, CAMPAIGN));

    expect(screen.getByText(SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
    // The single POST is the flip itself — the popup adds zero.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('live adoption feeds the cast lane: after an open re-arm the cast commits free at the base level', () => {
    act(() => setRuntimeValue('HexWarlock', LATCH_KEY, 0, CAMPAIGN));
    const onCast = renderPopup();
    expect(screen.getByText(SPENT_TEXT)).toBeInTheDocument();

    act(() => setRuntimeValue('HexWarlock', LATCH_KEY, null, CAMPAIGN));
    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));

    const payload = onCast.mock.calls[0][0];
    expect(payload.freeCastAuthorized).toBe(true);
    expect(payload.isUpcast).toBe(false);
    expect(payload.upcastLevel).toBeUndefined();
  });

  it('a manually escalated selection is not re-anchored while the grant state is unchanged', () => {
    renderPopup();
    fireEvent.click(screen.getByRole('radio', { name: /Level 5/ }));
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();

    // A bucket change that leaves the base grant state intact (still armed) must
    // not stomp the manual escalation.
    act(() => setRuntimeValue('HexWarlock', LATCH_KEY, 2, CAMPAIGN));
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
    expect(screen.queryByText(SPENT_TEXT)).not.toBeInTheDocument();
  });

  it('a spell NO per-spell grant lists subscribes to nothing and mounts clean on the real store', () => {
    // Regression (live 2026-12-02): perSpellFreeCastLatchKey answers null for an
    // ungranted spell, and useRuntimeValue's initial getRuntimeValue read must
    // tolerate the null key (isCampaignKey(null) threw through the error boundary).
    const HEX = {
      name: 'Hex',
      level: 1,
      description: '<p>Curse.</p>',
      casting_time: 'Bonus Action',
      range: '90 feet',
      duration: 'Concentration, up to 1 hour',
      school: 'Enchantment',
      damage: { damage_at_slot_level: { '1': '1d6', '2': '1d6', '3': '1d6', '4': '1d6', '5': '1d6' } },
    };
    const ladder = [1, 2, 3, 4, 5].map(level => ({ level, formula: '1d6', availableSlots: level === 5 ? 3 : 0 }));
    render(
      <SpellDetailPopup
        spell={HEX}
        playerStats={makeWarlockStats()}
        campaignName={CAMPAIGN}
        onClose={vi.fn()}
        onCast={vi.fn()}
        upcastLevels={ladder}
      />
    );
    expect(screen.getByRole('button', { name: /Cast Spell/ })).toBeEnabled();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(SPENT_TEXT)).not.toBeInTheDocument();
  });
});

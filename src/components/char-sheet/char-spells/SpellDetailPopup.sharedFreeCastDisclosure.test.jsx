// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Run-AA backlog improvement — spent-grant disclosure for the SHARED free-cast pool.
// Pre-change face: a spent Magic Initiate grant (`Level 1 Spell [Instance 1]`, a
// non-perSpellTracking free_spell entry keyed by the feature latch
// _Level_1_Spell_[Instance_1]_freeCastCount) dropped the `Free Cast` line SILENTLY,
// exactly the friction `7afebc22e` removed for the per-spell lanes. The popup now
// renders the feature-scoped spent line in the same .spell-detail-free-cast slot —
// Magic Initiate's synthesized instance name reads as the PARENT FEAT ('Magic
// Initiate'); other shared pools name themselves — and, because
// perSpellFreeCastLatchKey now also answers the shared latch key, an OPEN popup
// live-adopts a scoped PATCH of it (the 52e60a1aa trigger rides the shared lane too).
// These tests pin:
//   - spent shared latch (0) → feature-scoped spent line, free line SUPPRESSED,
//     selector collapsed to the payable row (cast payload still pays — display-only);
//   - available shared latch (null / >= 1) → the `Free Cast` line, no spent line;
//   - a shared grant NOT listing the opened spell → neither line (control);
//   - live flip while OPEN (spent → fresh and fresh → spent), no close/re-open;
//   - server-first: the popup adopts via the store subscription and never POSTs.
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
    const onCast = vi.fn();
    render(
      <SpellDetailPopup
        spell={spell}
        playerStats={makeWarlockStats()}
        campaignName={CAMPAIGN}
        onClose={vi.fn()}
        onCast={onCast}
        upcastLevels={damageLadderLevels()}
      />
    );
    return onCast;
  };

  it('spent shared latch (0): feature-scoped spent line renders, free line suppressed', () => {
    act(() => setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 0, CAMPAIGN));
    renderPopup();

    expect(screen.getByText(SHARED_SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    // The disclosure rides the SAME .spell-detail-free-cast slot.
    const lines = [...document.querySelectorAll('.spell-detail-free-cast')];
    expect(lines.length).toBe(1);
    expect(lines[0].textContent).toContain('spent until your next Long Rest');
  });

  it('spent shared latch: the cast still pays honestly (disclosure is display-only)', () => {
    act(() => setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 0, CAMPAIGN));
    const onCast = renderPopup();

    // Selector collapses to the payable Pact row exactly as the per-spell spent face.
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));
    const payload = onCast.mock.calls[0][0];
    expect(payload.freeCastAuthorized).toBe(false);
    expect(payload.isUpcast).toBe(true);
    expect(payload.upcastLevel).toBe(5);
    // The popup only discloses — it never consumes or writes latches.
    expect(fetchSpy).toHaveBeenCalledTimes(1); // exactly the seed's own POST
  });

  it('available shared latch (fresh null): free line shows, spent line absent', () => {
    renderPopup();

    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(SHARED_SPENT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
  });

  it('available shared latch (count >= 1): free line shows, spent line absent', () => {
    act(() => setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 1, CAMPAIGN));
    renderPopup();

    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(SHARED_SPENT_TEXT)).not.toBeInTheDocument();
  });

  it('a shared grant NOT covering the opened spell shows neither line (control)', () => {
    act(() => setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 0, CAMPAIGN));
    renderPopup(CHARM_PERSON);

    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(SHARED_SPENT_TEXT)).not.toBeInTheDocument();
  });

  it('live adoption while OPEN: shared latch 0 → null flips spent → free, no close/re-open', () => {
    act(() => setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 0, CAMPAIGN));
    renderPopup();
    expect(screen.getByText(SHARED_SPENT_TEXT)).toBeInTheDocument();

    act(() => setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, null, CAMPAIGN));

    expect(screen.queryByText(SHARED_SPENT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    // CLA-312 default re-anchors live: the armed level-fixed grant re-selects the
    // base row and keeps it payable at zero slots.
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeEnabled();
    // Seed + flip = 2 POSTs, both issued by the test — the popup never writes back.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('live adoption while OPEN: fresh shared latch → 0 mounts the spent line, free line goes', () => {
    renderPopup();
    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled(); // mount POSTs nothing

    act(() => setRuntimeValue('HexWarlock', SHARED_LATCH_KEY, 0, CAMPAIGN));

    expect(screen.getByText(SHARED_SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
    // The single POST is the flip itself — the popup adds zero.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

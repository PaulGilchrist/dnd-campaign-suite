// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:00:33
// SpellDetailPopup — live per-spell free-cast latch adoption while OPEN.
// Pre-change face: the whole popup was a mount-time snapshot of the runtime
// bucket, so a scoped PATCH re-arm/consume of the per-spell free-cast latch (the
// Shadow Magic False Life lane) flipped NEITHER the disclosure lines NOR the
// collapsed selector until close+re-open. The popup now mounts a READ-ONLY
// useRuntimeValue trigger on the per-spell latch key (perSpellFreeCastLatchKey),
// mirroring the Quick Ritual / Overchannel echo-adoption pattern. These tests pin:
//   - re-arm while OPEN (0 → null): spent line out, Free Cast line in, ladder
//     re-expands with the base row selected+enabled — AND the cast lane commits
//     free at base, no close/re-open;
//   - spend while OPEN (fresh → 0): the reverse face — spent line mounts, free
//     line goes, selector collapses to the consumed face;
//   - a bucket change that leaves the grant state intact (null → 2) never
//     stomps a manual upcast escalation;
//   - a spell no per-spell grant lists (null derived latch key) mounts clean;
//   - server-first: the popup adopts via the store subscription and never POSTs —
//     every /api call in the census is a test seed, none from the popup.
// Mount-time spent/available faces and the base-level free payload are pinned in
// SpellDetailPopup.spentFreeCastDisclosure / .featFreeCastBaseLevel (mocked
// store); the shared-pool twin of the live flips lives in
// SpellDetailPopup.sharedFreeCastDisclosure. The REAL runtime store is mounted
// on purpose (fetch stays the inert global): the flip under test IS the store
// notification the SSE echo lane drives.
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

  it('re-arm while OPEN (latch 0 → null): the face flips live — spent line out, Free Cast line in, ladder re-expands to the base row — and the cast commits free at base, no close/re-open', async () => {
    // The awaited-act form is REQUIRED: setRuntimeValue hands back its write
    // receipt promise (uniform with the campaign-key lane — bug-symbol-second-
    // glyph-arm-silently-dropped receipt contract), and act() around a
    // thenable-returning callback must be awaited or its flush interleaves
    // with the next render's scope.
    await act(async () => { setRuntimeValue('HexWarlock', LATCH_KEY, 0, CAMPAIGN); });
    const onCast = renderPopup();
    expect(screen.getByText(SPENT_TEXT)).toBeInTheDocument();

    await act(async () => { setRuntimeValue('HexWarlock', LATCH_KEY, null, CAMPAIGN); });

    expect(screen.queryByText(SPENT_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    // CLA-312 default re-anchors live exactly as a close+re-open would: the armed
    // level-fixed grant selects the base row and keeps it payable at zero slots.
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeEnabled();

    // The adoption is real, not cosmetic: the cast lane commits free at the base level.
    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));
    expect(onCast).toHaveBeenCalledTimes(1);
    const payload = onCast.mock.calls[0][0];
    expect(payload.freeCastAuthorized).toBe(true);
    expect(payload.isUpcast).toBe(false);
    expect(payload.upcastLevel).toBeUndefined();
    // Seed + flip = 2 POSTs, both issued by the test — the popup never writes
    // back, not even on the cast click.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('spend while OPEN (fresh → latch 0): spent line mounts, free line goes, selector collapses to the consumed face', async () => {
    renderPopup();
    expect(screen.getByText(FREE_CAST_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Level 1/ })).toBeChecked();
    expect(fetchSpy).not.toHaveBeenCalled(); // mount POSTs nothing

    // Awaited-act form required — see the first test's note (receipt contract).
    await act(async () => { setRuntimeValue('HexWarlock', LATCH_KEY, 0, CAMPAIGN); });

    expect(screen.getByText(SPENT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
    // The single POST is the flip itself — the popup adds zero.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('a manually escalated selection is not re-anchored while the grant state is unchanged', async () => {
    renderPopup();
    fireEvent.click(screen.getByRole('radio', { name: /Level 5/ }));
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();

    // A bucket change that leaves the base grant state intact (still armed:
    // count >= 1) must not stomp the manual escalation — the selection AND the
    // escalated (revoked) face both stand. Awaited-act form required — see the
    // first test's note (receipt contract).
    await act(async () => { setRuntimeValue('HexWarlock', LATCH_KEY, 2, CAMPAIGN); });
    expect(screen.getByRole('radio', { name: /Level 5/ })).toBeChecked();
    expect(screen.queryByText(FREE_CAST_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(SPENT_TEXT)).not.toBeInTheDocument();
  });

  it('a spell NO per-spell grant lists mounts clean on the real store — null derived latch key tolerated', () => {
    // perSpellFreeCastLatchKey answers null for an ungranted spell; the popup's
    // useRuntimeValue subscription must tolerate it (the hook-level regression is
    // pinned in useRuntimeState.useRuntimeValue.test.jsx — this pins the
    // component wiring end-to-end on the real store).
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
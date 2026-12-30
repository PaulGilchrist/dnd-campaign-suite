// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:37:19
// Quick-monster-spawn picker (roadmap Item 4). Component lane only: the
// bestiary comes through useMonstersData (mocked — the loader lane is owned
// by its own tests), filtering is asserted at the PICKER face to prove the
// component actually drives the shared monsterBestiarySearch helpers (unit
// bytes of those helpers: monsterBestiarySearch.test.js). What the Spawn
// press dispatches (monster row + count) is pinned here; the board bytes it
// produces are owned by quickMonsterSpawn.test.js, the container's mapName
// threading by Initiative.quick-spawn-mapless.test.jsx and the handler's
// placeToken normalization by createCreatureHandlers.quick-spawn.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('../../hooks/ui/useMonstersData.js', () => ({ useMonstersData: vi.fn() }));
vi.mock('../../services/maps/mapsService.js', () => ({ loadMaps: vi.fn() }));

import QuickMonsterSpawn from './QuickMonsterSpawn.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import * as mapsService from '../../services/maps/mapsService.js';

const MONSTERS = [
  { index: 'goblin', name: 'Goblin', type: 'humanoid', subtype: 'tribe', challenge_rating: 0.25, xp: 50 },
  { index: 'kobold', name: 'Kobold', type: 'humanoid', challenge_rating: 0.25, xp: 250 },
  { index: 'ogre', name: 'Ogre', type: 'giant', challenge_rating: 2, xp: 450 },
  { index: 'rat', name: 'Giant Rat', type: 'beast', challenge_rating: 0.125, xp: 25 },
];

function mount(onSpawn = vi.fn(async () => true), mapName = undefined) {
  useMonstersData.mockReturnValue({ monsters: MONSTERS, loading: false });
  render(<QuickMonsterSpawn onSpawn={onSpawn} mapName={mapName} campaignName='test-campaign' />);
  return onSpawn;
}

// Active-map face list the picker's type probe reads (maps LIST lane — never
// a whole-document GET). `awaitActiveMapProbe` flushes the settled fetch AND
// the .then settle inside act, so absence assertions after it are honest: the
// type state has landed before we query the DOM. The catch keeps the
// failed-probe case honest through the same helper.
async function awaitActiveMapProbe() {
  await waitFor(() => expect(mapsService.loadMaps).toHaveBeenCalledWith('test-campaign'));
  await act(async () => {
    await mapsService.loadMaps.mock.results[0].value.catch(() => {});
    await Promise.resolve();
  });
}

function mockActiveMapFace(type) {
  mapsService.loadMaps.mockResolvedValue({
    maps: [{ name: 'qa-sandbox', slug: 'qa-sandbox', type, isActive: true }],
  });
}

function openPicker() {
  fireEvent.click(screen.getByRole('button', { name: '+ Monster' }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('QuickMonsterSpawn button + modal', () => {
  it('renders only the trigger until pressed, then a searchable bestiary dialog', () => {
    mount();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    openPicker();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Search monsters')).toBeInTheDocument();
    MONSTERS.forEach(m => expect(screen.getByText(m.name)).toBeInTheDocument());
  });

  it('search narrows by name, by type and by subtype (the shared EB helper lane)', () => {
    mount();
    openPicker();
    const search = screen.getByLabelText('Search monsters');

    fireEvent.change(search, { target: { value: 'gob' } });
    expect(screen.getByText('Goblin')).toBeInTheDocument();
    expect(screen.queryByText('Kobold')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'giant' } }); // matches a TYPE, not a name
    expect(screen.getByText('Ogre')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'tribe' } }); // matches a SUBTYPE
    expect(screen.getByText('Goblin')).toBeInTheDocument();
    expect(screen.queryByText('Ogre')).not.toBeInTheDocument();
  });

  it('caps the un-narrowed bestiary list with a visible "type to narrow" affordance', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ index: `m${i}`, name: `Monster ${i}`, type: 'beast', challenge_rating: 1, xp: 0 }));
    useMonstersData.mockReturnValue({ monsters: many, loading: false });
    render(<QuickMonsterSpawn onSpawn={vi.fn()} />);
    openPicker();
    expect(screen.getAllByRole('button', { name: /^Select Monster/ })).toHaveLength(50);
    expect(screen.getByTestId('qms-cap-notice')).toHaveTextContent('type to narrow');
  });

  it('closes on Escape and on Cancel with zero spawn calls', () => {
    const onSpawn = mount();
    openPicker();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    openPicker();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onSpawn).not.toHaveBeenCalled();
  });

  it('rows announce "Select <Name>" (unique role+exact resolution) and selection rides aria-pressed exclusively', () => {
    mount();
    openPicker();
    MONSTERS.forEach(m => {
      expect(screen.getByRole('button', { name: `Select ${m.name}`, exact: true })).toBeInTheDocument();
    });
    // Unique resolution for the criterion example — no regex on the glued text.
    expect(screen.getAllByRole('button', { name: 'Select Goblin', exact: true })).toHaveLength(1);
    // Visible row text unchanged (name + CR/type still render).
    const goblinRow = screen.getByRole('button', { name: 'Select Goblin', exact: true });
    expect(goblinRow).toHaveTextContent('Goblin');
    expect(goblinRow).toHaveTextContent('CR 0.25 · humanoid');
    // Selection: one exclusive aria-pressed row while the label stays "Select <Name>".
    expect(goblinRow).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(goblinRow);
    expect(screen.getByRole('button', { name: 'Select Goblin', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Select Kobold', exact: true })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('QuickMonsterSpawn selection + spawn', () => {
  // Owner ruling 2026-12-07 (run BN): the lingering posture was NOT intended.
  // A valid press = one join = CLOSED dialog, synchronously with the press —
  // the join's network chain runs in the parent handler, so the scrim can
  // never outlive the press and swallow footer clicks behind a live board.
  // A spawn the handler reports as failed ALSO leaves the picker CLOSED: the
  // parent's `Failed to spawn` toast lane owns the failure report (the old
  // inline keep-open-for-retry face is superseded, not kept dual-live).
  it('keeps Spawn validation-blocked until a row is picked, then names the exact count and monster', () => {
    const onSpawn = mount();
    openPicker();
    const cta = screen.getByRole('button', { name: /^Spawn$/ });
    expect(cta).toBeDisabled();
    // A press with nothing selected writes nothing and never closes the dialog.
    fireEvent.click(cta);
    expect(onSpawn).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Goblin'));
    expect(screen.getByRole('button', { name: 'Spawn 1× Goblin' })).toBeEnabled();

    fireEvent.change(screen.getByLabelText('Qty'), { target: { value: '5' } });
    expect(screen.getByRole('button', { name: 'Spawn 5× Goblin' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Spawn 5× Goblin' }));
    expect(onSpawn).toHaveBeenCalledWith(expect.objectContaining({ index: 'goblin', name: 'Goblin' }), 5, { placeToken: false });
  });

  it.each([true, false])('a Spawn press closes the picker synchronously — one join call, no lingering scrim (handler outcome: %s)', (outcome) => {
    const onSpawn = vi.fn(async () => outcome);
    mount(onSpawn);
    openPicker();
    fireEvent.click(screen.getByText('Ogre'));
    fireEvent.click(screen.getByRole('button', { name: 'Spawn 1× Ogre' }));

    expect(onSpawn).toHaveBeenCalledTimes(1);
    expect(onSpawn).toHaveBeenCalledWith(expect.objectContaining({ index: 'ogre' }), 1, { placeToken: false });
    // Closed synchronously with the press — no awaited window for a scrim to
    // intercept the Initiative footer (Generate Loot, run BN). The overlay div
    // IS the dialog element, so the role query alone is the honest check.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a loading note and no list while the bestiary is still arriving', () => {
    useMonstersData.mockReturnValue({ monsters: [], loading: true });
    render(<QuickMonsterSpawn onSpawn={vi.fn()} />);
    openPicker();
    expect(screen.getByText(/Loading bestiary/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Search monsters')).not.toBeInTheDocument();
  });
});

// Item-qty-gate family (owner ruling 2026-12-29, RUN8 triage A1 idiom): the
// typed qty is a verbatim draft and the Spawn CTA is gated on the
// whole-quantity ≥ 1 check — the retired `Math.max(1, parseInt(qty, 10) || 1)`
// fabricated a 1 from blank/0/1.5/-3 straight into the join lane (and the
// label even advertised it). The gate keeps the invalid draft VISIBLE (the
// label shows it verbatim) and refuses the press — zero onSpawn calls, the
// dialog stays open. A BLANK draft is the one exception to the verbatim
// label (2026-12-29 qty-gating verify): there is nothing to show verbatim,
// so the CTA falls back to the bare `Spawn` face — never a dangling `×`.
describe('QuickMonsterSpawn quantity gate (item-qty-gate family)', () => {
  it.each(['0', '1.5', '-3'])('qty %j keeps Spawn disabled — a press writes nothing and the dialog stays open, the label shows the verbatim draft', (value) => {
    const onSpawn = mount();
    openPicker();
    fireEvent.click(screen.getByText('Goblin'));
    const qtyInput = screen.getByLabelText('Qty');
    fireEvent.change(qtyInput, { target: { value } });
    // Verbatim draft — no typing snapback.
    expect(qtyInput.value).toBe(value);
    const cta = screen.getByRole('button', { name: `Spawn ${value}× Goblin` });
    expect(cta).toBeDisabled();
    fireEvent.click(cta);
    expect(onSpawn).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('a BLANK qty draft shows the bare Spawn face — no dangling × — stays disabled, and retyping a valid count re-enables', () => {
    const onSpawn = mount();
    openPicker();
    fireEvent.click(screen.getByText('Goblin'));
    const qtyInput = screen.getByLabelText('Qty');
    fireEvent.change(qtyInput, { target: { value: '' } });
    // The draft stays verbatim (no snapback) — and with nothing typed there is
    // nothing to show verbatim, so the CTA is the bare `Spawn` face.
    expect(qtyInput.value).toBe('');
    const cta = screen.getByRole('button', { name: /^Spawn$/ });
    expect(cta).toBeDisabled();
    // The old dangling-× face (`Spawn × Goblin`) must never render again.
    expect(screen.queryByRole('button', { name: /Spawn ×/ })).not.toBeInTheDocument();
    // A blank press writes nothing and the dialog stays open.
    fireEvent.click(cta);
    expect(onSpawn).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // The bare face is not a dead end: a valid retype re-labels + enables.
    fireEvent.change(qtyInput, { target: { value: '3' } });
    const reenabled = screen.getByRole('button', { name: 'Spawn 3× Goblin' });
    expect(reenabled).toBeEnabled();
    fireEvent.click(reenabled);
    expect(onSpawn).toHaveBeenCalledWith(expect.objectContaining({ index: 'goblin', name: 'Goblin' }), 3, { placeToken: false });
  });

  it('a valid whole number ≥ 1 enables Spawn and commits the NUMBER count', () => {
    const onSpawn = mount();
    openPicker();
    fireEvent.click(screen.getByText('Goblin'));
    fireEvent.change(screen.getByLabelText('Qty'), { target: { value: '12' } });
    const cta = screen.getByRole('button', { name: 'Spawn 12× Goblin' });
    expect(cta).toBeEnabled();
    fireEvent.click(cta);
    expect(onSpawn).toHaveBeenCalledWith(expect.objectContaining({ index: 'goblin', name: 'Goblin' }), 12, { placeToken: false });
  });
});

describe('QuickMonsterSpawn map-token opt-in (2026-11-20 CCC; outdoor hide 2026-11-21 DDD)', () => {
  // Owner laws: the opt-in renders ONLY for an explicit `type: 'indoor'`
  // active map, default OFF; every non-indoor face (outdoor, un-typed, failed
  // probe) fails CLOSED to the same absent affordance.
  it('with NO active map the face stays mapless: no affordance, no probe, no placeholder, Spawn stamps placeToken:false', async () => {
    vi.useFakeTimers();
    try {
      const onSpawn = mount(vi.fn(async () => true), null);
      openPicker();
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(screen.queryByLabelText('Place a token near the party on the map')).not.toBeInTheDocument();
      expect(screen.queryByTestId('qms-token-pending')).not.toBeInTheDocument();
      expect(mapsService.loadMaps).not.toHaveBeenCalled();

      fireEvent.click(screen.getByText('Goblin'));
      fireEvent.click(screen.getByRole('button', { name: 'Spawn 1× Goblin' }));
      expect(onSpawn).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), 1, { placeToken: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it('with an ACTIVE INDOOR map the opt-in renders UNCHECKED (default OFF), and ticking it stamps the spawn option', async () => {
    mockActiveMapFace('indoor');
    const onSpawn = mount(vi.fn(async () => true), 'qa-sandbox');
    openPicker();
    await awaitActiveMapProbe();
    const box = screen.getByLabelText('Place a token near the party on the map');
    expect(box).not.toBeChecked();

    fireEvent.click(screen.getByText('Goblin'));
    fireEvent.click(screen.getByRole('button', { name: 'Spawn 1× Goblin' }));
    expect(onSpawn).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), 1, { placeToken: false });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    openPicker();
    await awaitActiveMapProbe();
    // Resets per picker mount (local state): the reopened box is OFF again.
    expect(screen.getByLabelText('Place a token near the party on the map')).not.toBeChecked();
    fireEvent.click(screen.getByLabelText('Place a token near the party on the map'));
    expect(screen.getByLabelText('Place a token near the party on the map')).toBeChecked();
    fireEvent.click(screen.getByText('Goblin'));
    fireEvent.click(screen.getByRole('button', { name: 'Spawn 1× Goblin' }));
    expect(onSpawn).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Goblin' }), 1, { placeToken: true });
  });

  const NON_INDOOR_FACES = [
    { label: 'an ACTIVE OUTDOOR map', probe: () => mapsService.loadMaps.mockResolvedValue({ maps: [{ name: 'qa-sandbox', slug: 'qa-sandbox', type: 'outdoor', isActive: true }] }) },
    { label: 'an un-typed active-map entry', probe: () => mapsService.loadMaps.mockResolvedValue({ maps: [{ name: 'qa-sandbox', slug: 'qa-sandbox', isActive: true }] }) },
    { label: 'a FAILED map-type probe', probe: () => mapsService.loadMaps.mockRejectedValue(new Error('maps list unavailable')) },
  ];
  it.each(NON_INDOOR_FACES)('$label fails CLOSED to the absent face: no token checkbox, Spawn stamps placeToken:false', async ({ probe }) => {
    probe();
    const onSpawn = mount(vi.fn(async () => true), 'qa-sandbox');
    openPicker();
    await awaitActiveMapProbe();
    expect(screen.queryByLabelText('Place a token near the party on the map')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Goblin'));
    fireEvent.click(screen.getByRole('button', { name: 'Spawn 1× Goblin' }));
    expect(onSpawn).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), 1, { placeToken: false });
  });
});

// Pending face (2026-11-21 EEE backlog): while the maps LIST lane is in
// flight the picker paints a labelled spinner note ONLY after the paint
// window (delayed paint — a warm fast fetch never flickers one), telling
// "still loading" apart from the outdoor/hidden face. The note dies the
// instant the lane settles: indoor swaps in the real checkbox; outdoor and
// reject leave NOTHING (fail-CLOSED — never a permissive face, never residue).
describe('QuickMonsterSpawn map-type pending placeholder (2026-11-21 EEE backlog)', () => {
  const PAINT_WINDOW_MS = 300; // matches PENDING_PLACEHOLDER_PAINT_MS
  const PAST_WINDOW_MS = PAINT_WINDOW_MS + 100;

  // A list-lane fetch that stays unresolved until the test settles it.
  function mountWithUnsettledProbe() {
    let settle;
    mapsService.loadMaps.mockReturnValue(new Promise((resolve, reject) => { settle = { resolve, reject }; }));
    mount(vi.fn(async () => true), 'qa-sandbox');
    openPicker();
    return settle;
  }

  it('paints the labelled placeholder only after the pending window (fast networks never flicker one)', async () => {
    vi.useFakeTimers();
    try {
      mountWithUnsettledProbe();
      // Inside the paint window nothing extra renders — the fast-network face
      // stays exactly as EEE lived it (no chrome before the paint delay).
      await act(async () => { await vi.advanceTimersByTimeAsync(PAINT_WINDOW_MS - 50); });
      expect(screen.queryByTestId('qms-token-pending')).not.toBeInTheDocument();
      // Past the window, still pending: the distinguishable "still loading" face.
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      const pending = screen.getByTestId('qms-token-pending');
      expect(pending).toBeInTheDocument();
      expect(pending).toHaveTextContent(/checking the active map for token placement/i);
      // ...and it is a NOTE, not a permissive control: no checkbox while pending.
      expect(screen.queryByLabelText('Place a token near the party on the map')).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  const PENDING_OUTCOMES = [
    { label: 'resolving INDOOR', indoor: true, settle: (s) => s.resolve({ maps: [{ name: 'qa-sandbox', slug: 'qa-sandbox', type: 'indoor', isActive: true }] }) },
    { label: 'resolving OUTDOOR', indoor: false, settle: (s) => s.resolve({ maps: [{ name: 'qa-sandbox', slug: 'qa-sandbox', type: 'outdoor', isActive: true }] }) },
    { label: 'rejecting the fetch', indoor: false, settle: (s) => s.reject(new Error('maps list unavailable')) },
  ];
  it.each(PENDING_OUTCOMES)('once painted, $label ends the pending face immediately with no residue and no repaint', async ({ settle, indoor }) => {
    vi.useFakeTimers();
    try {
      const controls = mountWithUnsettledProbe();
      await act(async () => { await vi.advanceTimersByTimeAsync(PAST_WINDOW_MS); });
      expect(screen.getByTestId('qms-token-pending')).toBeInTheDocument();
      await act(async () => {
        settle(controls);
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(screen.queryByTestId('qms-token-pending')).not.toBeInTheDocument();
      if (indoor) {
        const box = screen.getByLabelText('Place a token near the party on the map');
        expect(box).toBeInTheDocument();
        expect(box).not.toBeChecked(); // default-OFF law preserved on the swap-in
      } else {
        expect(screen.queryByLabelText('Place a token near the party on the map')).not.toBeInTheDocument();
      }
      // No repaint afterwards either (the paint timer only runs while pending).
      await act(async () => { await vi.advanceTimersByTimeAsync(PAST_WINDOW_MS); });
      expect(screen.queryByTestId('qms-token-pending')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a fetch that resolves inside the paint window never renders a placeholder at all', async () => {
    vi.useFakeTimers();
    try {
      mockActiveMapFace('indoor');
      mount(vi.fn(async () => true), 'qa-sandbox');
      openPicker();
      // Settle promptly (warm local network), then sit well past the window.
      await act(async () => { await vi.advanceTimersByTimeAsync(5); });
      expect(screen.queryByTestId('qms-token-pending')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Place a token near the party on the map')).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(screen.queryByTestId('qms-token-pending')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
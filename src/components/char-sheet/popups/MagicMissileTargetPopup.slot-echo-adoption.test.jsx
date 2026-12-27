// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:24:41
// MM dart popup slot-echo adoption: a concurrent tab draining the payable tier
// mid-dwell must flip the CTA and say why (the commit-side refuse-on-unpaid
// gate 347b25058 is untouched — this lane pins the UI face only). The popup
// mounts a READ-ONLY useRuntimeValue trigger on spell_slots_level_<effective
// tier> with the same stored ?? max arithmetic as the payment leaves
// (consumeBaseSlot/consumeUpcastSlot). The REAL runtime store is mounted on
// purpose: the mid-dwell flip under test IS the store notification the SSE
// echo lane drives (getStore-set + notify, zero POSTs — fetch stays a census
// spy proving the subscription never writes back).
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockGetCastBlockReason = vi.fn();

vi.mock('../../../services/rules/spells/spellCastService/execution/blockChecks.js', () => ({
  getCastBlockReason: (...args) => mockGetCastBlockReason(...args),
}));

import MagicMissileTargetPopup from './MagicMissileTargetPopup.jsx';
import { getStore, notify, clearRuntimeState } from '../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'DivinationWizard';
const LV1_KEY = 'spell_slots_level_1';
const LV3_KEY = 'spell_slots_level_3';
const DEPLETED_LV1 = 'You have no level 1 spell slots remaining.';

const GLOBE_REASON = {
  effect: 'globe_barrier',
  name: 'Globe of Invulnerability',
  description: 'Magic Missile (level 1) is blocked by Globe of Invulnerability protecting Orc.',
};

function makePlayerStats(overrides = {}) {
  return {
    name: CASTER,
    rules: '2024',
    spellAbilities: { spell_slots_level_1: 4, spell_slots_level_2: 3, spell_slots_level_3: 2 },
    ...overrides,
  };
}

function popup(props = {}) {
  return (
    <MagicMissileTargetPopup
      spell={{ name: 'Magic Missile', level: 1 }}
      playerStats={makePlayerStats()}
      campaignName={CAMPAIGN}
      totalMissiles={3}
      missileDamage="1d4 + 1"
      creatureTargets={['Goblin', 'Orc']}
      currentTargetName="Orc"
      onConfirm={vi.fn()}
      onSkip={vi.fn()}
      {...props}
    />
  );
}

// SSE echo lane mirror: the change-<campaign>-<char> adoption applies payload
// bytes to the client store and notifies — never a POST from this client.
function echoWrite(key, value) {
  act(() => {
    getStore(CASTER).set(key, value);
    notify(CASTER);
  });
}

const castButton = () => screen.getByRole('button', { name: 'Cast All Missiles' });
const depletedNote = () => screen.queryByTestId('mm-slots-depleted');

// Flush the armed-target ward mirror (async leaf) so no act warning rides by.
const flush = () => act(async () => { await Promise.resolve(); });

let fetchSpy;

beforeEach(() => {
  clearRuntimeState(CASTER);
  mockGetCastBlockReason.mockReset().mockResolvedValue(null);
  fetchSpy = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({}) }));
  vi.stubGlobal('fetch', fetchSpy);
});

afterEach(() => {
  clearRuntimeState(CASTER);
  vi.unstubAllGlobals();
});

describe('MagicMissileTargetPopup — slot-echo adoption mid-dwell', () => {
  it('an external mid-dwell drain disables the CTA with the blocked copy and a stale click is inert; a refill re-enables it — zero writes on both legs', async () => {
    getStore(CASTER).set(LV1_KEY, 1);
    const onConfirm = vi.fn();
    render(popup({ onConfirm }));
    await flush();

    // Enabled face before the echo (auto-assigned 3/3 to the Current target).
    expect(castButton()).not.toBeDisabled();
    expect(depletedNote()).not.toBeInTheDocument();

    // Mid-dwell: another tab PATCHes the payable tier to 0; the echo lands.
    echoWrite(LV1_KEY, 0);

    expect(castButton()).toBeDisabled();
    const note = depletedNote();
    expect(note).toBeInTheDocument();
    expect(note).toHaveClass('resource-pool-blocked');
    expect(note.textContent).toContain(DEPLETED_LV1);

    // A stale click on the (now disabled) CTA reaches nothing — the commit
    // lane belongs to the 347b25058 guard, this face never POSTs on an echo.
    fireEvent.click(castButton());
    expect(onConfirm).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();

    // The same subscription runs both directions: a refill echo re-enables
    // the CTA and removes the copy with no close/re-open.
    echoWrite(LV1_KEY, 2);
    expect(castButton()).not.toBeDisabled();
    expect(depletedNote()).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('mount-time availability arithmetic: a stored 0 blocks with the same copy as the echo face; an absent bucket falls back to the spellAbilities max', async () => {
    // Stored 0 at mount — identical blocked face (copy + disabled CTA) to the
    // mid-dwell echo face: the open-time and dwell-time faces agree.
    getStore(CASTER).set(LV1_KEY, 0);
    render(popup());
    await flush();
    expect(depletedNote()).toBeInTheDocument();
    expect(depletedNote().textContent).toContain(DEPLETED_LV1);
    expect(castButton()).toBeDisabled();
    cleanup();
    clearRuntimeState(CASTER);

    // Absent bucket + max 4 → payable (consumeBaseSlot null-fallback face).
    render(popup());
    await flush();
    expect(castButton()).not.toBeDisabled();
    expect(depletedNote()).not.toBeInTheDocument();
    cleanup();

    // Absent bucket + max 0 → the payment leaf would refuse, so the face blocks.
    render(popup({ playerStats: makePlayerStats({ spellAbilities: { spell_slots_level_1: 0 } }) }));
    await flush();
    expect(castButton()).toBeDisabled();
    expect(depletedNote()).toBeInTheDocument();
  });

  it('follows the upcast rung: the subscription charges spell_slots_level_<effective tier>, not level 1', async () => {
    render(popup({ spell: { name: 'Magic Missile', level: 1, upcastLevel: 3 } }));
    await flush();

    // Draining the BASE tier mid-dwell must not block an lv3-paid cast.
    echoWrite(LV1_KEY, 0);
    expect(castButton()).not.toBeDisabled();
    expect(depletedNote()).not.toBeInTheDocument();

    // Draining the tier the payment path actually charges does.
    echoWrite(LV3_KEY, 0);
    expect(castButton()).toBeDisabled();
    expect(depletedNote().textContent).toContain('You have no level 3 spell slots remaining.');
  });

  it('stays independent of the ward warning: both faces render together, neither gates the other', async () => {
    mockGetCastBlockReason.mockResolvedValue(GLOBE_REASON);
    getStore(CASTER).set(LV1_KEY, 2);
    render(popup());

    // Ward alert alone (slots healthy): CTA stays enabled — informs only.
    const ward = await screen.findByTestId('mm-current-target-blocked');
    expect(ward).toBeInTheDocument();
    expect(castButton()).not.toBeDisabled();
    expect(depletedNote()).not.toBeInTheDocument();

    // Slot echo lands: both warnings stack independently.
    echoWrite(LV1_KEY, 0);
    expect(screen.getByTestId('mm-current-target-blocked')).toBeInTheDocument();
    expect(depletedNote()).toBeInTheDocument();
    expect(castButton()).toBeDisabled();
  });

  it('a caster-less mount stays ungated: no slot face, ward leaf never read, zero fetches', async () => {
    render(popup({ playerStats: undefined }));
    await flush();

    // Auto-assigned 3/3 → CTA enabled exactly as before; no slot face mounts
    // and the ward leaf is never read (no caster to attribute a bucket to).
    expect(castButton()).not.toBeDisabled();
    expect(depletedNote()).not.toBeInTheDocument();
    expect(mockGetCastBlockReason).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
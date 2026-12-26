// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SacredWeaponModal from './SacredWeaponModal.jsx';

// ── Ownership ──
// This file owns the Sacred Weapon damage-type picker modal UI in isolation:
// verbatim header/prompt, radio-option rendering and mutually-exclusive
// selection gating, the Activate disabled→enabled seam, the apply choke point
// emitting EXACT args (identity-pinned frozen action/playerStats +
// campaignName + selected option NAME, not damageType), the result view
// (verbatim handler description, picker fully replaced, Done→onClose exactly
// once), Cancel precedence (onCancel wins, onClose fallback), overlay/modal
// inertness, the same-tick double-press committed latch, and empty/missing-
// automation degradation (no radios, permanently disabled Activate).
// Owned elsewhere, not re-pinned here:
// - sacredWeaponHandler.js internals (charge spend, activeBuffs/expirations
//   writes, addEntry logs, activateSacredWeapon result copy) →
//   sacredWeaponHandler.test.js; consumed here only as a mocked seam with
//   exact-arg pins.
// - Host wiring (CharActionModals.SecondaryModals render site: onClose →
//   setModalState({ sacredWeaponModal: null }), onCancel → CLA-301
//   cancelSacredWeapon refund) — those tests mock this component outright.
// - useCharActionsAutomation.js open-state seeding; entrance focus →
//   useOverlayEntranceFocus.test.jsx.
// The component holds all state locally — no runtime-store reads, no
// sanitize.js import, no window listeners — so no live-store pins apply.

// ── Mocked module ──

vi.mock(
  '../../../../services/automation/handlers/class-cleric-paladin/sacredWeaponHandler.js',
  () => ({
    applyDamageTypeChoice: vi.fn(),
  })
);

// ── Re-import mocked module ──

import * as sacredWeaponHandler from '../../../../services/automation/handlers/class-cleric-paladin/sacredWeaponHandler.js';

// ── Fixtures & helpers ──
// Frozen so the identity pins prove the component forwards the SAME
// action/playerStats objects to the apply choke point, unmutated.

const baseAction = Object.freeze({
  name: 'Sacred Weapon',
  automation: Object.freeze({
    type: 'sacred_weapon',
    options: Object.freeze([
      Object.freeze({ name: 'Radiant', damageType: 'Radiant' }),
      Object.freeze({ name: 'Fire', damageType: 'Fire' }),
      Object.freeze({ name: 'Cold', damageType: 'Cold' }),
    ]),
  }),
});

const basePlayerStats = Object.freeze({ name: 'Paladin1', level: 5, hitPoints: 40 });

// Fresh onClose/onCancel per call — no cross-test mock residue, no clearAllMocks.
function makeProps(overrides = {}) {
  return {
    action: baseAction,
    playerStats: basePlayerStats,
    campaignName: 'test-campaign',
    onClose: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
}

function renderModal(overrides) {
  return render(<SacredWeaponModal {...makeProps(overrides)} />);
}

const activateBtn = () => screen.getByRole('button', { name: 'Activate Sacred Weapon' });
const radio = (name) => screen.getByRole('radio', { name });

// Result descriptions are plain strings the component renders as JSX text in
// the sp-body div (Wave D2 #36 PLAIN-ESCAPE) — getByText (exact) matches the
// whole line against the node's text content.
function makeResult(description = 'Sacred Weapon activated for 10 minutes.') {
  return {
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: 'Sacred Weapon',
      automationType: 'sacred_weapon',
      description,
    },
  };
}

// NOTE — known source defects (divine-lane audit), deliberately NOT pinned:
// 1. Unguarded await: handleApply awaits applyDamageTypeChoice with no
//    try/catch — a rejection would be unhandled and the modal would stay
//    silently on the picker. (The production handler cannot reject.)
// 2. Missing-payload crash: a result without a `payload` key throws in render
//    at result.payload.description (the applied guard checks result
//    truthiness only). (The production handler always returns a full payload.)

// ── Tests ──

describe('SacredWeaponModal', () => {
  beforeEach(() => {
    sacredWeaponHandler.applyDamageTypeChoice.mockResolvedValue(makeResult());
  });

  afterEach(() => {
    // Per-mock reset (no resetAllMocks): the bare vi.fn() clears its
    // resolved value back to the factory default between tests.
    sacredWeaponHandler.applyDamageTypeChoice.mockReset();
  });

  // ── Rendering ──

  it('renders header, prompt, three unchecked radios, and an initially disabled Activate beside an enabled Cancel', () => {
    renderModal();
    expect(document.querySelector('.sp-overlay')).toBeInTheDocument();
    expect(screen.getByText('Sacred Weapon')).toBeInTheDocument();
    expect(screen.getByText('Choose the damage type for Sacred Weapon:')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    for (const name of ['Radiant', 'Fire', 'Cold']) {
      expect(radio(name)).not.toBeChecked();
    }
    expect(activateBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  it('renders exactly one radio per available option', () => {
    renderModal({
      action: Object.freeze({
        ...baseAction,
        automation: Object.freeze({
          type: 'sacred_weapon',
          options: Object.freeze([Object.freeze({ name: 'Radiant', damageType: 'Radiant' })]),
        }),
      }),
    });
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.queryByRole('radio', { name: 'Fire' })).not.toBeInTheDocument();
    expect(activateBtn()).toBeDisabled();
  });

  it.each([
    { label: 'automation is null', automation: null },
    { label: 'automation has no options', automation: Object.freeze({ type: 'sacred_weapon' }) },
    { label: 'options is empty', automation: Object.freeze({ type: 'sacred_weapon', options: Object.freeze([]) }) },
  ])('degrades to no radios with Activate permanently inert when $label', async ({ automation }) => {
    renderModal({ action: Object.freeze({ ...baseAction, automation }) });

    expect(screen.getByText('Sacred Weapon')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(activateBtn()).toBeDisabled();

    // The disabled button never reaches the apply seam (`!selected` guard).
    await act(async () => {
      fireEvent.click(activateBtn());
    });
    expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
  });

  it('stays inert when the overlay or modal container is clicked', () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));

    expect(onClose).not.toHaveBeenCalled();
    expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
  });

  // ── Selection gating ──

  it('selecting a radio enables Activate and keeps exactly one checked; switching moves the check without touching the seam', () => {
    renderModal();
    expect(activateBtn()).toBeDisabled();

    fireEvent.click(radio('Radiant'));
    expect(radio('Radiant')).toBeChecked();
    expect(activateBtn()).toBeEnabled();
    expect(screen.getAllByRole('radio').filter((r) => r.checked)).toHaveLength(1);

    // Switching selection moves the single check and keeps Activate enabled.
    fireEvent.click(radio('Cold'));
    expect(radio('Cold')).toBeChecked();
    expect(radio('Radiant')).not.toBeChecked();
    expect(screen.getAllByRole('radio').filter((r) => r.checked)).toHaveLength(1);
    expect(activateBtn()).toBeEnabled();
    expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
  });

  // ── Apply seam ──

  it('emits the exact identity-pinned args (action, playerStats, campaignName, selected option name)', async () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    renderModal({ onClose, onCancel });

    fireEvent.click(radio('Radiant'));
    await act(async () => {
      fireEvent.click(activateBtn());
    });

    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledWith(
      baseAction,
      basePlayerStats,
      'test-campaign',
      'Radiant'
    );
    // Identity pins: the SAME frozen objects, forwarded unmutated.
    const [sentAction, sentStats] = sacredWeaponHandler.applyDamageTypeChoice.mock.calls[0];
    expect(sentAction).toBe(baseAction);
    expect(sentStats).toBe(basePlayerStats);
    expect(onClose).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('replaces the whole picker with the verbatim result view and closes once via Done (onClose, never onCancel)', async () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    const description =
      'Sacred Weapon activated for 10 minutes. Your melee weapon sheds bright light in a 20-foot radius and dim light for an additional 20 feet. Damage type set to Fire.';
    sacredWeaponHandler.applyDamageTypeChoice.mockResolvedValueOnce(makeResult(description));
    renderModal({ onClose, onCancel });

    fireEvent.click(radio('Fire'));
    await act(async () => {
      fireEvent.click(activateBtn());
    });

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.getByText(description)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activate Sacred Weapon' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByText('Choose the damage type for Sacred Weapon:')).not.toBeInTheDocument();

    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);
    // Charge already spent by the handler — Done must NOT trigger the refund lane.
    expect(onCancel).not.toHaveBeenCalled();
  });

  // PLAIN-ESCAPE regression (injection-audit Wave D2 #36): the result face
  // renders result.payload.description as JSX text — a markup-laden
  // description must render LITERALLY, never as injected elements (the old
  // dangerouslySetInnerHTML sink parsed it as raw HTML). getByText(full
  // literal copy) fails under a sink regression (text split across injected
  // elements); the element census bites independently.
  it('renders a markup-laden result description as literal escaped text, zero element injection', async () => {
    const hostile = 'Sacred Weapon activated for 10 minutes. <strong>Sheds bright light</strong> <img src=x> Channel Divinity: 1/2.';
    sacredWeaponHandler.applyDamageTypeChoice.mockResolvedValueOnce(makeResult(hostile));
    const { container } = renderModal();

    fireEvent.click(radio('Fire'));
    await act(async () => {
      fireEvent.click(activateBtn());
    });

    await screen.findByRole('button', { name: 'Done' });
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // No element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();
  });

  // Committed-latch pin: raw-dispatchEvent same-tick double press — jsdom
  // fires onClick on programmatically disabled buttons, so the dispatchedRef
  // latch is the only guard in the await window; WITHOUT it the second
  // dispatch re-fires applyDamageTypeChoice (double activeBuffs write +
  // double expiration clock + double ability_use row). The latch HOLDS: the
  // chain cannot reject and no retry face exists — the result view replaces
  // the picker on settle. Cancel joins the committed face (abandoning
  // mid-flight would race the CLA-301 refund lane against the in-flight
  // activation write).
  it('same-tick double-press on Activate applies once, commits both footer faces inert, and swaps to the result view', async () => {
    let resolveFirst;
    sacredWeaponHandler.applyDamageTypeChoice.mockReturnValueOnce(
      new Promise((resolve) => { resolveFirst = resolve; })
    );
    renderModal();

    fireEvent.click(radio('Cold'));
    act(() => {
      const btn = activateBtn();
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window.
    expect(activateBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(activateBtn());
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);

    // The wait ends on the activation result: the result view replaces the
    // picker — one dispatch for the whole cycle.
    await act(async () => {
      resolveFirst(makeResult());
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);
  });

  // ── Cancel ──

  it('routes Cancel to onCancel exactly once, bypassing onClose and the apply seam', () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    renderModal({ onClose, onCancel });

    fireEvent.click(radio('Radiant'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
  });

  it('falls back to onClose when Cancel has no onCancel provided', () => {
    const onClose = vi.fn();
    renderModal({ onClose, onCancel: undefined });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
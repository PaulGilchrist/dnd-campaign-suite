// @maintained-by-ai 2026-12-13
// Staged-damage guard seam (hit-popup-backdrop-void-guard, 2026-11-11; the
// shared-Popup dismissal law of 2026-11-16 routes dismissable={!showsOwnDone}
// exactly at this face). While a HIT popup stages Done-gated damage, the shared
// Popup is marked dismissable={false}: backdrop AND Escape stay inert, the
// footer Done is suppressed, and Done (apply) + Cancel attack (honest
// attack_cancelled row, zero damage, plus the attack-staged-cancelled chain
// signal) are the ONLY exits — a stray click or key can never silently void the
// staged damage. Every OTHER face (plain hits, auto-misses, string refusals)
// rides the modal-family law: Escape/pure-backdrop route to the same
// close-only handler Done already uses, and the "click to dismiss" hint is TRUE.
//
// Coverage split — do NOT duplicate here:
//   • popup.test.jsx — shared Popup dismissal mechanics (drag guard, both
//     Escape lanes, guarded-face inertness) with the hook driven directly.
//   • close-behavior — Done dispatch payloads and damage-type choices.
//   • footer-button-names — byte-exact footer labels via exact-name locators.
// This file pins only the AttackResultPopup WIRING: which faces are guarded,
// the honest Cancel row + its chain event, dismiss-hint honesty, and the
// pure-close routing of every dismiss-safe face.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AttackResultPopup from './AttackResultPopup.jsx';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  // :1124 DRL gate: FeatureTriggerButtons live-reads darkOnesLuckUses (null = no bucket → no offer row)
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

const AUTO_DAMAGE = { name: 'Scimitar', formula: '1d6 + 2', damageType: 'Slashing', source: 'Goblin 1', targetName: 'Wild_Sage_Druid' };
const STRING_REFUSAL = '<div class="mc-no-target-refusal"><h3>No Target</h3><p>No attack rolled, nothing spent.</p></div>';

function attackPopup(overrides = {}) {
  return {
    name: 'Scimitar',
    type: 'd20',
    rollType: 'attack',
    rolls: [18],
    bonus: 3,
    hit: true,
    ...overrides,
  };
}

let onClose = null;

function renderPopup(popupHtml, props = {}) {
  onClose = vi.fn();
  return render(
    <AttackResultPopup
      popupHtml={popupHtml}
      onClose={onClose}
      campaignName="test-campaign"
      attackerName="Goblin 1"
      setPopupHtml={vi.fn()}
      {...props}
    />
  );
}

const overlayEl = () => screen.getByTestId('popup-overlay');
const panelEl = () => overlayEl().querySelector('.popup-modal');

// Real-browser gestures: a backdrop dismissal is mousedown+click on the overlay;
// Escape is a keydown inside the panel (where the shared handler listens).
const dismissVia = {
  backdrop: () => { fireEvent.mouseDown(overlayEl()); fireEvent.click(overlayEl()); },
  escape: () => { fireEvent.keyDown(panelEl(), { key: 'Escape' }); },
};

let captured = [];
let chainCancelled = [];
let removeCapture = null;

beforeEach(() => {
  vi.clearAllMocks();
  captured = [];
  chainCancelled = [];
  const onRollDone = (e) => captured.push(e.detail);
  const onChainCancel = (e) => chainCancelled.push(e.detail);
  window.addEventListener('dice-roll-done', onRollDone);
  window.addEventListener('attack-staged-cancelled', onChainCancel);
  removeCapture = () => {
    window.removeEventListener('dice-roll-done', onRollDone);
    window.removeEventListener('attack-staged-cancelled', onChainCancel);
  };
});

afterEach(() => {
  removeCapture();
  removeCapture = null;
});

describe('AttackResultPopup staged-damage guard', () => {
  it.each([
    { via: 'backdrop', label: 'a backdrop click' },
    { via: 'escape', label: 'an Escape press' },
  ])('staged face stays inert on $label: popup stays open with both exits, nothing dispatched or logged — and Done still commits afterwards', ({ via }) => {
    renderPopup(attackPopup({ autoDamage: AUTO_DAMAGE }));

    dismissVia[via]();

    // Inert: no close, no dispatch, no log row — the staged damage was not voided.
    expect(onClose).not.toHaveBeenCalled();
    expect(captured).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
    // The popup is still fully mounted with both honest exits.
    expect(screen.getByRole('button', { name: /Done/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cancel attack/i })).toBeInTheDocument();

    // Recovery: Done still applies the staged damage exactly once, then closes.
    fireEvent.click(screen.getByRole('button', { name: /Done/i }));
    expect(captured).toHaveLength(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Cancel attack logs the honest attack_cancelled row (naming attack + target), fires the chain-cancel signal, and closes with zero damage dispatch', () => {
    renderPopup(attackPopup({ autoDamage: AUTO_DAMAGE }));

    fireEvent.click(screen.getByRole('button', { name: /Cancel attack/i }));

    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe('test-campaign');
    expect(entry).toMatchObject({
      type: 'automation',
      automationType: 'attack_cancelled',
      reason: 'staged_damage_cancelled',
      characterName: 'Goblin 1',
      abilityName: 'Scimitar',
    });
    expect(entry.description).toContain('Scimitar');
    expect(entry.description).toContain('Wild_Sage_Druid');
    // The Extra Attack chain watcher's cancel signal rides the honest names —
    // this is the emitter half of the contract (the watcher half is pinned in
    // useExtraAttackChain.test.jsx, which dispatches the event synthetically).
    expect(chainCancelled).toEqual([{ characterName: 'Goblin 1', attackName: 'Scimitar' }]);
    // Zero damage applied — nothing rides the dice-roll-done lane.
    expect(captured).toHaveLength(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the "click to dismiss" hint mirrors the guard: absent on the staged face (it would lie), present on a dismiss-safe face', () => {
    const { unmount } = renderPopup(attackPopup({ autoDamage: AUTO_DAMAGE }));
    expect(screen.queryByText('click to dismiss')).not.toBeInTheDocument();
    unmount();

    renderPopup(attackPopup());
    expect(screen.getByText('click to dismiss')).toBeInTheDocument();
  });

  // Every face with nothing pending shows the Cancel-free, dismissable chrome:
  // all three exits route to the SAME close-only handler Done uses — one close,
  // zero dispatches, zero log rows, and no Cancel row anywhere.
  const DISMISS_FACES = [
    { face: 'plain hit', popup: () => attackPopup() },
    { face: 'auto-miss carrying autoDamage', popup: () => attackPopup({ rolls: [1], hit: false, isAutoMiss: true, autoDamage: AUTO_DAMAGE }) },
    { face: 'string refusal', popup: () => STRING_REFUSAL },
  ];
  const DISMISS_EXITS = [
    { exit: 'footer Done', run: () => fireEvent.click(screen.getByRole('button', { name: /Done/i })) },
    { exit: 'Escape', run: dismissVia.escape },
    { exit: 'backdrop click', run: dismissVia.backdrop },
  ];

  describe.each(DISMISS_FACES)('dismiss-safe face: $face', ({ popup }) => {
    it.each(DISMISS_EXITS)('$exit closes exactly once with zero dispatch, zero log rows, no Cancel row', ({ run }) => {
      renderPopup(popup());

      run();

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(captured).toHaveLength(0);
      expect(addEntry).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: /Cancel attack/i })).not.toBeInTheDocument();
    });
  });
});
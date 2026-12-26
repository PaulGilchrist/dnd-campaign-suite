// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Close-behavior seam: AttackResultPopup owns WHICH close control the popup shows
// and WHAT each close path does. The contract is behavioral:
//   • auto-damage hit  → DiceRollResult's own Done is the ONLY close control
//     (the footer close is suppressed), nothing is dispatched until the click,
//     and the click dispatches dice-roll-done exactly once with the autoDamage
//     payload unmodified — the isCrit channel rides through intact — then closes.
//   • damage-type choices act as the Done click, merging the chosen type into the
//     autoDamage payload before dispatch.
//   • offer clicks (Boon) never close the popup or dispatch: a conversion alone
//     must never apply the staged damage — only Done pays out.
// The popup is fully synchronous: no timers, no clock.
// Deliberately NOT repeated here (sibling files own those seams):
//   • staged-cancel       — dismiss-safe faces (plain hit/miss, auto-miss, string)
//                           close via footer Done with zero dispatch; guard wiring.
//   • footer-button-names — byte-exact Done/Cancel labels; non-staged footer Done.
//   • ma1363-...          — charge-offer coexistence; miss-with-autoDamage Done.
//   • stroke-of-luck-crit — Done after a miss→hit conversion pays the converted
//                           hit (isCrit channels).
//   • stroke-of-luck      — offer visibility + click routing.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AttackResultPopup from './AttackResultPopup.jsx';

// ── Mock dependencies ──
// Network/SSE boundaries only (store + log); rendering of DiceRollResult and the
// boon-locked consult stay real so the popup seam is exercised end to end.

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

// ── Fixtures ──

const AUTO_DAMAGE = { name: 'Test Attack', formula: '1d8 + 3', damageType: 'Force', source: 'PlayerOne' };

function attackPopup(overrides = {}) {
  return {
    name: 'Test Attack',
    type: 'd20',
    rollType: 'attack',
    rolls: [18],
    bonus: 3,
    hit: true,
    ...overrides,
  };
}

// ── Helpers ──

let onClose = null;

function renderPopup(popupHtml, props = {}) {
  onClose = vi.fn();
  return render(
    <AttackResultPopup
      popupHtml={popupHtml}
      onClose={onClose}
      campaignName="test-campaign"
      attackerName="PlayerOne"
      setPopupHtml={vi.fn()}
      {...props}
    />
  );
}

let captured = [];
let removeCapture = null;

function clickDone() {
  fireEvent.click(screen.getByRole('button', { name: /Done/i }));
}

// ── Tests ──

describe('AttackResultPopup close behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    captured = [];
    const handler = (e) => captured.push(e.detail);
    window.addEventListener('dice-roll-done', handler);
    removeCapture = () => window.removeEventListener('dice-roll-done', handler);
  });

  afterEach(() => {
    removeCapture();
    removeCapture = null;
  });

  // ── Auto-damage hit: the popup's own Done dispatches, then closes ──

  it('staged hit: exactly one Done (footer close suppressed) and zero dispatch until clicked — then one dice-roll-done with the payload unmodified and the isCrit channel intact, then one close', () => {
    renderPopup(attackPopup({ autoDamage: AUTO_DAMAGE, isCrit: true }));

    // One Done means DiceRollResult's action button replaced the footer close —
    // a regression in showCloseButton={!showsOwnDone} would render a second Done.
    // Staged damage is Done-gated: rendering alone must never pay it out.
    expect(screen.getAllByRole('button', { name: /Done/i })).toHaveLength(1);
    expect(captured).toHaveLength(0);

    clickDone();

    expect(captured).toHaveLength(1);
    expect(captured[0]).toEqual({ autoDamage: AUTO_DAMAGE, isCrit: true, hit: true });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a damage-type choice acts as the Done click, merging the chosen type into the payload', () => {
    renderPopup(attackPopup({
      autoDamage: { ...AUTO_DAMAGE, damageTypeChoices: ['Piercing', 'Radiant'] },
    }));

    fireEvent.click(screen.getByRole('button', { name: 'Radiant' }));

    expect(captured).toHaveLength(1);
    // Chosen type overrides the base type; formula/name/source ride along unchanged
    // (damageTypeChoices is carried through the spread — transport metadata only).
    expect(captured[0].autoDamage).toMatchObject({ ...AUTO_DAMAGE, damageType: 'Radiant' });
    expect(captured[0].hit).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Offer clicks pay nothing: a conversion alone never applies staged damage ──

  it('the boon click on a popup carrying staged damage neither closes nor dispatches — only Done pays out', () => {
    // Miss (boon offer live) WITH staged autoDamage: the conversion must not
    // auto-apply the damage. The Done-after-conversion payout leg is pinned by
    // the stroke-of-luck-crit sibling (boon twin, isCrit:undefined).
    renderPopup(attackPopup({ rolls: [3], hit: false, autoDamage: AUTO_DAMAGE, autoRerollForAttack: true }));

    fireEvent.click(screen.getByRole('button', { name: /Boon of Combat Prowess/i }));

    expect(onClose).not.toHaveBeenCalled();
    expect(captured).toHaveLength(0);
  });
});
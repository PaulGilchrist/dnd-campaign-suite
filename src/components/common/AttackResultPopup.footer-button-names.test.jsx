// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// RZ 2026-11-18 backlog (popup-footer leading-space family): the staged-HIT
// `.popup-modal` footer leaves must be BYTE-EXACT — the Done button's label is
// ONE expression child after the icon (DiceRollResult:36, OA-chip precedent),
// so raw `JSON.stringify(textContent)` reads '"Done"' — no icon-adjacent
// leading space for strict-text harnesses to trip over — and the icon gap
// stays CSS-owned (.dice-roll-done-btn i margin-right). The Cancel attack row
// was already byte-exact and stays untouched. The role matcher TRIMS names,
// so the exact-name pin alone cannot guard this — raw textContent is the
// anchor; the exact-name locators additionally pin "exactly one, resolves
// first-try" (getByRole throws on zero or multiple matches).
//
// Trim pass (2026-12-24) — this file owns ONLY the byte-exact footer-label
// family + the Done event-only-payout boundary. Sibling files own the
// adjacent seams (deliberately NOT repeated here):
//   • close-behavior — Done dispatch payload (isCrit:true ride-through) and
//                       damage-type-choice merge.
//   • ma1363 / stroke-of-luck-crit — the isCrit:undefined byte-identical
//                       payload legs (data-derived fixture / Boon twin).
//   • staged-cancel — Cancel attack's honest attack_cancelled row + chain
//                       signal (strictly stronger than the copy removed here),
//                       and the dismiss-safe faces' footer-Done close legs
//                       (one close, zero dispatch, zero log rows, no Cancel
//                       row) — the non-staged Done's click leg was removed as
//                       its duplicate.
// Removed as duplicates: the exact-name-count test (folded into the label
// test) and the Cancel-row behavior test (owned by staged-cancel).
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

const AUTO_DAMAGE = { name: 'Glaive', formula: '1d10 + 3', damageType: 'Slashing', source: 'EvasiveFighter', targetName: 'War_Cleric' };

function stagedHit(overrides = {}) {
  return {
    name: 'Glaive',
    type: 'd20',
    rollType: 'attack',
    rolls: [18],
    bonus: 9,
    hit: true,
    ...overrides,
  };
}

let onClose = null;
let captured = [];
let removeCapture = null;

function renderPopup(popupHtml) {
  return render(
    <AttackResultPopup
      popupHtml={popupHtml}
      onClose={onClose}
      campaignName="test-campaign"
      attackerName="EvasiveFighter"
      setPopupHtml={vi.fn()}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  onClose = vi.fn();
  captured = [];
  const handler = (e) => captured.push(e.detail);
  window.addEventListener('dice-roll-done', handler);
  removeCapture = () => window.removeEventListener('dice-roll-done', handler);
});

afterEach(() => {
  removeCapture();
  removeCapture = null;
});

describe('staged-HIT popup footer leaves are byte-exact', () => {
  it('raw textContent: Done is "Done" (no icon-adjacent leading space), Cancel attack is "Cancel attack" — and both exact-name locators resolve first-try', () => {
    renderPopup(stagedHit({ autoDamage: AUTO_DAMAGE }));

    const modal = screen.getByTestId('popup-overlay').querySelector('.popup-modal');
    const labels = [...modal.querySelectorAll('button')].map((b) => JSON.stringify(b.textContent));
    // The whole footer family is byte-exact: no '" Done"'-shaped leaf.
    expect(labels).toContain('"Done"');
    expect(labels).toContain('"Cancel attack"');
    expect(labels.filter((t) => t.includes('Done'))).toEqual(['"Done"']);

    // Exact accessible names resolve first-try, exactly one each (getByRole
    // throws on zero or multiple matches).
    const done = screen.getByRole('button', { name: 'Done', exact: true });
    expect(screen.getByRole('button', { name: 'Cancel attack', exact: true })).toBeInTheDocument();

    // The icon child is still there (the gap is CSS-owned, not markup text).
    expect(done).toHaveClass('dice-roll-reroll-btn', 'dice-roll-done-btn');
    expect(done.querySelector('i.fa-solid.fa-check')).not.toBeNull();
  });

  it('Done pressed via the exact-name locator pays out event-only: exactly one dice-roll-done, one close — and zero log rows', () => {
    renderPopup(stagedHit({ autoDamage: AUTO_DAMAGE }));

    fireEvent.click(screen.getByRole('button', { name: 'Done', exact: true }));

    expect(captured).toHaveLength(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    // The payout is the event lane alone — the popup itself writes no log row
    // (the downstream damage applier owns logging). Payload shape is owned by
    // close-behavior (isCrit:true) and ma1363/stroke-of-luck-crit (isCrit:undefined).
    expect(addEntry).not.toHaveBeenCalled();
  });
});

describe('non-staged footer Done (popup.jsx close row, no icon) stays byte-exact', () => {
  it('plain hit face footer: raw textContent is exactly "Done"', () => {
    renderPopup(stagedHit());

    const done = screen.getByRole('button', { name: 'Done', exact: true });
    expect(done).toHaveClass('popup-close-btn');
    expect(JSON.stringify(done.textContent)).toBe('"Done"');
  });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1363: Quaggoth Claw Bloodied variant — the unpicked-Done leg at the REAL
// popup seam (AttackResultPopup → dice-roll-done event). The HIT popup shows
// BOTH the Bloodied offer buttons (MA-0007 seam) and the auto-damage Done;
// pressing Done without adjudicating dispatches ONLY the base formula — the 2d6
// Bloodied bonus leg is a separate modal-resolved roll (conditional_damage_granted),
// so every Done is base-only by construction (additive seam, MA-1160 frame).
// Fixtures are built from the REAL public/data/monsters.json quaggoth row, so a
// data edit that drops or reshapes the Bloodied clause breaks the label-locked
// queries here, not in play.
//
// Trim pass (2026-12-24) — sibling files own the adjacent seams:
//   • encounter/MonsterCardModal.ma1363-... owns the disk-row data lock (full
//     conditional_damage identity + key placement + prose anchor + full
//     buildChargeBonusOffer identity) — the standalone data-lock test here was
//     removed as a duplicate.
//   • char-sheet/DiceRollResult.charge-bonus.test.jsx is the lane owner for the
//     offer gate (hit-only), resolved receipts, and button→callback mapping —
//     the decline-routing and resolved-receipt tests here were removed as
//     duplicates of it.
//   • close-behavior explicitly delegates "charge-offer coexistence; miss-with-
//     autoDamage Done" to this file — both legs are pinned below.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import AttackResultPopup from './AttackResultPopup.jsx';
import { buildChargeBonusOffer } from '../encounter/MonsterCardHelpers.js';

// ── Mock dependencies ──
// Network/SSE boundaries only (store + log), at the paths the component itself
// imports (../../ from src/components/common — ../ mocks nothing and silently
// loads the real store/log). DiceRollResult and the offer render stay real.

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

// ── Fixtures (real quaggoth Claw data) ──

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const CLAW = monsters.find((m) => m.index === 'quaggoth').actions.find((a) => a.name === 'Claw');
const OFFER = buildChargeBonusOffer(CLAW, 'Claw');

// Auto-damage payload shaped as the modal's rollAttack ctx would forward it —
// formula/type derived from the disk row so the popup tests pin popup BEHAVIOR,
// while the encounter ma1363 sibling remains the data lock.
const AUTO_DAMAGE = {
  name: 'Claw',
  formula: CLAW.damage_dice_primary,
  damageType: CLAW.damage_type_primary,
  source: 'Quaggoth 1',
};

function clawPopupHtml(overrides = {}) {
  return {
    name: 'Claw',
    type: 'd20',
    rollType: 'attack',
    rolls: [16],
    bonus: 5,
    targetName: 'Bandit 1',
    targetAc: 12,
    hit: true,
    autoDamage: AUTO_DAMAGE,
    chargeBonusOffer: OFFER,
    ...overrides,
  };
}

// ── Helpers ──

function renderPopup(popupHtml, callbacks = {}) {
  return render(
    <AttackResultPopup
      popupHtml={popupHtml}
      onClose={vi.fn()}
      campaignName="test-campaign"
      attackerName="Quaggoth 1"
      setPopupHtml={vi.fn()}
      {...callbacks}
    />
  );
}

const acceptOffer = () => fireEvent.click(screen.getByRole('button', { name: /Bloodied: \+2d6 Slashing\?/ }));
const clickDone = () => fireEvent.click(screen.getByRole('button', { name: /Done/i }));

// Every dice-roll-done detail captured during the test; pinned to length so a
// double-dispatch or an early auto-dispatch fails loudly, not silently.
let dispatches = [];
let removeCapture = null;

beforeEach(() => {
  vi.clearAllMocks();
  dispatches = [];
  const handler = (e) => dispatches.push(e.detail);
  window.addEventListener('dice-roll-done', handler);
  removeCapture = () => window.removeEventListener('dice-roll-done', handler);
});

afterEach(() => {
  removeCapture();
  removeCapture = null;
});

// ── Tests ──

describe('MA-1363 Quaggoth Claw popup: Bloodied offer coexists with Done', () => {
  it('HIT renders accept, decline, and exactly one Done — and dispatches nothing until acted on', () => {
    renderPopup(clawPopupHtml());

    // The label-locked queries double as the data lock: if the Bloodied clause
    // drops from the disk row, buildChargeBonusOffer yields no offer and these
    // fail. Exactly one Done: the offer must not steal or duplicate the
    // auto-damage close (DiceRollResult's own Done replaces the footer close).
    expect(screen.getByRole('button', { name: /Bloodied: \+2d6 Slashing\?/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /No charge \(base damage only\)/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Done/i })).toHaveLength(1);
    expect(dispatches).toHaveLength(0);
  });

  it('MISS carrying staged damage: Done closes without dispatching', () => {
    // close-behavior delegates this leg here: a miss popup that still carries
    // autoDamage must never pay it out — Done is close-only. (The offer gate
    // itself is owned by the DiceRollResult.charge-bonus lane owner.)
    const onClose = vi.fn();
    renderPopup(clawPopupHtml({ hit: false, rolls: [4] }), { onClose });

    clickDone();
    expect(dispatches).toHaveLength(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Done without adjudicating dispatches exactly one base payload, never the 2d6 leg, then closes', () => {
    const onClose = vi.fn();
    renderPopup(clawPopupHtml(), { onClose });

    clickDone();

    expect(dispatches).toHaveLength(1);
    expect(dispatches[0]).toEqual({ autoDamage: AUTO_DAMAGE, isCrit: undefined, hit: true });
    expect(JSON.stringify(dispatches[0])).not.toMatch(/2d6/);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('accept routes out through onChargeBonus once — no close, no dispatch — and Done after accepting still pays base-only', () => {
    const onChargeBonus = vi.fn();
    const onClose = vi.fn();
    renderPopup(clawPopupHtml(), { onChargeBonus, onClose });

    acceptOffer();
    // The accept routes to the host, which resolves the 2d6 leg in its own
    // modal; the popup itself pays nothing and closes nothing.
    expect(onChargeBonus).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(dispatches).toHaveLength(0);

    clickDone();
    expect(dispatches).toHaveLength(1);
    expect(dispatches[0].autoDamage).toEqual(AUTO_DAMAGE);
    expect(JSON.stringify(dispatches[0])).not.toMatch(/2d6/);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
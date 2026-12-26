// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Stroke-of-luck seam: two popup-owned behaviors —
//   1. A converted attack pays out EXACTLY ONCE: the popup threads hit=true
//      into DiceRollResult after any miss→hit conversion, so the unused
//      second offer unmounts and can never route a second spend through the
//      shared host callback. The routed featureKey is exact ("strokeOfLuck"
//      charges the host's Stroke-of-Luck resource, never the boon's) and a
//      conversion alone never closes the popup.
//   2. No converter is offered on a HITTING attack — the only end-to-end pin
//      of the Boon offer's `!hit` gate (CLA-339 pins the Stroke side only).
// Deliberately NOT repeated here (sibling files own those seams):
//   • DiceRollResult.stroke-of-luck — CLA-339 offer gates (failed-only offers,
//     hidden on successes/crits/auto-misses) + exact-arg identity of both keys.
//   • DiceRollResult.boon-of-combat-prowess — boon offer on a miss + the
//     standalone miss→hit flip; DiceRollResult.interactive — the
//     "20 (Stroke of Luck)" face + result row.
//   • rendering       — popup hit-override flip (boon), FT-007 round latch,
//                       boon featureKey routing at the popup seam.
//   • close-behavior  — Done paths + dice-roll-done dispatch after conversion.
//   • stroke-of-luck-crit — 2024 stroke nat-20 crit channel + Done isCrit.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AttackResultPopup from './AttackResultPopup.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

// ── Mock dependencies ──
// Network/SSE boundaries only (store + log); the sanitizer passthrough keeps
// the string branch inert. DiceRollResult and the FT-007 latch consult stay
// real so offers are exercised end to end at the popup seam.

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
// 3 + 3 = 6 vs AC 15 → MISS. Target fields are REQUIRED for this seam:
// without targetName/rollType the ✓/✗ outcome line never renders, so the
// popup's miss→hit override would be unobservable.

const CAMPAIGN = 'test-campaign';

function missPopup(overrides = {}) {
  return {
    name: 'Test Attack',
    type: 'd20',
    rollType: 'attack',
    rolls: [3],
    bonus: 3,
    targetName: 'Goblin',
    targetAc: 15,
    hit: false,
    ...overrides,
  };
}

function renderPopup(popupHtml, props = {}) {
  return render(
    <AttackResultPopup
      popupHtml={popupHtml}
      onClose={vi.fn()}
      campaignName={CAMPAIGN}
      attackerName="PlayerOne"
      setPopupHtml={vi.fn()}
      {...props}
    />
  );
}

const strokeButton = () => screen.queryByRole('button', { name: /^Stroke of Luck$/i });
const boonButton = () => screen.queryByRole('button', { name: /Boon of Combat Prowess/i });

// ── Tests ──

describe('AttackResultPopup — miss-to-hit offers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null); // FT-007 latch: boon never spent this round
  });

  it('offers no converter on a hitting attack even when both flags are set', () => {
    // rolls 18 + 3 = 21 vs AC 15 — a numerically consistent hit so the
    // popup's own recompute also reports HIT (offers gate on failure).
    // The Boon side is the load-bearing pin here: no sibling file verifies
    // the boon offer's !hit gate; CLA-339 covers the Stroke side only.
    renderPopup(missPopup({ rolls: [18], hit: true, strokeOfLuck: true, autoRerollForAttack: true }));

    expect(strokeButton()).not.toBeInTheDocument();
    expect(boonButton()).not.toBeInTheDocument();
  });

  it('a Stroke of Luck conversion consumes the attack: charged exactly "strokeOfLuck" once, popup stays open, and the Boon offer can never route a second spend', () => {
    const onStrokeOfLuck = vi.fn();
    const onClose = vi.fn();
    renderPopup(missPopup({ strokeOfLuck: true, autoRerollForAttack: true }), { onStrokeOfLuck, onClose });

    // Non-vacuity precondition: BOTH converters are offered on the miss —
    // a popup that never offered Boon would pass the consumption checks
    // below trivially.
    expect(strokeButton()).toBeInTheDocument();
    expect(boonButton()).toBeInTheDocument();

    fireEvent.click(strokeButton());

    // If the popup ever stops overriding hit, the Boon offer survives — try
    // the double-spend (the real defect to catch); the count assertion below
    // fails if a second spend routed.
    if (boonButton()) fireEvent.click(boonButton());

    // The featureKey is the popup's contract: it tells the host which
    // resource to charge. A generic (once) assertion would pass if the
    // popup mislabeled the spend as the boon.
    expect(onStrokeOfLuck).toHaveBeenCalledTimes(1);
    expect(onStrokeOfLuck).toHaveBeenCalledWith('strokeOfLuck');
    // A conversion alone never closes the popup — only Done pays out.
    expect(onClose).not.toHaveBeenCalled();
    // The consumed attack: the unused second offer is unmounted.
    expect(boonButton()).not.toBeInTheDocument();
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:08:36
// Regression pin for bug-hand-of-healing-modal-overstates-restored-hp: the
// result modal used to render the pre-clamp roll total (payload.healAmount) as
// "N HP restored" even when its own ability_use audit row said
// "(Already at full HP)". THIS lane owns the zero-clamp honesty face: the
// clamped line must disclose the raw operand sum ONLY as "N rolled", the
// "HP restored" token is actualHeal-only, and at zero the Already-at-full-HP
// annotation must mirror the audit row. Owned elsewhere, never restated here:
// the clamped NON-zero annotation (pre-heal HP, cap arithmetic) and the
// unclamped reconciliation — .clamp-disclosure.test.jsx; unclamped operand
// faces (multi-die join, bonus rendering) — HandOfHealingModal.test.jsx.
// Mock set mirrors HandOfHealingModal.cla159.test.jsx.
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import HandOfHealingModal from './HandOfHealingModal.jsx';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => []),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null), // display-echo subscription seam (return value unused by the heal modals)
}));

vi.mock('../../../../services/ui/utils.js', () => ({
  default: { getName: (n) => (n || '').trim() },
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

// Exactly the live repro face: 1d12 + 7 + 2 rolled 7 (+9 bonuses) on an
// at-max 112/112 target — roll sum 16, actualHeal 0.
const liveReproProps = {
  healName: 'Hand of Healing',
  monkName: 'Disciplined_Monk',
  campaignName: 'test-campaign',
  pending: false,
  targetName: 'EvasiveFighter',
  formula: '1d12 + 7 + 2',
  rolls: [7],
  bonus: 9,
  healAmount: 16,
  actualHeal: 0,
  targetCurrentHp: 112,
  targetMaxHp: 112,
  hasPhysiciansTouch: false,
  onClose: vi.fn(),
};

function totalText() {
  return document.querySelector('.healing-total').textContent;
}

describe('HandOfHealingModal honest HP-restored copy', () => {
  it('discloses the raw roll as "rolled", caps to 0 with the Already-at-full-HP annotation, and never names the roll sum restored', () => {
    render(<HandOfHealingModal {...liveReproProps} />);

    // Exact line byte-for-byte: the raw 16 is named ONLY as the roll, and the
    // restored token is the clamped actualHeal (0) with the audit-row's
    // annotation — the two subsumed fragment probes were retired in the
    // 2026-12-26 pass; the exact match pins them (and everything else) alike.
    expect(totalText()).toBe(' = 16 rolled \u2014 capped at 0 HP restored (Already at full HP)');
    // The single applied number the player reads is the clamped 0, never 16.
    expect(document.querySelector('.healing-total strong').textContent).toBe('0');
    // The original bug verbatim: the pre-clamp sum rendered as "16 HP restored".
    expect(totalText()).not.toContain('16 HP restored');
  });
});

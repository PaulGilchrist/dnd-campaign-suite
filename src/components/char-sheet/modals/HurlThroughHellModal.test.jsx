// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * HurlThroughHellModal — base lane: the info screen's four ternary arms (each a
 * DISTINCT branch: hasUse, needsPactSlot, then the recharge/non-recharge sub-arms),
 * each with its exact note bytes and every other arm's note provably absent — the
 * suite's ONLY pin of the exact arm-note bytes (-branches pins note presence only)
 * — plus the backdrop's no-close contract and the two confirm-chain guards no
 * sibling reaches: the same-tick double-press ref latch (which also carries the
 * live-round witness: the latch stamps getCurrentCombatRound's return at confirm
 * time, discriminating a hardcoded-round refactor) and the refused-press RE-ARM
 * (a null roll must not consume the latch — the next press fires the chain
 * exactly once, #510-#512; the single-press refusal census itself is
 * -branches :710-729's).
 *
 * Sibling ownership (do not duplicate here):
 * - -branches.test.jsx — byte-exact ledgers + ordered 4-arg write censuses (incl.
 *   the trigger row's promptId), pact-spend arithmetic, the FULL single-press
 *   refusal censuses with their byte-exact console.error messages (null roll
 *   :710-729, corrupt slot cell :453), promptId guard, listener lifecycle, null
 *   interim stage, and the synchronous info-face swap (flag 10, :794).
 * - .resultScreen.test.jsx — result copy + Done-on-result click; its Done-count
 *   assertion indirectly pins "confirm never closes" (a confirm-time onClose would
 *   make the Done click the SECOND call).
 * - .saveResults.test.jsx — save-resolution side effects (ledgers, damage routing,
 *   popup detail, the EXACT addExpiration payload).
 * - .save-dismissed.test.jsx — dismissed-arm copy + dismiss hygiene.
 *
 * Trim 2026-12-24 (8 cases → 7): the end-to-end confirm→save-resolve→Done test was
 * REMOVED as redundant — every leg is sibling-owned (branches :517 write census +
 * :823 synchronous CTA removal; resultScreen's Done affordance after resolution).
 * Its two unique witnesses folded into the double-press test: the round-7 live-round
 * latch stamp (≠ baseline 5) and onClose-not-called while the save waits. The
 * refused-press test dropped the console.error byte-exact pin (branches :753 owns
 * it; the spy stays for output hygiene) and the interim addEntry census (the final
 * ×1 discriminates the same latch-placement mutant).
 *
 * Trim 2026-12-26 (case count unchanged): the refused-press test dropped its
 * first-press refusal assertions (zero writes, info face intact) — they overlap
 * -branches :710-729's single-press null-roll census, per that lane's own header
 * recommendation (:98-99: base owns re-armability, branches owns the census).
 * What remains is the unique leg: after a refused press 1, a live press 2 must
 * fire the chain exactly once — the final census ×2/×1 discriminates a stamp or
 * latch moved before the roll gate (swallowed press 2 ⇒ ×0/×0; un-stamped latch
 * ⇒ double-commit).
 *
 * Method: no Date.now freeze (no stamped outlet pinned here — -branches owns those);
 * zero timers — mocked services resolve on microtasks, so bounded act(async) flushes
 * replace polling waitFor. The component registers its own window listeners for
 * save-result/save-dismissed (:418-419), not through the mocked createSaveListener —
 * base no longer dispatches save events at all (resolution is the siblings'). Module
 * mocks sever the service dependency graph; not every mocked key is exercised on
 * base's paths (applyDamageToTarget and addExpiration are never called here — no
 * failed save exists in this lane), and writeTargetEffectsBucket is intentionally
 * unmocked (never reached for the same reason). useOverlayEntranceFocus imports
 * unmocked (pure DOM focus hook, jsdom-safe). beforeEach clearAllMocks +
 * re-baseline of getCurrentCombatRound (a mockReturnValue override would persist).
 */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import HurlThroughHellModal from './HurlThroughHellModal.jsx';

// ── Mocked modules ──

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may now import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  createSaveListener: vi.fn(() => ({ promptId: 'test-prompt-id-123' })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(() => ({ finalDamage: 22 })),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin1', type: 'npc' },
      { name: 'Orc Warrior', type: 'npc', monsterType: 'fiend' },
      { name: 'Elf Mage', type: 'player' },
    ],
  })),
  getCurrentCombatRound: vi.fn(() => 5),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 22, rolls: [15, 7] })),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as logService from '../../../services/ui/logService.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as savePrompt from '../../../services/automation/common/savePrompt.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';

// ── Fixtures ──

function makeProps(overrides = {}) {
  return {
    action: { name: 'Hurl Through Hell' },
    playerStats: { name: 'Throg', level: 15 },
    campaignName: 'test-campaign',
    targetName: 'Goblin1',
    saveType: 'WIS',
    saveDc: 16,
    damageType: 'Psychic',
    damageExpression: '4d10',
    damageTotal: 22,
    currentUses: 0,
    maxUses: 3,
    pactMagicRecharge: false,
    pactSlotLevel: 0,
    pactSlotsAvailable: 0,
    onClose: vi.fn(),
    ...overrides,
  };
}

// The double-press test overrides the live round; re-baseline the default every test
// so call censuses and the not-called witnesses start clean (clearAllMocks keeps the
// factory implementations but a mockReturnValue override would persist).
beforeEach(() => {
  vi.clearAllMocks();
  combatData.getCurrentCombatRound.mockReturnValue(5);
});

// ── Tests ──

const LONG_NOTE = 'No uses remaining. Recharges on a Long Rest, or expend a Pact Magic spell slot to use Hurl Through Hell. No Pact Magic slots available.';
const ARM_NOTES = [
  'Uses available: 2 / 3 (Long Rest).',
  'Cost: Expend a Pact Magic spell slot (level 2) to use Hurl Through Hell.',
  LONG_NOTE,
  'No uses remaining. Recharges on a Long Rest.',
];

describe('HurlThroughHellModal', () => {
  // ── Info screen: every ternary arm renders its exact note, every other arm's note
  // is provably absent, and the right close button closes exactly once WITHOUT any
  // side effects (zero-action witness: writers untouched) ──

  it.each([
    {
      case: 'uses available',
      props: { currentUses: 1, maxUses: 3 },
      note: 'Uses available: 2 / 3 (Long Rest).',
      actionable: true,
    },
    {
      case: 'no uses, Pact slot available',
      props: { currentUses: 3, maxUses: 3, pactMagicRecharge: true, pactSlotLevel: 2, pactSlotsAvailable: true },
      note: 'Cost: Expend a Pact Magic spell slot (level 2) to use Hurl Through Hell.',
      actionable: true,
    },
    {
      case: 'exhausted, recharge feature but no Pact slots',
      props: { currentUses: 3, maxUses: 3, pactMagicRecharge: true, pactSlotsAvailable: false },
      note: LONG_NOTE,
      actionable: false,
    },
    {
      case: 'exhausted, non-recharge feature',
      props: { currentUses: 3, maxUses: 3, pactMagicRecharge: false },
      note: 'No uses remaining. Recharges on a Long Rest.',
      actionable: false,
    },
  ])('$case: rules copy, exact note, $actionable arm buttons, close once, no side effects', ({ props: overrides, note, actionable }) => {
    const props = makeProps(overrides);
    render(<HurlThroughHellModal {...props} />);

    // Shared rules copy — present on every arm.
    expect(screen.getByText(/disappears and hurtles through a nightmare landscape/)).toBeInTheDocument();
    expect(screen.getByText(/At the end of your next turn.*returns/)).toBeInTheDocument();
    expect(screen.getByText('Goblin1')).toBeInTheDocument();
    expect(screen.getByText('WIS')).toBeInTheDocument();
    expect(screen.getByText(/DC 16/)).toBeInTheDocument();
    expect(screen.getByText('22 Psychic damage')).toBeInTheDocument();
    expect(screen.getByText('Incapacitated')).toBeInTheDocument();

    // Arm-specific note — every other arm's note must be provably absent
    // (falsifies branch swaps in either direction).
    ARM_NOTES.forEach((armNote) => {
      expect(!!screen.queryByText(armNote)).toBe(armNote === note);
    });

    const rollBtn = screen.queryByRole('button', { name: /Hurl Through Hell/ });
    const cancelBtn = screen.queryByRole('button', { name: 'Cancel' });
    const doneBtn = screen.queryByRole('button', { name: 'Done' });
    expect(!!rollBtn).toBe(actionable);
    expect(!!cancelBtn).toBe(actionable);
    expect(!!doneBtn).toBe(!actionable);

    fireEvent.click(actionable ? cancelBtn : doneBtn);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    // Closing is a pure close: no latch stamp, no uses increment, no log row.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  // ── Overlay ──

  it('clicking the overlay does not close the modal', () => {
    const props = makeProps();
    const { container } = render(<HurlThroughHellModal {...props} />);
    fireEvent.click(container.querySelector('.sp-overlay'));
    expect(props.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  // ── Same-tick double-press (fixpass#551 B4-FAMILY SELF-APPLY FLEET;
  // ShieldBash #481 / #511 / #519 / #521 idiom, REF-ONLY #548 WildCompanion
  // shape): the CLA-175 round-keyed stamp + setStep('result') make the VALUE
  // writes near-idempotent same-tick, but a double-press still re-fires the
  // chain — a SECOND createSaveListener arms a second save prompt + a
  // duplicate ability_use trigger row, and the save lane then double-resolves
  // (double incapacitation write + double damage + double rows downstream).
  // Raw-dispatchEvent shape (#511/#521 mutant-discriminating): the ref latch
  // is the only guard in the window — WITHOUT it the chain runs twice
  // (setRuntimeValue ×4, createSaveListener ×2, addEntry ×2). No committed
  // face survives to pin: setStep('result') batches the info face away BEFORE
  // the first await, so the modal renders null through the whole save wait —
  // the null render IS the post-flush contract (nothing left to re-click).
  it('same-tick double-press fires the chain exactly once — one save listener, one trigger row, null interim render, modal never closed', async () => {
    // Live round 7 (≠ baseline 5): the latch must stamp the round getCurrentCombatRound
    // returns at confirm time — a hardcoded-round refactor fails here. (The removed
    // end-to-end confirm test's round-7 witness, folded in by the 2026-12-24 trim;
    // the record shape + 4-arg arity stay pinned byte-exact by -branches :440/:528.)
    combatData.getCurrentCombatRound.mockReturnValue(7);
    const props = makeProps({ currentUses: 1, maxUses: 3 });
    const { container } = render(<HurlThroughHellModal {...props} />);

    // Both dispatches land synchronously (same-tick — no await between them);
    // the async act wrapper drains the mocked-resolve microtask chain so the
    // full chain census is observable.
    await act(async () => {
      const btn = screen.getByRole('button', { name: /Hurl Through Hell/ });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE chain: turnUsed + uses stamps (live round 7), one save listener,
    // one trigger row.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Throg', 'hurlThroughHellTurnUsed', { round: 7, activeCreature: 'Throg' }, 'test-campaign');
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Throg', 'hurlThroughHellUses', 2, 'test-campaign');
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'ability_use',
      abilityName: 'Hurl Through Hell',
      targetName: 'Goblin1',
      promptId: 'test-prompt-id-123',
    }));

    // No committed face survives: the modal renders null while the save waits
    // (step='result' + result===null) — the ref is the whole defense. And the
    // chain never CLOSES the modal: the player still owes a Done press on the
    // result screen (resultScreen pins the Done count — a confirm-time onClose
    // would make that count 2).
    expect(container.querySelector('.sp-modal')).toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  // Latch-placement leg (#510-#512): the fail-closed roll gate stays BEFORE
  // the stamp — the ONLY thing this test discriminates is the RE-ARM: a refused
  // activation (null roll) must not consume the latch, so the NEXT press fires
  // the chain exactly once. The single-press refusal census (loud console, zero
  // writes, info face intact) is -branches.test.jsx:710-729's — no assertions
  // on press 1 here. Move the stamp (or the latch) before the roll gate and
  // the final census breaks: swallowed press 2 ⇒ ×0/×0, un-stamped latch ⇒
  // double-commit.
  it('a refused press (null roll) does not consume the latch — the next press fires the chain exactly once', async () => {
    // Spy for output hygiene only — the refusal message itself is branch-owned.
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    diceRoller.rollExpression.mockReturnValueOnce(null);
    const props = makeProps({ currentUses: 1, maxUses: 3 });
    render(<HurlThroughHellModal {...props} />);

    // Press 1: refused (null roll) — census is branch-owned. Press 2 must
    // still fire the full chain exactly once (default roll resumes).
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Hurl Through Hell/ }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Hurl Through Hell/ }));
    });
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    consoleSpy.mockRestore();
  });
});

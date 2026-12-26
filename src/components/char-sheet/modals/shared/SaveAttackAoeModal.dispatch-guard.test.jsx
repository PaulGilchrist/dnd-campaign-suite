// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SaveAttackAoeModal DISPATCH-Guard lane (picker-confirm-live-while-prompts-stack).
// The picker route (real CreatureSelectionModal) stays MOUNTED behind the
// save-prompt/evasion/Results overlay stack until the Results modal closes.
// Before the fix the confirm button stayed live the whole time — a stray
// click re-ran the entire cast (double ability_use log + second savePrompt
// wave). Owned here (not duplicated in siblings):
//   1. after confirm with prompts queued, the picker remains visible with
//      its selection intact but the confirm button is disabled;
//   2. repeated confirm clicks NEVER re-dispatch — the same-tick double
//      click collapses (ref guard before the state flush) and post-settle
//      clicks no-op behind the picker-level confirmDisabled check plus the
//      host dispatchedRef latch (sendSavePrompt / ability_use stay at one);
//   3. a handler REJECT releases the host latch (fixpass#527): confirm
//      re-enables with the selection retained, the family error face rides,
//      and the retry dispatches exactly once.
// Owned elsewhere: the queue round-trip → Results summary → Close flow is
// pinned more strongly by SaveAttackAoeModal.damage-resolution.test.jsx
// (confirm → prompt arm → save-result → half/full rows → Close → onClose);
// the picker's own confirmDisabled/error-face mechanics →
// CreatureSelectionModal.test.jsx; the overlay-lane twin of the REJECT
// release (#538) → SaveAttackAoeModal.overlay.test.jsx.
//
// Harness mirrors SaveAttackAoeModal.damage-resolution.test.jsx (real-mount,
// honest half-on-save semantics, RNG stream keeping promptIds unique).

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules (data seams only — honest save semantics) ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
    ],
  })),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => null),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';

// ── Fixtures ──

const baseProps = {
  action: { name: 'Fireball', automation: { scaling: { damage: '8d6' } } },
  playerStats: { name: 'Cleric1', level: 12 },
  campaignName: 'test-campaign',
  range: 20,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'half',
  characters: [{ name: 'Player One' }],
  onClose: vi.fn(),
};

// ── Helpers ──

function checkboxFor(name) {
  const row = [...document.querySelectorAll('.secondary-target-row')].find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

function confirmButton() {
  return screen.getByRole('button', { name: /Fireball \(1\)/ });
}

function abilityUseLogs() {
  return logService.addEntry.mock.calls
    .map(c => c[1])
    .filter(e => e && e.type === 'ability_use');
}

function dispatchSaveResult(promptId, detail) {
  return act(async () => {
    window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, ...detail } }));
  });
}

// ── RNG stream (family seam: one draw per promptId, unique decimals) ──

let randomSpy;
let randomCursor = 0;

beforeEach(() => {
  vi.clearAllMocks();
  randomCursor = 0;
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => {
    randomCursor = (randomCursor % 10) + 1;
    return 0.9 + randomCursor / 1000;
  });
  diceRoller.rollExpression.mockImplementation(() => ({ total: 12, rolls: [12], modifier: 0 }));
});

afterEach(() => randomSpy.mockRestore());

// ── Tests ──

describe('SaveAttackAoeModal - picker dispatch guard', () => {
  it('confirm while prompts queue: picker stays mounted with the selection visible but confirm is disabled', async () => {
    render(<SaveAttackAoeModal {...baseProps} />);
    fireEvent.click(checkboxFor('Player One'));
    await act(async () => {
      fireEvent.click(confirmButton());
    });

    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);

    // Picker stays mounted (no premature summary): the selection row is
    // still rendered and still checked — the view does not invite re-dispatch…
    expect(checkboxFor('Player One')).toBeChecked();
    // …because the confirm control is disabled for the whole queue.
    expect(confirmButton()).toBeDisabled();
  });

  it('repeated confirm clicks never re-dispatch — same-tick double-click collapses and post-settle clicks no-op (one prompt, one log row)', async () => {
    render(<SaveAttackAoeModal {...baseProps} />);
    fireEvent.click(checkboxFor('Player One'));
    // Same tick: the second click lands before the state flush — the ref
    // guards (host dispatchedRef + picker latch) must collapse it.
    await act(async () => {
      fireEvent.click(confirmButton());
      fireEvent.click(confirmButton());
    });

    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    expect(abilityUseLogs()).toHaveLength(1);

    // Post-settle clicks: fireEvent bypasses the browser's disabled
    // suppression (jsdom), so this exercises the honest no-op guards behind
    // the button — the picker-level confirmDisabled check and the host
    // dispatchedRef latch.
    fireEvent.click(confirmButton());
    fireEvent.click(confirmButton());
    await act(async () => { await Promise.resolve(); });

    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    expect(abilityUseLogs()).toHaveLength(1);
  });

  // fixpass#527 REJECT-WEDGE: handleCreatureSelectionConfirm committed the host
  // latch (dispatchedRef + setDispatched) then bare-awaits
  // resolveAllSavesAndDamage with NO catch — a handler REJECT left
  // confirmDisabled={dispatched} true forever (confirm permanently disabled,
  // selection dead-ended; the filed ⚠ line). The #510-#512 catch-release idiom
  // applies: a REJECT committed nothing, so the host latch releases, the loud
  // log + the picker's sp-note-danger confirm-error face ride (the host
  // RE-THROWs into the picker's own committed-latch catch — the family error-
  // face transport, and the raw-promise rejection the save-variant-clock lane
  // pins stays honest), the retained selection retries, and a COMMITTED resolve
  // keeps holding (the tests above pin the hold side).
  it('a handler REJECT releases the host latch — confirm re-enables with the selection retained, the error face rides, and the retry dispatches exactly once', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // First dispatch: the prompt-arm seam throws inside resolvePcTarget →
    // resolveAllSavesAndDamage REJECTS. Retry dispatch: the default mock.
    savePromptService.sendSavePrompt.mockImplementationOnce(() => {
      throw new Error('handler error');
    });

    render(<SaveAttackAoeModal {...baseProps} />);
    fireEvent.click(checkboxFor('Player One'));
    await act(async () => {
      fireEvent.click(confirmButton());
    });

    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    // The catch released the host latch AND re-threw into the picker's
    // committed-latch catch: its twin latch released, the committed note is
    // gone, and the family error face (sp-note-danger, role=alert) rides the
    // picker body behind the loud host log.
    expect(errorSpy).toHaveBeenCalledWith(
      '[SaveAttackAoeModal] creature-selection confirm rejected:',
      expect.objectContaining({ message: 'handler error' }),
    );
    const errorFace = screen.getByTestId('picker-confirm-error');
    expect(errorFace).toHaveClass('sp-note', 'sp-note-danger');
    expect(errorFace).toHaveAttribute('role', 'alert');
    expect(errorFace.textContent).toContain('Confirm failed: handler error');
    expect(screen.queryByTestId('picker-committed')).not.toBeInTheDocument();
    // The selection is retained and the confirm control is RE-ENABLED — the
    // wedge face (confirmDisabled={dispatched} stuck true) is gone.
    expect(checkboxFor('Player One')).toBeChecked();
    expect(confirmButton()).not.toBeDisabled();

    // The retained selection retries: the second dispatch arms the prompt, the
    // queue round-trips into Results, and the release happened exactly once —
    // two attempts, two honest ability_use rows, no double-fire.
    await act(async () => {
      fireEvent.click(confirmButton());
    });
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(2);
    expect(abilityUseLogs()).toHaveLength(2);

    const [, secondPayload] = savePromptService.sendSavePrompt.mock.calls[1];
    await dispatchSaveResult(secondPayload.promptId, {
      success: true, saveBonus: 4, rawDamage: 12, total: 19, roll: 19, saveType: 'DEX', dcSuccess: 'half',
    });
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument();
    errorSpy.mockRestore();
  });
});

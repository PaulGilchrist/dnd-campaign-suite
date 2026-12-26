// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SaveAttackAoeModal — dismiss-softlock regression (save-dismissed sweep
// family, 2026-11-05, playbook §66 named suspect). The modal parks its cast
// on pendingPrompts drained only by save-result; the GM's un-rolled Dismiss
// never dispatches one (dismiss doctrine), stranding the "Waiting for save
// roll..." view forever. Both lanes that arm save prompts opt into the
// promptId-keyed `save-dismissed` broadcast and resolve the target NEUTRAL
// (no damage adjudicated — never treated as a failed save): an honest
// save_dismissed log row, a dismissed summary row, and a working Close.
// Two lanes, one drain function (handleSaveDismissed):
//   1. picker lane (ctx==null → local setters): a foreign promptId stays
//      inert WITHOUT detaching the bus; the matching one drains into the
//      Results summary and both listeners tear down;
//   2. overlay lane (prompts armed into the BASE ctx queue, fixpass#525):
//      the drain rides the base's handleSaveDismissedOverride forwarding
//      and the ctx setters — the dismiss face of the #525 ctx-queue read.
// The base's forwarding CONTRACT (registration lifetime, (event, live-ctx)
// signature, inert without an override) is pinned in
// AreaEffectTargetModalBase.save-dismissed.test.jsx; the consumer-side
// drains are owned here (per that file's own division of labor). Mock kit
// mirrors SaveAttackAoeModal.corona.test.jsx.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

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
      { name: 'Cleric1', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { dex: 2 } },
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

import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';
import { addTargetResult } from '../../../../services/automation/common/damageRollback.js';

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
  onClose: vi.fn(),
};

function checkboxFor(name) {
  const row = [...document.querySelectorAll('.secondary-target-row')].find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

async function pick(name) {
  fireEvent.click(checkboxFor(name));
  const confirmBtn = screen.getByRole('button', { name: new RegExp(`Fireball \\(1\\)`) });
  await act(async () => { fireEvent.click(confirmBtn); });
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
  return savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
}

function trackSaveLedger() {
  const ledger = { open: 0 };
  const realAdd = window.addEventListener.bind(window);
  const realRemove = window.removeEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
    if (type === 'save-result' || type === 'save-dismissed') ledger.open += 1;
    return realAdd(type, fn, opts);
  });
  vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, opts) => {
    if (type === 'save-result' || type === 'save-dismissed') ledger.open -= 1;
    return realRemove(type, fn, opts);
  });
  return ledger;
}

const dispatchDismissed = (promptId) => act(async () => {
  window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId } }));
  await new Promise(r => setTimeout(r, 0));
});

const automationRows = () => logService.addEntry.mock.calls.map(c => c[1]).filter(e => e && e.type === 'automation');

const noAdjudicationPins = () => {
  // Neutral drain: nothing was ever rolled or applied for the dismissed target.
  expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
  expect(addTargetResult).not.toHaveBeenCalled();
  expect(logService.addEntry.mock.calls.map(c => c[1]).some(e => e && e.rollType === 'save-damage')).toBe(false);
};

describe('SaveAttackAoeModal — dismissed save prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockImplementation(() => ({ total: 12, rolls: [12], modifier: 0 }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('picker lane: a foreign promptId stays inert (bus stays attached), the matching one drains neutral into Results with a working Close and both listeners detached', async () => {
    const ledger = trackSaveLedger();
    const props = { ...baseProps, onClose: vi.fn() };
    render(<SaveAttackAoeModal {...props} />);
    const promptId = await pick('Player One');
    expect(ledger.open).toBe(2); // save-result + save-dismissed companions
    expect(document.body.textContent).not.toMatch(/Results/);

    // Mismatch guard: an event for a different prompt is inert — no log
    // rows, no summary — and does NOT detach the bus (the real event
    // still drains below).
    await dispatchDismissed('someone-else-prompt');
    expect(automationRows()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();
    expect(ledger.open).toBe(2);

    await dispatchDismissed(promptId);

    noAdjudicationPins();
    expect(automationRows()).toHaveLength(1);
    expect(automationRows()[0]).toMatchObject({
      automationType: 'save_dismissed',
      characterName: 'Cleric1',
      abilityName: 'Fireball',
      targetName: 'Player One',
    });

    // The modal un-strands into the Results summary with a working Close.
    const close = await screen.findByRole('button', { name: /Close/ });
    expect(document.body.textContent).toMatch(/Save dismissed — unaffected/);
    fireEvent.click(close);
    expect(props.onClose).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(ledger.open).toBe(0)); // pendingPrompts drained → effect cleanup
  });

  it('overlay lane: the matching promptId drains through the BASE ctx queue — neutral row, save_dismissed log, all-resolved summary commits with a working Close', async () => {
    const onClose = vi.fn();
    render(<SaveAttackAoeModal {...baseProps} playerStats={{ name: 'Cleric1', level: 12, targetName: 'overlay-1' }} activeOverlay onClose={onClose} />);

    const row = [...document.querySelectorAll('.abjure-target-row')].find(r => r.textContent.includes('Player One'));
    fireEvent.click(row.querySelector('input[type="checkbox"]'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
    });
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });

    // The prompt arms through the BASE ctx lane (the component-local queue
    // stays empty here — fixpass#525) and the lane parks on the waiting row.
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    const promptId = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    expect(document.querySelector('.abjure-result-pending')).not.toBeNull();

    await dispatchDismissed(promptId);

    // Neutral drain through the ctx setters: the #525 ctx-queue read finds
    // the base-armed prompt, nothing is adjudicated, one honest log row.
    noAdjudicationPins();
    expect(automationRows()).toHaveLength(1);
    expect(automationRows()[0]).toMatchObject({
      automationType: 'save_dismissed',
      characterName: 'Cleric1',
      abilityName: 'Fireball',
      targetName: 'Player One',
    });

    // The base's all-resolved gate flips, the summary commits, Close works.
    const close = await screen.findByRole('button', { name: /Close/ });
    expect(document.body.textContent).toMatch(/Save dismissed — unaffected/);
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
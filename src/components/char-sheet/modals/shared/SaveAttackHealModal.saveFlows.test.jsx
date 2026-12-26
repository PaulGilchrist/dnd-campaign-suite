// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Save-routing lane for SaveAttackHealModal: NPC auto-resolve vs player prompt routing,
// the selection→results phase swap, NPC save arithmetic (lowercase saveBonuses key,
// total = roll + bonus vs DC, honest half-on-success / full-on-failure), pending-player
// UI, save-result event resolution/inertness (fix#156: adjudicated damage applies on
// BOTH outcomes — half lands on player save success per disk law, pinned at the
// save-result seam), roll logging, and combatSummary persistence (cache + storage +
// window event). Sibling lanes: SaveAttackHealModal.test.jsx owns initial render and
// target selection; healFlows.test.jsx owns heal-radio arbitration/report/Done
// (applyHealing mocked); npc-heal.test.jsx owns real HP restoration via applyHealing.js.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackHealModal from './SaveAttackHealModal.jsx';

// ── Mocked modules ──

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 10),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../../services/ui/utils.js', () => {
  let counter = 0;
  return {
    default: {
      guid: vi.fn(() => `test-guid-${++counter}`),
    },
  };
});

vi.mock('../../../../services/ui/storage.js', () => ({
  default: {
    set: vi.fn(),
    get: vi.fn(() => null),
  },
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  setCombatSummaryCache: vi.fn(),
}));

// Transport only — lastAttack POSTs are not this lane's subject.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

// logHealingToSSE is the only healingRoll import in this modal's graph; the heal
// itself is never clicked here (healFlows/npc-heal lanes own it).
vi.mock('../../../../services/automation/common/healingRoll.js', () => ({
  logHealingToSSE: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import * as combatData from '../../../../services/encounters/combatData.js';
import storage from '../../../../services/ui/storage.js';

// ── Test fixtures ──

import { makeProps, getCheckboxByName } from './SaveAttackHealModal.test-utils.js';

// ── Helpers ──

/**
 * Select the given target name(s) and click the apply button.
 */
async function applySaves(getByRole, targetNames) {
  for (const name of targetNames) {
    fireEvent.click(getCheckboxByName(name));
  }
  await act(async () => {
    fireEvent.click(getByRole('button', { name: /Divine Smite/ }));
  });
}

// Throw-on-drift dice: this lane rolls only the CON save (1d20) and feature
// damage (4d6); a heal roll here would mean the flow leaked into heal territory.
function diceFor(saveRoll) {
  return (expr) => {
    if (expr === '1d20') return { total: saveRoll, rolls: [saveRoll], modifier: 0 };
    if (expr === '4d6') return { total: 10, rolls: [1, 2, 3, 4], modifier: 0 };
    throw new Error(`Unexpected roll expression: ${expr}`);
  };
}

// Deterministic damage sink computed from the arguments (echoes the adjudicated
// amount), NOT a fixed-return mirror: the ledger's finalDamage assertion then
// traces whatever the modal actually passed to apply, so a wrong split or a
// log-vs-apply divergence fails loudly. Full write-back integration lives in
// npc-heal.test.jsx.
function spyOnDamageSink() {
  // fixpass#630: async shape — the engine is async (applyDamage.js:1286).
  return vi.spyOn(applyDamage, 'applyDamageToTarget').mockImplementation(
    async (_combatSummary, _targetName, damage) => ({ finalDamage: damage })
  );
}

// The resolved result row for a target, located by its full visible text
// ("<name>: <outcome>") — no CSS-class scope, and name-pinned so two NPCs with
// identical outcomes can never collide.
function getResultRow(name, outcomeText) {
  const full = `${name}: ${outcomeText}`;
  // The row itself is the only div whose text is exactly this AND that carries
  // the name in a direct <strong> child (a single-row wrapper would otherwise
  // share the textContent).
  return screen.getByText((_content, element) =>
    element?.textContent === full && !!element?.querySelector(':scope > strong'));
}

// ── Tests ──

describe('SaveAttackHealModal — save flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockImplementation(diceFor(12));
  });

  // ── Apply saves: type routing, phase swap, dice scope, logging, persistence ──

  it('routes by creature type: auto-resolves NPC saves, prompts players, swaps the selection UI for results, and persists the summary', async () => {
    const listener = vi.fn();
    window.addEventListener('combat-summary-updated', listener);
    const { getByRole } = render(<SaveAttackHealModal {...makeProps()} />);
    await applySaves(getByRole, ['Goblin A', 'Goblin B', 'Player One']);

    // NPCs self-resolve (in selection order); players get prompts instead.
    expect(savePromptService.sendSaveResult.mock.calls.map(c => c[1])).toEqual(['Goblin A', 'Goblin B']);
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      promptId: expect.stringMatching(/test-guid-\d+/),
      targetName: 'Player One',
      saveType: 'CON',
      saveDc: 10,
      sourceName: 'Cleric1',
    }));

    // Dice roll only for NPC save + damage rounds — none for the prompted player.
    expect(diceRoller.rollExpression).toHaveBeenCalledTimes(4);

    // The selection UI is replaced by the resolving/results view.
    expect(screen.getByText(/Resolving.*CON.*saving throws/)).toBeInTheDocument();
    expect(document.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Divine Smite/ })).not.toBeInTheDocument();

    // Resolved NPC rows show alongside the pending-player row.
    getResultRow('Goblin A', 'Saved — takes 5 Radiant damage (rolled 10, halved)');
    const pendingRow = screen.getByText('Waiting for save roll...').closest('div');
    expect(pendingRow.textContent).toBe('Player One: Waiting for save roll...');

    // One save log + one damage log per NPC; nothing logged for pending players.
    const rollLogs = logService.addEntry.mock.calls.filter(c => c[1].type === 'roll');
    expect(rollLogs).toHaveLength(4);
    expect(rollLogs.filter(c => c[1].targetName === 'Player One')).toHaveLength(0);

    // Combat summary persists at the apply seam: cache + storage (dispatch of the
    // broadcast itself is pinned by AreaEffectTargetModalBase.utils.test.jsx; the
    // real damage engine also fires it per NPC, so no count pin here).
    expect(combatData.setCombatSummaryCache).toHaveBeenCalledTimes(1);
    expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.any(Object), 'test-campaign');
    expect(listener).toHaveBeenCalled();
    window.removeEventListener('combat-summary-updated', listener);
  });

  // ── NPC save arithmetic (saveBonuses lookup, DC comparison, halving — and the
  // adjudicated amount is what actually reaches the damage engine) ──

  it.each([
    { label: 'meets DC exactly', roll: 7, saveBonus: 3, expectedSuccess: true, expectedText: 'Saved — takes 5 Radiant damage (rolled 10, halved)', expectedApplied: 5 },
    { label: 'misses DC', roll: 6, saveBonus: 3, expectedSuccess: false, expectedText: 'Failed — takes 10 Radiant damage (rolled 10)', expectedApplied: 10 },
  ])('NPC save $label: total = roll + saveBonus vs DC 10, adjudicated amount reaches the engine', async ({ roll, saveBonus, expectedSuccess, expectedText, expectedApplied }) => {
    // Echoing sink: the row text is computed from the result object, so without
    // this pin a raw-vs-adjudicated split error would pass silently.
    const applySpy = spyOnDamageSink();
    diceRoller.rollExpression.mockImplementation(diceFor(roll));
    const { getByRole } = render(<SaveAttackHealModal {...makeProps({
      // saveBonuses keys are lowercase by contract — uppercase 'CON' lookup must not silently +0.
      combatSummary: { creatures: [{ name: 'Goblin A', type: 'npc', maxHp: 82, saveBonuses: { con: saveBonus } }] },
    })} />);
    await applySaves(getByRole, ['Goblin A']);

    expect(savePromptService.sendSaveResult).toHaveBeenCalledTimes(1);
    expect(savePromptService.sendSaveResult).toHaveBeenCalledWith('test-campaign', 'Goblin A', expect.objectContaining({
      promptId: expect.stringMatching(/test-guid-\d+/),
      success: expectedSuccess,
      total: roll + saveBonus,
      saveBonus,
    }));

    getResultRow('Goblin A', expectedText);

    // The adjudicated amount (halved on success, full on failure) is what the
    // engine receives — not the raw roll.
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(applySpy).toHaveBeenCalledWith(expect.any(Object), 'Goblin A', expectedApplied, ['Radiant'], expect.objectContaining({ campaignName: 'test-campaign' }));

    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'roll',
      rollType: 'save-damage',
      name: 'Divine Smite',
      characterName: 'Cleric1',
      targetName: 'Goblin A',
      saveType: 'CON',
      saveDc: 10,
      saveResult: expectedSuccess ? 'success' : 'failure',
      finalDamage: expectedApplied,
    }));

    applySpy.mockRestore();
  });

  // ── Save-result events: pending player resolution ──

  it.each([
    { label: 'success', success: true, expectedText: 'Saved — takes 5 Radiant damage (rolled 10, halved)', expectedApplied: 5 },
    { label: 'failure', success: false, expectedText: 'Failed — takes 10 Radiant damage (rolled 10)', expectedApplied: 10 },
  ])('resolves a pending player on save-result event ($label)', async ({ success, expectedText, expectedApplied }) => {
    // Resistance engine is not this lane's subject (npc-heal.test.jsx covers its
    // write-back integration); the sink echoes the adjudicated amount it receives.
    const applySpy = spyOnDamageSink();

    const { getByRole } = render(<SaveAttackHealModal {...makeProps()} />);
    await applySaves(getByRole, ['Player One']);
    const promptId = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    // Flush apply-phase calls so every assertion below is caused by the event alone.
    vi.clearAllMocks();

    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId, success, total: success ? 12 : 8, roll: success ? 9 : 5, saveBonus: 3 },
      }));
    });

    // The pending row becomes a resolved row and the heal phase unlocks —
    // on BOTH outcomes, a resolved save is a resolved save.
    await waitFor(() => {
      expect(screen.getByText('All targets resolved.')).toBeInTheDocument();
    });
    expect(screen.queryByText('Waiting for save roll...')).not.toBeInTheDocument();
    getResultRow('Player One', expectedText);

    // Save logged with the event's numbers on the honest save lane (actor =
    // the saving target, rollType 'save'), and the summary persists at this seam.
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'roll',
      rollType: 'save',
      characterName: 'Player One',
      attackerName: 'Cleric1',
      targetName: 'Player One',
      saveResult: success ? 'success' : 'failure',
      total: success ? 12 : 8,
      bonus: 3,
    }));
    expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.any(Object), 'test-campaign');
    expect(combatData.setCombatSummaryCache).toHaveBeenCalledTimes(1);

    // fix#156: adjudicated damage lands on BOTH outcomes — disk law (Land's Aid,
    // public/data/2024/classes.json: "taking 2d6 Necrotic damage on a failed save
    // or half on success") grants half on a successful save. Success pays
    // floor(10/2)=5 through the SAME apply lane that pays a failure's full 10;
    // the pre-fix engine applied nothing on success while the view displayed the
    // halved number (ledger :252 split-brain).
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(applySpy).toHaveBeenCalledWith(expect.any(Object), 'Player One', expectedApplied, ['Radiant'], expect.objectContaining({ campaignName: 'test-campaign' }));

    // Damage ledger entry reports the honest result and the adjudicated amount
    // (the sink echoes the applied damage, so this pins log == apply).
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      rollType: 'save-damage',
      targetName: 'Player One',
      saveResult: success ? 'success' : 'failure',
      dcSuccess: 'half',
      finalDamage: expectedApplied,
    }));

    applySpy.mockRestore();
  });

  it('ignores a save-result event with an unknown promptId — player stays pending and nothing fires', async () => {
    const { getByRole } = render(<SaveAttackHealModal {...makeProps()} />);
    await applySaves(getByRole, ['Player One']);
    vi.clearAllMocks();

    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId: 'wrong-id', success: false, total: 5, roll: 3, saveBonus: 2 },
      }));
    });

    expect(screen.getByText('Waiting for save roll...')).toBeInTheDocument();
    // Inert: the stale event must not roll, log, or persist anything.
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(combatData.setCombatSummaryCache).not.toHaveBeenCalled();
  });

  // ── Pending-prompt edge cases ──

  // B4-1 fleet sweep (fixpass#728 PLAYER-check canon, ruling 2026-12-20): ONLY
  // an exact 'player' type takes the player-prompt branch — this pin USED TO
  // assert the #560-traced quirk itself (the former `type === 'npc'` allowlist
  // sent type-less creatures into the PLAYER prompt). Flipped to the fixed
  // routing, #728 shape: BOTH former misroute classes auto-resolve on the
  // MONSTER branch — pinned d20, auto save-result, halved-on-success damage,
  // NO prompt. (An exact-'player' target's prompt lane is pinned by the
  // pending-player tests above.)
  it.each([
    { label: 'a "monster"-typed creature', creature: { name: 'Monster M', type: 'monster', maxHp: 82, currentHp: 82 } },
    { label: 'a type-less creature', creature: { name: 'Mystery Creature', maxHp: 82, currentHp: 82 } },
  ])('routing: $label auto-resolves on the MONSTER branch — never a player prompt', async ({ creature }) => {
    const { getByRole } = render(<SaveAttackHealModal {...makeProps({
      combatSummary: { creatures: [creature] },
    })} />);
    await applySaves(getByRole, [creature.name]);

    expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
    expect(savePromptService.sendSaveResult).toHaveBeenCalledTimes(1);
    expect(savePromptService.sendSaveResult).toHaveBeenCalledWith('test-campaign', creature.name, expect.objectContaining({
      success: true, roll: 12, total: 12, saveBonus: 0,
    }));
    // One 1d20 save + one 4d6 damage roll — the monster branch fired.
    expect(diceRoller.rollExpression).toHaveBeenCalledTimes(2);
    getResultRow(creature.name, 'Saved — takes 5 Radiant damage (rolled 10, halved)');
    expect(screen.queryByText('Waiting for save roll...')).not.toBeInTheDocument();
  });

  it('keeps an unanswered player pending while another player responds', async () => {
    // fix#156: the success-half must land on the RESPONDING target only, never
    // the pending one — the echoing sink makes the applied amount observable.
    const applySpy = spyOnDamageSink();
    const { getByRole } = render(<SaveAttackHealModal {...makeProps({
      combatSummary: {
        creatures: [
          { name: 'Player One', type: 'player' },
          { name: 'Player Two', type: 'player' },
        ],
      },
    })} />);
    await applySaves(getByRole, ['Player One', 'Player Two']);
    const promptId1 = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    vi.clearAllMocks();

    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId: promptId1, success: true, total: 12, roll: 9, saveBonus: 3 },
      }));
    });

    await waitFor(() => {
      getResultRow('Player One', 'Saved — takes 5 Radiant damage (rolled 10, halved)');
    });
    // The sibling prompt is untouched and the heal phase stays locked.
    const pendingRow = screen.getByText('Waiting for save roll...').closest('div');
    expect(pendingRow.textContent).toBe('Player Two: Waiting for save roll...');
    expect(screen.queryByText('All targets resolved.')).not.toBeInTheDocument();

    // Exactly one apply, aimed at the responder (4d6 rolled 10 → floor-half 5).
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(applySpy).toHaveBeenCalledWith(expect.any(Object), 'Player One', 5, ['Radiant'], expect.any(Object));
    expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.any(Object), 'test-campaign');
    applySpy.mockRestore();
  });

  it('two matching save-results in ONE flush resolve ONCE (fixpass#515 FACE-1): single damage roll+apply, single save row, single persist', async () => {
    const applySpy = spyOnDamageSink();

    const { getByRole } = render(<SaveAttackHealModal {...makeProps()} />);
    await applySaves(getByRole, ['Player One']);
    const promptId = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    vi.clearAllMocks();

    const detail = { promptId, success: false, total: 8, roll: 5, saveBonus: 3 };
    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', { detail }));
      // The second dispatch of the ONE flush shares the SAME stale
      // ctx.pendingPrompts snapshot (React has not re-rendered) — without the
      // claim guard it passes the same findIndex and double-resolves: a
      // SECOND damage roll, apply, save row and lastAttack persist.
      window.dispatchEvent(new CustomEvent('save-result', { detail }));
    });

    await waitFor(() => {
      expect(screen.getByText('All targets resolved.')).toBeInTheDocument();
    });
    // One resolved row (getByText throws on a stacked duplicate too).
    getResultRow('Player One', 'Failed — takes 10 Radiant damage (rolled 10)');

    // Resolved EXACTLY once: one damage roll+apply, one save row, one damage
    // ledger row, one persist.
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(logService.addEntry.mock.calls.filter(c => c[1].rollType === 'save')).toHaveLength(1);
    expect(logService.addEntry.mock.calls.filter(c => c[1].rollType === 'save-damage')).toHaveLength(1);
    expect(combatData.setCombatSummaryCache).toHaveBeenCalledTimes(1);

    applySpy.mockRestore();
  });
});

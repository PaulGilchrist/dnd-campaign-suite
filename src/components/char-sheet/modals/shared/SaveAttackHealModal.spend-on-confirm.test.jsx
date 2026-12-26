// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 5 — the
// save-attack family) modal-lane contract for SaveAttackHealModal: the apply
// (handleApplyOverride) IS this picker's confirm — the saveAttackHandler cost
// lane (Channel Divinity / Wild Shape / tracked uses; the disk row is Land's
// Aid's wild shape) spends HERE through confirmSaveAttackPickerSpend, while
// handle() only gated, so a Cancel/dwell wastes nothing and a dwell-drain
// refusal surfaces the honest danger face with zero apply activity.
//
// The spend MATH is pinned in
// src/services/automation/handlers/combat/saveAttackHandler.spend-on-confirm.test.js
// — this file mocks the handler module and pins the MODAL's half: the call
// site + transport arguments, the local SP-005 danger face + applyBusy release
// on refusal, and the never-spend-on-Cancel face. Sibling lanes (render/
// selection, save flows, heal flows, npc-heal) are owned by the
// SaveAttackHealModal.* family — do not cross-remove.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackHealModal from './SaveAttackHealModal.jsx';
import { isApplyBusy, setApplyBusy } from './areaEffectModalInstances.js';

// ── Mocked modules (same seams as the saveFlows sibling) ──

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

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/automation/common/healingRoll.js', () => ({
  logHealingToSSE: vi.fn(),
}));

// The cost lane itself — this file pins the MODAL's call site, not the math.
vi.mock('../../../../services/automation/handlers/combat/saveAttackHandler.js', () => ({
  handle: vi.fn(),
  hasSaveAttackPickerSpendLane: vi.fn(() => true),
  confirmSaveAttackPickerSpend: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';
import {
  hasSaveAttackPickerSpendLane,
  confirmSaveAttackPickerSpend,
} from '../../../../services/automation/handlers/combat/saveAttackHandler.js';

// ── Test fixtures ──

import { makeProps, getCheckboxByName } from './SaveAttackHealModal.test-utils.js';

// The spend transport (the saveAttackHandler payload's action/playerStats —
// Land's Aid's shape: wild_shape cost, sphere area heal).
const spendAction = { name: "Land's Aid", automation: { type: 'save_attack', shape: 'sphere', damage: '2d6', healExpression: '2d6', resourceCost: 'wild_shape' } };
const spendPlayerStats = { name: 'Cleric1', level: 5, class: { class_levels: [{ level: 5, wild_shape: 2 }] } };

function spendProps(overrides) {
  return makeProps({ action: spendAction, playerStats: spendPlayerStats, shape: 'sphere', ...overrides });
}

const REFUSAL = {
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: "Land's Aid",
    description: "Land's Aid: Not enough Wild Shape uses remaining. 1 use required.",
    automation: spendAction.automation,
  },
};

function getApplyButton() {
  return screen.getByRole('button', { name: /Divine Smite/ });
}

beforeEach(() => {
  vi.clearAllMocks();
  hasSaveAttackPickerSpendLane.mockReturnValue(true);
  confirmSaveAttackPickerSpend.mockResolvedValue(null);
  diceRoller.rollExpression.mockReturnValue({ total: 7, rolls: [7], modifier: 0 });
});

afterEach(() => {
  setApplyBusy(false);
});

// ── Tests ──

describe('SaveAttackHealModal - W10(a) spend-on-confirm', () => {
  it('apply spends exactly once through the picker transport with the payload transport args, then resolves saves', async () => {
    render(<SaveAttackHealModal {...spendProps()} />);

    // A player target keeps the apply leg on the prompt path (no damage math).
    fireEvent.click(getCheckboxByName('Player One'));
    await act(async () => {
      fireEvent.click(getApplyButton());
    });

    // The ONE spend leg for the whole press — transport: the payload's own
    // action/playerStats/campaignName + the handler's resolvedShape.
    expect(confirmSaveAttackPickerSpend).toHaveBeenCalledTimes(1);
    expect(confirmSaveAttackPickerSpend).toHaveBeenCalledWith(spendAction, spendPlayerStats, 'test-campaign', 'sphere');
    // The commit proceeded past the spend: the ability_use row AND the save
    // prompt went to the SELECTED target with the picker's own save params.
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'ability_use',
      abilityName: 'Divine Smite',
    }));
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      targetName: 'Player One',
      saveType: 'CON',
      saveDc: 10,
      sourceName: 'Cleric1',
    }));
  });

  it('a dwell-drain refusal keeps the picker open with the danger face and commits nothing', async () => {
    confirmSaveAttackPickerSpend.mockResolvedValue(REFUSAL);
    render(<SaveAttackHealModal {...spendProps()} />);

    fireEvent.click(getCheckboxByName('Player One'));
    await act(async () => {
      fireEvent.click(getApplyButton());
    });

    // The honest face (local SP-005 variant — this lane has no
    // CreatureSelectionModal host).
    const face = screen.getByTestId('picker-unpaid-refusal');
    expect(face).toHaveClass('sp-note', 'sp-note-danger');
    expect(face.textContent).toContain("Land's Aid: Not enough Wild Shape uses remaining. 1 use required.");
    expect(face.textContent).toContain('Nothing was spent');
    // ZERO apply activity on the refusal leg: no ability_use row, no save
    // prompts, no rolls — and the base's apply latch is released (retryable).
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(isApplyBusy()).toBe(false);
    // Still on the selection face (not "Resolving...").
    expect(screen.queryByText(/Resolving CON saving throws/)).toBeNull();
    expect(getCheckboxByName('Player One')).toBeChecked();
  });

  it('Cancel never spends — the cancelled pick wastes nothing', () => {
    const onClose = vi.fn();
    render(<SaveAttackHealModal {...spendProps({ onClose })} />);

    fireEvent.click(getCheckboxByName('Player One'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(confirmSaveAttackPickerSpend).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('a lane-less action takes no spend leg (byte-identical confirm dispatch)', async () => {
    hasSaveAttackPickerSpendLane.mockReturnValue(false);
    render(<SaveAttackHealModal {...spendProps()} />);

    fireEvent.click(getCheckboxByName('Player One'));
    await act(async () => {
      fireEvent.click(getApplyButton());
    });

    expect(confirmSaveAttackPickerSpend).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'ability_use',
      abilityName: 'Divine Smite',
    }));
    // Byte-identical to the lane-less baseline: the dispatch COMPLETED — the
    // player prompt leg still fires, not just the log row.
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      targetName: 'Player One',
      saveType: 'CON',
      saveDc: 10,
      sourceName: 'Cleric1',
    }));
  });
});
// @maintained-by-ai 2026-12-19
// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 5 — the
// save-attack family) modal-lane contract for SetConditionModal: for
// saveAttackHandler-produced payloads (the action+playerStats spend transport —
// Intimidating Presence's tracked-uses/rage row), the apply
// (handleApplyOverride) IS this picker's confirm and the cost lane spends
// THERE through confirmSaveAttackPickerSpend; handle() only gated, so a
// Cancel/dwell wastes nothing and a dwell-drain refusal surfaces the honest
// danger face with zero apply activity.
//
// Sibling-producer INERTNESS is pinned here too: conditionHandler's
// channelDivinityCharges-prop lane (Turn Undead/Abjure Foes) carries NO action
// transport — the spend lane never runs there and the prop lane still spends at
// confirm (the two lanes are disjoint producers; no double-spend).
//
// The spend MATH is pinned in
// src/services/automation/handlers/combat/saveAttackHandler.spend-on-confirm.test.js
// — this file mocks the handler module and pins the MODAL's half. Sibling lanes
// (base render, side effects, turn-undead, save-dismissed, duration copy) are
// owned by the SetConditionModal.* family — do not cross-remove.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SetConditionModal from './SetConditionModal.jsx';
import { isApplyBusy, setApplyBusy } from './areaEffectModalInstances.js';

// ── Mocked modules (same seams as the base-render sibling) ──

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(),
  rangeToFeet: vi.fn(() => 60),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
  playerIsImmuneToCondition: vi.fn().mockReturnValue(false),
}));

vi.mock('../../../../services/ui/utils.js', () => {
  let counter = 0;
  const utilsMock = {
    guid: vi.fn(() => `guid-${++counter}`),
    getAbilityLongName: vi.fn((s) => s),
    getName: vi.fn((name) => name || 'Unknown'),
  };
  return { default: utilsMock };
});

vi.mock('../../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

// The cost lane itself — this file pins the MODAL's call site, not the math.
vi.mock('../../../../services/automation/handlers/combat/saveAttackHandler.js', () => ({
  handle: vi.fn(),
  hasSaveAttackPickerSpendLane: vi.fn(() => true),
  confirmSaveAttackPickerSpend: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as logService from '../../../../services/ui/logService.js';
import {
  hasSaveAttackPickerSpendLane,
  confirmSaveAttackPickerSpend,
} from '../../../../services/automation/handlers/combat/saveAttackHandler.js';

// ── Test fixtures ──

const mockCombatSummary = {
  creatures: [
    { name: 'Attacker', type: 'player' },
    { name: 'Goblin A', type: 'npc', conditions: [], saveBonuses: { wis: 2 } },
    { name: 'Player Ally', type: 'player' },
  ],
};

// The spend transport (the saveAttackHandler payload's action/playerStats —
// Intimidating Presence's shape: tracked uses with the rage fallback).
const spendAction = { name: 'Intimidating Presence', automation: { type: 'save_attack', shape: 'emanation_30ft', conditionInflicted: 'Frightened', uses: 1, resourceKey: 'intimidatingPresenceUses', recharge: 'long_rest_or_expend_rage' } };
const spendPlayerStats = { name: 'Attacker', level: 10 };

function makeProps(overrides) {
  return {
    combatSummary: mockCombatSummary,
    attackerName: 'Attacker',
    attackerPos: { gridX: 0, gridY: 0 },
    saveDc: 14,
    campaignName: 'test-campaign',
    mapData: null,
    onClose: vi.fn(),
    ...(overrides || {}),
  };
}

const REFUSAL = {
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: 'Intimidating Presence',
    description: 'Intimidating Presence has been used and cannot be used again until a Long Rest.',
    automation: spendAction.automation,
  },
};

function selectGoblinA() {
  const checkboxes = screen.getAllByRole('checkbox');
  fireEvent.click(checkboxes[0]);
}

function confirmButton(count = 1) {
  return screen.getByRole('button', { name: new RegExp(`Intimidating Presence \\(${count} targets?\\)`) });
}

beforeEach(() => {
  vi.clearAllMocks();
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: vi.fn() });
  hasSaveAttackPickerSpendLane.mockReturnValue(true);
  confirmSaveAttackPickerSpend.mockResolvedValue(null);
  // Failed save: roll 1 + 2 wis = 3 vs DC 14 — the condition lands.
  diceRoller.rollD20.mockReturnValue(1);
});

afterEach(() => {
  vi.restoreAllMocks();
  setApplyBusy(false);
});

// ── Tests ──

describe('SetConditionModal - W10(a) spend-on-confirm', () => {
  it('apply spends exactly once through the picker transport with the payload transport args, then applies', async () => {
    render(<SetConditionModal {...makeProps({ action: spendAction, playerStats: spendPlayerStats, featureName: 'Intimidating Presence', shape: 'emanation_30ft' })} />);

    selectGoblinA();
    await act(async () => {
      fireEvent.click(confirmButton());
    });

    // The ONE spend leg for the whole press — transport: the payload's own
    // action/playerStats/campaignName + the handler's resolvedShape.
    expect(confirmSaveAttackPickerSpend).toHaveBeenCalledTimes(1);
    expect(confirmSaveAttackPickerSpend).toHaveBeenCalledWith(spendAction, spendPlayerStats, 'test-campaign', 'emanation_30ft');
    // The commit proceeded past the spend (failed save → save result + condition row).
    expect(savePromptService.sendSaveResult).toHaveBeenCalledWith('test-campaign', 'Goblin A', expect.objectContaining({ success: false }));
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'condition',
      action: 'applied',
      characterName: 'Goblin A',
    }));
  });

  it('a dwell-drain refusal keeps the picker open with the danger face and commits nothing', async () => {
    confirmSaveAttackPickerSpend.mockResolvedValue(REFUSAL);
    render(<SetConditionModal {...makeProps({ action: spendAction, playerStats: spendPlayerStats, featureName: 'Intimidating Presence', shape: 'emanation_30ft' })} />);

    selectGoblinA();
    await act(async () => {
      fireEvent.click(confirmButton());
    });

    // The honest face (local SP-005 variant — this lane has no
    // CreatureSelectionModal host).
    const face = screen.getByTestId('picker-unpaid-refusal');
    expect(face).toHaveClass('sp-note', 'sp-note-danger');
    expect(face.textContent).toContain('Intimidating Presence has been used and cannot be used again until a Long Rest.');
    expect(face.textContent).toContain('Nothing was spent');
    // ZERO apply activity on the refusal leg: no save results, no condition
    // rows, no rolls — and the base's apply latch is released (retryable).
    expect(savePromptService.sendSaveResult).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(diceRoller.rollD20).not.toHaveBeenCalled();
    expect(isApplyBusy()).toBe(false);
    expect(screen.queryByText(/Resolving WIS saving throws/)).toBeNull();
  });

  it('Cancel never spends — the cancelled pick wastes nothing', () => {
    const onClose = vi.fn();
    render(<SetConditionModal {...makeProps({ action: spendAction, playerStats: spendPlayerStats, featureName: 'Intimidating Presence', shape: 'emanation_30ft', onClose })} />);

    selectGoblinA();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(confirmSaveAttackPickerSpend).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('sibling-producer inertness: no action transport → the spend lane never runs and the channelDivinityCharges prop lane still spends at confirm (disjoint, no double-spend)', async () => {
    // The real predicate is false for an automation-less payload — the
    // conditionHandler producer's shape ('Abjure Foes' — NOT 'Turn Undead',
    // whose undead-only roster filter would empty the checkbox list here).
    hasSaveAttackPickerSpendLane.mockReturnValue(false);
    render(<SetConditionModal {...makeProps({ featureName: 'Abjure Foes', channelDivinityCharges: 3 })} />);

    selectGoblinA();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Abjure Foes \(1 targets?\)/ }));
    });

    // The saveAttackHandler spend lane NEVER runs on this producer...
    expect(confirmSaveAttackPickerSpend).not.toHaveBeenCalled();
    // ...and the conditionHandler prop lane keeps its own confirm spend —
    // exactly ONE charge write, the prop lane's.
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Attacker', 'channelDivinityCharges', 2, 'test-campaign');
  });
});
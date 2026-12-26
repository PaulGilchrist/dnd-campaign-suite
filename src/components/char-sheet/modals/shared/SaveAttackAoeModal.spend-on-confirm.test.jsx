// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 5 — the
// save-attack family) modal-lane contract for SaveAttackAoeModal: BOTH confirm
// legs (the CreatureSelectionModal picker lane AND the overlay
// AreaEffectTargetModalBase lane) run the saveAttackHandler cost lane through
// confirmSaveAttackPickerSpend BEFORE any commit write — handle() only gated,
// so a Cancel/dwell wastes nothing, and a dwell-drain refusal surfaces the
// honest face with zero spend and a re-armed retry.
//
// The spend MATH (gate/spend split, exhaustion W13=A rows, NaN-GATE corrupt
// buckets, rage fallback) is pinned in
// src/services/automation/handlers/combat/saveAttackHandler.spend-on-confirm.test.js
// — this file mocks the handler module and pins the MODAL's half: the call
// site, the transport arguments (action/playerStats/campaignName/shape), the
// refusal-string transport on the picker lane (CreatureSelectionModal's shipped
// SP-005 face) and the local danger face + applyBusy release on the overlay
// lane. Sibling lanes (picker UI, damage resolution, dispatch latch) are owned
// by the SaveAttackAoeModal.* family — do not cross-remove.
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';
import { isApplyBusy, setApplyBusy } from './areaEffectModalInstances.js';

// ── Mocked modules (data seams only — same set as the overlay sibling) ──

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
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess, evasionActive) => {
    if (dcSuccess !== 'half') return raw;
    if (!success) return raw;
    return evasionActive ? 0 : Math.floor(raw / 2);
  }),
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
      { name: 'Goblin A', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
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

// The cost lane itself — this file pins the MODAL's call site, not the math.
// (`handle` rides the mock only because the modal's import graph reaches
// automation/index.js through postCastRiderService — the picker never calls it.)
vi.mock('../../../../services/automation/handlers/combat/saveAttackHandler.js', () => ({
  handle: vi.fn(),
  hasSaveAttackPickerSpendLane: vi.fn(() => true),
  confirmSaveAttackPickerSpend: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as logService from '../../../../services/ui/logService.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';
import {
  hasSaveAttackPickerSpendLane,
  confirmSaveAttackPickerSpend,
} from '../../../../services/automation/handlers/combat/saveAttackHandler.js';

// ── Fixtures ──

const spendAction = { name: 'Fireball', automation: { type: 'save_attack', damage: '8d6', usesMax: 1, recharge: 'short_rest' } };
const spendPlayerStats = { name: 'Cleric1', level: 12 };

const baseProps = {
  action: spendAction,
  playerStats: spendPlayerStats,
  campaignName: 'test-campaign',
  shape: 'cone',
  range: 20,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

const REFUSAL = {
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: 'Fireball',
    description: 'Fireball has been used and cannot be used again until a Short Rest.',
    automation: spendAction.automation,
  },
};

function overlayProps(overrides) {
  return {
    ...baseProps,
    playerStats: { ...spendPlayerStats, targetName: 'overlay-1' },
    activeOverlay: true,
    ...overrides,
  };
}

// ── RNG stream: computeNpcSave draws exactly TWO Math.random per NPC.
// 0.01 ⇒ raw roll 1 → 1 + 2 dex = 3 fails DC 15 honestly.

let randomSpy;
let randomDraws = [];

function pickerCheckbox(name) {
  const row = [...document.querySelectorAll('.secondary-target-row')].find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

function baseLaneCheckbox(name) {
  const row = [...document.querySelectorAll('.abjure-target-row')].find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

beforeEach(() => {
  vi.clearAllMocks();
  hasSaveAttackPickerSpendLane.mockReturnValue(true);
  confirmSaveAttackPickerSpend.mockResolvedValue(null);
  randomDraws = [];
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => (randomDraws.length ? randomDraws.shift() : 0.99));
  diceRoller.rollExpression.mockImplementation((f) => ({ total: 12, rolls: [12], modifier: 0, formula: f }));
});

afterEach(() => {
  randomSpy.mockRestore();
  setApplyBusy(false);
});

// ── Tests ──

describe('SaveAttackAoeModal - W10(a) spend-on-confirm', () => {
  describe('picker lane (CreatureSelectionModal)', () => {
    it('confirm spends exactly once through the picker transport with the payload transport args, then commits', async () => {
      render(<SaveAttackAoeModal {...baseProps} />);

      fireEvent.click(pickerCheckbox('Goblin A'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Fireball (1)' }));
      });

      // The ONE spend leg for the whole press — transport: the payload's own
      // action/playerStats/campaignName + the handler's resolvedShape.
      expect(confirmSaveAttackPickerSpend).toHaveBeenCalledTimes(1);
      expect(confirmSaveAttackPickerSpend).toHaveBeenCalledWith(spendAction, spendPlayerStats, 'test-campaign', 'cone');
      // The commit proceeded past the spend.
      expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        type: 'ability_use',
        abilityName: 'Fireball',
      }));
    });

    it('a dwell-drain refusal returns the SP-005 string: the picker stays open with the danger face and commits nothing', async () => {
      confirmSaveAttackPickerSpend.mockResolvedValue(REFUSAL);
      render(<SaveAttackAoeModal {...baseProps} />);

      fireEvent.click(pickerCheckbox('Goblin A'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Fireball (1)' }));
      });

      // The honest face (CreatureSelectionModal's shipped UnpaidRefusalNote).
      const face = screen.getByTestId('picker-unpaid-refusal');
      expect(face).toHaveClass('sp-note', 'sp-note-danger');
      expect(face.textContent).toContain('Fireball has been used and cannot be used again until a Short Rest.');
      expect(face.textContent).toContain('Nothing was spent');
      // ZERO commit on the refusal leg: no ability_use row, no save prompts,
      // no damage — and the selection is retained for the post-refill retry.
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(pickerCheckbox('Goblin A')).toBeChecked();
      // The CTA re-armed (honest unlatch) — retry after a refill is possible.
      expect(screen.getByRole('button', { name: 'Fireball (1)' })).not.toBeDisabled();
    });

    it('Cancel/Skip never spends — the cancelled pick wastes nothing', () => {
      const onClose = vi.fn();
      render(<SaveAttackAoeModal {...baseProps} onClose={onClose} />);

      fireEvent.click(pickerCheckbox('Goblin A'));
      fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

      expect(confirmSaveAttackPickerSpend).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).not.toHaveBeenCalled();
    });
  });

  describe('overlay lane (AreaEffectTargetModalBase)', () => {
    it('apply spends exactly once through the picker transport before resolving', async () => {
      randomDraws = [0.01, 0.01];
      render(<SaveAttackAoeModal {...overlayProps()} />);

      fireEvent.click(baseLaneCheckbox('Goblin A'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
      });

      expect(confirmSaveAttackPickerSpend).toHaveBeenCalledTimes(1);
      expect(confirmSaveAttackPickerSpend).toHaveBeenCalledWith(spendAction, { ...spendPlayerStats, targetName: 'overlay-1' }, 'test-campaign', 'cone');
      // The commit proceeded past the spend.
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalled();
      await waitFor(() => expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument());
    });

    it('a dwell-drain refusal keeps the overlay picker open with the danger face, releases the apply latch, and commits nothing', async () => {
      confirmSaveAttackPickerSpend.mockResolvedValue(REFUSAL);
      render(<SaveAttackAoeModal {...overlayProps()} />);

      fireEvent.click(baseLaneCheckbox('Goblin A'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
      });

      // The honest face + ZERO commit.
      const face = screen.getByTestId('picker-unpaid-refusal');
      expect(face).toHaveClass('sp-note', 'sp-note-danger');
      expect(face.textContent).toContain('Fireball has been used and cannot be used again until a Short Rest.');
      expect(face.textContent).toContain('Nothing was spent');
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
      // The base's page-wide apply latch is RELEASED (the refusal committed
      // nothing) — the lane is retryable, never wedged.
      expect(isApplyBusy()).toBe(false);
      // Still on the selection face (not "Resolving...").
      expect(screen.queryByText(/Resolving DEX saving throws/)).toBeNull();

      // The post-refill retry: the spend now passes and the commit proceeds.
      confirmSaveAttackPickerSpend.mockResolvedValue(null);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
      });
      expect(confirmSaveAttackPickerSpend).toHaveBeenCalledTimes(2);
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalled();
      // The stale refusal face is CLEARED on the successful leg — the user
      // never sees "Nothing was spent" beside the committed results.
      expect(screen.queryByTestId('picker-unpaid-refusal')).toBeNull();
    });
  });

  describe('lane-inactive actions', () => {
    it('an automation-less action (monster host shape) never runs the spend leg', async () => {
      hasSaveAttackPickerSpendLane.mockReturnValue(false);
      randomDraws = [0.01, 0.01];
      render(<SaveAttackAoeModal {...baseProps} action={{ name: 'Fire Breath', save_dc: 18 }} />);

      fireEvent.click(pickerCheckbox('Goblin A'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Fire Breath (1)' }));
      });

      expect(confirmSaveAttackPickerSpend).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        type: 'ability_use',
        abilityName: 'Fire Breath',
      }));
    });
  });
});
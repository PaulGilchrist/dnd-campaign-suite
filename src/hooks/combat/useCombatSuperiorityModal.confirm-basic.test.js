// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCombatSuperiorityModal } from './useCombatSuperiorityModal.js';

vi.mock('../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  executeManeuver: vi.fn(),
  onCombatSuperioritySelected: vi.fn(),
}));

import { addEntry } from '../../services/ui/logService.js';
import { executeManeuver, onCombatSuperioritySelected } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';

const mockPlayerStats = { name: 'Thorin', level: 5 };
const mockCampaignName = 'test-campaign';
const singleUseModal = { action: { name: 'Test Maneuver' } };
const selectionModal = { action: { name: 'Select Maneuvers' } };

const mockRollAttack = vi.fn();
const mockRollDamage = vi.fn();
const mockOnPopupHtml = vi.fn();

// Opens the modal and confirms — the exact seam every test drives. The
// options bag's conditionAttackMode is the sheet's net condition attack mode
// (W-COND-OA #30 sibling threading); existing callers omit it → undefined →
// byte-identical shape.
async function openAndConfirm(modalPayload, selected = [], singleUseManeuverName, conditionAttackMode) {
  const { result } = renderHook(() =>
    useCombatSuperiorityModal(mockPlayerStats, mockCampaignName, mockRollAttack, mockRollDamage, { onPopupHtml: mockOnPopupHtml, conditionAttackMode })
  );
  act(() => {
    result.current.setCombatSuperiorityModal(modalPayload);
  });
  await act(async () => {
    await result.current.handleCombatSuperiorityConfirm(selected, singleUseManeuverName);
  });
  return result;
}

// Captures window CustomEvents dispatched during a confirm; restored in afterEach.
function captureModalEvents() {
  const events = [];
  vi.spyOn(window, 'dispatchEvent').mockImplementation((event) => {
    events.push(event);
    return true;
  });
  return events;
}

// The production attack_roll result shape (executeManeuver.js Riposte leg):
// payload + context, optional logEntries/popup alongside. The top-level
// `popup` is what the single-use lane forwards as the `ripostePopup` roll
// option (CharSpecialActions shows it after the damage roll).
function attackRollResult({ attack, targetName, dieValue, baseDamageFormula, popup }) {
  const result = {
    type: 'attack_roll',
    payload: { attack, targetName },
    context: { superiorityDieValue: dieValue, baseDamageFormula },
  };
  if (popup !== undefined) result.popup = popup;
  return result;
}

const riposteAttack = { name: 'Riposte', hitBonus: 6, damageFormula: '1d6 + 3', damageType: 'Slashing' };

describe('useCombatSuperiorityModal - handleCombatSuperiorityConfirm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue({});
    executeManeuver.mockResolvedValue({});
    onCombatSuperioritySelected.mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should do nothing when the modal is not open', async () => {
    const { result } = renderHook(() => useCombatSuperiorityModal(mockPlayerStats, mockCampaignName));

    await act(async () => {
      await result.current.handleCombatSuperiorityConfirm(['Test Maneuver']);
    });

    expect(result.current.combatSuperiorityModal).toBeNull();
    expect(onCombatSuperioritySelected).not.toHaveBeenCalled();
    expect(executeManeuver).not.toHaveBeenCalled();
  });

  describe('multi-maneuver selection path', () => {
    // The lane's full happy-path wiring in one pin: dispatch args, close,
    // log-result-entries flush, and the object popup payload rendering.
    it('should close the modal, dispatch the selection, log result entries and show the popup', async () => {
      const entry = { type: 'ability_use', characterName: 'Thorin', abilityName: 'Selection', description: 'Selected.' };
      onCombatSuperioritySelected.mockResolvedValue({
        logEntries: [entry],
        type: 'popup',
        payload: { name: 'Maneuver Selection', description: 'Maneuvers selected.' },
      });

      const result = await openAndConfirm(selectionModal, ['Rally', 'Disarming Attack']);

      expect(result.current.combatSuperiorityModal).toBeNull();
      expect(onCombatSuperioritySelected).toHaveBeenCalledWith(
        { name: 'Select Maneuvers' },
        mockPlayerStats,
        mockCampaignName,
        ['Rally', 'Disarming Attack'],
        undefined
      );
      expect(executeManeuver).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledWith(mockCampaignName, entry);
      expect(mockOnPopupHtml).toHaveBeenCalledWith(
        '<b><i class="fa-solid fa-bolt"></i> Maneuver Selection</b><br/>Maneuvers selected.<br/><span class="dice-roll-hint">click to dismiss</span>'
      );
    });

    it('should show a popup from the top-level popup property fallback', async () => {
      onCombatSuperioritySelected.mockResolvedValue({
        popup: { name: 'Pushing Attack', description: 'Target pushed 10 feet.' },
      });

      await openAndConfirm(selectionModal, ['Pushing Attack']);

      expect(mockOnPopupHtml).toHaveBeenCalledWith(
        '<b><i class="fa-solid fa-bolt"></i> Pushing Attack</b><br/>Target pushed 10 feet.<br/><span class="dice-roll-hint">click to dismiss</span>'
      );
    });

    it('should dispatch rally-choice-modal-show for a rallyChoice modal result', async () => {
      const payload = {
        playerStats: mockPlayerStats,
        campaignName: mockCampaignName,
        options: [{ label: 'Myself', value: 'Thorin' }],
      };
      onCombatSuperioritySelected.mockResolvedValue({ type: 'modal', modalName: 'rallyChoice', payload });

      const events = captureModalEvents();
      await openAndConfirm(selectionModal, ['Rally']);

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe('rally-choice-modal-show');
      expect(events[0].detail).toEqual(payload);
    });

    it('should ignore choice modals outside the multi-selection allowlist', async () => {
      onCombatSuperioritySelected.mockResolvedValue({
        type: 'modal',
        modalName: 'baitAndSwitchChoice',
        payload: { options: [] },
      });

      const events = captureModalEvents();
      await openAndConfirm(selectionModal, ['Bait and Switch']);

      expect(events).toHaveLength(0);
      expect(mockOnPopupHtml).not.toHaveBeenCalled();
      expect(mockRollAttack).not.toHaveBeenCalled();
    });

    // W-COND-OA #30 sibling — the multi-selection lane's dispatchAttackRollResult
    // call site threads the sheet's net condition attack mode through the SAME
    // shared fold as the single-use Riposte lane: a blinded attacker's Riposte
    // rolls at disadvantage; absent mode folds to undefined (the default
    // callers' byte-identical shape). Full options-bag equality pins the fold
    // AND the die-added bonus/formula math in one assertion per row.
    it.each([
      { mode: undefined, expected: undefined, label: 'absent mode folds to undefined (default callers)' },
      { mode: 'disadvantage', expected: 'disadvantage', label: 'blinded attacker folds to disadvantage' },
    ])('multi-selection attack_roll: $label', async ({ mode, expected }) => {
      onCombatSuperioritySelected.mockResolvedValue(attackRollResult({
        attack: riposteAttack,
        targetName: 'Troll',
        dieValue: 2,
        baseDamageFormula: '1d6 + 3',
      }));

      await openAndConfirm(selectionModal, ['Riposte'], undefined, mode);

      expect(mockRollAttack).toHaveBeenCalledWith('Riposte', 8, {
        targetName: 'Troll',
        forcedMode: expected,
        isOpportunityAttack: true,
        autoDamageFormula: '1d6 + 3 + 2 [Superiority]',
        autoDamageName: 'Riposte (Riposte)',
        damageType: 'Slashing',
        autoDamageRollResult: null,
        superiorityDieValue: 2,
      });
    });
  });

  describe('single-use maneuver path', () => {
    // The lane's full happy-path wiring in one pin: executeManeuver args,
    // close, log-result-entries flush, and the object popup payload rendering.
    it('should execute the maneuver, log result entries, show the popup and close the modal', async () => {
      const entry = { type: 'ability_use', characterName: 'Thorin', abilityName: 'Rally', description: 'Rally used.' };
      executeManeuver.mockResolvedValue({
        logEntries: [entry],
        type: 'popup',
        payload: { name: 'Disarming Attack', description: 'Target drops an item.' },
      });

      const result = await openAndConfirm(singleUseModal, [], 'Disarming Attack');

      expect(executeManeuver).toHaveBeenCalledWith(
        { name: 'Test Maneuver' },
        mockPlayerStats,
        mockCampaignName,
        'Disarming Attack'
      );
      expect(onCombatSuperioritySelected).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledWith(mockCampaignName, entry);
      expect(mockOnPopupHtml).toHaveBeenCalledWith(
        '<b><i class="fa-solid fa-bolt"></i> Disarming Attack</b><br/>Target drops an item.<br/><span class="dice-roll-hint">click to dismiss</span>'
      );
      expect(result.current.combatSuperiorityModal).toBeNull();
    });

    it('should pass a raw string popup payload through unchanged', async () => {
      executeManeuver.mockResolvedValue({ type: 'popup', payload: '<b>Test</b><br/>Description.' });

      await openAndConfirm(singleUseModal, [], 'Test');

      expect(mockOnPopupHtml).toHaveBeenCalledWith('<b>Test</b><br/>Description.');
    });

    it('should still close the modal when addEntry rejects', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      addEntry.mockRejectedValue(new Error('Log write failed'));
      executeManeuver.mockResolvedValue({
        logEntries: [{ type: 'ability_use', characterName: 'Thorin', abilityName: 'Rally', description: 'Rally used.' }],
      });

      const result = await openAndConfirm(singleUseModal, [], 'Rally');

      expect(result.current.combatSuperiorityModal).toBeNull();
      // The per-entry catch keeps the lane alive AND logs loudly (no silent loss).
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(String(errSpy.mock.calls[0][0])).toContain('log-error');
    });

    it.each([
      ['baitAndSwitchChoice', 'bait-and-switch-modal-show'],
      ['commanderStrikeChoice', 'commander-strike-modal-show'],
      ['rallyChoice', 'rally-choice-modal-show'],
      ['sweepingAttackTarget', 'sweeping-attack-modal-show'],
    ])('should dispatch %s → %s when executeManeuver returns that choice modal', async (modalName, eventName) => {
      const payload = {
        playerStats: mockPlayerStats,
        campaignName: mockCampaignName,
        options: [{ label: 'Myself', value: 'Thorin' }],
      };
      executeManeuver.mockResolvedValue({ type: 'modal', modalName, payload });

      const events = captureModalEvents();
      await openAndConfirm(singleUseModal, [], 'Maneuver');

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe(eventName);
      expect(events[0].detail).toEqual(payload);
    });

    // W-COND-OA #30 sibling (owner ruling 2026-12-20 — #884's CharReactions
    // OA-roll fold, #891's automation-lane fold): the attacker-own-condition
    // face FOLDS on the Riposte superiority-die roll lane too — a blinded
    // attacker's Riposte rolls at disadvantage (RAW: conditions apply to ALL
    // attack rolls, including OAs/Riposte). The pre-fix `forcedMode:
    // undefined` pin skipped it; the 'normal'/absent rows stay byte-identical
    // with the fold (foldConditionAttackMode → undefined). The result also
    // carries the production Riposte popup: it must ride through as the
    // `ripostePopup` roll option (CharSpecialActions renders it post-damage),
    // and the lane must NOT also fire an immediate popup for it.
    it.each([
      { mode: 'disadvantage', label: 'blinded attacker folds to disadvantage', expected: 'disadvantage' },
      { mode: 'normal', label: "'normal' folds to undefined (byte-identical to the pre-fix shape)", expected: undefined },
      { mode: undefined, label: 'absent mode folds to undefined (byte-identical to the pre-fix shape)', expected: undefined },
    ])('attack_roll result — $label', async ({ mode, expected }) => {
      const ripostePopup = { type: 'automation_info', name: 'Riposte', description: 'You riposte the troll!' };
      executeManeuver.mockResolvedValue(attackRollResult({
        attack: riposteAttack,
        targetName: 'Troll',
        dieValue: 2,
        baseDamageFormula: '1d6 + 3',
        popup: ripostePopup,
      }));

      await openAndConfirm(singleUseModal, [], 'Riposte', mode);

      expect(mockRollAttack).toHaveBeenCalledWith('Riposte', 8, {
        targetName: 'Troll',
        forcedMode: expected,
        isOpportunityAttack: true,
        autoDamageFormula: '1d6 + 3 + 2 [Superiority]',
        autoDamageName: 'Riposte (Riposte)',
        damageType: 'Slashing',
        autoDamageRollResult: null,
        superiorityDieValue: 2,
        ripostePopup,
      });
      expect(mockOnPopupHtml).not.toHaveBeenCalled();
    });

    it('should keep the base damage formula without superiority suffix when the die value is zero', async () => {
      executeManeuver.mockResolvedValue(attackRollResult({
        attack: { name: 'Counter', hitBonus: 5, damageFormula: '1d4 + 2', damageType: 'Slashing' },
        targetName: 'Bandit',
        dieValue: 0,
        baseDamageFormula: '1d4 + 2',
      }));

      await openAndConfirm(singleUseModal, [], 'Counter');

      expect(mockRollAttack).toHaveBeenCalledWith(
        'Counter',
        5,
        expect.objectContaining({
          autoDamageFormula: '1d4 + 2',
          superiorityDieValue: 0,
        })
      );
    });

    // Class A corrupt-face refusal pin (#1098 attack-lane family): a maneuver
    // payload attack without an authored damageType is corrupt (every builder
    // row carries it — equipment.json census) — the dispatch seam refuses
    // LOUDLY before the roll, zero fabricated writes (no roll, no 'Slashing'
    // fabrication into the options bag).
    it('should refuse the roll loudly when the payload attack carries no damageType', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      executeManeuver.mockResolvedValue(attackRollResult({
        attack: { name: 'Counter', hitBonus: 5, damageFormula: '1d4 + 2' },
        targetName: 'Bandit',
        dieValue: 2,
        baseDamageFormula: '1d4 + 2',
      }));

      await openAndConfirm(singleUseModal, [], 'Counter');

      expect(mockRollAttack).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(String(errSpy.mock.calls[0][0])).toContain('no damageType');
    });
  });
});

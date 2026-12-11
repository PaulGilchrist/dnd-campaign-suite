// @maintained-by-ai 2026-12-11 — deterministic unit coverage of resistanceHandler.js: popup payloads,
// guard lane, and the full applyResistance write contract (target effect, runtime keys, backstop
// expiration, concentration, log). Exact payloads over contains-matchers; guards assert no side effects.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

// registerTargetEffect's own merge/store semantics are covered by
// targetEffectDefinitions.test.js — here we only assert the handler delegates to it.
vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
  registerTargetEffect: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import {
  handle,
  applyResistance,
  getResistanceDamageType,
  isResistanceUsedThisTurn,
  setResistanceUsedThisTurn,
} from './resistanceHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as targetEffectDefinitions from '../../../combat/conditions/targetEffectDefinitions.js';

// ── Constants & Helpers ──────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';

const DAMAGE_TYPES = [
  'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Lightning',
  'Necrotic', 'Piercing', 'Poison', 'Radiant', 'Slashing', 'Thunder',
];

function makeAction(automation = {}) {
  return {
    name: 'Resistance',
    automation: {
      type: 'damage_reduction',
      reductionExpression: '1d4',
      damageTypes: [],
      trigger: 'damage_taken_of_chosen_resistance_type',
      casting_time: '1 action',
      ...automation,
    },
  };
}

function makeCombatSummary(creatureNames = []) {
  return {
    creatures: creatureNames.map((name, i) => ({
      name,
      initiative: 20 - i,
    })),
  };
}

// ── Tests ────────────────────────────────────────────────────────

describe('resistanceHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handle', () => {
    it('returns resistance target selection popup with full combat roster (caster included)', async () => {
      const action = makeAction();
      combatData.getCombatSummary.mockReturnValue(
        makeCombatSummary(['Cleric', 'Goblin', 'Orc'])
      );

      const result = await handle(action, { name: 'Cleric' }, CAMPAIGN_NAME, null);

      expect(combatData.getCombatSummary).toHaveBeenCalledWith(CAMPAIGN_NAME);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'resistance_target_selection',
          name: 'Resistance',
          creatureTargets: ['Cleric', 'Goblin', 'Orc'],
          damageTypes: DAMAGE_TYPES,
          automation: action.automation,
        },
      });
    });

    it('defaults payload automation to {} when the action has none', async () => {
      combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Goblin']));

      const result = await handle({ name: 'Resistance' }, { name: 'Cleric' }, CAMPAIGN_NAME, null);

      expect(result.payload.automation).toEqual({});
    });

    it('returns error popup with descriptive message when no combat context', async () => {
      const action = makeAction();
      combatData.getCombatSummary.mockReturnValue(null);

      const result = await handle(action, { name: 'Cleric' }, CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Resistance',
          description: 'No combat context found. Cannot apply Resistance.',
          automation: action.automation,
        },
      });
    });
  });

  describe('applyResistance', () => {
    it('returns null without side effects when targetName or chosenDamageType is missing', async () => {
      const action = makeAction();

      for (const [targetName, chosenDamageType] of [
        [null, 'fire'],
        ['', 'fire'],
        ['Goblin', null],
        ['Goblin', ''],
      ]) {
        const result = await applyResistance(action, { name: 'Cleric' }, CAMPAIGN_NAME, targetName, chosenDamageType);

        expect(result).toBeNull();
        expect(targetEffectDefinitions.registerTargetEffect).not.toHaveBeenCalled();
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(combatData.getCombatSummary).not.toHaveBeenCalled();
        expect(concentrationService.addConcentration).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      }
    });

    it('returns automation_info popup describing the applied resistance', async () => {
      const action = makeAction();
      combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Goblin']));

      const result = await applyResistance(action, { name: 'Cleric' }, CAMPAIGN_NAME, 'Goblin', 'fire');

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Resistance',
          automationType: 'damage_reduction',
          description: 'Resistance applied to Goblin. They reduce damage of Fire type by 1d4 (once per turn, Concentration).',
          automation: action.automation,
        },
      });
    });

    it('writes the full apply contract: effect registry, runtime keys, concentration, backstop expiration, log', async () => {
      const action = makeAction();
      const summary = makeCombatSummary(['Cleric', 'Goblin']);
      combatData.getCombatSummary.mockReturnValue(summary);

      await applyResistance(action, { name: 'Cleric' }, CAMPAIGN_NAME, 'Goblin', 'fIrE');

      // Target effect + runtime store: chosen type (casing normalized) and used-flag reset.
      expect(targetEffectDefinitions.registerTargetEffect).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        'Goblin',
        'resistance_damage_reduction',
        'Cleric',
        { chosenType: 'Fire' }
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'resistanceChosenDamageType',
        'Fire',
        CAMPAIGN_NAME
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'resistanceUsedThisTurn',
        false,
        CAMPAIGN_NAME
      );

      // Concentration on the caster, carrying the live combat summary.
      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        summary,
        'Cleric',
        'Resistance',
        10
      );

      // Backstop clock: authored 'Up to 1 minute' ⇒ {rounds:10, until:'combat'}
      // (owner ruling 2026-11-29 D1=B; concentration remains the primary ender).
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: 'Cleric',
        targetName: 'Goblin',
        effects: [
          { type: 'remove_target_effect', effectKey: 'resistance_damage_reduction', source: 'Cleric' },
        ],
        campaignName: CAMPAIGN_NAME,
        rounds: 10,
        until: 'combat',
      });

      // Spell-effect log entry.
      expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'spell_effect',
        characterName: 'Cleric',
        spellName: 'Resistance',
        targetName: 'Goblin',
        effects: ['Resistance (Fire): reduces damage of chosen type by 1d4, once per turn'],
        timestamp: expect.any(Number),
      });
    });
  });

  describe('getResistanceDamageType', () => {
    it('returns the stored damage type', () => {
      useRuntimeState.getRuntimeValue.mockReturnValue('Fire');

      expect(getResistanceDamageType('Goblin', CAMPAIGN_NAME)).toBe('Fire');
      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'resistanceChosenDamageType',
        CAMPAIGN_NAME
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('isResistanceUsedThisTurn', () => {
    it('is true only for a stored boolean true', () => {
      for (const [stored, expected] of [
        [true, true],
        [false, false],
        [null, false],
        [undefined, false],
        ['true', false], // strict === true: a stringified flag must not pass
      ]) {
        useRuntimeState.getRuntimeValue.mockReturnValue(stored);

        expect(isResistanceUsedThisTurn('Goblin', CAMPAIGN_NAME)).toBe(expected);
      }
      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'resistanceUsedThisTurn',
        CAMPAIGN_NAME
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('setResistanceUsedThisTurn', () => {
    it('writes the flag through the runtime store', () => {
      setResistanceUsedThisTurn('Goblin', true, CAMPAIGN_NAME);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'resistanceUsedThisTurn',
        true,
        CAMPAIGN_NAME
      );
    });
  });
});

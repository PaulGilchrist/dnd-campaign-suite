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

// B1-3 (2014/5e lane) consume-write seams: the te-bucket drain, the d4 roll,
// and the combatSummary persistence all assert through these mocks.
vi.mock('../../../combat/conditions/targetEffectsBucket.js', () => ({
  writeTargetEffectsBucket: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: {
    set: vi.fn(),
    get: vi.fn(),
  },
}));

// ── Imports ──────────────────────────────────────────────────────

import {
  handle,
  applyResistance,
  applyResistanceSaveBonus,
  consumeResistanceSaveBonus,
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
import * as targetEffectsBucket from '../../../combat/conditions/targetEffectsBucket.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import storage from '../../../ui/storage.js';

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

  // ── B1-3 (owner ruling 2026-12-20 — resistance-ruleset-aware): the 2014/5e
  // lane. applyResistanceSaveBonus arms the d4-to-one-save te; the 2024
  // applyResistance contract above stays byte-identical. ──────────────────

  describe('applyResistanceSaveBonus (2014/5e lane)', () => {
    const saveBonusAction = { name: 'Resistance', automation: { type: 'resistance_save_bonus' } };

    it('refuses loudly with zero writes when targetName is missing', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await applyResistanceSaveBonus(saveBonusAction, { name: 'Cleric' }, CAMPAIGN_NAME, null);

      expect(result).toBeNull();
      expect(errorSpy).toHaveBeenCalled();
      expect(targetEffectDefinitions.registerTargetEffect).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(combatData.getCombatSummary).not.toHaveBeenCalled();
      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('writes the full apply contract: te registry, concentration, backstop expiration, log, popup', async () => {
      const summary = makeCombatSummary(['Cleric', 'Goblin']);
      combatData.getCombatSummary.mockReturnValue(summary);

      const result = await applyResistanceSaveBonus(saveBonusAction, { name: 'Cleric' }, CAMPAIGN_NAME, 'Goblin');

      // The armed te row IS the once-state — no runtime latch keys (the 2024
      // lane's resistanceChosenDamageType/resistanceUsedThisTurn writes never
      // happen on this lane).
      expect(targetEffectDefinitions.registerTargetEffect).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        'Goblin',
        'resistance_save_bonus',
        'Cleric'
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();

      // Concentration on the caster — the 2024 lane's byte-shape (dc 10).
      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        summary,
        'Cleric',
        'Resistance',
        10
      );

      // Backstop clock: authored 'Up to 1 minute' ⇒ {rounds:10, until:'combat'}
      // — the same clause clock as the 2024 lane.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: 'Cleric',
        targetName: 'Goblin',
        effects: [
          { type: 'remove_target_effect', effectKey: 'resistance_save_bonus', source: 'Cleric' },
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
        effects: ['Resistance: once before the spell ends, the target can roll a d4 and add the number rolled to one saving throw of its choice — the spell then ends'],
        timestamp: expect.any(Number),
      });

      // Execution-report popup (the 2024 lane's popup idiom).
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Resistance',
          automationType: 'resistance_save_bonus',
          description: 'Resistance applied to Goblin. Once before the spell ends, they can roll a d4 and add the number rolled to one saving throw of their choice — then the spell ends.',
          automation: saveBonusAction.automation,
        },
      });
    });
  });

  describe('consumeResistanceSaveBonus (once-then-ends lifecycle)', () => {
    it('is byte-inert zero when no te row is armed', () => {
      useRuntimeState.getRuntimeValue.mockReturnValue([]);

      const result = consumeResistanceSaveBonus('Goblin', CAMPAIGN_NAME, { saveType: 'DEX' });

      expect(result).toEqual({ bonus: 0, applied: false });
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(targetEffectsBucket.writeTargetEffectsBucket).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('is byte-inert zero without a target name', () => {
      const result = consumeResistanceSaveBonus(null, CAMPAIGN_NAME, { saveType: 'DEX' });

      expect(result).toEqual({ bonus: 0, applied: false });
      expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
    });

    it('rolls the d4, strips the armed te, ends the caster Resistance concentration, and logs', () => {
      const armed = [
        { target: 'Goblin', effect: 'resistance_save_bonus', source: 'Cleric', duration: 'concentration' },
        { target: 'Orc', effect: 'bless_bonus', source: 'Bard', duration: 'concentration' },
      ];
      useRuntimeState.getRuntimeValue.mockReturnValue(armed);
      diceRoller.rollExpression.mockReturnValue({ total: 3, rolls: [3] });
      const summary = {
        creatures: [
          { name: 'Cleric', concentration: { spell: 'Resistance', dc: 10 } },
          { name: 'Goblin' },
        ],
      };
      combatData.getCombatSummary.mockReturnValue(summary);

      const result = consumeResistanceSaveBonus('Goblin', CAMPAIGN_NAME, { saveType: 'DEX' });

      expect(result).toEqual({ bonus: 3, applied: true });
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d4');

      // The armed row is stripped; the unrelated bless row survives (the
      // drain-to-evict canonical bucket writer).
      expect(targetEffectsBucket.writeTargetEffectsBucket).toHaveBeenCalledWith(
        [armed[1]],
        CAMPAIGN_NAME,
        true
      );

      // The caster's Resistance concentration ends (the spell is gone).
      expect(summary.creatures[0].concentration).toBeNull();
      expect(storage.set).toHaveBeenCalledWith('combatSummary', summary, CAMPAIGN_NAME);

      // The honest end row.
      expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'spell_effect',
        characterName: 'Cleric',
        spellName: 'Resistance',
        targetName: 'Goblin',
        effects: ['Resistance: Goblin added 3 to its DEX saving throw — the spell ends.'],
        timestamp: expect.any(Number),
      });
    });

    it('never touches another concentration spell in the caster slot', () => {
      useRuntimeState.getRuntimeValue.mockReturnValue([
        { target: 'Goblin', effect: 'resistance_save_bonus', source: 'Cleric', duration: 'concentration' },
      ]);
      diceRoller.rollExpression.mockReturnValue({ total: 2, rolls: [2] });
      const summary = {
        creatures: [
          { name: 'Cleric', concentration: { spell: 'Spiritual Weapon', dc: 10 } },
        ],
      };
      combatData.getCombatSummary.mockReturnValue(summary);

      const result = consumeResistanceSaveBonus('Goblin', CAMPAIGN_NAME, { saveType: 'CON' });

      expect(result).toEqual({ bonus: 2, applied: true });
      // The spell-name guard: the other concentration spell stands.
      expect(summary.creatures[0].concentration).toEqual({ spell: 'Spiritual Weapon', dc: 10 });
      expect(storage.set).not.toHaveBeenCalled();
    });
  });
});

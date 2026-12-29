// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:48:23 — deterministic unit coverage of resistanceHandler.js:
// popup payloads, guard lanes (loud refusal, zero writes), and the full write contracts
// (target effect, runtime keys, concentration, backstop expiration, log) for BOTH
// ruleset lanes — 2024 damage reduction (applyResistance) and 2014/5e save bonus
// (applyResistanceSaveBonus + the consumeResistanceSaveBonus once-then-ends lifecycle).
// Exact payloads over contains-matchers; guards assert no side effects. Seam wiring is
// pinned in saveProcessing.resistance-save.test.js / useLoggedDiceRollSaves.test.js /
// SavePromptModal.resistance.test.jsx (which delegates the unit contract here) — not
// re-pinned in this file.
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

  describe('applyResistance (2024 damage-reduction lane)', () => {
    it('returns null with zero side effects when targetName or chosenDamageType is missing', async () => {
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

    it('returns the automation_info popup AND writes the full apply contract', async () => {
      const action = makeAction();
      const summary = makeCombatSummary(['Cleric', 'Goblin']);
      combatData.getCombatSummary.mockReturnValue(summary);

      const result = await applyResistance(action, { name: 'Cleric' }, CAMPAIGN_NAME, 'Goblin', 'fIrE');

      // Popup — the chosen type is normalized into the user-facing copy.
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

    it('skips the concentration stamp with a loud console.error on a null combat summary — no TypeError crash, zero concentration writes (#481 null-guard)', async () => {
      // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
      // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
      // pre-load). The guard skips the stamp; the te row + chooser keys + backstop-clock
      // legs still complete (POST-SPEND: loud refusal + skip the stamp, nothing fabricated).
      for (const summary of [null, undefined]) {
        combatData.getCombatSummary.mockReturnValue(summary);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const result = await applyResistance(makeAction(), { name: 'Cleric' }, CAMPAIGN_NAME, 'Goblin', 'fire');

          expect(result.type, String(summary)).toBe('popup');
          expect(expirations.addExpiration, String(summary)).toHaveBeenCalled();
          expect(errorSpy, String(summary)).toHaveBeenCalledWith(
            '[resistanceHandler] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
            'Cleric'
          );
          expect(concentrationService.addConcentration, String(summary)).not.toHaveBeenCalled();
        } finally {
          errorSpy.mockRestore();
        }
      }
    });
  });

  describe('runtime key accessors', () => {
    it('read/write the canonical keys; the used-flag gate is strict-true', () => {
      // Chosen-type read: canonical key, no write side effect.
      useRuntimeState.getRuntimeValue.mockReturnValue('Fire');

      expect(getResistanceDamageType('Goblin', CAMPAIGN_NAME)).toBe('Fire');
      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'resistanceChosenDamageType',
        CAMPAIGN_NAME
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();

      // Used-flag write: canonical key through the runtime store.
      setResistanceUsedThisTurn('Goblin', true, CAMPAIGN_NAME);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'resistanceUsedThisTurn',
        true,
        CAMPAIGN_NAME
      );

      // Used-flag read: strict === true — a stringified flag must not pass,
      // and reading never writes.
      useRuntimeState.setRuntimeValue.mockClear();
      for (const [stored, expected] of [
        [true, true],
        [false, false],
        [null, false],
        [undefined, false],
        ['true', false],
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

    it('skips the concentration stamp with a loud console.error on a null combat summary — no TypeError crash, zero concentration writes (#481 null-guard)', async () => {
      // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
      // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
      // pre-load). The guard skips the stamp; the armed te row + backstop-clock legs
      // still complete (POST-SPEND: loud refusal + skip the stamp, nothing fabricated).
      for (const summary of [null, undefined]) {
        combatData.getCombatSummary.mockReturnValue(summary);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const result = await applyResistanceSaveBonus(saveBonusAction, { name: 'Cleric' }, CAMPAIGN_NAME, 'Goblin');

          expect(result.type, String(summary)).toBe('popup');
          expect(targetEffectDefinitions.registerTargetEffect, String(summary)).toHaveBeenCalled();
          expect(expirations.addExpiration, String(summary)).toHaveBeenCalled();
          expect(errorSpy, String(summary)).toHaveBeenCalledWith(
            '[resistanceHandler] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
            'Cleric'
          );
          expect(concentrationService.addConcentration, String(summary)).not.toHaveBeenCalled();
        } finally {
          errorSpy.mockRestore();
        }
      }
    });
  });

  describe('consumeResistanceSaveBonus (once-then-ends lifecycle)', () => {
    it('is byte-inert zero when unarmed — no target name, or no armed te row', () => {
      // No target name: short-circuits before reading the store.
      expect(consumeResistanceSaveBonus(null, CAMPAIGN_NAME, { saveType: 'DEX' })).toEqual({ bonus: 0, applied: false });
      expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();

      // Target present but no armed row: rolls nothing, writes nothing, logs nothing.
      useRuntimeState.getRuntimeValue.mockReturnValue([]);

      expect(consumeResistanceSaveBonus('Goblin', CAMPAIGN_NAME, { saveType: 'DEX' })).toEqual({ bonus: 0, applied: false });
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(targetEffectsBucket.writeTargetEffectsBucket).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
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
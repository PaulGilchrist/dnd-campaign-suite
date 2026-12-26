// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20
// Deterministic unit tests for the :1097 Sculpt Spells execution lane (5e +
// 2024 Evocation — registered as sculpt_spells_allies_auto_save in
// PASSIVE_RULE_EFFECTS, services/automation/index.js; owner ruling 2026-12-19
// BATCH 5 + the B1-1 rename 2026-12-20). The expression resolver is REAL here
// — the binding face IS token resolution (the row's '1 + spell_level' + the
// cast-context spellLevel binding → cantrip 1 / 3rd-level 4 per PHB p.117;
// unbound → verbatim survival → loud refusal). Only the combat context and the
// stamp-write/log boundaries are mocked; no timers.
// The chooser/stamp/save leg is the soulstitch modal lane — the CONSUMPTION
// contract is owned by useLoggedDiceRollUtils.core.test.js +
// handleNpcSaveDamage tests; this file pins the handler's own
// guards/count-resolution/payload contract + the applySoulstitchSelection
// write counterpart (migrated from the retired soulstitchSpellsHandler.test.js
// with the B1-1 rename — the stamp lane's mechanism is feature-name-agnostic).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/combat/loggedDiceRollUtils.js', () => ({
  soulstitchStampKey: (n) => `_${String(n).replace(/\s+/g, '_')}_Soulstitch_Spells_active`,
}));

import { handle, applySoulstitchSelection } from './sculptSpellsHandler.js';
import * as combatData from '../../../../services/encounters/combatData.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../../services/ui/logService.js';

const campaignName = 'test-campaign';
const STAMP_KEY = '_TestWizard_Soulstitch_Spells_active';

// The disk row's automation verbatim (public/data/classes.json:13436-13441 —
// the 5e Evocation Sculpt Spells row; the '1 + spell_level' count shape is
// #780-landed and pinned on disk by automationExpressions.test.js).
function makeDiskAutomation(overrides = {}) {
  return {
    type: 'passive_rule',
    effect: 'sculpt_spells_allies_auto_save',
    count_expression: '1 + spell_level',
    casting_time: '1 action',
    ...overrides,
  };
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    level: 14,
    proficiency: 6,
    class: { class_levels: [{ level: 14 }] },
    ...overrides,
  };
}

function makeAction(automation = {}, spell = {}) {
  return {
    name: 'Sculpt Spells',
    automation: makeDiskAutomation(automation),
    spell,
  };
}

function makeEvocationAction(overrides = {}) {
  return makeAction(overrides, { school: 'Evocation', dc: 15, level: 3 });
}

function stubCreatures(names) {
  combatData.getCombatSummary.mockReturnValue({ creatures: names.map(name => ({ name })) });
}

describe('sculptSpellsHandler.handle', () => {
  let errorSpy;
  let warnSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    // Default combat context; guard tests override explicitly.
    stubCreatures(['Goblin1']);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // The evaluator's string-fallback warn fires on the unbound face — silenced
    // (the handler's own console.error is the asserted loud face).
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  describe('early return guards', () => {
    it('should return null when spell school is not Evocation', async () => {
      const action = makeAction({}, { school: 'Transmutation', dc: 15, level: 3 });
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toBeNull();
    });

    it('should return null when spell is missing entirely', async () => {
      const action = makeAction({}, undefined);
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toBeNull();
    });

    it('should return null when spell has no save (missing dc, dc 0, and no auto.saveType)', async () => {
      const noDc = await handle(makeAction({}, { school: 'Evocation', level: 3 }), makePlayerStats(), campaignName, null);
      const zeroDc = await handle(makeAction({}, { school: 'Evocation', dc: 0, level: 3 }), makePlayerStats(), campaignName, null);

      expect(noDc).toBeNull();
      expect(zeroDc).toBeNull();
    });

    it('should return null when combat summary has no creatures', async () => {
      combatData.getCombatSummary.mockReturnValue({ creatures: null });

      const result = await handle(makeEvocationAction(), makePlayerStats(), campaignName, null);

      expect(result).toBeNull();
    });

    it('should return modal with empty eligibleTargets when combat summary creatures is empty array', async () => {
      combatData.getCombatSummary.mockReturnValue({ creatures: [] });

      const result = await handle(makeEvocationAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.eligibleTargets).toEqual([]);
    });

    it('should proceed when spell has no dc but auto.saveType is present', async () => {
      const action = makeAction({ saveType: 'strength' }, { school: 'Evocation', level: 3 });
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
    });
  });

  // ── the spell_level binding face (owner ruling :1097 BUILD face iii) ──────
  describe('count resolution — the spell_level binding', () => {
    it('resolves the 3rd-level slot face to 4 (1 + the spell\'s level, PHB p.117)', async () => {
      const action = makeAction({}, { school: 'Evocation', dc: 15, level: 3 });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.maxSelections).toBe(4);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('resolves the cantrip face to exactly 1 — level 0 is NOT coerced to 1 (#755 residual)', async () => {
      // The twin soulstitch handler's `spell?.level || 1` coercion would give
      // 2 here; the spell_level token carries the data level 0 → 1 + 0 = 1.
      const action = makeAction({}, { school: 'Evocation', dc: 15, level: 0 });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.maxSelections).toBe(1);
    });

    it('prefers action.spellSlotLevel over spell.level (the upcast face)', async () => {
      const action = makeAction({}, { school: 'Evocation', dc: 15, level: 5 });
      action.spellSlotLevel = 2;

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.maxSelections).toBe(3);
    });

    it('keeps a 0 spellSlotLevel (caller-flagged cantrip cast) — 0 is not skipped by the ?? chain', async () => {
      const action = makeAction({}, { school: 'Evocation', dc: 15, level: 3 });
      action.spellSlotLevel = 0;

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.maxSelections).toBe(1);
    });

    it('REFUSES LOUDLY when the cast context is unbound (no slot level, no spell level) — verbatim token, zero modal', async () => {
      const action = makeAction({}, { school: 'Evocation', dc: 15 });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sculpt Spells',
          automationType: 'passive_rule',
          description: 'Sculpt Spells: Could not calculate the number of protected creatures (1 + spell_level).',
          automation: makeDiskAutomation(),
        },
      });
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('[sculptSpellsHandler] Refusing Sculpt Spells'),
      );
    });

    it('REFUSES LOUDLY when the row carries no count_expression', async () => {
      const action = makeAction({ count_expression: undefined }, { school: 'Evocation', dc: 15, level: 3 });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('[sculptSpellsHandler] Refusing Sculpt Spells'),
      );
    });

    it('REFUSES LOUDLY when the count resolves below 1 (row-defect face)', async () => {
      const action = makeAction({ count_expression: 'spell_level' }, { school: 'Evocation', dc: 15, level: 0 });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('Sculpt Spells: Could not calculate the number of protected creatures (spell_level).');
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('[sculptSpellsHandler] Refusing Sculpt Spells'),
      );
    });
  });

  describe('modal payload construction', () => {
    it('should return full modal payload with defaults, references, and combat context', async () => {
      const action = makeEvocationAction();
      const stats = makePlayerStats();

      const result = await handle(action, stats, campaignName, 'DungeonMap');

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('soulstitchSpells');
      expect(result.payload).toEqual({
        action,
        playerStats: stats,
        campaignName,
        mapName: 'DungeonMap',
        featureName: 'Sculpt Spells',
        maxSelections: 4,
        eligibleTargets: ['Goblin1'],
        spellName: 'Unknown',
        spellSchool: 'evocation',
      });
      // payload carries the exact objects, not clones
      expect(result.payload.action).toBe(action);
      expect(result.payload.playerStats).toBe(stats);
    });

    it('should lowercase spellSchool in payload', async () => {
      const action = makeAction({}, { school: 'EVOCATION', dc: 15, level: 3 });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.spellSchool).toBe('evocation');
    });

    it('should exclude the caster from eligible targets ("other creatures you can see")', async () => {
      stubCreatures(['Ally1', 'TestWizard', 'Enemy1']);

      const result = await handle(makeEvocationAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.eligibleTargets).toEqual(['Ally1', 'Enemy1']);
    });

    it('should default featureName to "Sculpt Spells" when action.name is missing', async () => {
      const action = {
        automation: makeDiskAutomation(),
        spell: { school: 'Evocation', dc: 15, level: 3 },
      };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.featureName).toBe('Sculpt Spells');
    });

    it('should use action.name as featureName when provided', async () => {
      const action = {
        name: 'Custom Evocation Feature',
        automation: makeDiskAutomation(),
        spell: { school: 'Evocation', dc: 15, level: 3 },
      };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.featureName).toBe('Custom Evocation Feature');
    });

    it('should read spell from action.payload.spell when action.spell is missing', async () => {
      const action = {
        name: 'Sculpt Spells',
        automation: makeDiskAutomation(),
        payload: { spell: { school: 'Evocation', dc: 15, level: 3, name: 'Fireball' } },
      };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.spellName).toBe('Fireball');
    });

    it('should default spellName to "Unknown" when no spell name is available', async () => {
      const action = makeEvocationAction();
      action.spell.name = undefined;

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.spellName).toBe('Unknown');
    });
  });
});

// ── applySoulstitchSelection — the chooser modal's single-writer stamp write
// (CLA-321). Migrated from the retired soulstitchSpellsHandler.test.js with the
// B1-1 rename: the FEATURE name in every pin is the book's 'Sculpt Spells'; the
// stamp lane's mechanism (soulstitchStampKey → _Name_Soulstitch_Spells_active)
// is the shared feature-name-agnostic lane and keeps its identity.
describe('sculptSpellsHandler.applySoulstitchSelection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('empty selection handling', () => {
    it('should return info popup for empty, null, or undefined selection', async () => {
      const results = await Promise.all([
        applySoulstitchSelection(makeAction(), makePlayerStats(), campaignName, []),
        applySoulstitchSelection(makeAction(), makePlayerStats(), campaignName, null),
        applySoulstitchSelection(makeAction(), makePlayerStats(), campaignName, undefined),
      ]);

      results.forEach(result => {
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Sculpt Spells',
            description: 'Sculpt Spells: No creatures chosen.',
          },
        });
      });
    });

    it('should clear the stamp (decline = no protection this cast) and not log when no creatures selected', async () => {
      await applySoulstitchSelection(makeAction(), makePlayerStats(), campaignName, []);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'TestWizard',
        STAMP_KEY,
        [],
        campaignName,
      );
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('should use custom featureName in empty selection popup', async () => {
      const customAction = {
        name: 'Custom Sculptor',
        automation: makeDiskAutomation(),
        spell: { school: 'Evocation', dc: 15, level: 3 },
      };

      const result = await applySoulstitchSelection(customAction, makePlayerStats(), campaignName, []);

      expect(result.payload).toEqual({
        type: 'automation_info',
        name: 'Custom Sculptor',
        description: 'Custom Sculptor: No creatures chosen.',
      });
    });

    it('should default featureName to "Sculpt Spells" when action.name is missing', async () => {
      const action = {
        automation: makeDiskAutomation(),
        spell: { school: 'Evocation', dc: 15, level: 3 },
      };

      const result = await applySoulstitchSelection(action, makePlayerStats(), campaignName, ['Goblin1']);

      expect(result.payload.name).toBe('Sculpt Spells');
      expect(result.payload.description).toBe('Sculpt Spells: Goblin1 automatically succeed on saves and take no damage.');
    });
  });

  describe('successful selection', () => {
    it('should store selected creatures under the persistent active key only (no cast-timestamp key)', async () => {
      const selectedNames = ['Goblin1'];

      await applySoulstitchSelection(makeAction(), makePlayerStats(), campaignName, selectedNames);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'TestWizard',
        STAMP_KEY,
        selectedNames,
        campaignName,
      );
    });

    it('should log ability_use entry with full character, ability, and selection details', async () => {
      const selectedNames = ['Goblin1', 'Goblin2', 'Goblin3'];

      await applySoulstitchSelection(makeAction(), makePlayerStats(), campaignName, selectedNames);

      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestWizard',
        abilityName: 'Sculpt Spells',
        description: 'Sculpt Spells: 3 creature(s) chosen for automatic save success: Goblin1, Goblin2, Goblin3',
      });
    });

    it('should return success popup with full pinned composition', async () => {
      const selectedNames = ['Goblin1', 'Goblin2'];

      const result = await applySoulstitchSelection(makeAction(), makePlayerStats(), campaignName, selectedNames);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sculpt Spells',
          description: 'Sculpt Spells: Goblin1, Goblin2 automatically succeed on saves and take no damage.',
          automation: makeDiskAutomation(),
        },
      });
    });

    it('should use custom featureName from action.name in popup', async () => {
      const customAction = {
        name: 'Custom Sculptor',
        automation: makeDiskAutomation(),
        spell: { school: 'Evocation', dc: 15, level: 3 },
      };

      const result = await applySoulstitchSelection(customAction, makePlayerStats(), campaignName, ['Goblin1']);

      expect(result.payload).toEqual({
        type: 'automation_info',
        name: 'Custom Sculptor',
        description: 'Custom Sculptor: Goblin1 automatically succeed on saves and take no damage.',
        automation: makeDiskAutomation(),
      });
    });
  });
});
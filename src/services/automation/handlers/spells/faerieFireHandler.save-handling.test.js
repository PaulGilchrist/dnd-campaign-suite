// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * faerieFire TRIO lane #1908 — save-handling OUTCOMES (faerieFireHandler.js).
 * Canonical TRIO SEAM MAP lives in faerieFireHandler.handle.test.js header (#1907).
 *  - #1908 THIS FILE — owns the save-outcome internals: outlineTarget (campaign
 *        targetEffects SHAPE written via writeTargetEffectsBucket, target
 *        activeBuffs shape + conditionImmunity, the remove_faerie_fire backstop
 *        expiration {rounds:10, until:'combat'} per the owner duration law,
 *        Invisible-condition removal + removal log, unrelated-conditions no-touch),
 *        recordFaerieFireSaveSuccess (success payload + save_result envelope +
 *        zero-write guard), the per-target ability_use log envelopes (content pins
 *        only — prompt OPTIONS and immunity-gate COUNTS belong to #1907, never
 *        re-absorbed), and the registerSpellConcentration wiring (areaSpellUtils.js
 *        runs LIVE over the combatData/concentrationService/storage mocks + the
 *        window combat-summary-updated dispatch).
 *  - #1907 faerieFireHandler.handle.test.js — handle orchestration (selection,
 *        prompt options, gate counts, mixed-dispatch smoke). Closes there:
 *        'should return early when all creatures are the caster' — no duplicate here.
 *  - #1909 faerieFireHandler.summary.test.js — owns the faerieFireSummary template,
 *        runtime-store fallbacks (null/non-array legs incl. the activeConditions
 *        no-write fallback), per-site addEntry .catch() exercises, and the
 *        concentration-DC proficiency fallback.
 *
 * Trimmed 2026-12-11 (18→10), consolidations only where the execution path was
 * identical: the three failed-save state writes (te + buffs + expiration) → one
 * outcome test; the two re-cast replace-in-place tests → one (the te leg was weak
 * — it cast AS the existing source, so retargeting was never proven; both legs now
 * seed distinct old sources and expect the new caster's source); the applied-note +
 * save_result-failure + addTargetResult trio → one record test; the three
 * successful-save tests → one; concentration-DC + window-event → one. STRENGTHENED:
 * the invisible-absent no-touch test now seeds ['blinded'], so a strip-everything
 * bug fails here too (the old [] seed could not distinguish that bug).
 *
 * Re-maintained 2026-12-25 (count unchanged, 10): sibling seam maps verified
 * (#1907 owns selection/gates/prompt-options; #1909 owns summary templates, DC
 * fallbacks, .catch sites — no duplicate here). STRENGTHENED two strip-everything
 * seed gaps: the re-cast test now seeds an unrelated target's te row + a 'Bless'
 * buff and expects both spared (bucket merge, not bucket replace; buff filter is
 * name-matched only), and the invisible-removal test seeds ['blinded','Invisible']
 * and expects ['blinded'] written (case-insensitive match + other conditions kept).
 *
 * Caller liveness (verified at source 2026-12-11; line cites re-verified
 * 2026-12-18): rules/features/faerieFireService.js
 * triggerFaerieFire → executeHandler → HANDLER_MAP `faerie_fire: handleFaerieFire`
 * (automation/index.js :571, import :273). Live consumers of the emitted te/buffs:
 * clearExpirationEffects.js ('remove_faerie_fire' → handleRemoveFaerieFire :277),
 * concentrationService.js clearFaerieFire :333. (The 2026-10-16 header cited
 * automationRouter.js L255 — faerie_fire is not routed there; dispatch is the
 * index.js HANDLER_MAP.)
 *
 * Captured-listener pattern: makeSaveListener returns a pre-resolved promise — handle
 * awaits its own chain, so no setTimeout / vi.waitFor graces anywhere in this file.
 * Turn-based: 'concentration' / 'Concentration, up to 1 minute' are latch strings
 * cleared at concentration/initiative/rest seams via addExpiration — never a wall-clock.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './faerieFireHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as damageRollback from '../../common/damageRollback.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// deleteRuntimeKey included because targetEffectsBucket.js (LIVE here) imports it
// for the drain-to-evict empty-bucket branch — the handler never empties the bucket,
// but the mock surface must match the module's imports.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Faerie Fire',
    automation: { type: 'faerie_fire', saveType: 'DEX', saveDc: 15, ...automation },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster' },
    { name: 'Orc', type: 'monster' },
    { name: 'TestCaster', gridX: 5, gridY: 10 },
  ],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

function mockGetRuntimeValue(dispatch) {
  runtimeState.getRuntimeValue.mockImplementation((playerName, key, _cName) => dispatch(playerName, key, _cName));
}

function mockEmptyStores() {
  mockGetRuntimeValue((playerName, key) => {
    if (key === 'targetEffects') return [];
    if (key === 'activeBuffs') return [];
    if (key === 'activeConditions') return [];
    return null;
  });
}

function makeSaveListener(promiseResult, promptId) {
  return { promptId: promptId || 'faerie-prompt', promise: Promise.resolve(promiseResult) };
}

function setupFailedSaveMock() {
  damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
  savePrompt.buildSaveDc.mockReturnValue(15);
  mockEmptyStores();
  savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));
}

function setupSuccessfulSaveMock() {
  damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
  savePrompt.buildSaveDc.mockReturnValue(20);
  savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: true }));
}

describe('faerieFireHandler.save-handling', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('failed save — outlineTarget effect state', () => {
    it('should apply the full outlined-effect state: targetEffect, activeBuffs, and a 10-round combat backstop expiration', async () => {
      setupFailedSaveMock();

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // te SHAPE via writeTargetEffectsBucket — the only campaign te writer in this lane.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [{ target: 'Goblin', effect: 'faerie_fire', source: 'TestCaster', duration: 'concentration' }],
        campaignName,
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'activeBuffs',
        [{
          name: 'Faerie Fire',
          effect: 'faerie_fire',
          duration: 'Concentration, up to 1 minute',
          source: 'TestCaster',
          conditionImmunity: ['invisible'],
        }],
        campaignName,
      );
      // Owner duration law: the authored 'Concentration, up to 1 minute' backstop
      // clock is {rounds:10, until:'combat'} — concentration stays the primary ender.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'Goblin',
        effects: [{ type: 'remove_faerie_fire' }],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });

    it('should replace an existing effect and buff in place on re-cast, retargeting the source to the new caster and sparing every other row', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      // Stale rows from DIFFERENT casters: the write must carry the current caster's
      // source on the replaced row, keep the UNRELATED target's te row byte-identical
      // (bucket merge, not bucket replace), and keep the UNRELATED buff (filter is
      // name === 'Faerie Fire' only — a strip-everything bug fails here).
      mockGetRuntimeValue((playerName, key) => {
        if (key === 'targetEffects') {
          return [
            { target: 'Goblin', effect: 'faerie_fire', source: 'OldCaster', duration: 'concentration' },
            { target: 'Orc', effect: 'faerie_fire', source: 'OldCaster', duration: 'concentration' },
          ];
        }
        if (key === 'activeBuffs') {
          return [
            {
              name: 'Faerie Fire',
              effect: 'faerie_fire',
              duration: 'Concentration, up to 1 minute',
              source: 'AncientFaerie',
              conditionImmunity: ['invisible'],
            },
            { name: 'Bless', effect: 'bless', source: 'Cleric' },
          ];
        }
        if (key === 'activeConditions') return [];
        return null;
      });
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [
          { target: 'Goblin', effect: 'faerie_fire', source: 'TestCaster', duration: 'concentration' },
          { target: 'Orc', effect: 'faerie_fire', source: 'OldCaster', duration: 'concentration' },
        ],
        campaignName,
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'activeBuffs',
        [
          { name: 'Bless', effect: 'bless', source: 'Cleric' },
          {
            name: 'Faerie Fire',
            effect: 'faerie_fire',
            duration: 'Concentration, up to 1 minute',
            source: 'TestCaster',
            conditionImmunity: ['invisible'],
          },
        ],
        campaignName,
      );
    });

    it('should remove only the invisible condition (case-insensitive) and log the removal envelope', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      // Mixed-case seed proves the toLowerCase match; the surviving 'blinded' proves
      // the write keeps other conditions (a strip-everything bug fails here too).
      mockGetRuntimeValue((playerName, key) => {
        if (key === 'targetEffects') return [];
        if (key === 'activeBuffs') return [];
        if (key === 'activeConditions') return ['blinded', 'Invisible'];
        return null;
      });
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'activeConditions',
        ['blinded'],
        campaignName,
      );

      const removedEntry = addEntry.mock.calls.find(
        ([, entry]) => entry.type === 'condition' && entry.action === 'removed'
      );
      expect(removedEntry).toBeDefined();
      expect(removedEntry[1]).toEqual(expect.objectContaining({
        characterName: 'Goblin',
        condition: 'Invisible',
        reason: 'Faerie Fire spell — affected creatures can\'t benefit from invisibility',
      }));
    });

    it('should leave other conditions untouched when the target is not invisible', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      // A non-invisible condition is seeded so a strip-everything bug (rewriting or
      // emptying the list without an invisible match) fails this no-write assertion.
      mockGetRuntimeValue((playerName, key) => {
        if (key === 'targetEffects') return [];
        if (key === 'activeBuffs') return [];
        if (key === 'activeConditions') return ['blinded'];
        return null;
      });
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        'Goblin',
        'activeConditions',
        expect.any(Array),
        campaignName,
      );
    });
  });

  describe('failed save — log and rollback envelopes', () => {
    it('should record the failed save: condition-applied note, save_result envelope, and rollback result', async () => {
      setupFailedSaveMock();

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const appliedEntry = addEntry.mock.calls.find(
        ([, entry]) => entry.type === 'condition' && entry.action === 'applied'
      );
      expect(appliedEntry).toBeDefined();
      expect(appliedEntry[1]).toEqual(expect.objectContaining({
        characterName: 'Goblin',
        condition: 'Faerie Fire',
        reason: 'Faerie Fire spell',
        note: 'Goblin is outlined by Faerie Fire: sheds Dim Light in 10-foot radius, is immune to the Invisible condition, and attack rolls against it have Advantage.',
      }));

      const saveResultEntry = addEntry.mock.calls.find(
        ([, entry]) => entry.type === 'save_result' && entry.success === false
      );
      expect(saveResultEntry).toBeDefined();
      expect(saveResultEntry[1]).toEqual({
        type: 'save_result',
        characterName: 'TestCaster',
        rollType: 'save-faerie-fire',
        targetName: 'Goblin',
        saveDc: 15,
        saveType: 'DEX',
        success: false,
        description: 'Goblin failed DEX save against Faerie Fire. Outlined in light.',
      });

      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['faerie_fire'],
        appliedDamage: 0,
      });
    });

    it('should log the ability_use prompt entry with the action name, DC, and promptId', async () => {
      setupFailedSaveMock();

      // Custom name proves abilityName follows action.name (not a hardcoded 'Faerie Fire').
      const customAction = { name: 'My Faerie Fire', automation: { type: 'faerie_fire', saveType: 'DEX', saveDc: 15 } };
      await handle(customAction, makePlayerStats(), campaignName, null);

      const abilityEntry = addEntry.mock.calls.find(
        ([, entry]) => entry.type === 'ability_use' && entry.promptId
      );
      expect(abilityEntry).toBeDefined();
      expect(abilityEntry[1]).toEqual({
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'My Faerie Fire',
        description: 'TestCaster casts Faerie Fire! Goblin must make a DEX save (DC 15) or be outlined in light.',
        promptId: 'faerie-prompt',
      });
    });

    it('should log an ability_use entry for an immune creature without a promptId', async () => {
      const combatWithImmune = {
        ...baseCombatContext,
        creatures: [
          { name: 'IronGolem', type: 'monster', weaknessesAndResistivities: { immunities: ['DEX'] } },
          { name: 'TestCaster', gridX: 5, gridY: 10 },
        ],
      };
      damageUtils.getCombatContext.mockResolvedValue(combatWithImmune);
      savePrompt.buildSaveDc.mockReturnValue(15);
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const immuneEntry = addEntry.mock.calls.find(
        ([, entry]) => entry.type === 'ability_use' && entry.description?.includes('immune')
      );
      expect(immuneEntry).toBeDefined();
      expect(immuneEntry[1]).toEqual({
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Faerie Fire',
        description: 'IronGolem is immune to Faerie Fire (DEX immunity).',
      });
    });
  });

  describe('successful save — recordFaerieFireSaveSuccess', () => {
    it('should write no effect state and record the success outcome', async () => {
      setupSuccessfulSaveMock();

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Zero-application guard: no state writes, no expiration, no condition log.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(addEntry.mock.calls.find(
        ([, entry]) => entry.type === 'condition' && entry.action === 'applied' && entry.condition === 'Faerie Fire'
      )).toBeUndefined();

      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: 0,
        total: 0,
        conditions: [],
        appliedDamage: 0,
      });

      const saveResultEntry = addEntry.mock.calls.find(
        ([, entry]) => entry.type === 'save_result' && entry.success === true
      );
      expect(saveResultEntry).toBeDefined();
      expect(saveResultEntry[1]).toEqual({
        type: 'save_result',
        characterName: 'TestCaster',
        rollType: 'save-faerie-fire',
        targetName: 'Goblin',
        saveDc: 20,
        saveType: 'DEX',
        success: true,
        description: 'Goblin succeeded on DEX save against Faerie Fire.',
      });
    });
  });

  describe('concentration registration', () => {
    it('should register concentration from spellAbilities.saveDc, persist the summary, and dispatch combat-summary-updated', async () => {
      const summary = { creatures: [{ name: 'TestCaster' }, { name: 'Goblin' }] };
      combatData.getCombatSummary.mockReturnValue(summary);
      setupSuccessfulSaveMock();

      const playerStats = makePlayerStats({ spellAbilities: { saveDc: 16 } });
      const dispatchEventSpy = vi.spyOn(window, 'dispatchEvent');

      await handle(makeAction(), playerStats, campaignName, null);

      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        summary,
        'TestCaster',
        'Faerie Fire',
        16,
      );
      expect(storage.set).toHaveBeenCalledWith('combatSummary', summary, campaignName);
      expect(dispatchEventSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'combat-summary-updated' }));
      dispatchEventSpy.mockRestore();
    });

    it('should skip concentration registration when there is no combat summary', async () => {
      combatData.getCombatSummary.mockReturnValue(null);
      setupSuccessfulSaveMock();

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
    });
  });
});
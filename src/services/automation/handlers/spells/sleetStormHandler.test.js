// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// ── sleetStormHandler.test.js — #1963 lane: handle() GATES + FRONT DOOR ──
// (shared subject: sleetStormHandler.js — quartet siblings pinned below)
// Lane pins (6 tests):
//   • Early returns — notice popup + no-side-effect guards on missing/empty
//     combat context AND on an empty metaCtx.targets selection.
//   • Selection + prompt shape — metaCtx.targets restricts to the named
//     creature with the EXACT createSaveListener options (DEX/DC/dcSuccess,
//     buildSaveDc-threaded). The no-metaCtx ALL-creatures-in-store-order
//     INCLUDING-CASTER fallback (RAW quirk, areaSpellUtils preserves order)
//     is pinned by its canonical home handleResults.test.js ("posts one
//     entry per target" — identical execution path, stronger full-string
//     pins); NOT duplicated here.
//   • Dead heightenTarget byte inertness (B7-A #30 / S268 sweep deleted the
//     read): the byte never reaches any target's config.
//   • Cast-time cs-row Prone immunity (isProneImmune) — case-insensitive
//     spelling table skips the prompt; the immunity ability_use entry's exact
//     shape; its addEntry rejection contained (console.error, popup returned).
// Canonical-home honors (zero shed): .handle.test.js (#1961 —
//   applySleetStormProneTarget internals, tracking-key write, duration →
//   rounds, addExpiration, registerSpellConcentration); .areaSave.test.js
//   (processSleetStormAreaSave recurring-save content — never imported here);
//   .handleResults.test.js (#1962 — storeSpellLastAttack positive,
//   addTargetResult/save_result success, summary prose, all-creatures
//   selection quirk); .cast-immunity.test.js (#34(iii) player gate —
//   playerIsImmuneToCondition off the roster-threaded 5th arg). Save
//   outcomes on this side are captured but NEVER asserted (failSaveListener
//   only lets the loop run); immunity is the only asserted skip face here.
// Liveness (grep-verified 2026-12-24): LIVE — index.js:279 imports handle;
//   'sleet_storm' (:588) AND 'sleet_storm_area_save' (:561) both dispatch to
//   handle() [the area_save key NOT reaching processSleetStormAreaSave is an
//   upstream flag, not this lane's to fix]; processSleetStormAreaSave is LIVE
//   via expireStaleEffects.js:57. Production feeds: areaExecute stamps
//   metaCtx {targets} (useSimpleSpellHandlers.js:191, registered :547);
//   sleetStormService.triggerSleetStorm builds the action with NO metaCtx
//   (all-creatures leg) and threads metaCtx.characters as handle()'s 5th arg.
// Arity: dispatch (index.js:746) passes 5 args; handle consumes all 5
//   (characters → sleetCastTargetIsImmune — exercised in cast-immunity).
//   Tests here call the 4-arg shape: fixtures carry no player immunity rows
//   (the caster row's gate hits the mocked playerIsImmuneToCondition → falsy).
// Turn-based: zero timers — captured save promises resolve immediately.
// vi.clearAllMocks does NOT clear mockReturnValue or Once-queues (Vitest
//   semantics): every save-loop test arms createSaveListener explicitly; the
//   immunity-entry rejection uses mockRejectedValueOnce at the exact call
//   site, and beforeEach resets addEntry (handleResults idiom) so no
//   unconsumed Once can leak across tests.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../combat/automation/automationImmunities.js', () => ({
  playerIsImmuneToCondition: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn().mockResolvedValue({}),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './sleetStormHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as damageRollback from '../../common/damageRollback.js';

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'test-map';
const casterName = 'TestWizard';

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    spellAbilities: { saveDc: 15 },
    ...overrides,
  };
}

// Merges INSIDE automation (production reads action.automation); metaCtx
// stays top-level — matches areaAction (useSimpleSpellHandlers.js:137-142).
function makeAction(automation = {}) {
  return {
    name: 'Sleet Storm',
    automation: {
      type: 'sleet_storm',
      saveType: 'DEX',
      saveDc: 15,
      ...automation,
    },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
    { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
    { name: casterName, type: 'player', gridX: 5, gridY: 10 },
  ],
};

// Captured save promise resolves immediately (no timers). Fresh object per
// call via mockImplementation(failSaveListener) — never a value carried over
// from another test.
function failSaveListener() {
  return {
    promptId: 'sleet-prompt',
    promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
  };
}

function armPromptPath() {
  savePrompt.buildSaveDc.mockReturnValue(15);
  savePrompt.createSaveListener.mockImplementation(failSaveListener);
}

function targetNamesOfListenerCalls() {
  return savePrompt.createSaveListener.mock.calls.map(c => c[1].targetName);
}

// ── Tests: handle ──────────────────────────────────────────────

describe('sleetStormHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations — reset the floating addEntry mock
    // explicitly so an unconsumed Once-rejection can never leak (handleResults idiom).
    logService.addEntry.mockReset().mockResolvedValue({});
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
  });

  describe('early returns', () => {
    it('returns notice popup, prompting and writing nothing, on missing/empty combat context', async () => {
      for (const cs of [null, {}, { creatures: [] }]) {
        vi.clearAllMocks();
        damageUtils.getCombatContext.mockResolvedValue(cs);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Sleet Storm');
        expect(result.payload.description).toBe(
          'No creatures in combat. Sleet Storm has no effect.'
        );
        // no-side-effect guard: selection, rollback store, tracking store,
        // expiration and all prompts stay untouched
        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      }
    });
  });

  describe('target selection + save prompt shape', () => {
    it('metaCtx.targets selects ONLY the named creature — exact DEX prompt options, buildSaveDc-threaded DC', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      armPromptPath();
      const playerStats = makePlayerStats();
      const action = { ...makeAction(), metaCtx: { targets: ['Goblin'] } };

      await handle(action, playerStats, campaignName, mapName);

      expect(savePrompt.buildSaveDc).toHaveBeenCalledTimes(1);
      expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(action.automation, playerStats);
      // exact-key pin — catches any missing OR extra option (no disadvantage
      // key: B7-A #30/S268 deleted the dead heightenTarget read)
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'DEX',
        saveDc: 15,
        dcSuccess: 'none',
      });
    });

    it('empty metaCtx.targets array is truthy at the resolver → notice popup, no prompts', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);

      const result = await handle(
        { ...makeAction(), metaCtx: { targets: [] } },
        makePlayerStats(),
        campaignName,
        mapName,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.name).toBe('Sleet Storm');
      expect(result.payload.description).toBe('No creatures selected for Sleet Storm.');
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
    });

    it('metaCtx.heightenTarget (dead byte — B7-A #30/S268 read deleted) never reaches any target config', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      armPromptPath();

      await handle(
        { ...makeAction(), metaCtx: { targets: ['Goblin', 'Orc'], heightenTarget: 'Orc' } },
        makePlayerStats(),
        campaignName,
        mapName,
      );

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
      expect(targetNamesOfListenerCalls()).toEqual(['Goblin', 'Orc']);
      // strict two-row table — identical exact-key configs, the byte is inert
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(
        1,
        campaignName,
        { targetName: 'Goblin', saveType: 'DEX', saveDc: 15, dcSuccess: 'none' },
      );
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(
        2,
        campaignName,
        { targetName: 'Orc', saveType: 'DEX', saveDc: 15, dcSuccess: 'none' },
      );
    });
  });

  describe('prone immunity (isProneImmune, cs-row cast-time lane)', () => {
    it('any immunities spelling of prone skips the save prompt — strict spelling table', async () => {
      for (const spelling of ['Prone', 'prone', 'PRONE']) {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        damageUtils.getCombatContext.mockResolvedValue({
          creatures: [
            { name: 'Goblin', type: 'monster', weaknessesAndResistivities: { immunities: [spelling] } },
            { name: 'Orc', type: 'monster' },
            { name: casterName, type: 'player', gridX: 5, gridY: 10 },
          ],
        });
        armPromptPath();

        await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(targetNamesOfListenerCalls()).toEqual(['Orc', casterName]);
      }
    });

    it('immune target: no prompt; ability_use entry exact shape; its addEntry rejection contained (console.error, popup returned)', async () => {
      damageUtils.getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Goblin', type: 'monster', weaknessesAndResistivities: { immunities: ['prone'] } },
        ],
      });
      savePrompt.buildSaveDc.mockReturnValue(15);
      const err = new Error('log error');
      logService.addEntry.mockRejectedValueOnce(err);
      const consoleError = vi.spyOn(console, 'error').mockReturnValue();

      try {
        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        // exact-key pin of the immunity entry (canonical home: this lane) —
        // call args are recorded even though the promise rejects
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Sleet Storm',
          description: 'Goblin is immune to Sleet Storm (Prone immunity).',
        });
        // rejection contained: logged once, cast still completes with the
        // summary (the immune target counted as saved)
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(consoleError).toHaveBeenCalledWith('[sleetStorm] Error:', err);
        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
          'No creatures affected by Sleet Storm. 1 creature(s) saved.'
        );
      } finally {
        consoleError.mockRestore();
      }
    });
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — IMPROVE-AND-TRIM re-maintain (22→20 it
//   definitions; 27 cases — no coverage removed, every case pins a distinct
//   branch): the S249 'ABSENT rules ⇒ settled 5e default' leg folded into the
//   CON-leg full-census test as a parameterized discriminant input (identical
//   execution path, stronger assertions than the standalone minimal test);
//   the condition-merge + concentration-dedup write tests consolidated into
//   one it.each (the dedup test's extra read pin was redundant with the
//   failed-save full read census); the error-handling it.each strengthened
//   from a condition-write length pin to an exact write census; afterEach
//   added to the vitest import (the S249/S297 describes relied on the
//   global); header rewritten — function-name references replace rotting
//   source line numbers (the 2026-12-23 S249/S297 source commits shifted
//   every cited line). The concentrationService mock KEEPS addConcentration
//   although this lane never calls it — the unmocked areaSpellUtils.js in
//   the import graph imports it (a mock missing an imported export fails
//   the link).
// ── sleetStormHandler.areaSave.test.js — lane map & contracts ──────────────
// Lane (this) — .areaSave: processSleetStormAreaSave ONLY — the recurring
//   per-creature DEX-save lane, fired at the caster-turn initiative seam by
//   expireStaleEffects.js (the in-area enumeration lives THERE: targetEffects
//   filter effect==='sleet_storm' && source===caster → per-target re-force;
//   pinned in expirations_expireStaleEffects.test.js). LIVE-wired. This is
//   the ONLY quartet file that imports processSleetStormAreaSave; the
//   siblings all import handle():
//   • sleetStormHandler.handle.test.js        — cast-time application: per-
//     target applySleetStormProneTarget (activeConditionMeta, breakConcentration,
//     targetEffects, condition/concentration_lost logs), tracking-key write,
//     duration→rounds parsing, addExpiration, registerSpellConcentration
//   • sleetStormHandler.handleResults.test.js — cast outcome reporting:
//     storeSpellLastAttack, per-target ability_use entries, summary popup
//   • sleetStormHandler.test.js               — handle() early returns, target
//     selection, save-prompt shape, prone immunity via weaknessesAndResistivities
//   • sleetStormHandler.cast-immunity.test.js — the CAST-time player-immunity
//     gate (handle() lane; automationImmunities REAL there — no overlap with
//     this file's AREA-lane immunity contract)
// RAW check (sleetStormHandler.js): weather area spell, 20-ft-radius / 40-ft-
//   tall cylinder, heavily obscured, difficult terrain, Concentration ≤ 1
//   minute. The area save is DEX (NOT CON) and there is NO damage
//   (appliedDamage: 0 on every addTargetResult — "2d8 cold + 1d4 bludgeoning"
//   is ice storm). Fail = Prone. Turn-based: the area persists via runtime-
//   store tracking + concentration; zero timers in the module (grep-verified).
//   This lane stores NO durations/expirations (the handle lane owns those).
// Gate ORDER (sleet-DISTINCT bytes; do not family-merge blindly):
//   shouldSkipSleetAreaSave runs map/in-area → already-prone (case-
//   insensitive) → player immunity. The grease twin (#1921) runs immunity
//   BEFORE the prone read — the exact-array read censuses below fail if
//   either lane re-orders. Where an assertion is identical except the
//   handler name, a family-wide it.each consolidation is a REPORT-ONLY
//   recommendation (owner sign-off pending on the shared guard table).
// Immunity contract: shouldSkipSleetAreaSave AWAITS getCombatContext (an
//   un-awaited Promise has no .creatures — the 2026-11-23 production defect:
//   the player-immunity branch was structurally unreachable and immune PCs
//   took Prone from the recurring area save; fixed, grease twin). The gate
//   receives the roster-resolved targetStats PARAMETER verbatim — the runtime
//   'computedStats' bucket had NO producer and its read is DELETED (one
//   canonical shape). monsterContext/playerContext resolve a row ONLY when
//   awaited, so a dropped await reddens the immunity pins. The immunity leg
//   is PLAYER-ONLY: a monster row skips the check even with an immunity-
//   carrying stats arg threaded.
// Edition discriminant (S249 F2 + S297 — owner rulings 2026-12-23 "all book
//   written rules honestly implemented"): tracking.rules stamps the cast
//   ruleset ('5e' | '2024'; ABSENT ⇒ the settled 5e default — the rulesFactory
//   `rules || '5e'` idiom). 2014/default: the DEX failure is Prone ONLY; the
//   turn-start CON save (processSleetStormConcentrationSave — the official
//   PHB errata V2.0 trigger: "If a creature STARTS ITS TURN in the spell's
//   area and is concentrating...") is the SOLE concentration-loss path, and
//   the area DEX-fail delta (no activeConditionMeta/targetEffects write, no
//   addExpiration, no breakConcentration/getCombatSummary, no 'condition'/
//   'concentration_lost' rows, no storeSpellLastAttack) is BOOK-TRUE and its
//   census pins stand UNREVERSED. 2024: the text FOLDS "and lose
//   Concentration" into the DEX failure at BOTH seams —
//   applySleetAreaSaveFailure breaks via the shared breakSleetConcentration
//   (self-gating: a non-concentrating target breaks nothing — no persist, no
//   concentration_lost row) and NO CON leg runs. Prose faces are
//   edition-aware throughout (the lose/loses verb forms).
// Field consumption (fixpass#442, grease-twin idiom): the lane reads
//   tracking.saveDc, tracking.radius AND tracking.saveType, FORWARDED into
//   createSaveListener, both save_result rows and every prose surface (a raw
//   ability token — no registry derivation). The sole producer (handle)
//   writes saveType:'DEX', so prod bytes are unchanged; the divergent-'CON'
//   test proves the forwarding. tracking.duration/timestamp/mapName are
//   stored by handle but never read by this lane.
// Arity (per #1878): every getRuntimeValue CALL this lane makes is 3-arg in
//   source (the read-side campaignName is inert vs the real 2-param
//   signature); setRuntimeValue writes ARE 4-arg with campaignName threaded.
// Mock factories carry BASE implementations inline (vi.fn(async…)) so they
//   survive vi.resetAllMocks() — no *Once chains; outcome-keyed impls
//   (mockSavesByType, rejectType-keyed addEntry) instead.
// Flags (reported, not silently kept):
//   • WIRED 2026-11-19 (owner "WIRE IT"): the remove_sleet_storm_area
//     expiration (finite rounds×10 + until:'combat' marker per the 2026-11-29
//     duration law — 1 round = 6 seconds; the 2026-10 Infinity sentinel is
//     RETIRED) is PRODUCED by the handle lane and consumed by
//     clearExpirationEffects.js EXPIRATION_HANDLERS — the clock nulls the
//     tracking key (pin: clearExpirationEffects.grease-sleet-zone-expiry.test.js).
//   • registry note: automation/index.js dispatches BOTH 'sleet_storm_area_save'
//     and 'sleet_storm' keys to handle() — not to this export; trio dispatch
//     is owned by index.webDispatch.test.js.
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(), // import-graph only — the process lane never calls it
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

// Import-side-effect isolation only — the process lane never writes expirations.
vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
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
  addTargetResult: vi.fn(async () => ({})),
}));

// ── Imports ────────────────────────────────────────────────────

import { processSleetStormAreaSave } from './sleetStormHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as automationImmunities from '../../../combat/automation/automationImmunities.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as storageMock from '../../../ui/storage.js';

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'test-map';
const casterName = 'TestWizard';
const targetName = 'Goblin';

// Reader mirrors the writer's key normalisation (handle stores
// `_sleetStorm_${caster.replace(/\s+/g,'_')}`): 'Test Wizard' → _sleetStorm_Test_Wizard
const trackingKeyFor = (caster) => `_sleetStorm_${caster.replace(/\s+/g, '_')}`;
const concentrationKeyFor = (caster) => `_sleetStorm_concentration_${caster.replace(/\s+/g, '_')}`;
const TRACKING_KEY = trackingKeyFor(casterName);
const CONCENTRATION_KEY = concentrationKeyFor(casterName);

function makeTracking(overrides = {}) {
  return {
    caster: casterName,
    saveDc: 15,
    saveType: 'DEX',
    radius: 20,
    ...overrides,
  };
}

// Exact-key runtime router. NOTE (Option A landing): there is NO
// `computedStats` bucket key any more — the immunity gate receives the
// roster-resolved stats as the targetStats PARAMETER
// (bug-zone-save-computedstats-bucket-has-no-producer).
function routeRuntime({
  caster = casterName,
  activeConditions = [],
  concentration = [],
  tracking = makeTracking(),
} = {}) {
  const trackingKey = trackingKeyFor(caster);
  const concentrationKey = concentrationKeyFor(caster);
  useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
    if (key === concentrationKey) return concentration;
    if (key === trackingKey) return tracking;
    if (key === 'activeConditions') return activeConditions;
    return null;
  });
}

// getCombatContext in the ASYNC contract (production shape, per the 2026-11-23
// await-fix): the source awaits it before reading .creatures. Pins that need
// the player-immunity branch resolve a PLAYER row, so a dropped await drops
// the row to undefined and fails them (the old sync-mock shape passed even
// un-awaited — that mock lie hid the defect).
function monsterContext(name = targetName) {
  damageUtils.getCombatContext.mockResolvedValue({
    creatures: [{ name, type: 'monster' }],
  });
}

function playerContext(name = targetName) {
  damageUtils.getCombatContext.mockResolvedValue({
    creatures: [{ name, type: 'player' }],
  });
}

function mockSave(success, { roll, total, promptId = `sleet-area-${success ? 'ok' : 'fail'}` } = {}) {
  const outcome = success
    ? { success: true, roll: roll ?? 14, total: total ?? 14 }
    : { success: false, roll: roll ?? 5, total: total ?? 5 };
  savePrompt.createSaveListener.mockReturnValue({ promptId, promise: Promise.resolve(outcome) });
}

// Happy-path base: in-area monster, valid tracking, save resolves `success`.
function setupAreaSave(success = false) {
  routeRuntime();
  monsterContext();
  mockSave(success);
}

// ── Tests: processSleetStormAreaSave ───────────────────────────

describe('sleetStormHandler.processSleetStormAreaSave', () => {
  beforeEach(() => {
    vi.resetAllMocks(); // factories carry inline base impls — nothing to reinstall
  });

  describe('tracking guards', () => {
    it('returns null for missing or saveDc-less tracking, reading ONLY the tracking key', async () => {
      routeRuntime({ tracking: null });
      expect(await processSleetStormAreaSave(casterName, targetName, campaignName, mapName)).toBeNull();

      routeRuntime({ tracking: { caster: casterName } }); // no saveDc
      expect(await processSleetStormAreaSave(casterName, targetName, campaignName, mapName)).toBeNull();

      // both guard legs: read census is the tracking read ONLY (3-arg) —
      // no later channel (range, conditions, context, prompt, log, write) touched
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
        [casterName, TRACKING_KEY, campaignName],
        [casterName, TRACKING_KEY, campaignName],
      ]);
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('skip gates (gate-order read censuses)', () => {
    // Sleet order is map → already-prone → immunity (grease twin is the
    // reverse for the last two): each exact read census FAILS on re-ordering.
    it.each([
      {
        title: 'already prone (case-insensitive activeConditions read)',
        setup: () => {
          routeRuntime({ activeConditions: ['PrOnE'] });
          monsterContext();
        },
        expectReads: [
          [casterName, TRACKING_KEY, campaignName],
          [targetName, 'activeConditions', campaignName],
        ],
      },
      {
        title: 'outside the tracked radius',
        setup: () => {
          routeRuntime({ tracking: makeTracking({ radius: 20 }) });
          monsterContext();
          rangeCheck.isWithinRange.mockResolvedValue(false);
        },
        expectReads: [[casterName, TRACKING_KEY, campaignName]], // prone read never reached — range gate is FIRST
      },
      {
        title: 'immune player — gate receives the PASSED roster stats verbatim',
        setup: () => {
          routeRuntime();
          playerContext();
          automationImmunities.playerIsImmuneToCondition.mockReturnValue(true);
        },
        // prone read precedes the immunity gate; no concentration read
        expectReads: [
          [casterName, TRACKING_KEY, campaignName],
          [targetName, 'activeConditions', campaignName],
        ],
        expectImmunityCall: {
          conditionKey: 'prone',
          playerStats: { name: targetName, immunities: ['prone'] },
          getRuntimeValue: expect.any(Function),
          campaignName,
        },
      },
    ])('skips the save entirely when the target is $title — zero spends', async (c) => {
      const rosterStats = { name: targetName, immunities: ['prone'] };
      c.setup();

      expect(await processSleetStormAreaSave(casterName, targetName, campaignName, mapName, rosterStats)).toBeNull();

      // exact-array read census: nothing after the firing gate is read
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual(c.expectReads);
      // the computedStats bucket (deleted with Option A) is never read
      expect(useRuntimeState.getRuntimeValue.mock.calls.every(([, key]) => key !== 'computedStats')).toBe(true);
      // gate ORDER: the range check is FIRST on all three skip legs (the
      // out-of-radius case fires the gate by answering false — call #1)
      expect(rangeCheck.isWithinRange).toHaveBeenCalledTimes(1);
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(casterName, targetName, 20);
      if (c.expectImmunityCall) {
        expect(automationImmunities.playerIsImmuneToCondition).toHaveBeenCalledWith(c.expectImmunityCall);
      } else {
        // out-of-range never fetches the immunity context; already-prone
        // returns BEFORE the context fetch (prone gate sits ahead of it)
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        expect(automationImmunities.playerIsImmuneToCondition).not.toHaveBeenCalled();
      }
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('skips the range check when mapName is null and proceeds with the save', async () => {
      routeRuntime();
      monsterContext();
      mockSave(true);

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, null);

      expect(result.type).toBe('popup');
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    });

    it('proceeds with the save when isWithinRange throws (map data unavailable)', async () => {
      routeRuntime();
      monsterContext();
      rangeCheck.isWithinRange.mockRejectedValue(new Error('map not found'));
      mockSave(true);
      const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue();

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(result.type).toBe('popup');
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(consoleWarn).toHaveBeenCalledWith(
        '[sleetStormHandler] Map data unavailable, proceeding with save:',
        expect.any(Error),
      );
      consoleWarn.mockRestore();
    });
  });

  describe('immunity contract (awaited async context)', () => {
    it.each([
      ['roster-resolved stats', { name: targetName, immunities: [] }],
      ['absent roster target (undefined stats → the rule guard answers false)', undefined],
    ])('non-immune player with %s proceeds to the save — gate receives the param verbatim', async (_case, stats) => {
      routeRuntime();
      playerContext();
      automationImmunities.playerIsImmuneToCondition.mockReturnValue(false);
      mockSave(true);

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName, stats);

      expect(result.type).toBe('popup');
      // The param IS the stats object playerIsImmuneToCondition reads — passed
      // directly, never re-wrapped under a computedStats key.
      expect(automationImmunities.playerIsImmuneToCondition).toHaveBeenCalledWith({
        conditionKey: 'prone',
        playerStats: stats,
        getRuntimeValue: expect.any(Function),
        campaignName,
      });
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    });

    it('immunity leg is player-only: monster row with an immunity-carrying stats arg still saves', async () => {
      // Awaited contract + defect-incompatible: the resolved MONSTER row keeps
      // the immunity check out even when an immunity-carrying roster arg is
      // threaded (roster lookup by cs-row TYPE, not by the passed stats).
      routeRuntime();
      monsterContext();
      automationImmunities.playerIsImmuneToCondition.mockReturnValue(true);
      mockSave(true);

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName, { name: targetName, immunities: ['prone'] });

      expect(result.type).toBe('popup');
      expect(automationImmunities.playerIsImmuneToCondition).not.toHaveBeenCalled();
    });
  });

  describe('save outcome sequences', () => {
    it('failed save — exact request, ordered log census (promptId-paired), popup, ordered write census condition→concentration, and ZERO handle-lane side effects', async () => {
      routeRuntime();
      monsterContext();
      mockSave(false, { promptId: 'p-fail' });

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sleet Storm',
          // S297: 2014/default face — Prone only; the CON leg's clause
          // (when it fires) carries the concentration outcome.
          description: 'Goblin failed the DEX save (DC 15). Becomes Prone.',
        },
      });

      // re-forced at the turn-start seam: DEX save at the tracked DC, ONE
      // listener, tracking extras (radius/duration/timestamp) never forwarded
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveType: 'DEX',
        saveDc: 15,
      });

      // ordered full-array log census: ability_use carries the SAME promptId
      // the listener returned (pairing — stray-prompt detector), then the
      // save_result outcome entry. Exactly 2 — no 'condition'/
      // 'concentration_lost' entries leak in from the handle lane.
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Sleet Storm',
          description: 'Goblin must make a DEX save (DC 15) or become Prone (Sleet Storm area).',
          promptId: 'p-fail',
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-sleet-storm',
          targetName,
          saveDc: 15,
          saveType: 'DEX',
          success: false,
          description: 'Goblin failed DEX save against Sleet Storm. Becomes Prone.',
        }],
      ]);

      // ordered full-array write census (4-arg, campaignName threaded):
      // condition append, then the caster-side concentration-loss tracker.
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['prone'], campaignName],
        [casterName, CONCENTRATION_KEY, [targetName], campaignName],
      ]);

      // exact read census: tracking (process), skip-gate conditions
      // (shouldSkip), re-read on apply, concentration list — nothing else
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
        [casterName, TRACKING_KEY, campaignName],
        [targetName, 'activeConditions', campaignName],
        [targetName, 'activeConditions', campaignName],
        [casterName, CONCENTRATION_KEY, campaignName],
      ]);

      // rollback ledger: ONE entry, failure shape, zero damage (no dice here)
      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: 5,
        total: 5,
        conditions: ['prone'],
        appliedDamage: 0,
      });

      // Lane-delta guards (folded in 2026-12-13 from the retired
      // lane-delta describe — identical execution path): the exact
      // write/log censuses above already exclude activeConditionMeta/
      // targetEffects writes and 'condition'/'concentration_lost' log
      // entries; these four pin the remaining handle-lane side effects
      // (their positive pins live in #1961 handle.test.js). S297: these
      // four ARE the 2014/default lane-delta law (book-true — the CON leg
      // owns the loss); the 2024 fold's break is pinned in the S297
      // describe below, behind the rules discriminant.
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(concentrationService.breakConcentration).not.toHaveBeenCalled();
      expect(combatData.getCombatSummary).not.toHaveBeenCalled();
      expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
    });

    it('successful save — popup + logs only; write census is EMPTY and the concentration list is never read', async () => {
      routeRuntime();
      monsterContext();
      mockSave(true, { promptId: 'p-ok' });

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sleet Storm',
          description: 'Goblin succeeded the DEX save (DC 15). Unaffected.',
        },
      });

      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Sleet Storm',
          description: 'Goblin must make a DEX save (DC 15) or become Prone (Sleet Storm area).',
          promptId: 'p-ok',
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-sleet-storm',
          targetName,
          saveDc: 15,
          saveType: 'DEX',
          success: true,
          description: 'Goblin succeeded on DEX save against Sleet Storm.',
        }],
      ]);

      // success leg: NO condition or concentration write at all
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      // …and the concentration key is never even read (recordSleetAreaSaveSuccess
      // skips applySleetAreaSaveFailure's list read)
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
        [casterName, TRACKING_KEY, campaignName],
        [targetName, 'activeConditions', campaignName],
      ]);

      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveResult: 'success',
        roll: 14,
        total: 14,
        conditions: [],
        appliedDamage: 0,
      });
    });

    it('tracking.saveType drives the request AND every prose surface (raw-token forwarding — fixpass#442, grease-twin idiom)', async () => {
      // fixpass#442 — the old HONEST BYTE pin ('consumes ONLY saveDc/radius —
      // saveType stays hardcoded DEX … latent-only vs grease twin') FLIPPED
      // WITH the fix, per its own "re-pin if the lane ever parameterises"
      // note: the lane now FORWARDS tracking.saveType (the grease twin
      // greaseAreaSaveHandler idiom) into the listener, both log rows and
      // every prose surface — a raw ability token, no registry derivation.
      // The sole producer (handle) writes 'DEX', so the shipped-DEX legs
      // (the full censuses above) stay byte-identical; the divergent-'CON'
      // leg proves the forwarding (the #441 divergent-census shape). The
      // CONDITION prose is EDITION-AWARE since S297 — this tracking carries
      // NO rules byte (the settled 5e default), so the divergent-token face
      // states Prone only.
      routeRuntime({ tracking: makeTracking({ saveType: 'CON', radius: 30 }) });
      monsterContext();
      mockSave(false);

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(casterName, targetName, 30); // radius IS tracked
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveType: 'CON', // FORWARDED from tracking, not hardcoded
        saveDc: 15,
      });
      expect(result.payload.description).toBe('Goblin failed the CON save (DC 15). Becomes Prone.');
      // the OTHER two prose surfaces under the same divergent token — full
      // three-surface coverage (popup + both log rows); the save_result
      // saveType FIELD forwards too
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Sleet Storm',
          description: 'Goblin must make a CON save (DC 15) or become Prone (Sleet Storm area).',
          promptId: 'sleet-area-fail',
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-sleet-storm',
          targetName,
          saveDc: 15,
          saveType: 'CON',
          success: false,
          description: 'Goblin failed CON save against Sleet Storm. Becomes Prone.',
        }],
      ]);
      // (the failure WRITE census is saveType-independent and pinned once, in
      //  the failed-save ordered-census test above — not restated here)
    });

    // The two failed-save write-merge facets (append vs dedup) share one
    // execution path — parameterized as a single it.each.
    it.each([
      {
        title: 'existing conditions and concentration entries are preserved and appended to',
        runtime: { activeConditions: ['blinded', 'restrained'], concentration: ['Orc'] },
        expectedWrites: [
          [targetName, 'activeConditions', ['blinded', 'restrained', 'prone'], campaignName],
          [casterName, CONCENTRATION_KEY, ['Orc', targetName], campaignName],
        ],
      },
      {
        title: 'target already in the concentration-loss list: the list is NOT rewritten, the condition write still lands',
        runtime: { concentration: [targetName] },
        expectedWrites: [
          [targetName, 'activeConditions', ['prone'], campaignName],
        ],
      },
    ])('failed-save write merge — $title', async (c) => {
      routeRuntime(c.runtime);
      monsterContext();
      mockSave(false);

      await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual(c.expectedWrites);
    });

    it('caster whitespace normalises into BOTH keys (reader mirrors the writer)', async () => {
      routeRuntime({ caster: 'Test Wizard' });
      monsterContext('Goblin');
      mockSave(false);

      await processSleetStormAreaSave('Test Wizard', targetName, campaignName, mapName);

      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith('Test Wizard', '_sleetStorm_Test_Wizard', campaignName);
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['prone'], campaignName],
        ['Test Wizard', '_sleetStorm_concentration_Test_Wizard', [targetName], campaignName],
      ]);
    });
  });

  // ─── S249 F2 (owner ruling 2026-12-23 — "all book written rules to be
  // honestly implemented"): the 2014 CON-save leg (#1273 F2 — unimplemented
  // in any lane). BOOK: the SRD 5.1 sentence carries NO trigger seam, but the
  // official PHB errata V2.0 (Nov 2018; D&D Beyond SA&E; dndbeyond/wikidot/
  // blackcitadelrpg/tabrpg mirrors) settles it: "If a creature STARTS ITS TURN
  // in the spell's area and is concentrating on a spell, the creature must
  // make a successful constitution saving throw ... or lose concentration."
  // The leg rides THIS lane's turn-start seam; failure BREAKS (the cast-lane
  // break idiom), success KEEPS. The 2024 rows fold concentration loss into
  // the DEX save — no CON leg (tracking.rules discriminant; absent ⇒ the
  // settled 5e default, the rulesFactory `rules || '5e'` idiom — both
  // discriminant inputs run as one parameterized it.each below).
  // Non-concentrating targets: the
  // existing censuses above ARE the gate proof (every fixture row here is
  // non-concentrating and pins createSaveListener ×1 — a removed gate would
  // double the listener spend and redden them). ───
  describe('S249 F2 — 2014 CON-save leg (concentrating targets)', () => {
    const FROZEN_CON_NOW = 1700000000000;
    const CONCENTRATING_SPELL = 'Hold Person';

    function concentratingRow() {
      return { name: targetName, type: 'monster', concentration: { spell: CONCENTRATING_SPELL, dc: 13 } };
    }

    // The listener resolves per saveType — the DEX leg and the CON leg each
    // get their own outcome (no *Once chains; keyed impl, order-drift proof).
    function mockSavesByType({ dex, con }) {
      savePrompt.createSaveListener.mockImplementation((_campaign, config) => ({
        promptId: `sleet-${config.saveType.toLowerCase()}`,
        promise: Promise.resolve(config.saveType === 'DEX' ? dex : con),
      }));
    }

    function seedConcentratingTarget() {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [concentratingRow()] });
      combatData.getCombatSummary.mockReturnValue({ creatures: [concentratingRow()] });
      concentrationService.breakConcentration.mockReturnValue(CONCENTRATING_SPELL);
    }

    beforeEach(() => {
      vi.spyOn(Date, 'now').mockReturnValue(FROZEN_CON_NOW);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    // Discriminant coverage: BOTH the explicit '5e' stamp and the ABSENT-rules
    // default execute the SAME CON-leg path — one parameterized it.each (the
    // former standalone 'rules ABSENT ⇒ 5e default' test had an identical
    // execution path with weaker assertions; folded in here).
    it.each([
      { label: "explicit rules '5e'", rules: '5e' },
      { label: 'ABSENT rules ⇒ the settled 5e default', rules: undefined },
    ])('2014 zone ($label) + concentrating target, DEX success + CON failure: the CON leg fires at the same seam — break + concentration_lost + save_result, popup carries the CON clause', async ({ rules }) => {
      routeRuntime({ tracking: makeTracking({ rules }) });
      seedConcentratingTarget();
      mockSavesByType({ dex: { success: true, roll: 14, total: 14 }, con: { success: false, roll: 3, total: 3 } });

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      // TWO saves at the seam — the DEX save (landed) then the CON save (the
      // book's turn-start trigger), each at the tracked DC.
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(1, campaignName, {
        targetName, saveType: 'DEX', saveDc: 15,
      });
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(2, campaignName, {
        targetName, saveType: 'CON', saveDc: 15,
      });

      // Ordered log census: DEX prompt → DEX outcome → CON prompt → the break
      // row → the CON outcome (the cast-lane ordering: break rows precede the
      // save_result — Class D row-family consistency).
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Sleet Storm',
          description: 'Goblin must make a DEX save (DC 15) or become Prone (Sleet Storm area).',
          promptId: 'sleet-dex',
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-sleet-storm',
          targetName,
          saveDc: 15,
          saveType: 'DEX',
          success: true,
          description: 'Goblin succeeded on DEX save against Sleet Storm.',
        }],
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Sleet Storm',
          description: 'Goblin is concentrating in the Sleet Storm area and must make a CON save (DC 15) or lose concentration.',
          promptId: 'sleet-con',
        }],
        [campaignName, {
          type: 'concentration_lost',
          characterName: targetName,
          spellName: CONCENTRATING_SPELL,
          reason: 'Sleet Storm spell',
          note: `Goblin lost concentration on ${CONCENTRATING_SPELL} due to Sleet Storm.`,
          timestamp: FROZEN_CON_NOW,
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-sleet-storm',
          targetName,
          saveDc: 15,
          saveType: 'CON',
          success: false,
          description: 'Goblin failed CON save against Sleet Storm. Loses concentration.',
        }],
      ]);

      // The break — the cast-lane idiom (sync-cache board + persist + event).
      expect(concentrationService.breakConcentration).toHaveBeenCalledTimes(1);
      expect(concentrationService.breakConcentration).toHaveBeenCalledWith(
        { creatures: [concentratingRow()] }, targetName,
      );
      expect(storageMock.default.set).toHaveBeenCalledWith('combatSummary', { creatures: [concentratingRow()] }, campaignName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sleet Storm',
          description: 'Goblin succeeded the DEX save (DC 15). Unaffected. Goblin failed the CON save (DC 15) — loses Concentration.',
        },
      });
    });

    it('2014 zone + concentrating target, CON success: keeps Concentration — NO break, NO storage write', async () => {
      routeRuntime({ tracking: makeTracking({ rules: '5e' }) });
      seedConcentratingTarget();
      mockSavesByType({ dex: { success: true, roll: 14, total: 14 }, con: { success: true, roll: 16, total: 16 } });

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
      // NO concentration_lost row, NO break, NO persist — the success face is
      // the save_result row alone.
      expect(logService.addEntry.mock.calls.map((c) => c[1].type)).toEqual(['ability_use', 'save_result', 'ability_use', 'save_result']);
      expect(concentrationService.breakConcentration).not.toHaveBeenCalled();
      expect(storageMock.default.set).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('Goblin succeeded the DEX save (DC 15). Unaffected. Goblin succeeded the CON save (DC 15) — keeps Concentration.');
    });

    it('2024 zone + concentrating target: NO CON leg — the 2024 text folds concentration loss into the DEX save', async () => {
      routeRuntime({ tracking: makeTracking({ rules: '2024' }) });
      seedConcentratingTarget();
      mockSavesByType({ dex: { success: true, roll: 14, total: 14 }, con: { success: false, roll: 3, total: 3 } });

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      // The DEX save alone — the CON listener never arms, the concentrating
      // row is never consulted for a break, the popup carries NO CON clause.
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName, saveType: 'DEX', saveDc: 15,
      });
      expect(logService.addEntry.mock.calls.map((c) => c[1].type)).toEqual(['ability_use', 'save_result']);
      expect(concentrationService.breakConcentration).not.toHaveBeenCalled();
      expect(combatData.getCombatSummary).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('Goblin succeeded the DEX save (DC 15). Unaffected.');
    });

    it('2014 zone + concentrating target, DEX failure + CON failure: BOTH saves land at the seam — Prone (DEX) AND concentration loss (CON)', async () => {
      routeRuntime({ tracking: makeTracking({ rules: '5e' }) });
      seedConcentratingTarget();
      mockSavesByType({ dex: { success: false, roll: 5, total: 5 }, con: { success: false, roll: 3, total: 3 } });

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      // The landed DEX-failure writes (prone + the caster-side tracker) PLUS
      // the CON-leg break — the book's two same-seam saves.
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['prone'], campaignName],
        [casterName, CONCENTRATION_KEY, [targetName], campaignName],
      ]);
      expect(concentrationService.breakConcentration).toHaveBeenCalledTimes(1);
      expect(logService.addEntry.mock.calls.map((c) => c[1].type)).toEqual([
        'ability_use', 'save_result', 'ability_use', 'concentration_lost', 'save_result',
      ]);
      // S297: the DEX-failure face states Prone only — the loss rides the
      // CON clause (the CON leg is the 2014 loss path).
      expect(result.payload.description).toBe('Goblin failed the DEX save (DC 15). Becomes Prone. Goblin failed the CON save (DC 15) — loses Concentration.');
    });

    it('2014 zone + concentrating target, DEX failure + CON success: the DEX failure itself breaks NOTHING — the CON success keeps (S297 mutant guard: the fold is 2024-only)', async () => {
      routeRuntime({ tracking: makeTracking({ rules: '5e' }) });
      seedConcentratingTarget();
      mockSavesByType({ dex: { success: false, roll: 5, total: 5 }, con: { success: true, roll: 16, total: 16 } });

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      // The DEX failure applies Prone + the hit list but breaks NOTHING; the
      // CON success keeps. A 2014 DEX-fail break would double the break spend
      // and prepend a concentration_lost row ahead of the CON prompt.
      expect(concentrationService.breakConcentration).not.toHaveBeenCalled();
      expect(storageMock.default.set).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['prone'], campaignName],
        [casterName, CONCENTRATION_KEY, [targetName], campaignName],
      ]);
      expect(logService.addEntry.mock.calls.map((c) => c[1].type)).toEqual([
        'ability_use', 'save_result', 'ability_use', 'save_result',
      ]);
      expect(result.payload.description).toBe('Goblin failed the DEX save (DC 15). Becomes Prone. Goblin succeeded the CON save (DC 15) — keeps Concentration.');
    });
  });

  // ─── S297 [#1347 S249 follow-on 1 — owner ruling 2026-12-23 "all book
  // written rules honestly implemented"]: the 2024 FOLD's turn-start break.
  // BOOK: the 2024 text (public/data/2024/spells.json verbatim; D&D Beyond /
  // DungeonLib / Wikidot / Roll20 mirrors) — "When a creature enters the
  // Cylinder for the first time on a turn OR STARTS ITS TURN THERE, it must
  // succeed on a Dexterity saving throw or have the Prone condition and lose
  // Concentration" — the fold covers BOTH seams, so the 2024 area DEX-fail
  // BREAKS (the 2014/default lane keeps its pinned no-break delta — the CON
  // leg owns that loss). The break idiom self-gates: a non-concentrating
  // target breaks nothing (no persist, no concentration_lost row) but the
  // prose still states the book's failure outcome. ───
  describe('S297 — 2024 folded DEX-fail break (area lane)', () => {
    const FROZEN_S297 = 1700000000000;
    const FOLDED_SPELL = 'Hold Person';

    function foldedConcentratingRow() {
      return { name: targetName, type: 'monster', concentration: { spell: FOLDED_SPELL, dc: 13 } };
    }

    beforeEach(() => {
      vi.spyOn(Date, 'now').mockReturnValue(FROZEN_S297);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('2024 zone + DEX failure + concentrating target: the fold breaks at the seam — NO CON leg, every prose face states the book outcome', async () => {
      routeRuntime({ tracking: makeTracking({ rules: '2024' }) });
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [foldedConcentratingRow()] });
      combatData.getCombatSummary.mockReturnValue({ creatures: [foldedConcentratingRow()] });
      concentrationService.breakConcentration.mockReturnValue(FOLDED_SPELL);
      mockSave(false, { promptId: 'p-2024-fail' });

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      // The DEX save alone — the 2024 text has NO separate CON save.
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName, saveType: 'DEX', saveDc: 15,
      });

      // The fold's break — the landed idiom (sync-cache board + persist + event).
      expect(concentrationService.breakConcentration).toHaveBeenCalledTimes(1);
      expect(storageMock.default.set).toHaveBeenCalledWith('combatSummary', { creatures: [foldedConcentratingRow()] }, campaignName);

      // Ordered log census: DEX prompt → the break row → the DEX outcome
      // (break rows precede the save_result — Class D row-family consistency).
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Sleet Storm',
          description: 'Goblin must make a DEX save (DC 15) or become Prone and lose Concentration (Sleet Storm area).',
          promptId: 'p-2024-fail',
        }],
        [campaignName, {
          type: 'concentration_lost',
          characterName: targetName,
          spellName: FOLDED_SPELL,
          reason: 'Sleet Storm spell',
          note: `Goblin lost concentration on ${FOLDED_SPELL} due to Sleet Storm.`,
          timestamp: FROZEN_S297,
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-sleet-storm',
          targetName,
          saveDc: 15,
          saveType: 'DEX',
          success: false,
          description: 'Goblin failed DEX save against Sleet Storm. Becomes Prone and loses Concentration.',
        }],
      ]);

      // The landed failure writes (prone + the caster-side hit list) — the
      // fold adds NO new runtime writes (the break rides the summary board).
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['prone'], campaignName],
        [casterName, CONCENTRATION_KEY, [targetName], campaignName],
      ]);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sleet Storm',
          description: 'Goblin failed the DEX save (DC 15). Becomes Prone and loses Concentration.',
        },
      });
    });

    it('2024 zone + DEX failure + NON-concentrating target: the break idiom self-gates — board consulted, nothing broken, no persist/row; prose still states the book outcome', async () => {
      routeRuntime({ tracking: makeTracking({ rules: '2024' }) });
      monsterContext();
      combatData.getCombatSummary.mockReturnValue({ creatures: [] });
      concentrationService.breakConcentration.mockReturnValue(null);
      mockSave(false);

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      // The fold's break path RAN (board consulted) but the target held
      // nothing — no persist, no concentration_lost row. (A 2014/default
      // tracking never consults the board at all — the failed-save ordered-
      // census's getCombatSummary not-called pin is the contrast.)
      expect(combatData.getCombatSummary).toHaveBeenCalledTimes(1);
      expect(concentrationService.breakConcentration).toHaveBeenCalledTimes(1);
      expect(storageMock.default.set).not.toHaveBeenCalled();
      expect(logService.addEntry.mock.calls.map((c) => c[1].type)).toEqual(['ability_use', 'save_result']);
      expect(result.payload.description).toBe('Goblin failed the DEX save (DC 15). Becomes Prone and loses Concentration.');
    });
  });

  describe('error handling (floating addEntry catches, save promise)', () => {
    // No *Once chains: keyed impl targets the rejected call by entry.type,
    // immune to call-order drift. Exact write censuses (not lengths) — a
    // wrong write shape would pass a length pin.
    const FAILED_AREA_WRITES = [
      [targetName, 'activeConditions', ['prone'], campaignName],
      [casterName, CONCENTRATION_KEY, [targetName], campaignName],
    ];
    it.each([
      { outcome: 'failed', success: false, rejectType: 'ability_use', expectedWrites: FAILED_AREA_WRITES },
      { outcome: 'failed', success: false, rejectType: 'save_result', expectedWrites: FAILED_AREA_WRITES },
      { outcome: 'successful', success: true, rejectType: 'save_result', expectedWrites: [] },
    ])('addEntry rejection on $rejectType during a $outcome save is caught — exactly-1 console.error, commits complete independently', async (c) => {
      setupAreaSave(c.success);
      logService.addEntry.mockImplementation((campaign, entry) =>
        entry.type === c.rejectType ? Promise.reject(new Error(`${c.rejectType} log error`)) : Promise.resolve({}),
      );
      const consoleError = vi.spyOn(console, 'error').mockReturnValue();

      const result = await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(result.type).toBe('popup');
      // both log attempts still happen (full-array spend census)
      expect(logService.addEntry.mock.calls.map((e) => e[1].type)).toEqual(['ability_use', 'save_result']);
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledWith('[sleetStormAreaSave] Error:', expect.any(Error));
      // failure application completed before/independent of the log rejection;
      // success leg commits nothing — EXACT write census
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual(c.expectedWrites);
      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      consoleError.mockRestore();
    });

    it('save promise rejects → throws with ONLY the paired ability_use logged and zero writes', async () => {
      routeRuntime();
      monsterContext();
      savePrompt.createSaveListener.mockReturnValue({
        promptId: 'sleet-area-reject',
        promise: Promise.reject(new Error('save cancelled')),
      });

      await expect(
        processSleetStormAreaSave(casterName, targetName, campaignName, mapName),
      ).rejects.toThrow('save cancelled');

      // exactly-1-log census: only the promptId-paired ability_use was posted
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, expect.objectContaining({ type: 'ability_use', promptId: 'sleet-area-reject' })],
      ]);
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(damageRollback.addTargetResult).not.toHaveBeenCalled();
    });
  });
});

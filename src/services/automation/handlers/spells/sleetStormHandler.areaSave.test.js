// @maintained-by-ai 2026-12-13 — IMPROVE-AND-TRIM pass: 20→19 cases (lane-delta guards describe folded into the failed-save ordered-census test — identical execution path, its 4 not-called pins added there; redundant write-census block trimmed from the consumes-ONLY test; all header/inline source line refs re-verified vs current bytes: process :529-606, gates :395-434, reads :531/:406/:443/:486, handle tracking :83-112, expiry :133-137, index dispatch :539/:561)
// @maintained-by-ai 2026-12-23 — S297 [#1347 S249 follow-on 1]: ruleset-
//   conditional DEX-fail outcome (owner ruling 2026-12-23 "all book written
//   rules honestly implemented"). BOOK VERIFY at current bytes: the 2014 SRD
//   (open5e wotc-srd, PHB 276) — DEX failure = "it falls prone" ONLY, the
//   turn-start CON save is the SOLE concentration-loss path (official PHB
//   errata V2.0 trigger); the 2024 text (public/data/2024/spells.json
//   verbatim; D&D Beyond / DungeonLib / Wikidot / Roll20 mirrors) — "must
//   succeed on a Dexterity saving throw or have the Prone condition and lose
//   Concentration", the fold covers BOTH the entry AND the start-of-turn
//   seam. The lane delta is now EDITION-CONDITIONAL: the 2014/default area
//   DEX-fail break omission is BOOK-TRUE (the CON leg owns the loss) and its
//   census pins stand UNREVERSED; the 2024 fold's break is BOOK-MANDATED at
//   this seam and rides applySleetAreaSaveFailure behind the S249 rules
//   discriminant (pinned in the S297 describe below). The prose faces are
//   edition-aware — the 2014/default DEX-fail rows no longer over-claim the
//   break; the 2024 rows state the book outcome the lane now delivers.
// ── sleetStorm QUARTET seam map (shared subject: sleetStormHandler.js) ──
// lane (this) — .areaSave: processSleetStormAreaSave ONLY — the recurring
//   per-creature DEX-save lane, fired at the caster-turn initiative seam by
//   expireStaleEffects.js:57 (Phase 3, re-verified 2026-11-27). LIVE-wired —
//   SP-111 precedent, grease's tracking-store lane joined it 2026-11-19.
//   In-area enumeration itself lives in expireStaleEffects (targetEffects
//   filter effect==='sleet_storm' && source===caster → per-target re-force,
//   :46-48); pinned over there in expirations_expireStaleEffects.test.js.
// RAW check (2024 Essentials, sleetStormHandler.js:529-606): weather area
//   spell, 20-ft-radius / 40-ft-tall cylinder, heavily obscured, difficult
//   terrain, Concentration ≤ 1 minute. Save is DEX (NOT CON) and there is NO
//   damage — appliedDamage: 0 on every addTargetResult, no damage dice in the
//   module ("2d8 cold + 1d4 bludgeoning" is ice storm, not sleet storm).
//   Fail = Prone; the 2024 fold adds "and lose Concentration" (S297 — the
//   2014/default face is Prone-only, the CON leg owns the loss). Turn-based:
//   the area persists via runtime-store tracking + concentration, expired
//   only at round seams — no clocks here (grep-verified: zero timers in
//   module).
// Siblings (split verified by CONTENT, honest):
//   #1961 .handle         — handle() cast-time application: per-target
//     applySleetStormProneTarget (activeConditionMeta, breakConcentration,
//     targetEffects, condition/concentration_lost logs), tracking-key write,
//     duration→rounds parsing, addExpiration, registerSpellConcentration
//   #1962 .handleResults  — handle() outcome reporting: storeSpellLastAttack,
//     per-target ability_use entries, summary popup text, mixed multi-target
//   #1963 .test (main)    — handle() early returns, target selection, save
//     prompt shape (dead heightenTarget byte inert — B7-A #30/S268), prone immunity via
//     weaknessesAndResistivities (isProneImmune, cast-time lane)
// Split is honest by content: this is the ONLY quartet file that imports
// processSleetStormAreaSave; siblings all import handle().
// Gate ORDER (sleet-DISTINCT bytes; do not family-merge blindly): sleet's
//   shouldSkipSleetAreaSave runs map/in-area (:396-404) → already-prone
//   (:406-408) → player immunity (:413-431). The grease twin (#1921) runs
//   immunity BEFORE the prone read — the exact-array read censuses below
//   fail if either lane re-orders. Where an assertion is identical except
//   the handler name, a family-wide it.each consolidation is a REPORT-ONLY
//   recommendation (owner sign-off pending on the shared guard table).
// Field consumption (prose verdict, #1891 audit; UPDATED fixpass#442): the
//   lane reads tracking.saveDc, tracking.radius AND — since #442 —
//   tracking.saveType, FORWARDED (grease-twin idiom, greaseAreaSaveHandler
//   :276/:284) into createSaveListener, both save_result rows and every prose
//   surface (raw ability token — no registry derivation applies; saveType is
//   'DEX'/'CON'/'STR'/…, never a condition name). The sole producer (handle
//   :83-112) always writes saveType:'DEX' (the 2024 rows author
//   saveType:'DEX'; the 5e row authors no automation), so prod bytes are
//   unchanged. The CONDITION prose is EDITION-AWARE since S297 — the
//   2014/default DEX-fail face states Prone only (the CON leg's rows carry
//   the loss); the 2024 fold face states the book's full outcome. The old HONEST BYTE pin ('consumes ONLY saveDc/radius') was
//   flipped in place below per its own "re-pin if the lane ever
//   parameterises" note. tracking.duration/timestamp/mapName are stored by
//   handle but never read by this lane (persistence lives in expiration +
//   concentration instead).
// Duration policy: this lane stores NO durations/expirations (handle-lane
//   owns those). Cross-file note: handle's '1_minute' duration now rides the
//   owner duration law (AGENTS.md 2026-11-29: ≥1 minute ⇒ FINITE minutes×10
//   rounds + until:'combat' marker) — #1961 handle.test.js pins the bytes.
// Arity (per #1878): every getRuntimeValue CALL this lane makes is 3-arg in
//   source bytes (:531 tracking, :406+:443 activeConditions, :486
//   concentration) while the real getRuntimeValue is 2-param (read-side
//   campaignName is inert) — censuses below match the source calls, not the
//   signature. setRuntimeValue writes ARE 4-arg with campaignName threaded.
// Lane-delta guards (EDITION-CONDITIONAL since S297 — positive pins live in
//   #1961): the 2014/default area DEX-fail keeps the ORIGINAL delta —
//   applySleetAreaSaveFailure omits the handle lane's heavy side effects (no
//   activeConditionMeta/targetEffects write, no addExpiration, no
//   breakConcentration/getCombatSummary, no 'condition'/'concentration_lost'
//   log entries, no storeSpellLastAttack) — BOOK-TRUE for 2014 (the SRD's
//   DEX failure = prone only; the turn-start CON leg is the loss path), and
//   its census pins stand UNREVERSED. The 2024 fold's
//   breakConcentration/getCombatSummary/concentration_lost ride the SAME
//   function behind the S249 rules discriminant (the 2024 text folds the loss
//   into the DEX failure at BOTH seams); pinned in the S297 describe below.
// Flags (reported, not silently kept):
//   • PRODUCTION DEFECT FIXED 2026-11-23 (await census finale):
//     shouldSkipSleetAreaSave :310 called async getCombatContext WITHOUT
//     await, so ?.creatures was undefined in prod and the playerIsImmuneToCondition
//     branch was UNREACHABLE — immune PCs took Prone from the recurring area
//     save. Now awaited (grease twin) AND, per the Option A landing
//     (bug-zone-save-computedstats-bucket-has-no-producer, 2026-11-23), the
//     roster-resolved targetStats PARAMETER is passed to
//     playerIsImmuneToCondition AS the stats object — the runtime
//     'computedStats' BUCKET had NO producer (data-starved gate) and its read
//     is DELETED (one canonical shape). Pins below exercise the async
//     contract: immunity-skips / non-immune-resolves / NPC-unaffected.
//   • WIRED 2026-11-19 (owner "WIRE IT"): remove_sleet_storm_area expiration
//     (finite minutes×10 rounds:10 + until:'combat' marker since the owner
//     duration law 2026-11-29 — 1 round = 6 seconds; the 2026-10 Infinity
//     sentinel is RETIRED) is PRODUCED at
//     sleetStormHandler.js:133-137 (handle lane) and consumed by
//     clearExpirationEffects.js EXPIRATION_HANDLERS — the clock nulls the
//     tracking key (pin: clearExpirationEffects.grease-sleet-zone-expiry.test.js).
//   • registry note (re-verified 2026-12-13): automation/index.js dispatches
//     BOTH 'sleet_storm_area_save' (539) and 'sleet_storm' (561) to handle()
//     — not to this export; trio dispatch is owned by index.webDispatch.test.js.
// Mock factories carry BASE implementations inline (vi.fn(async…)) so they
//   survive vi.resetAllMocks() — no *Once chains, no mid-test re-harness
//   beyond the exact-key runtime router.
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach } from 'vitest';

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

      // both guard legs: read census is the tracking read ONLY (:392, 3-arg) —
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

      // exact read census: tracking, skip-gate conditions, re-read on apply,
      // concentration list — nothing else (:392, :303, :334, :350)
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
      // note: the lane now FORWARDS tracking.saveType (grease twin
      // greaseAreaSaveHandler :276/:284 idiom) into the listener, both log
      // rows and every prose surface — a raw ability token, no registry
      // derivation. The sole producer (handle :88) writes 'DEX', so the
      // shipped-DEX legs (the full censuses above) stay byte-identical; the
      // divergent-'CON' leg proves the forwarding (the #441 divergent-census
      // shape). The CONDITION prose is EDITION-AWARE since S297 — this
      // tracking carries NO rules byte (the settled 5e default), so the
      // divergent-token face states Prone only.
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

    it('preserves existing conditions and appends concentration-tracker entries without duplicating', async () => {
      routeRuntime({ activeConditions: ['blinded', 'restrained'], concentration: ['Orc'] });
      monsterContext();
      mockSave(false);

      await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['blinded', 'restrained', 'prone'], campaignName],
        [casterName, CONCENTRATION_KEY, ['Orc', targetName], campaignName],
      ]);
    });

    it('target already in the concentration-loss list: list NOT rewritten, condition write still lands', async () => {
      routeRuntime({ concentration: [targetName] });
      monsterContext();
      mockSave(false);

      await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      // exact write census: ONLY the activeConditions write survives
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['prone'], campaignName],
      ]);
      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(casterName, CONCENTRATION_KEY, campaignName);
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
  // settled 5e default, rulesFactory.js:27). Non-concentrating targets: the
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

    it('2014 zone + concentrating target, DEX success + CON failure: the CON leg fires at the same seam — break + concentration_lost + save_result, popup carries the CON clause', async () => {
      routeRuntime({ tracking: makeTracking({ rules: '5e' }) });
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

    it('zone rules ABSENT ⇒ the settled 5e default (rulesFactory.js:27) — the CON leg fires', async () => {
      routeRuntime(); // makeTracking() — NO rules byte
      seedConcentratingTarget();
      mockSavesByType({ dex: { success: true, roll: 14, total: 14 }, con: { success: false, roll: 3, total: 3 } });

      await processSleetStormAreaSave(casterName, targetName, campaignName, mapName);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
      expect(concentrationService.breakConcentration).toHaveBeenCalledTimes(1);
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
    // immune to call-order drift.
    it.each([
      { outcome: 'failed', success: false, rejectType: 'ability_use', condWrites: 1 },
      { outcome: 'failed', success: false, rejectType: 'save_result', condWrites: 1 },
      { outcome: 'successful', success: true, rejectType: 'save_result', condWrites: 0 },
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
      // success leg commits nothing
      const condWrites = useRuntimeState.setRuntimeValue.mock.calls.filter((w) => w[1] === 'activeConditions');
      expect(condWrites.length).toBe(c.condWrites);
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

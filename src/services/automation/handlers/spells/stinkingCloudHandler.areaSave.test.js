// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13 — IMPROVE-AND-TRIM pass: 26→21 cases. Dropped:
// the undefined-stats immunity row (the cast-immunity sibling pins the
// unthreaded-roster leg through the REAL immunity chain), the `|| 20`
// radius-fallback row (defensive default for corrupt tracking, not a rules
// behavior), 2 of 4 addEntry-rejection rows (per-site matrix → one row per
// save branch), the turn-end missing-targetName row (its empty read census
// over-pins a guard whose no-op behavior holds without it); removed
// assertions subsumed by exact-array censuses (computedStats `.every`,
// tautological store re-checks, unreachable addConcentration/getCombatSummary
// negatives). All line refs re-verified against current bytes (the 2026-11-29
// G2 backstop and 99488b198 drain-to-evict te writes shifted them).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── LANE MAP (stinkingCloudHandler.js family) ─────────────────────────────
// THIS file — the RECURRING zone-save lane: processStinkingCloudAreaSave
//   (turn-start CON save re-forced while the creature's stinking_cloud zone te
//   persists) + applyStinkingCloudTurnEnd (the "until the end of the current
//   turn" shed). Zero damage — Poisoned + action block only.
// Siblings (do NOT duplicate here): stinkingCloudHandler.test.js — cast-time
//   handle() orchestration + zone-duration policy; stinkingCloudHandler.cast-
//   immunity.test.js — the SHARED stinkingCloudTargetImmune gate through
//   handle() with the REAL immunity chain; stinkingCloudHandler.results-payload
//   .test.js — the aoe_condition_results face; expireStaleEffects.test.js —
//   consumer-side routing.
// Gate ORDER (stinkingCloud-DISTINCT — do not family-merge blindly):
//   tracking (:115) → in-area (:121-129, only when mapName truthy) → awaited
//   getCombatContext + immunity (:131-135) → save (:137). There is NO
//   already-poisoned skip gate — a Poisoned creature re-saves every turn start
//   (the refresh census proves it), unlike the grease (area→immunity→prone) and
//   sleet (area→prone→immunity) twins. The exact-array read censuses FAIL if
//   the lane re-orders.
// Field consumption (honest bytes): the lane reads ONLY tracking.saveDc and
//   tracking.radius (with a `|| 20` fallback for corrupt tracking); saveType
//   and every prose string HARDCODE 'CON' — like sleet ('DEX'), UNLIKE grease
//   which forwards tracking.saveType. Latent-only: the sole producer (handle
//   :326) always writes 'CON'. tracking.duration/timestamp/mapName/campaignName
//   are stored but never read here — duration policy (finite owner-law count +
//   until:'combat' marker) lives in the cast lane, pinned in its sibling test.
// Reject contract: `await promise` (:152) sits OUTSIDE any try — a rejected
//   save promise PROPAGATES out of the lane (sleet-twin behavior; the grease
//   twin swallows to null — family divergence, pinned honestly).
// Arity (per #1878): every getRuntimeValue CALL this lane (and the REAL
//   registerTargetEffect callee) makes is 3-arg in source bytes (:115 tracking,
//   :171/:227 conditions, :176 meta, :242 targetEffects, registry :1622) while
//   the real getRuntimeValue is 2-param (read-side campaignName is inert) —
//   censuses match the source calls, not the signature. setRuntimeValue writes
//   are 4-arg, EXCEPT registerTargetEffect's te write — 5-arg skipSync via
//   writeTargetEffectsBucket (drain-to-evict canonical home, 99488b198); the
//   censuses keep the two te-write shapes distinguishable.
// Liveness (re-verified 2026-12-13): expireStaleEffects.js:123 Phase 4 →
//   processZoneTurnStartSaves (:67-78) calls processStinkingCloudAreaSave(
//   te.source, activeName, campaignName, zoneTracking.mapName,
//   resolveTargetStats(...)) — the immunity gate's 5th arg is the roster-resolved
//   PlayerStats threaded from the caller's characters roster, never a runtime
//   bucket (bug-zone-save-computedstats-bucket-has-no-producer).
//   applyStinkingCloudTurnEnd LIVE at navigationHandlers.js:241 (own-turn-end
//   seam); handle() LIVE via automation index.js:560 dispatch.
// Turn-based only: no timers in this file or in these handler lanes; Date.now()
//   is frozen solely to pin write-metadata timestamps (log rows), never a game
//   clock.
// Mock rationale: targetEffectDefinitions is REAL (unmocked) —
//   registerTargetEffect owns the dedupe + skipSync write through the mocked
//   runtime store. areaSpellUtils is REAL but import-graph-only for this lane
//   (the recurring popup is composed inline at :160-167); its imports
//   (concentrationService / combatData / storage) are mocked to isolate
//   module-import side effects of the handler graph. damageRollback mock:
//   addTargetResult is awaited in this lane; storeSpellLastAttack is
//   handle()-side only. The useRuntimeState mock also exports
//   deleteRuntimeKey — targetEffectsBucket.js imports it; this lane's te
//   buckets are never emptied (eviction path unexercised). Mock factories carry
//   BASE implementations inline (vi.fn(async…)) so they survive
//   vi.resetAllMocks() — no *Once chains, no mid-test re-harness beyond the
//   fresh exact-key store each test installs at its start.

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(), // import-graph only — the recurring lane never calls it
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(), // imported by targetEffectsBucket.js; never reached here
}));

// Import-side-effect isolation only — neither recurring export calls addExpiration
// (cast-time wires owned by the sibling cast-lane test).
vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../combat/automation/automationImmunities.js', () => ({
  playerIsImmuneToCondition: vi.fn(() => false),
}));

// Import-side-effect isolation only (real areaSpellUtils imports these).
vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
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

import { processStinkingCloudAreaSave, applyStinkingCloudTurnEnd } from './stinkingCloudHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as automationImmunities from '../../../combat/automation/automationImmunities.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Constants & helpers ────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';
const casterName = 'TestWizard';
const targetName = 'Thug 1';

// Reader mirrors the writer's key normalisation (handle stores
// `_stinkingCloud_${caster.replace(/\s+/g,'_')}`): 'Test Wizard' → _stinkingCloud_Test_Wizard
const trackingKeyFor = (caster) => `_stinkingCloud_${caster.replace(/\s+/g, '_')}`;
const TRACKING_KEY = trackingKeyFor(casterName);

// Frozen wall clock: Date.now() here is write-metadata only (condition-log
// timestamps), never a game timer — freezing pins the honest full bytes.
const FROZEN_NOW = 1700000000000;

const baseTracking = {
  caster: casterName,
  mapName,
  campaignName,
  saveDc: 18,
  saveType: 'CON',
  radius: 20,
  timestamp: 123,
  duration: 'Concentration, up to 1 minute',
};

// Simple in-memory store for the mocked runtime service: reads see earlier
// writes, so the REAL registerTargetEffect dedupe lane behaves production-side.
function createStore(initial = {}) {
  const store = { ...initial };
  const getRuntimeValue = vi.fn((key, field) => {
    const v = store[`${key}.${field}`];
    return v === undefined ? null : v;
  });
  const setRuntimeValue = vi.fn((key, field, value) => {
    store[`${key}.${field}`] = value;
  });
  return { store, getRuntimeValue, setRuntimeValue };
}

function installStore(store) {
  useRuntimeState.getRuntimeValue.mockImplementation(store.getRuntimeValue);
  useRuntimeState.setRuntimeValue.mockImplementation(store.setRuntimeValue);
  return store;
}

// The recurring-lane base: tracking live, everything else empty. Pass overrides
// for stored tes/conditions/meta (keyed by the exact `name.field` source reads).
function harness({ tracking = baseTracking, tes, conditions, meta } = {}) {
  const seed = { [`${casterName}.${TRACKING_KEY}`]: tracking };
  if (tes !== undefined) seed['campaign.targetEffects'] = tes;
  if (conditions !== undefined) seed[`${targetName}.activeConditions`] = conditions;
  if (meta !== undefined) seed[`${targetName}.activeConditionMeta`] = meta;
  return installStore(createStore(seed));
}

function monsterContext(creature) {
  damageUtils.getCombatContext.mockResolvedValue({
    creatures: [creature || { name: targetName, type: 'monster' }],
  });
}

function playerContext(name) {
  damageUtils.getCombatContext.mockResolvedValue({
    creatures: [{ name, type: 'player' }],
  });
}

function mockSave(success, { promptId = `stink-area-${success ? 'ok' : 'fail'}`, roll, total } = {}) {
  const outcome = success
    ? { success: true, roll: roll ?? 19, total: total ?? 21 }
    : { success: false, roll: roll ?? 2, total: total ?? 4 };
  savePrompt.createSaveListener.mockReturnValue({ promptId, promise: Promise.resolve(outcome) });
}

// The zone marker the creature carries from a live cloud (opaque stored data:
// this lane filters it but never writes it) and the block te EXACTLY as the
// REAL registerTargetEffect composes it ({...defaults, ...extraProps}).
const zoneTe = { target: targetName, effect: 'stinking_cloud', source: casterName, duration: 'concentration', dc: 18 };
const blockTe = {
  target: targetName,
  effect: 'no_action_and_bonus_action',
  source: casterName,
  duration: 'until_end_of_current_turn',
  reason: "Poisoned by Stinking Cloud (can't take an Action or Bonus Action)",
};

// ── processStinkingCloudAreaSave: recurring turn-start CON save ───
// Consumed live by expireStaleEffects Phase 4 (SP-111) at each zone-te-carrying
// creature's TURN START. Zero damage — Poisoned + block te only.

describe('stinkingCloudHandler.processStinkingCloudAreaSave', () => {
  let nowSpy;

  beforeEach(() => {
    vi.resetAllMocks(); // factories carry inline base impls — nothing to reinstall
    nowSpy = vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
  });

  afterEach(() => {
    nowSpy.mockRestore();
  });

  describe('skip gates (gate-order read censuses)', () => {
    // StinkingCloud order is tracking → area → context+immunity, and there is
    // NO already-poisoned gate: each exact read census FAILS on re-ordering.
    it.each([
      {
        title: 'zone tracking is missing entirely',
        setup: () => harness({ tracking: null }),
        extras: () => {
          expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
          expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        },
      },
      {
        title: 'tracking lacks saveDc',
        setup: () => harness({ tracking: { caster: casterName } }),
        extras: () => {
          expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
          expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        },
      },
      {
        title: 'a positioned target is outside the tracked sphere (movement-exit; re-forced next turn start)',
        setup: () => {
          harness();
          rangeCheck.isWithinRange.mockResolvedValue(false);
        },
        extras: () => {
          expect(rangeCheck.isWithinRange).toHaveBeenCalledTimes(1);
          expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(casterName, targetName, 20);
          // gate ORDER: the area gate precedes the context fetch + immunity
          expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
          expect(automationImmunities.playerIsImmuneToCondition).not.toHaveBeenCalled();
        },
      },
      {
        title: 'a monster cs-row carries Poison damage immunity (case-normalised, registry never consulted)',
        setup: () => {
          harness();
          monsterContext({
            name: targetName,
            type: 'monster',
            weaknessesAndResistivities: { immunities: ['Poison'] },
          });
        },
        extras: () => {
          // the cs-row branch answers BEFORE the player-registry branch
          expect(automationImmunities.playerIsImmuneToCondition).not.toHaveBeenCalled();
        },
      },
      {
        title: 'a player is Poisoned-condition immune — gate receives the PASSED roster stats verbatim',
        setup: () => {
          harness();
          playerContext('Hero');
          automationImmunities.playerIsImmuneToCondition.mockReturnValue(true);
        },
        stats: { name: 'Hero', immunities: ['poisoned'] },
        targetOverride: 'Hero',
        extras: () => {
          expect(automationImmunities.playerIsImmuneToCondition).toHaveBeenCalledWith({
            conditionKey: 'poisoned',
            playerStats: { name: 'Hero', immunities: ['poisoned'] },
            getRuntimeValue: expect.any(Function),
            campaignName,
          });
        },
      },
    ])('skips the save entirely when $title — zero spends', async (c) => {
      c.setup();

      expect(await processStinkingCloudAreaSave(
        casterName, c.targetOverride || targetName, campaignName, mapName, c.stats,
      )).toBeNull();

      // exact-array read census: the tracking read (:115, 3-arg) is the ONLY
      // read on every skip leg — the lane has no condition/meta gate ahead of
      // the immunity answer, and the deleted `computedStats` bucket (Option A)
      // can never reappear (the exact census admits no other read).
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
        [casterName, TRACKING_KEY, campaignName],
      ]);
      c.extras();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('immunity contract (awaited async context)', () => {
    // LIVE pin (bug-zone-save-computedstats-bucket-has-no-producer): the
    // awaited ASYNC context resolves the PLAYER row so the immunity branch is
    // reachable exactly as in production, and playerStats is the targetStats
    // PARAMETER the expireStaleEffects sweep threads from the caller's roster
    // (`characters.find(...) → computedStats || character`) — never re-wrapped.
    it('non-immune player proceeds to the save — gate receives the roster param verbatim', async () => {
      harness();
      playerContext('Hero');
      const stats = { name: 'Hero', immunities: [] };
      mockSave(true);

      const result = await processStinkingCloudAreaSave(casterName, 'Hero', campaignName, mapName, stats);

      expect(result.type).toBe('popup');
      expect(automationImmunities.playerIsImmuneToCondition).toHaveBeenCalledWith({
        conditionKey: 'poisoned',
        playerStats: stats,
        getRuntimeValue: expect.any(Function),
        campaignName,
      });
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    });

    it('immunity leg is player-only: monster row with an immunity-carrying stats arg still saves', async () => {
      // Awaited contract + defect-incompatible: the resolved MONSTER row keeps
      // the registry check out even when an immunity-carrying roster arg is
      // threaded AND the registry itself would answer true (roster lookup is
      // by cs-row TYPE, not by the passed stats).
      harness();
      monsterContext();
      automationImmunities.playerIsImmuneToCondition.mockReturnValue(true);
      mockSave(true);

      const result = await processStinkingCloudAreaSave(
        casterName, targetName, campaignName, mapName, { name: targetName, immunities: ['poisoned'] },
      );

      expect(result.type).toBe('popup');
      expect(automationImmunities.playerIsImmuneToCondition).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    });
  });

  describe('range-check bypasses', () => {
    it('skips the range check entirely when mapName is falsy (gridless) and still forces the save', async () => {
      harness({ tracking: { ...baseTracking, mapName: null } });
      monsterContext();
      mockSave(true);

      const result = await processStinkingCloudAreaSave(casterName, targetName, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.name).toBe('Stinking Cloud');
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    });

    it('proceeds with the save when isWithinRange THROWS (map data unavailable, console.warn)', async () => {
      harness();
      monsterContext();
      rangeCheck.isWithinRange.mockRejectedValue(new Error('map not found'));
      mockSave(true);
      const warnSpy = vi.spyOn(console, 'warn').mockReturnValue();

      const result = await processStinkingCloudAreaSave(casterName, targetName, campaignName, mapName);

      expect(result.type).toBe('popup');
      expect(result.payload.name).toBe('Stinking Cloud');
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        '[stinkingCloudHandler] Map data unavailable, proceeding with save:',
        expect.any(Error),
      );
      warnSpy.mockRestore();
    });
  });

  describe('save outcome sequences', () => {
    it('failed save — exact request, popup, ordered log census (promptId-paired), ordered read/write censuses, zero-damage ledger, no handle-lane side effects', async () => {
      harness({
        tes: [zoneTe],
        conditions: [],
        meta: {},
      });
      monsterContext();
      mockSave(false, { promptId: 'p-fail', roll: 2, total: 4 });

      const result = await processStinkingCloudAreaSave(casterName, targetName, campaignName, mapName);

      // Full-shape popup (composed INLINE in the handler, own bytes).
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Stinking Cloud',
          description: "Thug 1 failed the CON save (DC 18) at turn start. Poisoned until the end of the current turn — can't take an Action or Bonus Action.",
        },
      });

      // Lane-distinct request: NO `disadvantage` key (cast-time handle() adds
      // it), saveType HARDCODED 'CON', saveDc from tracking — ONE listener.
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc: 18,
        dcSuccess: 'none',
      });

      // ordered full-array log census: ability_use carries the SAME promptId
      // the listener returned (pairing — stray-prompt detector), then
      // save_result, then the frozen-clock condition row.
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Stinking Cloud',
          description: "Thug 1 starts its turn in Stinking Cloud and must make a CON save (DC 18) or become Poisoned until the end of the current turn (can't take an Action or Bonus Action).",
          promptId: 'p-fail',
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-stinking-cloud',
          targetName,
          saveDc: 18,
          saveType: 'CON',
          success: false,
          description: "Thug 1 failed its turn-start CON save (DC 18) against Stinking Cloud and is Poisoned until the end of the current turn — can't take an Action or Bonus Action.",
        }],
        [campaignName, {
          type: 'condition',
          action: 'applied',
          characterName: targetName,
          condition: 'Poisoned',
          reason: 'Stinking Cloud (turn start)',
          note: "Thug 1 is Poisoned by Stinking Cloud. While Poisoned, the creature can't take an Action or Bonus Action.",
          timestamp: FROZEN_NOW,
        }],
      ]);

      // ordered full-array read census: tracking (:115), conditions re-read on
      // apply (:171), meta (:176), then the REAL registerTargetEffect read
      // (registry :1622) — nothing else.
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
        [casterName, TRACKING_KEY, campaignName],
        [targetName, 'activeConditions', campaignName],
        [targetName, 'activeConditionMeta', campaignName],
        ['campaign', 'targetEffects', campaignName],
      ]);

      // ordered full-array write census: 4-arg condition + meta writes, then
      // the block te through the REAL registry → writeTargetEffectsBucket as a
      // 5-arg skipSync write (the existing zone te survives untouched, block
      // appended).
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['poisoned'], campaignName],
        [targetName, 'activeConditionMeta', { poisoned: { dc: 18, ability: 'con', source: 'stinking_cloud' } }, campaignName],
        ['campaign', 'targetEffects', [zoneTe, blockTe], campaignName, true],
      ]);

      // rollback ledger: ONE entry, failure shape, zero damage (no dice here).
      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: 2,
        total: 4,
        conditions: ['poisoned'],
        appliedDamage: 0,
      });

      // Merge-leak fences vs the cast lane: the recurring poison applier shares
      // its shape with handle()'s applyCloudPoisonedTarget (which arms the
      // concentration-backstop expiration) and handle() itself (which stores the
      // last attack) — a refactor merging the two must not leak either into
      // this lane.
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
    });

    it('successful save — sheds Poisoned + block te, popup + logs only, 4-arg shed writes, zone marker survives', async () => {
      harness({ tes: [zoneTe, blockTe], conditions: ['poisoned'] });
      monsterContext();
      mockSave(true, { promptId: 'p-ok', roll: 19, total: 21 });

      const result = await processStinkingCloudAreaSave(casterName, targetName, campaignName, mapName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Stinking Cloud',
          description: 'Thug 1 succeeded the CON save (DC 18) at turn start. Unaffected.',
        },
      });

      // ordered log census: ability_use (promptId-paired), the turn-start
      // SHED (reason distinguishes it from the turn-end shed lane), then the
      // success save_result. The shed fires only because poison was present.
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, expect.objectContaining({
          type: 'ability_use',
          promptId: 'p-ok',
        })],
        [campaignName, {
          type: 'condition',
          action: 'removed',
          characterName: targetName,
          condition: 'Poisoned',
          reason: 'Stinking Cloud (turn-start save succeeded)',
          timestamp: FROZEN_NOW,
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-stinking-cloud',
          targetName,
          saveDc: 18,
          saveType: 'CON',
          success: true,
          description: 'Thug 1 succeeded on its turn-start CON save (DC 18) against Stinking Cloud.',
        }],
      ]);

      // reads: tracking, conditions, targetEffects — no meta read on this leg.
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
        [casterName, TRACKING_KEY, campaignName],
        [targetName, 'activeConditions', campaignName],
        ['campaign', 'targetEffects', campaignName],
      ]);

      // writes: plain 4-arg sheds (NOT the registry's 5-arg skipSync shape);
      // the zone marker survives — the cloud persists with concentration.
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', [], campaignName],
        ['campaign', 'targetEffects', [zoneTe], campaignName],
      ]);

      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveResult: 'success',
        roll: 19,
        total: 21,
        conditions: [],
        appliedDamage: 0,
      });
    });

    it('already-Poisoned creature RE-SAVES (no already-poisoned skip gate) and refreshes to single condition + single in-place block te', async () => {
      // StinkingCloud-DISTINCT gate shape: unlike the grease/sleet twins'
      // already-prone skips, a poisoned carrier is re-forced every turn start.
      harness({ tes: [zoneTe, blockTe], conditions: ['poisoned'], meta: { poisoned: { dc: 18, ability: 'con' } } });
      monsterContext();
      mockSave(false, { promptId: 'p-refresh' });

      await processStinkingCloudAreaSave(casterName, targetName, campaignName, mapName);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      // exact write census: condition filter+append keeps ONE 'poisoned',
      // meta refreshes (source added to the existing stamp), and the REAL
      // registerTargetEffect replaces the existing block te IN PLACE (index 1,
      // array still length 2 — dedupe by target+effect+source).
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        [targetName, 'activeConditions', ['poisoned'], campaignName],
        [targetName, 'activeConditionMeta', { poisoned: { dc: 18, ability: 'con', source: 'stinking_cloud' } }, campaignName],
        ['campaign', 'targetEffects', [zoneTe, blockTe], campaignName, true],
      ]);
    });

    it('consumes ONLY tracking.saveDc/radius — radius forwarded (30 → 30) — while saveType stays hardcoded CON (honest bytes, latent-only vs the forwarding grease twin)', async () => {
      // HONEST BYTE: this lane reads tracking.saveDc + tracking.radius (with a
      // `|| 20` fallback for corrupt tracking) and HARDCODES 'CON' in the
      // listener args and every prose string — like the sleet twin ('DEX'),
      // UNLIKE grease which forwards tracking.saveType. The sole producer
      // (handle :326) always writes saveType:'CON', so a contradicted tracked
      // saveType is a latent-only quirk; re-pin if the lane ever parameterises.
      harness({ tracking: { ...baseTracking, saveType: 'DEX', radius: 30 } });
      monsterContext();
      mockSave(false);

      const result = await processStinkingCloudAreaSave(casterName, targetName, campaignName, mapName);

      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith(casterName, targetName, 30);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveType: 'CON', // hardcoded, NOT the contradicted tracked 'DEX'
        saveDc: 18, // saveDc IS consumed from tracking
        dcSuccess: 'none',
      });
      expect(result.payload.description).toBe(
        "Thug 1 failed the CON save (DC 18) at turn start. Poisoned until the end of the current turn — can't take an Action or Bonus Action.",
      );
    });

    it('caster whitespace normalises into the tracking key (reader mirrors the writer)', async () => {
      const store = installStore(createStore({
        'Test Wizard._stinkingCloud_Test_Wizard': baseTracking,
      }));
      monsterContext();
      mockSave(true);

      const result = await processStinkingCloudAreaSave('Test Wizard', targetName, campaignName, mapName);

      expect(result.type).toBe('popup');
      expect(store.store['Test Wizard._stinkingCloud_Test_Wizard']).toBe(baseTracking);
      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(
        'Test Wizard', '_stinkingCloud_Test_Wizard', campaignName,
      );
    });
  });

  describe('error handling (floating addEntry catches, save promise)', () => {
    it('save promise rejects → PROPAGATES with only the paired ability_use logged and zero commits', async () => {
      // `await promise` (:152) sits outside any try — sleet-twin contract (the
      // grease twin swallows to null; family divergence pinned honestly).
      harness();
      monsterContext();
      savePrompt.createSaveListener.mockReturnValue({
        promptId: 'stink-reject',
        promise: Promise.reject(new Error('save cancelled')),
      });

      await expect(
        processStinkingCloudAreaSave(casterName, targetName, campaignName, mapName),
      ).rejects.toThrow('save cancelled');

      // exactly-1-log census: only the promptId-paired ability_use was posted.
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, expect.objectContaining({ type: 'ability_use', promptId: 'stink-reject' })],
      ]);
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(damageRollback.addTargetResult).not.toHaveBeenCalled();
    });

    // No *Once chains: keyed impl targets the rejected call by entry.type,
    // immune to call-order drift. One row per save branch (the per-site catch
    // matrix is boilerplate-uniform; these two pin the BEHAVIOR — a rejected
    // log never aborts the save or its commits).
    it.each([
      { outcome: 'failed', success: false, rejectType: 'condition', condWrites: 1 },
      { outcome: 'successful', success: true, rejectType: 'save_result', condWrites: 0 },
    ])('addEntry rejection on $rejectType during a $outcome save is caught — exactly-1 console.error, commits complete independently', async (c) => {
      harness({ tes: [zoneTe], conditions: [], meta: {} });
      monsterContext();
      mockSave(c.success);
      logService.addEntry.mockImplementation((campaign, entry) =>
        entry.type === c.rejectType
          ? Promise.reject(new Error(`${c.rejectType} log error`))
          : Promise.resolve({}),
      );
      const consoleError = vi.spyOn(console, 'error').mockReturnValue();

      const result = await processStinkingCloudAreaSave(casterName, targetName, campaignName, mapName);

      expect(result.type).toBe('popup');
      // every log attempt still happened (full-array spend census)
      expect(logService.addEntry.mock.calls.map((e) => e[1].type)).toEqual(
        c.success ? ['ability_use', 'save_result'] : ['ability_use', 'save_result', 'condition'],
      );
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledWith('[stinkingCloudAreaSave] Error:', expect.any(Error));
      // failure application completed before/independent of the log rejection;
      // the success leg commits no condition write
      const condWrites = useRuntimeState.setRuntimeValue.mock.calls.filter((w) => w[1] === 'activeConditions');
      expect(condWrites.length).toBe(c.condWrites);
      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      consoleError.mockRestore();
    });
  });
});

// ── applyStinkingCloudTurnEnd: "until the end of the current turn" ───
// LIVE seam at src/components/initiative/navigationHandlers.js:241 (end of the
// affected creature's own turn). Reads/writes/logs only — no save, no ledger.

describe('stinkingCloudHandler.applyStinkingCloudTurnEnd', () => {
  let nowSpy;

  beforeEach(() => {
    vi.resetAllMocks();
    nowSpy = vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
  });

  afterEach(() => {
    nowSpy.mockRestore();
  });

  it.each([
    {
      title: 'the creature carries no stinking_cloud zone te (manual poison never auto-sheds)',
      name: targetName,
      seed: { 'campaign.targetEffects': [], 'Thug 1.activeConditions': ['poisoned'] },
      expectReads: [['campaign', 'targetEffects', campaignName]],
    },
    {
      title: 'state is already cleared (idempotent second pass)',
      name: targetName,
      seed: { 'campaign.targetEffects': [zoneTe], 'Thug 1.activeConditions': [] },
      expectReads: [
        ['campaign', 'targetEffects', campaignName],
        ['Thug 1', 'activeConditions', campaignName],
      ],
    },
  ])('does nothing when $title — zero writes, zero logs', async (c) => {
    const store = installStore(createStore(c.seed));

    await applyStinkingCloudTurnEnd(campaignName, c.name);

    expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual(c.expectReads);
    expect(store.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    // the seeded poison (when present) is untouched
    expect(store.store['Thug 1.activeConditions']).toEqual(c.seed['Thug 1.activeConditions']);
  });

  it('clears Poisoned + block te at end of turn — ordered read/write censuses + exactly-1 frozen-clock removal log', async () => {
    installStore(createStore({
      'campaign.targetEffects': [zoneTe, blockTe],
      'Thug 1.activeConditions': ['poisoned'],
    }));

    await applyStinkingCloudTurnEnd(campaignName, targetName);

    // reads: campaign targetEffects (:55), then the creature's conditions (:65).
    expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
      ['campaign', 'targetEffects', campaignName],
      [targetName, 'activeConditions', campaignName],
    ]);
    // writes (4-arg): block te stripped (zone marker survives for future turn
    // starts), poison shed case-insensitively.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
      ['campaign', 'targetEffects', [zoneTe], campaignName],
      [targetName, 'activeConditions', [], campaignName],
    ]);
    // exactly-1 log, full shape: the turn-end reason distinguishes this shed
    // from the turn-start save-success shed pinned above.
    expect(logService.addEntry.mock.calls).toEqual([
      [campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: targetName,
        condition: 'Poisoned',
        reason: 'Stinking Cloud (end of current turn)',
        timestamp: FROZEN_NOW,
      }],
    ]);
  });

  it('resilient to log failure: rejected removal log still clears state and logs exactly-1 console.error', async () => {
    // keyed impl (no *Once chain): the turn-end shed's only log is the
    // condition removal row.
    const store = installStore(createStore({
      'campaign.targetEffects': [zoneTe, blockTe],
      'Thug 1.activeConditions': ['poisoned'],
    }));
    logService.addEntry.mockImplementation((campaign, entry) =>
      entry.type === 'condition' ? Promise.reject(new Error('log error')) : Promise.resolve({}),
    );
    const consoleError = vi.spyOn(console, 'error').mockReturnValue();

    await applyStinkingCloudTurnEnd(campaignName, targetName);

    expect(store.store['Thug 1.activeConditions']).toEqual([]);
    expect(store.store['campaign.targetEffects']).toEqual([zoneTe]);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('[stinkingCloudTurnEnd] Error:', expect.any(Error));
    consoleError.mockRestore();
  });
});

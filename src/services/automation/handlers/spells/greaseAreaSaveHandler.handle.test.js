// @maintained-by-ai 2026-11-27 — IMPROVE-AND-TRIM pass (#1922): 22→18 cases; '1_minute'→10 minutes×10 re-pinned as honest bytes with #1822 divergence cite; custom-value tracking legs folded into one distinctive full-shape pin; saveType/condition fallbacks + mapData-null + log-radius-composition pairs consolidated; ordered exact-array censuses replace mid-test mockClear; *Once chains → beforeEach-rebaselined persistent rejections (leak-safe); header line refs re-verified (modalMap :287→:337, false conditionSaveService/damageRollback-mock claim corrected)
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../../public/data/spells.json' with { type: 'json' };
import spells2024 from '../../../../../public/data/2024/spells.json' with { type: 'json' };

// ── PAIR seam map (greaseAreaSaveHandler.js — handle.test.js #1922 + areaSave.test.js #1921) ─
// THIS file (#1922) — handle() ORCHESTRATION (this lane is the tracking WRITER):
//   buildSaveDc inputs, caster map position (loadMapData), cast ability_use log
//   (full-string, own composition), `_grease_<caster>` tracking STORE write
//   (exact key + exact shape incl. radius — mine), addExpiration
//   (remove_grease_area), setCondition modal payload (full-shape — mine).
// SIBLING greaseAreaSaveHandler.areaSave.test.js (#1921) — processGreaseAreaSave
//   content + reader-side tracking guards: do NOT re-pin process* internals here.
// Liveness (re-verified 2026-11-27 against current bytes):
//   LIVE: handle() registered index.js:556 — 'grease_area_save' (5e spells.json
//     grease automation[1]; 2024 parity entry present in
//     public/data/2024/spells.json — both rulesets route the recurring lane).
//     Its setCondition modal is consumed live: useCharActionsAutomation.js:337
//     modalMap (`setCondition: simpleModal('setConditionModal')`, dispatch
//     :269) → CharActionModals renders SetConditionModal.jsx whose props
//     destructure every pinned payload field (:16 — combatSummary/attackerName/
//     attackerPos/saveDc/campaignName/mapData/featureName/conditionName/
//     saveType/rangeFeet/durationRounds/expirationUntil).
//   WIRED (2026-11-19, owner decision "WIRE IT" — SP-126 pattern copied):
//     the tracking store's reader processGreaseAreaSave is now dispatched by
//     expireStaleEffects.js Phase 6 (SP-111/SP-126 processZoneTurnStartSaves
//     seam, effectKey 'grease', trackingPrefix 'grease'), pinned by
//     expireStaleEffects.grease.test.js; handle() additionally stamps a
//     `grease` zone marker te per area creature (pinned below) so the
//     carrier-side sweep has a carrier list. 'remove_grease_area' now has an
//     EXPIRATION_HANDLERS consumer in clearExpirationEffects.js: nulls this
//     tracking key and strips the caster's grease tes (pin:
//     clearExpirationEffects.grease-sleet-zone-expiry.test.js). No ghost keys.
//   Spell-shape (Q7 CLOSED, owner ruling 2026-11-29): spells.json
//     automation[1].duration was '1 minute' (space) — unparseable by this
//     snake_case-only parser ('1_minute' prefix, N_round), so the zone clock
//     stood dormant (fix#36 honest pin). The cold-disk fix re-authored BOTH
//     Grease grease_area_save rows to '1_minute' — the zone clock now ARMS
//     (10 finite rounds + the ladder class, pinned by the disk-riding
//     armed-by-law test below). The strict parser stays snake_case-only: a
//     raw space byte remains unparseable and never fabricates a clock
//     (MA-1215) — pinned honestly as a parser leg, no repair branch.
// OWNER DURATION LAW (lane 6 facet 2, 2026-11-29 — supersedes the #1891/#1822
//   divergence note): AGENTS.md restated 2026-11-29 CONVERTS durations at
//   1 round = 6 seconds, so '1_minute'→10 rounds minutes×10 IS the canonical
//   FINITE count (1 minute → 10) — no divergence. A ≥1-minute combat duration
//   must ALSO carry the until:'combat' sweep marker (expirationQueue.js:7-22):
//   the grease zone is a combat-duration surface (SP-126 stinking-family zone,
//   concentration-shaped, swept re-saves ride turn starts — NOT a B2
//   out-of-combat persistence), so the remove_grease_area entry now rides
//   rounds:10 + until:'combat' (maturity OR sweep, whichever hits first).
//   Sub-minute N_round counts stay plain finite clocks (until:null,
//   clauseDurationRounds precedent). Re-pinned as LAW bytes below.
// Prose verdict (#1891 ⚠ check): handle() composes NO condition prose — the
//   cast log (:76) carries only name/saveType/DC/radius and conditionName
//   travels as a derived payload field. The hardcoded-'Becomes Prone' prose is
//   process-lane (recordGreaseFailure :184), owned by the .areaSave sibling.
// Registry-integrity branch :98-100 (`!getEffectDefinition('grease')` →
//   console.error) is dormant while the REAL registry carries 'grease' — its
//   presence is registry-own lane territory, unpinned here both ways.
// Notes: rangeValidation/rangeCheck/automationImmunities/savePrompt.
//   createSaveListener/expirations-free mocks — handle() calls none of
//   isWithinRange/isDistanceInRange/playerIsImmuneToCondition/createSaveListener
//   (those are process-lane); those mocks isolate import side effects only.
//   conditionSaveService, damageRollback, targetEffectDefinitions and
//   areaSpellUtils run REAL here (no factory): resolveSelectedSpellTargets is
//   the real callee exercised by the te-selection tests.
//   makeAction MERGES automation overrides (never replaces) — fixture convention.

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isDistanceInRange: vi.fn((dist, rangeFt) => rangeFt == null || dist == null || dist <= rangeFt),
  isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
}));

vi.mock('../../../combat/automation/automationImmunities.js', () => ({
  playerIsImmuneToCondition: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './greaseAreaSaveHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as mapsService from '../../../maps/mapsService.js';

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'test-map';
const casterName = 'TestWizard';
const TRACKING_KEY = '_grease_TestWizard';

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Intelligence', bonus: 2 }],
    ...overrides,
  };
}

// Merges overrides into the default automation — never replaces it.
function makeAction(automation = {}) {
  return {
    name: 'Grease',
    automation: {
      type: 'grease_area_save',
      saveType: 'DEX',
      conditionInflicted: 'Prone',
      size: '10-foot',
      duration: '1_minute',
      ...automation,
    },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
    { name: casterName, type: 'player', gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

const onMapData = { players: [{ name: casterName, gridX: 5, gridY: 10 }] };

// Exact-key finder — this lane owns the writer; pin the exact key, no fallback.
function greaseStoreCalls() {
  return useRuntimeState.setRuntimeValue.mock.calls.filter((c) => c[1] === TRACKING_KEY);
}

// The campaign targetEffects write, if any.
const teWrites = () => useRuntimeState.setRuntimeValue.mock.calls.filter((c) => c[1] === 'targetEffects');

// Full expiration arg as source :115-117 composes it. Owner duration law
// (2026-11-29): ≥1-minute counts (the 1_minute→10 recipe) carry the
// until:'combat' sweep marker; sub-minute counts pass until:null and the
// stored entry stays plain (expirationQueue only stamps truthy markers).
const zoneExpiration = (rounds) => ({
  attackerName: casterName,
  targetName: casterName,
  effects: [{ type: 'remove_grease_area', greaseKey: TRACKING_KEY }],
  campaignName,
  rounds,
  until: rounds >= 10 ? 'combat' : null,
});

// ── Tests ──────────────────────────────────────────────────────

describe('greaseAreaSaveHandler.handle', () => {
  beforeEach(() => {
    // clearAllMocks keeps implementations — re-baseline every stub whose
    // behaviour a test may override (leak-safe, no resetAllMocks needed).
    vi.clearAllMocks();
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    savePrompt.buildSaveDc.mockReturnValue(13);
    mapsService.loadMapData.mockResolvedValue(onMapData);
    logService.addEntry.mockResolvedValue({});
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
  });

  describe('return value', () => {
    it('returns the full setCondition modal payload and feeds buildSaveDc the automation', async () => {
      const action = makeAction();
      const stats = makePlayerStats();

      const result = await handle(action, stats, campaignName, mapName);

      expect(savePrompt.buildSaveDc).toHaveBeenCalledTimes(1);
      expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(action.automation, stats);
      expect(result).toEqual({
        type: 'modal',
        modalName: 'setCondition',
        payload: {
          combatSummary: baseCombatContext,
          attackerName: casterName,
          attackerPos: { gridX: 5, gridY: 10 },
          saveDc: 13,
          campaignName,
          mapData: onMapData,
          featureName: 'Grease',
          conditionName: 'Prone',
          saveType: 'DEX',
          rangeFeet: 10,
          // owner-law finite count + sweep marker + threaded modal marker —
          // see the OWNER DURATION LAW paragraph in the header.
          durationRounds: 10,
          expirationUntil: 'combat',
        },
      });
    });

    it('takes attackerPos from map data, null when the caster is not on the map', async () => {
      // caster found on map at a different cell than combatSummary
      mapsService.loadMapData.mockResolvedValue({
        players: [{ name: casterName, gridX: 12, gridY: 20 }],
      });
      let result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
      expect(result.payload.attackerPos).toEqual({ gridX: 12, gridY: 20 });

      // caster not on map
      mapsService.loadMapData.mockResolvedValue({ players: [] });
      result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
      expect(result.payload.attackerPos).toBeNull();
    });

    it('falls back to DEX/Prone when automation omits them and honours custom values', async () => {
      savePrompt.buildSaveDc.mockReturnValue(14);

      const custom = await handle(
        makeAction({ saveType: 'CON', conditionInflicted: 'Blinded' }),
        makePlayerStats(), campaignName, null);
      expect(custom.payload.saveType).toBe('CON');
      expect(custom.payload.conditionName).toBe('Blinded');
      expect(custom.payload.saveDc).toBe(14);

      const defaulted = await handle(
        makeAction({ saveType: undefined, conditionInflicted: undefined }),
        makePlayerStats(), campaignName, null);
      expect(defaulted.payload.saveType).toBe('DEX');
      expect(defaulted.payload.conditionName).toBe('Prone');
    });

    it('parses size values into rangeFeet, defaulting to 10', async () => {
      let result = await handle(makeAction({ size: '10-foot' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.rangeFeet).toBe(10);

      result = await handle(makeAction({ size: '15-foot' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.rangeFeet).toBe(15);

      result = await handle(makeAction({ size: 'invalid' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.rangeFeet).toBe(10);

      result = await handle(makeAction({ size: undefined }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.rangeFeet).toBe(10);
    });
  });

  describe('duration and expiration', () => {
    it("pins the '1_minute'→10 rounds owner-law count carrying the until:'combat' sweep marker", async () => {
      // LAW BYTES PIN (lane 6 facet 2, 2026-11-29): the '1_minute'→10
      // encoding (source :106-112, first face :108) is the canonical FINITE
      // count at 1 round = 6 seconds (AGENTS.md duration policy — the old
      // #1822/#1891 divergence note is superseded), and the grease zone is a
      // combat duration, so the entry ALSO carries the until:'combat' sweep
      // marker: a new initiative roll / short rest / long rest drains it even
      // before the 10-round count matures (expirationQueue.js:7-22).
      const result = await handle(makeAction({ duration: '1_minute' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.durationRounds).toBe(10);
      expect(result.payload.expirationUntil).toBe('combat');
      expect(expirations.addExpiration.mock.calls).toEqual([[zoneExpiration(10)]]);
      expect(expirations.addExpiration.mock.calls[0][0].until).toBe('combat');
    });

    it('parses N_round durations and commits one remove_grease_area expiration per cast, in order', async () => {
      let result = await handle(makeAction({ duration: '3_rounds' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.durationRounds).toBe(3);

      result = await handle(makeAction({ duration: '1_rounds' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.durationRounds).toBe(1);

      result = await handle(makeAction({ duration: '5_rounds' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.durationRounds).toBe(5);

      // ordered exact-array census across all three casts
      expect(expirations.addExpiration.mock.calls).toEqual([
        [zoneExpiration(3)],
        [zoneExpiration(1)],
        [zoneExpiration(5)],
      ]);
    });

    it("unrecognized durations arm no expiration; absent duration defaults tracking and tes to '1 minute'", async () => {
      let result = await handle(makeAction({ duration: 'unknown' }), makePlayerStats(), campaignName, mapName);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(result.payload.durationRounds).toBeUndefined();

      result = await handle(makeAction({ duration: '' }), makePlayerStats(), campaignName, mapName);
      expect(expirations.addExpiration).not.toHaveBeenCalled();

      // undefined duration: expiration dormant, but source :91/:102 fall back
      // to the literal '1 minute' in BOTH the tracking store and the te stamp.
      result = await handle(makeAction({ duration: undefined }), makePlayerStats(), campaignName, mapName);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(greaseStoreCalls()[2][2].duration).toBe('1 minute');
      expect(teWrites()[2][2].every((te) => te.duration === '1 minute')).toBe(true);
    });

    it('Q7 disk fix (owner ruling 2026-11-29): both Grease grease_area_save rows author "1_minute" — the zone clock ARMS BY LAW: finite 10 rounds + universal-ladder class combat, drained at every sweep seam', async () => {
      // Cold-disk authority (public/data JSON is canonical): 5e + 2024 rows
      // re-authored from the parser-dormant '1 minute' (space) to '1_minute'.
      // AGENTS.md Duration policy (restated 2026-11-29): 1 minute ⇒ FINITE
      // 10 rounds at 1 round = 6 seconds; ≥1 min <1 h ⇒ the 'combat' class
      // (sweepClassForRounds, expirationQueue.js — maturity OR sweep,
      // whichever seam hits first). Drain-matrix legs: 'combat' drains at a
      // NEW INITIATIVE ROLL, a SHORT rest, AND a LONG rest.
      for (const spells of [spells5e, spells2024]) {
        const grease = spells.find((s) => s.name === 'Grease');
        const auto = grease.automation.find((a) => a.type === 'grease_area_save');
        expect(auto.duration).toBe('1_minute');
        const result = await handle(makeAction(auto), makePlayerStats(), campaignName, mapName);
        expect(result.payload.durationRounds).toBe(10);
        expect(result.payload.expirationUntil).toBe('combat');
        expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
        expect(expirations.addExpiration).toHaveBeenCalledWith(zoneExpiration(10));
        expirations.addExpiration.mockClear();
      }
      const { entryDrainsAtSweepSeam, sweepClassForRounds } = await vi.importActual('../../../rules/effects/expirationQueue.js');
      // The armed entry's class bytes are the law's own verdict + seams.
      expect(sweepClassForRounds(10)).toBe('combat');
      const entry = { target: casterName, effects: [{ type: 'remove_grease_area', greaseKey: TRACKING_KEY }], appliedRound: 1, expiryRounds: 10, until: 'combat' };
      expect(['newCombat', 'shortRest', 'longRest'].map((s) => entryDrainsAtSweepSeam(entry, s))).toEqual([true, true, true]);
      // tracking nulled + grease tes stripped together); the save-retry legs
      // ride turn-starts while tracking stands — an expired clock sweeps
      // both, so nothing double-clears (reader guards return null once
      // tracking is gone; pinned by the .areaSave sibling).
      const afterExpiry = await handle(makeAction({ duration: '1_rounds' }), makePlayerStats(), campaignName, mapName);
      expect(afterExpiry.payload.durationRounds).toBe(1);
      // Sub-minute (1 round < 1 minute) ⇒ class 1: NO marker, plain finite.
      expect(afterExpiry.payload.expirationUntil).toBeNull();
      expect(expirations.addExpiration).toHaveBeenCalledWith(zoneExpiration(1));
    });

    it('parser honesty unchanged: a raw "1 minute" (space) byte — no longer a disk byte since Q7 — stays unparsed, no fabricated clock (MA-1215)', async () => {
      // The snake_case-only parser still refuses the space shape: the Q7 fix
      // landed at the DATA, never as a parser repair branch (no-legacy law).
      const result = await handle(makeAction({ duration: '1 minute' }), makePlayerStats(), campaignName, mapName);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(result.payload.durationRounds).toBeUndefined();
    });
  });

  describe('tracking data storage (WIRED — read by the expireStaleEffects Phase 6 turn-start sweep)', () => {
    it('writes the exact key and full tracking shape once, derived from the automation (no hardcoding)', async () => {
      // Distinctive values on every derived field so a hardcoded shape field
      // in source :81-92 cannot survive this pin.
      savePrompt.buildSaveDc.mockReturnValue(14);
      await handle(
        makeAction({ saveType: 'CON', conditionInflicted: 'Blinded', size: '15-foot', duration: '5_rounds' }),
        makePlayerStats(), campaignName, mapName);

      const calls = greaseStoreCalls();
      expect(calls).toHaveLength(1);
      const [targetKey, key, data, campaign] = calls[0];
      expect(targetKey).toBe(casterName);
      expect(key).toBe(TRACKING_KEY);
      expect(campaign).toBe(campaignName);

      const { timestamp, ...tracking } = data;
      expect(tracking).toEqual({
        caster: casterName,
        center: { gridX: 5, gridY: 10 },
        mapName,
        campaignName,
        saveDc: 14,
        saveType: 'CON',
        condition: 'Blinded',
        radius: 15,
        duration: '5_rounds',
      });
      expect(typeof timestamp).toBe('number');
    });

    it('stores null center and mapName when caster not on map or mapName is null', async () => {
      // caster not found on map
      mapsService.loadMapData.mockResolvedValue({ players: [] });
      await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      // mapName is null
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const calls = greaseStoreCalls();
      expect(calls).toHaveLength(2);
      expect(calls[0][2].center).toBeNull();
      expect(calls[0][2].mapName).toBe(mapName);
      expect(calls[1][2].center).toBeNull();
      expect(calls[1][2].mapName).toBeNull();
    });
  });

  describe('zone marker te stamp (expireStaleEffects Phase 6 carrier list)', () => {
    it('stamps a grease te per combat creature (cast-time default: every creature incl. the caster) with exact shape, once, in target order', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      expect(teWrites()).toHaveLength(1);
      const [scope, key, value, campaign] = teWrites()[0];
      expect(scope).toBe('campaign');
      expect(key).toBe('targetEffects');
      expect(campaign).toBe(campaignName);
      expect(value).toEqual([
        { target: 'Goblin', effect: 'grease', source: casterName, dc: 13, duration: '1_minute' },
        { target: casterName, effect: 'grease', source: casterName, dc: 13, duration: '1_minute' },
      ]);
    });

    it('stamps only the metaCtx selection when present', async () => {
      const action = { ...makeAction(), metaCtx: { targets: ['Goblin'] } };
      await handle(action, makePlayerStats(), campaignName, mapName);

      expect(teWrites()[0][2]).toEqual([
        { target: 'Goblin', effect: 'grease', source: casterName, dc: 13, duration: '1_minute' },
      ]);
    });

    it("merges into stored zone effects and replaces this caster's own grease te (foreign tes survive)", async () => {
      const stored = [
        { target: 'Thug', effect: 'stinking_cloud', source: 'Other', dc: 18, duration: 'concentration' },
        { target: 'Goblin', effect: 'grease', source: casterName, dc: 11, duration: '1_minute' },
      ];
      useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
        (name === 'campaign' && key === 'targetEffects') ? stored : null);

      await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      expect(teWrites()).toHaveLength(1);
      const [scope, , value] = teWrites()[0];
      expect(scope).toBe('campaign');
      expect(value).toEqual([
        { target: 'Thug', effect: 'stinking_cloud', source: 'Other', dc: 18, duration: 'concentration' },
        { target: 'Goblin', effect: 'grease', source: casterName, dc: 13, duration: '1_minute' },
        { target: casterName, effect: 'grease', source: casterName, dc: 13, duration: '1_minute' },
      ]);
      // the stored array was copied, not mutated in place
      expect(stored).toHaveLength(2);
    });

    it('skips the te stamp with no combat context and stamps nothing outside combat', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);
      await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      expect(teWrites()).toHaveLength(0);
      // the cast itself (tracking store + modal) still lands outside combat
      expect(greaseStoreCalls()).toHaveLength(1);
    });
  });

  describe('map handling', () => {
    it('skips the map load entirely when mapName is null, carrying null mapData', async () => {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(mapsService.loadMapData).not.toHaveBeenCalled();
      expect(result.payload.mapData).toBeNull();
    });

    it('handles map load failure gracefully', async () => {
      // beforeEach re-stubs loadMapData — a persistent rejection cannot leak.
      mapsService.loadMapData.mockRejectedValue(new Error('not found'));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, 'bad-map');

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('setCondition');
      expect(result.payload.attackerPos).toBeNull();
      expect(result.payload.mapData).toBeNull();
      // cast still recorded — the tracking write and modal survive the map failure
      expect(greaseStoreCalls()[0][2].center).toBeNull();
    });
  });

  describe('log entries', () => {
    it('records one full-shape ability_use log per cast, composing the parsed radius into the description', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, mapName);
      await handle(makeAction({ size: '15-foot' }), makePlayerStats(), campaignName, mapName);

      // ordered exact-array census: one entry per cast, full shape.
      expect(logService.addEntry.mock.calls).toEqual([
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Grease',
          description: 'Grease activated — DEX save DC 13, 10ft square area.',
        }],
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Grease',
          description: 'Grease activated — DEX save DC 13, 15ft square area.',
        }],
      ]);
    });

    it('still completes the cast when the log write rejects', async () => {
      // beforeEach re-baselines addEntry — a persistent rejection cannot leak.
      logService.addEntry.mockRejectedValue(new Error('log down'));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      expect(result.modalName).toBe('setCondition');
      expect(greaseStoreCalls()).toHaveLength(1);
    });
  });
});

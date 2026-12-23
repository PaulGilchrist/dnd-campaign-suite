// @maintained-by-ai 2026-12-13 — IMPROVE-AND-TRIM pass: 19→17 cases; Q7 disk pin absorbed the standalone '1_minute'→10 payload pin (identical bytes via the disk automation) and dropped the expirationQueue ladder matrix (owned by expirationQueue.test.js:273-313) + sub-minute tail (folded into the N_round census as a payload-null leg); the '1 minute' (space) parser-honesty test merged into the unrecognized-duration test, replacing its generic 'unknown' garbage leg (same failure path — the space byte is the MA-1215 law byte); size-parse '10-foot' leg dropped (output-identical to the 'invalid' fallback); stale line refs re-verified against current bytes (index.js :556→:537, SetConditionModal :16→:44, clearExpirationEffects :590→:623, handler internals re-mapped post complexity-ratchet extraction)
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../../public/data/spells.json' with { type: 'json' };
import spells2024 from '../../../../../public/data/2024/spells.json' with { type: 'json' };

// ── PAIR seam map (greaseAreaSaveHandler.js — handle.test.js + areaSave.test.js) ─
// THIS file — handle() ORCHESTRATION (this lane is the tracking WRITER):
//   buildSaveDc inputs, caster map position (loadMapData), cast ability_use log
//   (full-string, own composition), `_grease_<caster>` tracking STORE write
//   (exact key + exact shape incl. radius — mine), zone-marker te stamps
//   (exact shape — mine), addExpiration (remove_grease_area), setCondition
//   modal payload (full-shape — mine).
// SIBLING greaseAreaSaveHandler.areaSave.test.js — processGreaseAreaSave
//   content + reader-side tracking guards: do NOT re-pin process* internals here.
// Liveness (re-verified 2026-12-13 against current bytes; DISPATCH STATUS
//   corrected by fixpass #1170 S105's 100%-bar trace — #1163 F-3's finding):
//   REGISTRY-LIVE, NOT dispatch-live: handle() registered index.js:547 —
//     'grease_area_save' (5e spells.json grease automation[1]; 2024 parity
//     entry in public/data/2024/spells.json). BUT both disk rows ship the
//     ARRAY [save half, grease_area_save]: handleGenericAutomation's
//     `spell.automation?.type` gate skips arrays (triggerSpells.js:509),
//     executeHandler's array branch filters BOTH halves out (neither carries
//     casting_time/action/trigger — index.js:707-725), savePath's AoE lane
//     consumes the effects-bearing SAVE half (savePath.js:209-221 — 2024
//     condition-only modal / 5e save-attack modal, neither stamps the zone),
//     and grease carries NO gate + NO SIMPLE_SPELL_SPECS spec (unlike the
//     web/stinkingCloud/sleet areaExecute wiring — spellGates.js gateWeb
//     :940/:1298 + useSimpleSpellHandlers.js:535). The recurring lane NEVER
//     arms in production: the `_grease_` tracking key's sole writer is
//     handle(). The setCondition modal RENDER surface exists
//     (useCharActionsAutomation.js:384 modalMap → SetConditionModal.jsx,
//     whose props destructure every pinned payload field below) but nothing
//     dispatches it. This is a DISPATCH GAP against the owner's 2026-11-19
//     "WIRE IT" ruling (9d9bd0c01) — filed to the orchestrator (#1170 plan
//     §2.2); do NOT delete the arm (the ruling + the fence govern).
//   WIRED (2026-11-19, owner decision "WIRE IT" — SP-126 pattern copied):
//     the tracking store's reader processGreaseAreaSave is dispatched by
//     expireStaleEffects.js Phase 6 (SP-111/SP-126 processZoneTurnStartSaves
//     seam, effectKey 'grease', trackingPrefix 'grease'), pinned by
//     expireStaleEffects.grease.test.js; handle() additionally stamps a
//     `grease` zone marker te per area creature (pinned below) so the
//     carrier-side sweep has a carrier list. 'remove_grease_area' has an
//     EXPIRATION_HANDLERS consumer in clearExpirationEffects.js:653 (nulls
//     this tracking key + strips the caster's grease tes; pin:
//     clearExpirationEffects.grease-sleet-zone-expiry.test.js). No ghost keys.
// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — 1 round = 6 seconds):
//   '1_minute' ⇒ FINITE 10 rounds (zoneDurationRounds :31-37) and, ≥1 minute,
//   the 'combat' sweep class via the universal ladder (zoneExpirationUntil
//   :54-56 → sweepClassForRounds). The ladder's boundaries and the class×seam
//   drain matrix are pinned by expirationQueue.test.js — NOT re-asserted here.
//   Sub-minute N_round counts stay plain finite (until:null). Q7 disk authority
//   (owner ruling 2026-11-29): both Grease grease_area_save rows author
//   '1_minute' (verified below against the disk imports) — the zone clock
//   ARMS. The parser stays snake_case-only: a raw '1 minute' (space) byte
//   stays unparsed and never fabricates a clock (MA-1215), pinned honestly
//   below — no repair branch (no-legacy law).
// Registry-integrity branch (:132-134, `!getEffectDefinition('grease')` →
//   console.error) is dormant while the REAL registry carries 'grease' —
//   registry-own lane territory, unpinned here both ways.
// Prose verdict: handle() composes NO condition prose — the cast log (:106)
//   carries only name/saveType/DC/radius; conditionName travels as a derived
//   payload field. The condition prose (tracking.condition-derived since
//   fixpass#441) is process-lane (recordGreaseFailure :192), owned by the
//   .areaSave sibling.
// Notes: rangeValidation/rangeCheck/automationImmunities/savePrompt.
//   createSaveListener/expirations-free mocks — handle() calls none of
//   isWithinRange/isDistanceInRange/playerIsImmuneToCondition/createSaveListener
//   (those are process-lane); those mocks isolate import side effects only.
//   conditionSaveService, damageRollback, targetEffectDefinitions,
//   targetEffectsBucket and areaSpellUtils run REAL here (no factory):
//   resolveSelectedSpellTargets is the real callee exercised by the te-selection
//   tests, and the te census observes writeTargetEffectsBucket's real
//   4-arg setRuntimeValue('campaign','targetEffects',…) write.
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

// Full expiration arg as source :144-146 composes it. Owner duration law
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
          // owner-law finite count + sweep marker — see the OWNER DURATION LAW
          // paragraph in the header.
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
      let result = await handle(makeAction({ size: '15-foot' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.rangeFeet).toBe(15);

      result = await handle(makeAction({ size: 'invalid' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.rangeFeet).toBe(10);

      result = await handle(makeAction({ size: undefined }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.rangeFeet).toBe(10);
    });
  });

  describe('duration and expiration', () => {
    it('Q7 disk authority (owner ruling 2026-11-29): both Grease rows author "1_minute" — each cast arms the owner-law clock (finite 10 rounds + until:"combat") with exactly one remove_grease_area entry', async () => {
      // Cold-disk authority (public/data JSON is canonical — cited as the Q7
      // pin home by savePath-aoe-condition.test.js): the 5e + 2024
      // grease_area_save rows author '1_minute' (the snake format this parser
      // accepts), and the owner duration law converts 1 minute ⇒ FINITE 10
      // rounds at 1 round = 6 seconds + the 'combat' sweep class. The ladder's
      // boundary bytes and the class×seam drain matrix are owned by
      // expirationQueue.test.js — not re-asserted here.
      for (const spells of [spells5e, spells2024]) {
        const grease = spells.find((s) => s.name === 'Grease');
        const auto = grease.automation.find((a) => a.type === 'grease_area_save');
        expect(auto.duration).toBe('1_minute');
        const result = await handle(makeAction(auto), makePlayerStats(), campaignName, mapName);
        expect(result.payload.durationRounds).toBe(10);
        expect(result.payload.expirationUntil).toBe('combat');
      }
      // ordered exact-array census: one entry per cast, law bytes verbatim
      expect(expirations.addExpiration.mock.calls).toEqual([
        [zoneExpiration(10)],
        [zoneExpiration(10)],
      ]);
    });

    it('parses N_round durations and commits one remove_grease_area expiration per cast, in order — sub-minute counts stay unmarked', async () => {
      let result = await handle(makeAction({ duration: '3_rounds' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.durationRounds).toBe(3);

      result = await handle(makeAction({ duration: '5_rounds' }), makePlayerStats(), campaignName, mapName);
      expect(result.payload.durationRounds).toBe(5);
      // sub-minute (< 1 minute) ⇒ NO sweep marker, plain finite clock
      expect(result.payload.expirationUntil).toBeNull();

      // ordered exact-array census across both casts
      expect(expirations.addExpiration.mock.calls).toEqual([
        [zoneExpiration(3)],
        [zoneExpiration(5)],
      ]);
    });

    it("the raw '1 minute' (space) byte stays unparsed — it arms NO clock but rides the tracking/te stamp UNCHANGED (MA-1215, no parser repair branch)", async () => {
      // The snake_case-only parser refuses the space shape — the pre-Q7 disk
      // byte. A future "helpful" parser tolerance would violate the no-legacy
      // law; this leg fails it loudly. ('unknown'-style garbage travels the
      // identical failure path — the space byte is the law-relevant one.) The
      // space byte is a VALID authored duration (truthy), so it passes the
      // validate-first guard (Class A #1082) and rides the tracking/te stamp
      // UNCHANGED while arming NO clock (zoneDurationRounds refuses it).
      const result = await handle(makeAction({ duration: '1 minute' }), makePlayerStats(), campaignName, mapName);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(result.payload.durationRounds).toBeUndefined();
    });

    it("Class A #1082: EMPTY/ABSENT duration is a REFUSAL face — the retired `auto.duration || '1 minute'` fabrication is DELETED (zero writes)", async () => {
      // validate-first guard + loud console.error + honest popup carrying NO
      // spend claim, ZERO writes (no tracking store, no te stamp, no clock).
      // S98/#1163 post-spend re-shape: handle() IS the applier and its only
      // dispatch route (the automation registry inside executeSpellCast) runs
      // AFTER the slot is paid, so the W13=A "Nothing spent." refusal row
      // would be a FALSE claim (#1119/#1157/#1163 doctrine) — the guard mints
      // NO log row. Strongest form: addEntry NOT called + exact console.error.
      // A healthy row (the disk '1_minute') passes through unchanged; only the
      // corrupt empty/absent face refuses.
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        for (const missing of ['', undefined]) {
          useRuntimeState.setRuntimeValue.mockClear();
          logService.addEntry.mockClear();
          expirations.addExpiration.mockClear();

          const action = makeAction({ duration: missing });
          const result = await handle(action, makePlayerStats(), campaignName, mapName);

          expect(result.type).toBe('popup');
          expect(result.payload.type).toBe('automation_info');
          expect(result.payload.description).toContain('refused');
          expect(result.payload.description).toContain('— zero writes.');
          expect(expirations.addExpiration).not.toHaveBeenCalled();
          expect(greaseStoreCalls()).toHaveLength(0);
          expect(teWrites()).toHaveLength(0);
          // Post-spend site: the false "Nothing spent." W13=A row is GONE —
          // the guard writes NOTHING (cast log AND refusal log both absent).
          expect(logService.addEntry).not.toHaveBeenCalled();
          expect(errSpy).toHaveBeenCalledWith(
            '[greaseAreaSaveHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
            action,
          );
        }
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('tracking data storage (WIRED — read by the expireStaleEffects Phase 6 turn-start sweep)', () => {
    it('writes the exact key and full tracking shape once, derived from the automation (no hardcoding)', async () => {
      // Distinctive values on every derived field so a hardcoded shape field
      // in source :115-126 cannot survive this pin.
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

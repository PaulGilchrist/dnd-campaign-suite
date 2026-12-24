// @maintained-by-ai 2026-12-13 — IMPROVE-AND-TRIM pass: 14→14 cases (all distinct branches kept; one assertion STRENGTHENED — already-tracked concentration-list guard now pins non-vacuity that the prone application still lands; two redundant assertions trimmed — '1_minute' verbatim-duration leg delegated to the unknown-duration test (same `auto.duration ||` branch), sanitize-test mapName tail delegated to the full-payload tracking pin; header de-staled vs current bytes — handle L36-179 / applySleetStormProneTarget L188-290, #1822 DURATION-POLICY divergence marked RESOLVED (source now runs the canonical clauseDurationRounds/clauseDurationClock parsers, zoneDurationClock.js deliberately unmocked), stale Infinity/no-rounds claim replaced with the {10,'combat'} backstop, dispatch/consumer line refs re-verified (index.js:561/:539, expireStaleEffects.js:42-57, clearExpirationEffects.js:583/:632, greaseAreaSaveHandler.js:30-36/:143-147), writeTargetEffectsBucket indirection noted, mock-factory export refs re-audited 2026-12-13)
// fixpass#663 2026-12-18 — DURATION-DEFAULT FLEET (14→14, one pin FLIPPED):
//   sleetStormHandler.js:71's fabricated tracking-duration fallback REMOVED
//   (#482 idiom — the claim rides the SAME parse as the zone clock, auto.duration
//   only; the service-synthesized production envelope carries no duration, so the
//   literal fired on EVERY cast). The full-shape tracking pin now pins the
//   NO-claim shape + explicit toBeUndefined; RAW_DEFAULT_DURATION constant retired;
//   mutant-proved (revert → the flipped pin RED).
// @maintained-by-ai 2026-12-23 — S297 [#1347 S249 follow-on 1]: the cast-lane
//   DEX-fail break is now RULESET-CONDITIONAL (owner ruling 2026-12-23 "all
//   book written rules honestly implemented"). BOOK VERIFY at current bytes:
//   the 2014 SRD (open5e wotc-srd, PHB 276) grants DEX failure = PRONE ONLY —
//   the turn-start CON save is the SOLE concentration-loss path (official PHB
//   errata V2.0); the 2024 text (public/data/2024/spells.json verbatim) folds
//   "and lose Concentration" into the DEX failure. The break block in
//   applySleetStormProneTarget is gated behind the S249 rules discriminant
//   (2024-only); the 5e-fixture prose pins migrated to the prone-only faces
//   and the break mechanics pins migrated to a 2024 fixture. Line refs
//   re-verified vs current bytes: handle :51-239, applySleetStormProneTarget
//   :278-393, break block :318-336.
// ── sleetStorm QUARTET seam map (shared subject: sleetStormHandler.js) ──
// lane (this) — #1961 .handle CAST-TIME: application/tracking/duration-
//   expiration/concentration-registration of handle() (L51-239) +
//   applySleetStormProneTarget internals (L278-393): exact-array condition
//   writes, activeConditionMeta merge, addTargetResult failure, addExpiration
//   shapes, breakConcentration (2024 fold ONLY — S297), condition/
//   concentration_lost/save_result(fail) logs, tracking-key write,
//   duration→rounds parsing, registerSpellConcentration (areaSpellUtils.js:25-32 LIVE).
// RAW check (2024 Essentials, verified at sleetStormHandler.js): weather area
//   spell, Concentration ≤ 1 minute, DEX save (NOT CON), ZERO damage on every
//   addTargetResult, fail = Prone; the 2024 fold adds "+ lose Concentration"
//   (S297 — the 2014 face is Prone-only). Turn-based: expiration
//   rides round seams via addExpiration only — grep-verified zero
//   setTimeout/setInterval in this lane (Date.now() is an informational stamp,
//   frozen here to pin honest bytes; never a game timer).
// Canonical homes decided at quartet split (recorded here, honest):
//   #1961 (this)  — applySleetStormProneTarget wholesale (incl. ITS failure
//     addTargetResult + save_result-fail entry), tracking store write, duration
//     parsing + both addExpiration shapes, registerSpellConcentration,
//     success-path no-application guard.
//   #1962 .handleResults — handle()-body reporting: storeSpellLastAttack
//     (canonical there — corrects areaSave header claim of #1961), ability_use
//     entries, summary popup, handle()-body SUCCESS block (save_result-success,
//     addTargetResult-success). NOT pinned positively here.
//   #1963 .test (main) — early returns, target selection, prompt shape
//     (dead heightenTarget byte inert — B7-A #30/S268), isProneImmune + its addEntry rejection.
// Consumed/liveness (re-verified 2026-12-13 vs current bytes):
//   LIVE: dispatch 'sleet_storm' (index.js:561) AND 'sleet_storm_area_save'
//     (index.js:539) → handle(); tracking key consumed by
//     expireStaleEffects.js:42-57 → processSleetStormAreaSave (areaSave lane);
//     {type:'condition'} expiration consumed by clearExpirationEffects.js
//     EXPIRATION_HANDLERS 'condition' (:583 → removeConditionWithExpiryLog;
//     header previously cited a drifted :447/removeConditionEverywhere pair);
//     the prone entry now carries a {10,'combat'} BACKSTOP clock (G2 D1=B,
//     below) — no no-rounds/Infinity shape remains in this lane.
//   WIRED (2026-11-19, owner "WIRE IT"): remove_sleet_storm_area PRODUCED
//     :93-97 → consumed by clearExpirationEffects.js:632 (nulls the
//     `_sleetStorm_<caster>` zone tracking; pinned by
//     clearExpirationEffects.grease-sleet-zone-expiry.test.js).
//   PENDING-WIRING (pin contract-preservation, honest):
//     • _sleetStorm_concentration_<caster> loss-list PRODUCED :240-246/
//       :349-355, consumed NOWHERE (grep-verified 2026-12-13).
// DURATION POLICY (#1822 divergence RESOLVED 2026-11-29): the handler parses
//   auto.duration via the CANONICAL owner-law parsers clauseDurationRounds /
//   clauseDurationClock (sleetStormHandler.js:84-91) — ≥1-minute '1_minute'
//   ⇒ finite minutes×10 count + sweepClassForRounds ladder marker
//   ({10,'combat'}); sub-minute N_rounds ⇒ finite passthrough, until:null;
//   unparseable/indefinite ⇒ NO clock (MA-1215). The per-target Prone leg
//   carries its own {10,'combat'} BACKSTOP clock (:217-219, G2 D1=B owner
//   ruling 2026-11-29); concentration stays the primary ender. The grease
//   twin (#1922, greaseAreaSaveHandler.js zoneDurationRounds :30-36 + arm
//   :143-147) carries the family's first face with byte-distinct wording —
//   sleet's face stays separately pinned here.
// PROSE/SAVE-TYPE verdict (#1892 carry, handle-lane side): handle() HARDCODES
//   'DEX' everywhere — storeSpellLastAttack :56, tracking write :68,
//   createSaveListener :124, save_result logs :156/:264 — it never reads
//   action.automation.saveType. Fixtures contradict it (automation.saveType:
//   'CON') so the pins prove the hardcode, not a passthrough; consistent with
//   the areaSave lane's derived-only-saveDc verdict (:68's stored saveType is
//   written by this same hardcode, so prod bytes agree). No NEW divergence.
// Arity (per #1878): setRuntimeValue writes ARE 4-arg with campaignName
//   threaded — every write pin below matches the full source call. The
//   targetEffects READ (sleetStormHandler.js:270) is 2-arg at name 'campaign'
//   — pinned shape, not a typo to hide. The WRITE rides writeTargetEffectsBucket
//   (:289), which forwards the same 4-arg setRuntimeValue for non-empty rows.
// Mocks note: rangeCheck/automationImmunities are handle-dormant here
//   (isWithinRange/playerIsImmuneToCondition run only in the areaSave lane,
//   shouldSkipSleetAreaSave sleetStormHandler.js:292-331) — the factories
//   isolate import side effects only; zoneDurationClock.js is deliberately
//   NOT mocked (its clauseDuration parsers are PURE — the duration pins run
//   against the real law code); factory keys audited vs disk exports
//   (2026-12-13): savePrompt.js:36/:263, damageUtils getCombatContext,
//   damageRollback.js:165/:213, concentrationService export block :528+,
//   storage default :232 (set :142).
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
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
  addTargetResult: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './sleetStormHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as storage from '../../../ui/storage.js';
import * as damageRollback from '../../common/damageRollback.js';

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'test-map';
const casterName = 'TestWizard';
const TRACKING_KEY = '_sleetStorm_TestWizard';
const CONCENTRATION_KEY = '_sleetStorm_concentration_TestWizard';

// Frozen wall clock: Date.now() here is write-metadata only (tracking/log
// timestamps), never a game timer — freezing pins the honest full bytes.
const FROZEN_NOW = 1700000000000;

// DISTINCTIVE DC triangle (run2#1902 lesson: default-fixture pins survive
// hardcoded-shape mutants): buildSaveDc's OUTPUT (17) differs from the
// registration DC read off spellAbilities (13) and from the inert
// automation.saveDc (8). Every `dc: 17` pin below therefore proves the
// handler threads the buildSaveDc return — not a literal or a stats read.
const SAVE_DC = 17;
const SPELL_ABILITY_DC = 13;

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    spellAbilities: { saveDc: SPELL_ABILITY_DC },
    // S249 F2: the cast ruleset — inert everywhere in this handler EXCEPT the
    // zone tracking record's `rules` field (the turn-start CON leg's
    // 2014/2024 discriminant). Explicit fixture byte so the tracking pin
    // observes the stamp verbatim.
    rules: '5e',
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Sleet Storm',
    automation: {
      type: 'sleet_storm',
      // CONTRADICTED value: source hardcodes 'DEX' at :56/:68/:124/:156/:264
      // — pins below say 'DEX' only because they are hardcoded, never read
      // from here (prose/save-type verdict, header).
      saveType: 'CON',
      saveDc: 8,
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
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

function failSaveListener() {
  return {
    promptId: 'sleet-prompt',
    promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
  };
}

function successSaveListener() {
  return {
    promptId: 'sleet-prompt',
    promise: Promise.resolve({ success: true, roll: 14, total: 14 }),
  };
}

// Runtime-store router: only the keys applySleetStormProneTarget READS.
// targetEffects is read at name 'campaign' WITHOUT a campaign arg
// (sleetStormHandler.js:270) — pinned shape, not a typo to hide.
function routeRuntime({
  activeConditions = [],
  activeConditionMeta = {},
  targetEffects = [],
  concentrationTracked = [],
} = {}) {
  useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'activeConditions') return activeConditions;
    if (key === 'activeConditionMeta') return activeConditionMeta;
    if (key === 'targetEffects') return targetEffects;
    if (key === CONCENTRATION_KEY) return concentrationTracked;
    return null;
  });
}

// Two distinct summary refs by READ ORDER (no *Once chains — persistent
// counter impl, re-baselined every test): #1 registerSpellConcentration
// (L140), #2 applySleetStormProneTarget's break read (L320 — 2024 fold ONLY
// since S297). Distinct refs let the storage.set censuses attribute each
// persist to its own branch.
function stubSummaryReads(registerRead, breakRead) {
  let reads = 0;
  combatData.getCombatSummary.mockImplementation(() => (++reads === 1 ? registerRead : breakRead));
}

// Cast-time failed-save baseline: single Goblin target, fails DC 17.
function setupFailedSave(runtimeOverrides = {}) {
  savePrompt.createSaveListener.mockReturnValue(failSaveListener());
  routeRuntime(runtimeOverrides);
}

function castOnGoblin(automation, statsOverrides) {
  return handle(
    { ...makeAction(automation), metaCtx: { targets: ['Goblin'] } },
    makePlayerStats(statsOverrides),
    campaignName,
    mapName,
  );
}

const sleetTe = (overrides = {}) => ({
  target: 'Goblin',
  effect: 'sleet_storm',
  source: casterName,
  conditions: ['prone'],
  dc: SAVE_DC,
  duration: 'concentration',
  lostConcentration: true,
  ...overrides,
});

// Owner duration law (AGENTS.md restated 2026-11-29): ≥1-minute durations
// arm the FINITE count at 1 round = 6 seconds (minutes×10 / hours×600) +
// sweepClassForRounds ladder marker (durationLadder.js, re-exported via
// expirationQueue.js:280) — the 2026-10 Infinity sentinel is RETIRED.
// Sub-minute N_round stays a FINITE passthrough with an explicit until: null
// (sleetStormHandler.js:87).
const zoneExpiration = (rounds, caster = casterName, sleetKey = TRACKING_KEY, until = null) => ({
  attackerName: caster,
  targetName: caster,
  effects: [{ type: 'remove_sleet_storm_area', sleetKey }],
  campaignName,
  rounds,
  until,
});

// ── Tests ──────────────────────────────────────────────────────

describe('sleetStormHandler.handle — cast time (#1961)', () => {
  beforeEach(() => {
    // restore + explicit re-baseline of EVERY overridable stub: no impl can
    // leak from one test into the next (leak-class fix, cf. grease #1922).
    vi.restoreAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    logService.addEntry.mockReset().mockResolvedValue({});
    damageRollback.addTargetResult.mockReset().mockResolvedValue({});
    damageRollback.storeSpellLastAttack.mockReset();
    damageUtils.getCombatContext.mockReset().mockResolvedValue(baseCombatContext);
    savePrompt.buildSaveDc.mockReset().mockReturnValue(SAVE_DC);
    savePrompt.createSaveListener.mockReset().mockReturnValue(successSaveListener());
    useRuntimeState.getRuntimeValue.mockReset().mockReturnValue(null);
    useRuntimeState.setRuntimeValue.mockReset();
    expirations.addExpiration.mockReset();
    concentrationService.addConcentration.mockReset();
    concentrationService.breakConcentration.mockReset();
    combatData.getCombatSummary.mockReset().mockReturnValue({});
    storage.default.set.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('successful save — no-application guard', () => {
    it('applies nothing, yet still writes tracking and registers concentration once (area is unconditional)', async () => {
      // RAW: the weather area persists on caster concentration regardless of
      // individual save outcomes — registration precedes the save loop (L100),
      // tracking survives a full-save round (L62-72).
      const result = await castOnGoblin();

      // Exact ordered write census: the ONLY surviving write is tracking.
      expect(useRuntimeState.setRuntimeValue.mock.calls.map((c) => [c[0], c[1]])).toEqual([
        [casterName, TRACKING_KEY],
      ]);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(concentrationService.breakConcentration).not.toHaveBeenCalled();
      const logTypes = logService.addEntry.mock.calls.map((c) => c[1].type);
      expect(logTypes).not.toContain('condition');
      expect(logTypes).not.toContain('concentration_lost');
      expect(concentrationService.addConcentration).toHaveBeenCalledTimes(1);
      expect(result.type).toBe('popup');
    });
  });

  describe('cast-time application — failed save (applySleetStormProneTarget)', () => {
    it('commits the full fresh-target application: ordered write census, addTargetResult, concentration-scoped expiration, and both logs', async () => {
      setupFailedSave();

      await castOnGoblin();

      // Ordered census of EVERY setRuntimeValue call (name+key): tracking
      // write, then condition/meta/concentration-list/targetEffects, in
      // source order, with no extra writes.
      expect(useRuntimeState.setRuntimeValue.mock.calls.map((c) => [c[0], c[1]])).toEqual([
        [casterName, TRACKING_KEY],
        ['Goblin', 'activeConditions'],
        ['Goblin', 'activeConditionMeta'],
        [casterName, CONCENTRATION_KEY],
        ['campaign', 'targetEffects'],
      ]);
      const writes = useRuntimeState.setRuntimeValue.mock.calls;
      // Fresh condition write (4-arg, campaignName threaded).
      expect(writes[1][2]).toEqual(['prone']);
      expect(writes[1][3]).toBe(campaignName);
      // Fresh meta: only the sleet prone key, dc threaded from buildSaveDc,
      // ability lowercase 'dex' distinct from the log-case 'DEX'.
      expect(writes[2][2]).toEqual({ prone: { dc: SAVE_DC, ability: 'dex', source: 'sleet_storm' } });
      // Concentration-loss tracking appended fresh (PENDING-WIRING: grep-
      // verified no consumer reads _sleetStorm_concentration_* — contract
      // preservation, grease tracking-store category).
      expect(writes[3][2]).toEqual(['Goblin']);
      expect(writes[4][2]).toEqual([sleetTe()]);

      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'failure',
        roll: 5,
        total: 5,
        conditions: ['prone'],
        appliedDamage: 0, // RAW: zero damage
      });

      // Full addExpiration census (default fixture has no auto.duration →
      // ONLY the concentration-scoped prone entry). G2 D1=B (owner ruling
      // 2026-11-29): the prone leg is no longer an unmarked Infinity hold — it
      // carries the authored-minute fix#32-Hex BACKSTOP clock {10,'combat'}
      // (disk 5e 'Up to 1 minute' / 2024 'Concentration, up to 1 minute';
      // finite count, drained early at a new initiative roll / short rest /
      // long rest, matures at +10 — whichever seam hits first). CONCENTRATION
      // stays the primary ender (clearExpirationEffects.js:583); never a
      // round countdown on wall-clock.
      expect(expirations.addExpiration.mock.calls).toEqual([
        [
          {
            attackerName: casterName,
            targetName: 'Goblin',
            effects: [{ type: 'condition', condition: 'prone' }],
            campaignName,
            rounds: 10,
            until: 'combat',
          },
        ],
      ]);

      // Both failed-save logs, full shape (save_result saveType 'DEX'
      // survives the contradicted automation.saveType 'CON' fixture —
      // hardcoded bytes). S297: the 5e face states Prone ONLY — the 2024
      // fold's full-outcome faces are pinned in the S297 describe below.
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: 'Goblin',
        condition: 'Prone',
        reason: 'Sleet Storm spell',
        note: 'Goblin is Prone by Sleet Storm.',
        timestamp: FROZEN_NOW,
      });
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-sleet-storm',
        targetName: 'Goblin',
        saveDc: SAVE_DC,
        saveType: 'DEX',
        success: false,
        description: 'Goblin failed DEX save against Sleet Storm. Becomes Prone.',
      });
      // S297: the 2014/default DEX failure breaks NO concentration — the
      // turn-start CON leg (areaSave lane) is the sole loss path. The ONLY
      // summary read is registerSpellConcentration's (L140); the board is
      // never consulted for a break.
      expect(concentrationService.breakConcentration).not.toHaveBeenCalled();
      expect(combatData.getCombatSummary).toHaveBeenCalledTimes(1);
      expect(logService.addEntry.mock.calls.map((c) => c[1].type)).not.toContain('concentration_lost');
    });

    it('merges into existing state: dedups/reorders Prone last and field-merges prone meta, preserving unrelated entries', async () => {
      setupFailedSave({
        activeConditions: ['prone', 'blinded'],
        activeConditionMeta: {
          blinded: { dc: 12, source: 'blindly_blast' },
          prone: { note: 'legacy' },
        },
      });

      await castOnGoblin();

      const conditionWrite = useRuntimeState.setRuntimeValue.mock.calls.find(
        (c) => c[1] === 'activeConditions',
      );
      expect(conditionWrite).toEqual([
        'Goblin',
        'activeConditions',
        ['blinded', 'prone'],
        campaignName,
      ]);
      // Unrelated meta preserved; prone replaced-field-wise but its own
      // prior keys kept (documented spread merge, sleetStormHandler.js:196-205).
      const metaWrite = useRuntimeState.setRuntimeValue.mock.calls.find(
        (c) => c[1] === 'activeConditionMeta',
      );
      expect(metaWrite).toEqual([
        'Goblin',
        'activeConditionMeta',
        {
          blinded: { dc: 12, source: 'blindly_blast' },
          prone: { note: 'legacy', dc: SAVE_DC, ability: 'dex', source: 'sleet_storm' },
        },
        campaignName,
      ]);
    });

    it('2024 fold (S297): DEX failure breaks target concentration, persists the broken summary second, and posts full-string concentration_lost', async () => {
      const registerRef = { registered: true };
      const breakRef = { active: true };
      setupFailedSave();
      stubSummaryReads(registerRef, breakRef);
      concentrationService.breakConcentration.mockReturnValue('Fireball');

      // S297: the break block is gated behind the 2024 fold — the fixture's
      // cast ruleset is the discriminant (the 5e-default face is pinned
      // break-free in the full-application test above).
      await castOnGoblin(undefined, { rules: '2024' });

      expect(concentrationService.breakConcentration).toHaveBeenCalledTimes(1);
      expect(concentrationService.breakConcentration).toHaveBeenCalledWith(breakRef, 'Goblin');
      // Ordered storage.set census: registration persisted registerRef first,
      // the break branch persisted breakRef second — attributes each write.
      expect(storage.default.set.mock.calls).toEqual([
        ['combatSummary', registerRef, campaignName],
        ['combatSummary', breakRef, campaignName],
      ]);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'concentration_lost',
        characterName: 'Goblin',
        spellName: 'Fireball',
        reason: 'Sleet Storm spell',
        note: 'Goblin lost concentration on Fireball due to Sleet Storm.',
        timestamp: FROZEN_NOW,
      });
      // S297: the 2024 fold's prose faces state the book's full outcome.
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'condition',
        note: 'Goblin is Prone by Sleet Storm and loses Concentration.',
      }));
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        description: 'Goblin failed DEX save against Sleet Storm. Becomes Prone and loses Concentration.',
      }));
      // The te record's lostConcentration field is the effect's
      // concentration-tie marker (inert — grep-verified never read; it rides
      // the edition unchanged, cf. duration:'concentration').
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [sleetTe()],
        campaignName,
      );
    });

    it('2024 fold (S297): target held none — the break branch runs but nothing persists and no concentration_lost row posts', async () => {
      const registerRef = { registered: true };
      const breakRef = { active: true };
      setupFailedSave();
      stubSummaryReads(registerRef, breakRef);
      concentrationService.breakConcentration.mockReturnValue(null);

      await castOnGoblin(undefined, { rules: '2024' });

      // Break branch taken (breakRef reached the break callee) but nothing
      // held → the ONLY summary persist is the registration lane's.
      expect(concentrationService.breakConcentration).toHaveBeenCalledWith(breakRef, 'Goblin');
      expect(storage.default.set.mock.calls).toEqual([
        ['combatSummary', registerRef, campaignName],
      ]);
      const logTypes = logService.addEntry.mock.calls.map((c) => c[1].type);
      expect(logTypes).not.toContain('concentration_lost');
    });

    it('does not rewrite concentration-loss list when target already tracked', async () => {
      setupFailedSave({ concentrationTracked: ['Goblin'] });

      await castOnGoblin();

      const concWrites = useRuntimeState.setRuntimeValue.mock.calls.filter(
        (c) => c[1] === CONCENTRATION_KEY,
      );
      expect(concWrites.length).toBe(0);
      // Non-vacuity: the includes-guard skips ONLY the list rewrite — the
      // rest of the failed-save application still lands.
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'activeConditions',
        ['prone'],
        campaignName,
      );
    });

    it('replaces existing sleet_storm entry in place, preserving others and order', async () => {
      const staleTe = sleetTe({ source: 'OldCaster', dc: 12, lostConcentration: false });
      const otherTe = { target: 'Orc', effect: 'sleet_storm', source: 'OldCaster' };
      setupFailedSave({ targetEffects: [staleTe, otherTe] });

      await castOnGoblin();

      // Full-object replacement (not merge): lostConcentration flips stale
      // false→true; unrelated entries untouched and order preserved.
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [sleetTe(), otherTe],
        campaignName,
      );
    });
  });

  describe('tracking store write', () => {
    it('writes the exact tracking payload: hardcoded DEX, buildSaveDc-threaded DC, frozen timestamp, NO fabricated duration (fixpass#663)', async () => {
      await castOnGoblin();

      // Exact key set — no extra fields. Consumed LIVE by
      // expireStaleEffects.js:42-57 (saveDc + mapName gate the area saves).
      // saveType:'DEX' here survives the contradicted automation 'CON'
      // (hardcoded :68); saveDc 17 is the buildSaveDc output, distinguishable
      // from automation.saveDc 8 and spellAbilities.saveDc 13.
      // fixpass#663 (#482 idiom): the duration claim rides the SAME parse as
      // the zone clock (auto.duration only) — the automation-less production
      // envelope (sleetStormService synthesizes no duration) claims NO
      // duration; the laundered 'Concentration, up to 1 minute' fallback is
      // GONE. Undefined drops on store serialization.
      // S249 F2: `rules` JOINS the exact key set — the cast ruleset rides the
      // zone record (raw playerStats.rules byte) for the turn-start CON leg's
      // 2014/2024 discriminant (processSleetStormConcentrationSave); the
      // reader applies the settled 5e default (rulesFactory.js:27 idiom).
      const trackingCall = useRuntimeState.setRuntimeValue.mock.calls.find(
        (c) => c[1] === TRACKING_KEY,
      );
      expect(trackingCall).toEqual([
        casterName,
        TRACKING_KEY,
        {
          caster: casterName,
          mapName,
          campaignName,
          saveDc: SAVE_DC,
          saveType: 'DEX',
          rules: '5e', // S249 F2 — cast ruleset provenance (fixture byte)
          radius: 20, // 20-foot-radius cylinder, hardcoded :69
          timestamp: FROZEN_NOW,
        },
        campaignName,
      ]);
      expect(trackingCall[2].duration).toBeUndefined();
    });

    it('sanitizes caster spaces consistently across tracking key, concentration key, and expiration sleetKey', async () => {
      setupFailedSave();

      await handle(
        { ...makeAction({ duration: '3_rounds' }), metaCtx: { targets: ['Goblin'] } },
        makePlayerStats({ name: 'Test Wizard' }),
        campaignName,
        mapName,
      );

      // All three sanitize consumers (_sleetStorm_<k>, _sleetStorm_-
      // concentration_<k>, expiration sleetKey) must agree byte-for-byte.
      expect(useRuntimeState.setRuntimeValue.mock.calls.map((c) => [c[0], c[1]])).toEqual([
        ['Test Wizard', '_sleetStorm_Test_Wizard'],
        ['Goblin', 'activeConditions'],
        ['Goblin', 'activeConditionMeta'],
        ['Test Wizard', '_sleetStorm_concentration_Test_Wizard'],
        ['campaign', 'targetEffects'],
      ]);
      expect(expirations.addExpiration).toHaveBeenCalledWith(
        zoneExpiration(3, 'Test Wizard', '_sleetStorm_Test_Wizard'),
      );
    });
  });

  describe('duration parsing and expiration', () => {
    it("stamps the sleet '1_minute' duration with the finite owner-law count + marker (×10 canonical)", async () => {
      // Owner duration law (AGENTS.md restated 2026-11-29): '1_minute'
      // converts STRICTLY at 1 round = 6 seconds via the canonical parser
      // (clauseDurationClock): minutes×10 rounds:10, carrying until:'combat'
      // so a new initiative roll / short rest / long rest sweeps it early
      // (sweepClassForRounds, durationLadder.js). The 2026-10 Infinity
      // sentinel is RETIRED. The stinkingCloud twin carries the same shape.
      await castOnGoblin({ duration: '1_minute' });

      // Full addExpiration census: the WIRED remove_sleet_storm_area entry
      // (consumed since 2026-11-19 by clearExpirationEffects.js:632; sleetKey
      // ties to the tracking write). Success save → prone-condition entry
      // never queued, so this is the ONLY expiration. (The verbatim
      // tracking-duration passthrough leg is pinned in the unknown-duration
      // test — same `auto.duration ||` branch, no duplicate here.)
      expect(expirations.addExpiration.mock.calls).toEqual([
        [zoneExpiration(10, casterName, TRACKING_KEY, 'combat')],
      ]);
    });

    it('parses N_round durations → one remove_sleet_storm_area expiration per cast, exact rounds in order', async () => {
      await castOnGoblin({ duration: '3_rounds' });
      await castOnGoblin({ duration: '1_rounds' });

      expect(expirations.addExpiration.mock.calls).toEqual([
        [zoneExpiration(3)],
        [zoneExpiration(1)],
      ]);
    });

    it('arms no expiration for unrecognized duration; tracking keeps it verbatim', async () => {
      await castOnGoblin({ duration: 'unknown' });

      // Undefined/absent duration rides the SAME no-match branch — its
      // NO-claim tracking leg is pinned in the full-shape tracking test
      // (fixpass#663: the fabricated default is gone). This is also the
      // canonical verbatim-passthrough pin for truthy durations (the
      // '1_minute' test delegates to this pin — same `auto.duration` read).
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      const trackingCall = useRuntimeState.setRuntimeValue.mock.calls.find(
        (c) => c[1] === TRACKING_KEY,
      );
      expect(trackingCall[2].duration).toBe('unknown');
    });
  });

  describe('concentration registration (registerSpellConcentration, LIVE)', () => {
    it('registers caster concentration off spellAbilities.saveDc (not buildSaveDc) and persists summary', async () => {
      const summaryRef = { concentration: {} };
      combatData.getCombatSummary.mockReturnValue(summaryRef);

      await castOnGoblin();

      expect(combatData.getCombatSummary).toHaveBeenCalledWith(campaignName);
      // DC 13 = spellAbilities.saveDc, distinct from SAVE_DC 17: proves the
      // registration DC derives from stats (areaSpellUtils.js:28), never the
      // save prompt's buildSaveDc output.
      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        summaryRef,
        casterName,
        'Sleet Storm',
        SPELL_ABILITY_DC,
      );
      expect(storage.default.set.mock.calls).toEqual([
        ['combatSummary', summaryRef, campaignName],
      ]);
    });

    it('falls back to 8 + proficiency DC when spellAbilities.saveDc is missing', async () => {
      const summaryRef = { concentration: {} };
      combatData.getCombatSummary.mockReturnValue(summaryRef);

      await handle(
        makeAction(),
        makePlayerStats({ spellAbilities: undefined, proficiency: 4 }),
        campaignName,
        mapName,
      );

      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        summaryRef,
        casterName,
        'Sleet Storm',
        12, // areaSpellUtils.js:28 — 8 + proficiency
      );
    });
  });
});

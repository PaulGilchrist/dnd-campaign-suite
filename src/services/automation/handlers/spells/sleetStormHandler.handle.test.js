// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — IMPROVE-AND-TRIM pass: 14→12 tests (two REDUNDANT removed, one redundant assertion trimmed; nothing weakened):
//   • REMOVED "2024 fold: target held none — self-gate" — the shared
//     breakSleetConcentration self-gate (board consulted, nothing broken, no
//     persist/row) is pinned where it lives: sleetStormHandler.areaSave.test.js
//     :987 (area lane). This file's fold test pins the cast-lane call wiring
//     (break reached with the break ref), and no branch inside
//     applySleetStormProneTarget depends on what the target holds — no mutant
//     escapes the pair.
//   • REMOVED "falls back to 8 + proficiency DC" — the shared areaSpellUtils.js:28
//     ladder's fallback rungs are pinned STRONGER (parameterized, both rungs) at
//     webAreaSaveHandler.edgeCases.test.js:221-238 through the same
//     registerSpellConcentration; the sleet-lane stats threading is pinned by
//     the saveDc-leg DC-triangle test below (17≠13≠8).
//   • TRIMMED the success-guard test's result.type assertion — the cast-completion
//     popup object is pinned whole at handleResults.test.js:239-247 (canonical
//     home #1962).
//   Header de-staled vs current bytes: handle :86-275, applySleetStormProneTarget
//   :314-415, fold break :356-358 via breakSleetConcentration :46-61, tracking
//   write :119-148, duration parsing :160-167, registerSpellConcentration :176,
//   te read :395 / writeTargetEffectsBucket :414, prone BACKSTOP clock
//   :345-347, HANDLER_MAP index.js sleet_storm :588 + sleet_storm_area_save
//   :561 (both → handle()), consumers clearExpirationEffects.js :657/:712,
//   grease twin :31-37/:248.
// ── sleetStorm QUARTET seam map (shared subject: sleetStormHandler.js) ──
// lane (this) — #1961 .handle CAST-TIME: handle() (L86-275) +
//   applySleetStormProneTarget (L314-415): condition/meta/concentration-list/
//   targetEffects writes (fresh + merge + replace branches), failure
//   addTargetResult, the {10,'combat'} prone BACKSTOP expiration, zone
//   expiration shapes, the tracking write, duration→rounds parsing, the 2024
//   fold break (S297), failed-save logs, registerSpellConcentration
//   (areaSpellUtils.js:25-32 LIVE), success-path no-application guard.
// RAW: weather area spell, Concentration ≤ 1 minute, DEX save (NOT CON), zero
//   damage on every addTargetResult; DEX failure = Prone (2014) / Prone + lose
//   Concentration (2024 — the S297 fold, discriminant playerStats.rules ===
//   '2024' at :37/:94; the 2014 face is Prone-only and the turn-start CON leg —
//   areaSave lane — is its sole concentration-loss path). Turn-based:
//   expiration rides round seams via addExpiration only — zero wall-clock
//   timers in this lane (Date.now() is write-metadata only, frozen here).
// Canonical homes decided at quartet split (recorded here, honest):
//   #1961 (this) — everything above.
//   #1962 .handleResults — storeSpellLastAttack, ability_use entries, summary
//     popup strings, success-path addTargetResult/save_result reporting.
//   #1963 .test (main) — early returns, target selection, prompt shape,
//     isProneImmune (cs-row) + its ability_use rejection.
//   .areaSave.test — processSleetStormAreaSave lane, the shared
//     breakSleetConcentration self-gate, the S249 2014 CON leg.
//   .cast-immunity.test — #34(iii) roster-resolved player condition-immunity.
// Consumed/liveness (re-verified 2026-12-25 vs current bytes):
//   LIVE: dispatch 'sleet_storm' (index.js:588) AND 'sleet_storm_area_save'
//     (index.js:561) — both HANDLER_MAP keys route to handle(); tracking key
//     consumed by expireStaleEffects.js:42-57 → processSleetStormAreaSave
//     (areaSave lane); {type:'condition'} expiration consumed by
//     clearExpirationEffects.js:657 (removeConditionWithExpiryLog);
//     remove_sleet_storm_area (produced :169-173) consumed by
//     clearExpirationEffects.js:712 (pinned by
//     clearExpirationEffects.grease-sleet-zone-expiry.test.js).
//   PENDING-WIRING (pin contract-preservation, honest):
//     • _sleetStorm_concentration_<caster> list PRODUCED :363-369 (cast) /
//       :493-499 (area), consumed NOWHERE (grep-verified 2026-12-25).
// DURATION POLICY: auto.duration parsed via the canonical clauseDurationRounds /
//   clauseDurationClock (zoneDurationClock.js — deliberately UNMOCKED; its
//   parsers are PURE): ≥1-minute ⇒ {minutes×10, ladder marker} ('1_minute' ⇒
//   {10,'combat'}); sub-minute N_rounds ⇒ finite passthrough, until:null;
//   unparseable/indefinite ⇒ NO clock (MA-1215) and the tracking record keeps
//   the raw byte — NO fabricated duration (fixpass#663 retired the
//   'Concentration, up to 1 minute' fallback; undefined drops on store
//   serialization). The per-target Prone leg carries its own {10,'combat'}
//   BACKSTOP clock (:345-347, owner ruling 2026-11-29); concentration stays
//   the primary ender. The grease twin (greaseAreaSaveHandler.js
//   zoneDurationRounds :31-37 + arm :248) keeps its byte-distinct wording —
//   sleet's face stays separately pinned here.
// SAVE-TYPE verdict: handle() HARDCODES 'DEX' (:112/:124/:219/:252/:389) — it
//   never reads action.automation.saveType; fixtures contradict it ('CON') so
//   the pins prove the hardcode, not a passthrough.
// Mocks note: rangeCheck/automationImmunities are handle-dormant here (they run
//   only in the areaSave lane) — the factories isolate import side effects only.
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
      // CONTRADICTED value: source hardcodes 'DEX' at :112/:124/:219/:252/:389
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
// (sleetStormHandler.js:395) — pinned shape, not a typo to hide.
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
// (:176), #2 breakSleetConcentration's board read (:47 — 2024 fold ONLY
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
// (sleetStormHandler.js:163).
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
      await castOnGoblin();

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
      // stays the primary ender (clearExpirationEffects.js:657); never a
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
      // summary read is registerSpellConcentration's (:176); the board is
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
      // (hardcoded :124); saveDc 17 is the buildSaveDc output, distinguishable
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
          radius: 20, // 20-foot-radius cylinder, hardcoded :137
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
      // (consumed since 2026-11-19 by clearExpirationEffects.js:712; sleetKey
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
  });
});

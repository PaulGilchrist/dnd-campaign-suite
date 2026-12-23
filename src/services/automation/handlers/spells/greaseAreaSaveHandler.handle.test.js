// @maintained-by-ai 2026-12-13 — IMPROVE-AND-TRIM pass: 19→17 cases; Q7 disk pin absorbed the standalone '1_minute'→10 payload pin (identical bytes via the disk automation) and dropped the expirationQueue ladder matrix (owned by expirationQueue.test.js:273-313) + sub-minute tail (folded into the N_round census as a payload-null leg); the '1 minute' (space) parser-honesty test merged into the unrecognized-duration test, replacing its generic 'unknown' garbage leg (same failure path — the space byte is the MA-1215 law byte); size-parse '10-foot' leg dropped (output-identical to the 'invalid' fallback); stale line refs re-verified against current bytes (index.js :556→:537, SetConditionModal :16→:44, clearExpirationEffects :590→:623, handler internals re-mapped post complexity-ratchet extraction)
// @maintained-by-ai 2026-12-23 — S263 face flip: the orphaned setCondition modal return (rode areaExecute's DISCARDED return — the simple-handler lane has no modal transport) is REPLACED by the web/sleet inline cast-time save face (the book's "when the grease appears" clause, BOTH rulesets): per-target save-prompt + condition-commit + summary-popup pins added; the recurring-lane pins (tracking shape, te stamps, expiration census) are byte-unchanged.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../../public/data/spells.json' with { type: 'json' };
import spells2024 from '../../../../../public/data/2024/spells.json' with { type: 'json' };

// ── PAIR seam map (greaseAreaSaveHandler.js — handle.test.js + areaSave.test.js) ─
// THIS file — handle() ORCHESTRATION (this lane is the tracking WRITER):
//   buildSaveDc inputs, caster map position (loadMapData), cast ability_use log
//   (full-string, own composition), `_grease_<caster>` tracking STORE write
//   (exact key + exact shape incl. radius — mine), zone-marker te stamps
//   (exact shape — mine), addExpiration (remove_grease_area), CAST-TIME SAVE
//   FACE (S263 — per-target createSaveListener census + condition commit +
//   summary popup; full-shape — mine).
// SIBLING greaseAreaSaveHandler.areaSave.test.js — processGreaseAreaSave
//   content + reader-side tracking guards: do NOT re-pin process* internals here.
// Liveness (re-verified 2026-12-23 against current bytes — S136 CLOSED the
//   dispatch gap #1170 S105 filed; the owner's 2026-11-19 "WIRE IT" ruling
//   (9d9bd0c01) is now wired end-to-end):
//   DISPATCH-LIVE: handle() registered index.js:547 — 'grease_area_save'
//     (5e spells.json grease automation[1]; 2024 parity entry in
//     public/data/2024/spells.json) AND production-reachable: gateGrease
//     (spellGates.js, the gateWeb twin) arms the 'grease' pending → the
//     chooser confirm rides the SIMPLE_SPELL_SPECS grease spec →
//     areaExecute('grease_area_save', 'DEX') → executeHandler → handle()
//     (the web/stinkingCloud/sleet areaExecute shape; dispatch pin:
//     useSpellMetamagicFlow.greaseStamp.test.js). The `_grease_` tracking
//     key's sole writer is handle() — the recurring lane ARMS.
//   Pre-S136 history (kept for census honesty): both disk rows ship the
//     ARRAY [save half, grease_area_save] — handleGenericAutomation's
//     `spell.automation?.type` gate skips arrays (triggerSpells.js:509),
//     executeHandler's array branch filters BOTH halves out (neither carries
//     casting_time/action/trigger — index.js:707-725), and savePath's AoE
//     lane consumes the effects-bearing SAVE half only (savePath.js:209-221)
//     — handle() was production-unreachable and the recurring lane never
//     armed. S263 (2026-12-23): the setCondition modal handle() used to
//     return rode the gated areaExecute lane's DISCARDED return (the
//     simple-handler lane has no modal transport — the modal RENDER surface
//     exists at useCharActionsAutomation.js:384 modalMap → SetConditionModal.jsx
//     but serves the char-actions lanes, not this one), orphaning the book's
//     cast-time clause. The face is now served INLINE in handle() — the
//     web/sleet twin (webAreaSaveHandler.handle / sleetStormHandler.handle):
//     per-target immunity gate → save prompt → awaited outcome → condition/log
//     commit → summary popup (spellNoticePopup). The recurring lane (tracking
//     + te + clock above the loop) stays armed; the empty-board fallthrough
//     (savePath aoeCondition, grease-only includeCaster grant at savePath.js:112)
//     is the pre-wiring edge web/sleet carry — untouched, reported.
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
// Prose verdict (S263 flip): the ACTIVATION log carries only
//   name/saveType/DC/radius, but the cast-time face NOW composes condition
//   prose in handle() — the per-target cast row, the immune-skip row and the
//   summary all DERIVE the condition word from conditionName (fixpass#441 —
//   the same token the loop applies via recordGreaseFailure). The recurring
//   lane's prose (tracking.condition-derived) is owned by the .areaSave
//   sibling; the cast face REUSES those two recorders verbatim (one canonical
//   shape).
// Notes: rangeValidation/rangeCheck mocks isolate import side effects only —
//   handle() calls none of isWithinRange/isDistanceInRange (those are
//   process-lane). automationImmunities.playerIsImmuneToCondition + savePrompt.
//   createSaveListener are LIVE for handle() since S263 (the cast-time face):
//   beforeEach installs the captured-promise save-listener stub (the
//   webAreaSaveHandler.test.js stubSaveListener idiom — per-target outcomes,
//   deterministic promptIds) and the immunity stub defaults falsy (every
//   target prompts). conditionSaveService, damageRollback,
//   targetEffectDefinitions, targetEffectsBucket and areaSpellUtils run REAL
//   here (no factory): resolveSelectedSpellTargets is the real callee exercised
//   by the te-selection tests, addCondition's real writes (activeConditions +
//   activeConditionMeta) are observable through the mocked setRuntimeValue,
//   and the te census observes writeTargetEffectsBucket's real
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
import * as automationImmunities from '../../../combat/automation/automationImmunities.js';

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

// S263 cast-face harness (the webAreaSaveHandler.test.js stubSaveListener
// idiom): captured-promise stub — per-target outcomes, default FAIL; promptId
// deterministic so the log-row pins can reference it.
const FAIL = { success: false, roll: 5, total: 5 };
const SAVE = { success: true, roll: 14, total: 14 };

function stubSaveListener(resultsByTarget = {}, defaultResult = FAIL) {
  savePrompt.createSaveListener.mockImplementation((_campaign, cfg) => ({
    promptId: `grease-${cfg.targetName}`,
    promise: Promise.resolve(resultsByTarget[cfg.targetName] ?? defaultResult),
  }));
}

const logCallsOfType = (type) =>
  logService.addEntry.mock.calls.filter((c) => c[1].type === type);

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
    // S263: the cast-face immunity stub defaults falsy (every target prompts) —
    // re-baselined every test (clearAllMocks keeps implementations; a test's
    // mockReturnValue must not leak).
    automationImmunities.playerIsImmuneToCondition.mockReturnValue(undefined);
    // S263: the cast-time face awaits a save per target — install the
    // captured-promise stub every cast (default FAIL; tests override per target).
    stubSaveListener();
  });

  describe('cast-time save face (S263 — the book\'s "when the grease appears" clause)', () => {
    it('fires on appearance — per-target prompts in context order, Prone committed on failure, full-shape summary popup', async () => {
      stubSaveListener({ Goblin: FAIL, [casterName]: SAVE });
      const action = makeAction();
      const stats = makePlayerStats();

      const result = await handle(action, stats, campaignName, mapName);

      expect(savePrompt.buildSaveDc).toHaveBeenCalledTimes(1);
      expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(action.automation, stats);

      // exact listener config per target, in combat-context order (the
      // no-metaCtx default is ALL creatures INCLUDING the caster —
      // areaSpellUtils.js:19-22; the chooser lane threads its selection via
      // metaCtx.targets, pinned in the te-selection sibling below).
      expect(savePrompt.createSaveListener.mock.calls).toEqual([
        [campaignName, { targetName: 'Goblin', saveType: 'DEX', saveDc: 13, dcSuccess: 'none' }],
        [campaignName, { targetName: casterName, saveType: 'DEX', saveDc: 13, dcSuccess: 'none' }],
      ]);

      // failure leg: the REAL addCondition (conditionSaveService) commits the
      // condition + meta — the SAME recorder the recurring lane uses (one
      // canonical shape); observable through the mocked runtime store.
      expect(useRuntimeState.setRuntimeValue.mock.calls).toContainEqual(
        ['Goblin', 'activeConditions', ['prone'], campaignName]);
      expect(useRuntimeState.setRuntimeValue.mock.calls).toContainEqual(
        ['Goblin', 'activeConditionMeta', { prone: { dc: 13, ability: 'DEX' } }, campaignName]);
      // success leg: NO condition write for the saved caster
      expect(useRuntimeState.setRuntimeValue.mock.calls
        .filter((c) => c[0] === casterName && c[1] === 'activeConditions')).toHaveLength(0);

      // full-string summary (affected branch)
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Grease',
          description: 'Grease affects 1 creature(s). Goblin is Prone. 1 creature(s) saved. Affected creatures are Prone.',
        },
      });
    });

    it('ordered log census — activation row, then per target the promptId-paired cast row + save_result outcome', async () => {
      stubSaveListener({ Goblin: FAIL, [casterName]: SAVE });
      await handle(makeAction(), makePlayerStats(), campaignName, mapName);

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
          description: 'TestWizard casts Grease! Goblin must make a DEX save (DC 13) or become Prone.',
          promptId: 'grease-Goblin',
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-grease',
          targetName: 'Goblin',
          saveDc: 13,
          saveType: 'DEX',
          success: false,
          description: 'Goblin failed DEX save against Grease. Becomes Prone.',
        }],
        [campaignName, {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Grease',
          description: 'TestWizard casts Grease! TestWizard must make a DEX save (DC 13) or become Prone.',
          promptId: 'grease-TestWizard',
        }],
        [campaignName, {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-grease',
          targetName: casterName,
          saveDc: 13,
          saveType: 'DEX',
          success: true,
          description: 'TestWizard succeeded on DEX save against Grease.',
        }],
      ]);
    });

    it('immune player is skipped — honest skip row, NO save prompt, counted as saved (cast/turn-start lane agreement)', async () => {
      // the caster is the PLAYER row of baseCombatContext; make the condition
      // immunity answer true. The Goblin (monster) short-circuits on type.
      automationImmunities.playerIsImmuneToCondition.mockReturnValue(true);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      // the gate consulted the derived condition key + roster-resolved stats
      // (no characters roster threaded → undefined stats — the rule guard's
      // falsy face in production; here the immunity answer short-circuited)
      expect(automationImmunities.playerIsImmuneToCondition).toHaveBeenCalledWith({
        conditionKey: 'prone',
        playerStats: undefined,
        getRuntimeValue: expect.any(Function),
        campaignName,
      });
      // the immune caster is NEVER prompted; the monster still is
      expect(savePrompt.createSaveListener.mock.calls.map((c) => c[1].targetName)).toEqual(['Goblin']);
      // skip row lands (condition word conditionName-derived — fixpass#441)
      expect(logCallsOfType('ability_use').map((c) => c[1].description))
        .toContain('TestWizard is immune to Grease (Prone immunity).');
      // immune counts as saved (AND rides the results fragment — the web/sleet
      // summary shape); the one prompted Goblin FAILS → affected branch
      expect(result.payload.description).toBe(
        'Grease affects 1 creature(s). Goblin is Prone. TestWizard is immune. 1 creature(s) saved. Affected creatures are Prone.');
    });

    it('custom conditionInflicted/saveType drive the prompt config AND every prose surface (raw-token derivation — fixpass#441); omitted bytes fall back to DEX/Prone', async () => {
      stubSaveListener(); // default FAIL for every target

      const custom = await handle(
        makeAction({ saveType: 'CON', conditionInflicted: 'Blinded' }),
        makePlayerStats(), campaignName, mapName);

      expect(savePrompt.createSaveListener.mock.calls
        .every((c) => c[1].saveType === 'CON' && c[1].saveDc === 13)).toBe(true);
      expect(custom.payload.description).toBe(
        'Grease affects 2 creature(s). Goblin is Blinded. TestWizard is Blinded. 0 creature(s) saved. Affected creatures are Blinded.');
      expect(logService.addEntry.mock.calls.map((c) => c[1].description))
        .toContain('Goblin failed CON save against Grease. Becomes Blinded.');

      // omitted bytes → the DEX/Prone defaults (prompt config + prose)
      stubSaveListener({ [casterName]: SAVE });
      const defaulted = await handle(
        makeAction({ saveType: undefined, conditionInflicted: undefined }),
        makePlayerStats(), campaignName, mapName);
      expect(savePrompt.createSaveListener.mock.calls
        .slice(-2).map((c) => c[1].saveType)).toEqual(['DEX', 'DEX']);
      expect(defaulted.payload.description).toContain('Affected creatures are Prone.');
      expect(logService.addEntry.mock.calls.map((c) => c[1].description))
        .toContain('Goblin failed DEX save against Grease. Becomes Prone.');
    });

    it('parses size values into the tracking radius + activation-log face, defaulting to 10', async () => {
      await handle(makeAction({ size: '15-foot' }), makePlayerStats(), campaignName, mapName);
      await handle(makeAction({ size: 'invalid' }), makePlayerStats(), campaignName, mapName);
      await handle(makeAction({ size: undefined }), makePlayerStats(), campaignName, mapName);

      expect(greaseStoreCalls().map((c) => c[2].radius)).toEqual([15, 10, 10]);
      expect(logCallsOfType('ability_use')
        .map((c) => c[1].description)
        .filter((d) => d.startsWith('Grease activated'))).toEqual([
        'Grease activated — DEX save DC 13, 15ft square area.',
        'Grease activated — DEX save DC 13, 10ft square area.',
        'Grease activated — DEX save DC 13, 10ft square area.',
      ]);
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
        await handle(makeAction(auto), makePlayerStats(), campaignName, mapName);
      }
      // ordered exact-array census: one entry per cast, law bytes verbatim
      expect(expirations.addExpiration.mock.calls).toEqual([
        [zoneExpiration(10)],
        [zoneExpiration(10)],
      ]);
    });

    it('parses N_round durations and commits one remove_grease_area expiration per cast, in order — sub-minute counts stay unmarked', async () => {
      await handle(makeAction({ duration: '3_rounds' }), makePlayerStats(), campaignName, mapName);
      await handle(makeAction({ duration: '5_rounds' }), makePlayerStats(), campaignName, mapName);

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
      // the space byte rides the tracking + te stamp UNCHANGED (no clock armed)
      expect(greaseStoreCalls()[0][2].duration).toBe('1 minute');
      expect(teWrites()[0][2][0].duration).toBe('1 minute');
      expect(result.type).toBe('popup');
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
      const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      expect(teWrites()).toHaveLength(0);
      // the cast itself (tracking store + summary) still lands outside combat —
      // and with no combat context there are NO targets, so the cast-time face
      // prompts nobody (the summary is the empty branch)
      expect(greaseStoreCalls()).toHaveLength(1);
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('No creatures affected by Grease. 0 creature(s) saved.');
    });
  });

  describe('map handling', () => {
    it('skips the map load entirely when mapName is null, carrying a null tracking center', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(mapsService.loadMapData).not.toHaveBeenCalled();
      expect(greaseStoreCalls()[0][2].center).toBeNull();
    });

    it('handles map load failure gracefully', async () => {
      // beforeEach re-stubs loadMapData — a persistent rejection cannot leak.
      mapsService.loadMapData.mockRejectedValue(new Error('not found'));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, 'bad-map');

      // cast still recorded — the tracking write AND the cast-time face survive
      // the map failure (position-less center, saves still fire)
      expect(result.type).toBe('popup');
      expect(greaseStoreCalls()).toHaveLength(1);
      expect(greaseStoreCalls()[0][2].center).toBeNull();
      expect(savePrompt.createSaveListener).toHaveBeenCalled();
    });
  });

  describe('log entries', () => {
    it('records one full-shape ability_use activation log per cast, composing the parsed radius into the description', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, mapName);
      await handle(makeAction({ size: '15-foot' }), makePlayerStats(), campaignName, mapName);

      // ordered activation-row census: one per cast, full shape (the per-target
      // cast/outcome rows are pinned in the cast-time-face describe above).
      const activationCalls = logCallsOfType('ability_use')
        .filter((c) => c[1].description.startsWith('Grease activated'));
      expect(activationCalls).toEqual([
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

      expect(result.type).toBe('popup');
      expect(greaseStoreCalls()).toHaveLength(1);
      // the cast-time face still fires (every log row rejects into its .catch)
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
    });
  });
});

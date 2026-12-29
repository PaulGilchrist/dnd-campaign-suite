// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:07:48
// attacks-vs-ally lane over reactionDebuffHandler.js — effect
// 'disadvantage_on_attacks_vs_ally': the Protection fighting-style Reaction
// (live from rules-fightingStyles.js, 5e + 2024), dispatched via
// automation/index.js `reaction_debuff` → handle → EFFECT_ROUTES.
//
// BOOK-TRUE RANGE GATE (#1141, owner ruling #10→(b)): the trigger's range is
// the ATTACKED ALLY's proximity to the holder ("attacks a target other than
// you that is within 5 feet of you" — 2014 + 2024 PHB), NOT the attacker's
// distance. The fixture SPLITS the pair — attacker 'Orc' (distant, NEVER
// measured) vs defender/ally 'Goblin' (the measured face) — so the
// isWithinRange pins prove the book pair; a stale attacker-pair handler would
// call ('Paladin','Orc',30) and fail every pin.
//
// CORRUPT-ONLY FACES (#1141 range / #1147 duration — no-fallback charter
// Class A, W13-A-aligned): every healthy producer authors range + duration, so
// a missing/unparseable range or missing/blank duration is a corrupt row —
// loud console.error + refusal popup + ZERO fabricated writes + NO refusal row
// (owner ruling 2026-12-29: data-hole faces are console-only; the
// rule-blocked faces keep their rows; the retired `: 5` range tail and
// `|| 'until_start_of_next_turn'` duration tail are gone).
//
// Nine-file seam map over reactionDebuffHandler.js (each lane owns what it
// pins; do not duplicate across lanes):
//  - attacksVsAlly (THIS file): handleAttacksVsAlly's preamble gates
//      (lastAttack/rollType, defender, self-exclusion) + corrupt range/
//      duration guards + the book-true range gate + protection-te upsert
//      (replace-in-place / append) + handleDisadvantageDebuff (second-d20 sim
//      + reverseHitDamage heal tail — this route is its ONLY caller) +
//      logAttacksVsAllyTail + this route's setRuntimeValue spendUse channel
//      (blessedDefenderUses; wardingFlareUses stays .wardingFlare's). The
//      default success rig leaves resolveMapPositions resolving undefined —
//      that exercises the no-positions range-gate SKIP branch; the
//      gate-REACHED legs are the refusal/upsert tables.
//  - .branchesOfTheTree.test.js: teleport_and_slow route (Rage gate,
//      campaign-root activeCreatureName, STR save prompt + save-result
//      teleport/expiration).
//  - .cuttingWords.latch.test.js: bardic default path round latch +
//      attack-instance marker + resolveMapPositions arg pass-through.
//  - .cuttingWords.test.js: bardic BI d20/damage reduction sim.
//  - .defaultPath.test.js: handleAttackRollDebuff / handleDamageDebuff detail
//      + the shared appendAttackOutcomeLines prose ('Attack still hits.',
//      'The attack already missed — no effect.') — not restated here.
//  - .disadvantage.test.js: warding-flare route out-of-range + Improved
//      Warding Flare tempHp tail.
//  - .earlyExits.test.js: generic handle() front-door guards (requiresShield,
//      uses-exhausted, no combat context — CANONICAL there, not restated).
//  - .uses.test.js: bardic default-path spend via the setRuntimeObject
//      stampPatch channel — this lane pins the setRuntimeValue spendUse
//      channel instead.
//  - .wardingFlare.test.js: disadvantage_next_attack te-producer (its own
//      wardingFlareUses key).
//
// Deterministic: FROZEN Date.now (every timestamped te/log row full-shape
// pinned); runtime/logService/range/healing/dice mocked with BARE vi.fn
// factories and ALL lane defaults re-installed every beforeEach. Two load-
// bearing mock shapes: applyHealingToTarget is SYNC (reactionDebuffHandler.js
// reads it without await — a Promise would silently blank the heal reversal)
// and rangeToFeet gets a faithful scalar-band parse ('30_ft' → 30, garbage →
// null) so the corrupt-range resolver sees the real contract. The second d20
// rolls through the mocked diceRoller lane (fix#169 recipe), face seed-pinned
// to 8 (min(15,8)=8 → 8+5=13 < AC 14 → MISS + heal reversal). infoPopup is
// NOT mocked (real dependency-free builder keeps popup toEqual honest). This
// route never touches createSaveListener — no stray-listener sweep needed.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (bare vi.fn factories — every default is re-installed
//    in beforeEach, nothing here survives on factory-set impls) ──────────────

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
  resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(),
  rangeToFeet: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

// Canonical dice lane mock (fix#169 recipe): the disadvantage second d20
// arrives via diceRoller, never raw Math.random.
vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollDie: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './reactionDebuffHandler.js';

import * as targetResolver from '../../common/targetResolver.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as diceRoller from '../../../dice/diceRoller.js';

// ── Constants / helpers ─────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'DungeonMap';

// FROZEN clock: every timestamped te/log row is pinned full-shape.
const FROZEN_NOW = 1735689600000;
const EARLIER = FROZEN_NOW - 5000;

// The BASE automation doubles as the expected `automation` echo inside every
// full-shape popup (makeAction spreads it unchanged unless overridden). The
// fixture AUTHORS duration like every healthy producer (the fighting-style
// synth both rulesets + the 2024 Protection feat row all author
// 'until_start_of_next_turn') — the corrupt-only face is exercised by the
// dedicated duration-refusal pins below (#1147).
const BASE_AUTOMATION = {
  type: 'reaction_debuff',
  range: '30_ft',
  effect: 'disadvantage_on_attacks_vs_ally',
  duration: 'until_start_of_next_turn',
  uses_expression: 2,
  recharge: 'long_rest',
};

// Full composed success description: d20 15+5=20 vs AC 14 HIT, disadvantage
// min(15, 8)=8 → 8+5=13 < 14 MISS, heal-reversal of the mocked 10-damage hit.
// The attacker is 'Orc' (distant — never measured by the book-true gate); the
// defender/ally 'Goblin' carries the heal reversal.
const SUCCESS_DESCRIPTION =
  '<b>Blessed Defender</b><br/>Attacker: Orc<br/>' +
  'Attack roll: d20(15) + 5 = 20 vs AC 14 → <b>HIT</b><br/>' +
  'Disadvantage (second d20: 8): d20(8) + 5 = 13 vs AC 14 → <b>MISS</b><br/>' +
  '<br/><i>The attack now misses!</i><br/>Goblin healed for 10 HP.';

function freshAttackEvent(options = {}) {
  return {
    // #803 rollType gate (ruling 2026-12-19 :1119): the Protection fighting
    // style is an attack-only lane, so the canonical trigger fixture is an
    // attack record. targetName 'Goblin' is the ATTACKED ALLY — the measured
    // face of the book-true gate (the attacker rides setupPath's attackerName
    // 'Orc', never measured: the book's 5-ft condition is the ally's
    // proximity to the holder).
    rollType: 'attack',
    d20: 15,
    bonus: 5,
    targetName: 'Goblin',
    targetAc: 14,
    effectiveAc: null,
    hit: true,
    timestamp: FROZEN_NOW,
    ...options,
  };
}

function makeAction(overrides = {}) {
  return {
    name: 'Blessed Defender',
    automation: { ...BASE_AUTOMATION, ...overrides },
  };
}

function protectionTe({ target = 'Goblin', source = 'Paladin', duration = 'until_start_of_next_turn', timestamp = FROZEN_NOW } = {}) {
  return { effect: 'protection', target, source, duration, timestamp };
}

// Router mock keyed on (charKey, key) — NOT positional Once-chains, so adding
// internal getRuntimeValue reads elsewhere in the handler cannot shift these
// values onto the wrong key.
function routeRuntimeValue({ effects = [], uses = 1 } = {}) {
  useRuntimeState.getRuntimeValue.mockImplementation((charKey, key) => {
    if (key === 'targetEffects') return [...effects];
    if (key.endsWith('Uses')) return uses;
    return undefined;
  });
}

// Merges overrides into a healthy default success path (merge, never replace).
// Default budget of 2 max / 1 left makes every zero-commit census meaningful
// (a spend WOULD have shown).
function setupPath(options = {}) {
  const action = makeAction(options.actionOverrides);
  const ps = { name: 'Paladin' };

  routeRuntimeValue({ effects: options.effects, uses: options.uses });
  if (options.combatSummary !== undefined) {
    damageUtils.getCombatContext.mockResolvedValue(options.combatSummary);
  }
  if (options.positions !== undefined) {
    targetResolver.resolveMapPositions.mockResolvedValue(options.positions);
  }
  if (options.inRange !== undefined) {
    rangeCheck.isWithinRange.mockResolvedValue(options.inRange);
  }

  const attackEvent = options.attackEvent !== undefined
    ? options.attackEvent
    : freshAttackEvent(options.attack);
  // The fixture SPLITS the pair — attacker 'Orc' (distant, never measured by
  // the book-true gate) vs defender/ally 'Goblin' (the measured face). A
  // stale attacker-pair handler would call isWithinRange with 'Orc' and fail
  // the lane's pins.
  damageRollback.findLastAttack.mockResolvedValue({
    attackEvent,
    attackerName: options.attackerName ?? (attackEvent ? 'Orc' : null),
    targetName: options.targetName ?? (attackEvent ? attackEvent.targetName ?? null : null),
    primaryDamage: options.primaryDamage ?? (attackEvent ? 10 : 0),
    secondaryDamage: 0,
    totalDamage: options.totalDamage ?? (attackEvent && attackEvent.hit !== false ? 10 : 0),
    damageTypes: options.damageTypes ?? (attackEvent ? ['Piercing'] : []),
  });

  return handle(action, ps, campaignName, mapName);
}

// ── Tests ───────────────────────────────────────────────────────

describe('reactionDebuffHandler — attacks-vs-ally gate (disadvantage_on_attacks_vs_ally)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);

    // Lane defaults re-installed EVERY test (mockReset semantics; no impl
    // residue survives between tests).
    routeRuntimeValue();
    useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    useRuntimeState.setRuntimeObject.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    damageUtils.getCombatContext.mockResolvedValue({ round: 1, creatures: [] });
    // SYNCHRONOUS source seam (reactionDebuffHandler.js — no await): a
    // mockResolvedValue here would hand the code a Promise and silently blank
    // the heal reversal, so this lane pins the SYNC return shape.
    applyHealing.applyHealingToTarget.mockReturnValue({ newHp: 12, actualHeal: 10 });
    damageRollback.findLastAttack.mockResolvedValue({
      attackEvent: null,
      attackerName: null,
      targetName: null,
      primaryDamage: 0,
      secondaryDamage: 0,
      totalDamage: 0,
      damageTypes: [],
    });
    targetResolver.resolveTarget.mockResolvedValue(null);
    targetResolver.resolveMapPositions.mockResolvedValue(undefined);
    rangeCheck.isWithinRange.mockResolvedValue(true);
    // The handler's ally-proximity range face parses through rangeToFeet
    // (resolveAttacksVsAllyRangeFeet) — install a FAITHFUL scalar-band parse
    // (the real rangeToFeet is pure; its own lane owns it — '30_ft' → 30,
    // '5 ft' → 5, garbage/non-string → null = the resolver's corrupt face). A
    // bare vi.fn() here would hand the resolver undefined and silently refuse
    // every healthy leg.
    rangeValidation.rangeToFeet.mockImplementation((range) => {
      if (typeof range === 'number') return range;
      if (!range || typeof range !== 'string') return null;
      const match = range.toLowerCase().trim().replace(/_/g, ' ').match(/^(-?\d+(?:\.\d+)?)\s*(feet|foot|ft\.?)?$/);
      return match ? parseFloat(match[1]) : null;
    });
    // Seed pin (fix#169 idiom): second d20 face 8 → min(15,8)=8; 8+5=13 < AC 14.
    diceRoller.rollD20.mockReturnValue(8);
    diceRoller.rollDie.mockReturnValue(4);
  });

  describe('gate refusals — full-shape popup, zero commits, gate order', () => {
    it.each([
      {
        title: 'no recent attack event',
        options: { attackEvent: null },
        description: 'No recent attack found. Blessed Defender can only be used after an attack roll.',
        reachedRangeGate: false,
        reason: 'no_recent_attack',
        logDescription: 'Blessed Defender refused: no recent attack found. Nothing spent.',
      },
      {
        title: 'attack event with no defender',
        options: { attackEvent: { rollType: 'attack', d20: 15, bonus: 5, hit: true, timestamp: FROZEN_NOW } },
        description: 'Could not determine who was attacked. Cannot apply Blessed Defender.',
        reachedRangeGate: false,
        reason: 'no_defender',
        logDescription: 'Blessed Defender refused: could not determine who was attacked. Nothing spent.',
      },
      {
        title: 'the attack targeted the player themselves',
        options: { attackEvent: { rollType: 'attack', d20: 15, bonus: 5, targetName: 'Paladin', hit: true, timestamp: FROZEN_NOW } },
        description: 'Blessed Defender cannot be used when you are the one attacked. It can only be used when a creature attacks a target other than you.',
        reachedRangeGate: false,
        reason: 'self_is_target',
        logDescription: 'Blessed Defender refused: you are the one attacked — it can only be used when a creature attacks a target other than you. Nothing spent.',
      },
      {
        // #803 rollType gate (ruling 2026-12-19 :1119): a non-attack stamp is
        // refused at the trigger — the save lane stamps attackerName +
        // targetName, so without the gate an enemy-forced save against the
        // holder's ally would fire Protection. Same no_recent_attack face as
        // the missing record.
        title: 'last record is a save roll (rollType gate)',
        options: { attackEvent: { rollType: 'save', d20: 15, bonus: 5, targetName: 'Goblin', hit: true, timestamp: FROZEN_NOW } },
        description: 'No recent attack found. Blessed Defender can only be used after an attack roll.',
        reachedRangeGate: false,
        reason: 'no_recent_attack',
        logDescription: 'Blessed Defender refused: no recent attack found. Nothing spent.',
      },
      {
        // #1141 (S78, owner ruling #10→(b)): the refused face is the ATTACKED
        // ALLY — the book's 5-ft condition is the ally's proximity to the
        // holder. The attacker 'Orc' is distant but NEVER measured.
        title: 'the attacked ally out of the 30_ft range',
        options: {
          positions: {
            attackerPos: { gridX: 0, gridY: 0 },
            targetPos: { gridX: 20, gridY: 0 },
          },
          inRange: false,
        },
        description: 'Goblin is out of range.',
        reachedRangeGate: true,
        reason: 'out_of_range',
        logDescription: 'Blessed Defender refused: Goblin is out of range. Nothing spent.',
      },
    ])(
      'refuses with popup and commits nothing — $title',
      async ({ options, description, reachedRangeGate, reason, logDescription }) => {
        const result = await setupPath(options);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Blessed Defender',
            description,
            automation: BASE_AUTOMATION,
          },
        });

        // Full-array zero-commit census (NOT key-filtered): no te, no uses
        // spend, no dice, no reversal heal (the refusal row is pinned
        // per-case below).
        expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
        expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
        expect(diceRoller.rollD20.mock.calls).toEqual([]);
        expect(diceRoller.rollDie.mock.calls).toEqual([]);
        expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([]);

        // Each refusal carries exactly one '<blessed_defender>_refused' row
        // via the fleet refusalLog seam (this lane has no refusal helper of
        // its own). FROZEN clock ⇒ full-shape pin incl. timestamp. Tokens:
        // no_recent_attack / no_defender / out_of_range REUSED; self_is_target
        // MINTED (the PP33 direction-split law: IV-B self_attack is the
        // ATTACKER direction — attackerName === playerName; this gate is the
        // TARGET direction — defenderName === playerName — so cross-direction
        // reuse is forbidden).
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
          type: 'automation',
          automationType: 'blessed_defender_refused',
          reason,
          characterName: 'Paladin',
          abilityName: 'Blessed Defender',
          description: logDescription,
          timestamp: FROZEN_NOW,
        });

        // Gate ORDER (short-circuit): every refusal happens after exactly ONE
        // findLastAttack read, so handleDisadvantageDebuff — which re-reads
        // lastAttack — never ran.
        expect(damageRollback.findLastAttack).toHaveBeenCalledTimes(1);
        if (reachedRangeGate) {
          // #1141: the range is parsed from automation.range '30_ft' via
          // rangeToFeet and checked against the ATTACKED ALLY ('Goblin', the
          // defender) — the book's pair. The attacker 'Orc' is NEVER measured:
          // the EXACT-call census below proves one call with the ally pair (a
          // stale attacker-pair handler would call ('Paladin','Orc',30) and
          // fail both pins).
          expect(rangeCheck.isWithinRange.mock.calls).toEqual([['Paladin', 'Goblin', 30]]);
          // fixpass#420 arg census: the gate's position lookup passes the
          // full 3-arg shape (campaignName, mapName, holder) — the former
          // 2-arg call made this refusal unreachable live.
          expect(targetResolver.resolveMapPositions.mock.calls).toEqual([[campaignName, mapName, 'Paladin']]);
        } else {
          // Legs refusing before the range gate never touch its channels.
          expect(targetResolver.resolveMapPositions.mock.calls).toEqual([]);
          expect(rangeCheck.isWithinRange.mock.calls).toEqual([]);
        }
      }
    );
  });

  // #1141: the retired `auto.range ? parseInt(...) || 5 : 5` DOUBLE tail is
  // GONE — every healthy producer now authors the range, so a
  // missing/unparseable face is corrupt-only: loud console.error + this lane's
  // refusal popup face with defect-naming copy, ZERO fabricated writes (the
  // te/spend never run — "Nothing was spent." is true pre-spend), NO
  // logFeatureRefusal row (developer guard — refusalLog law W13-A keeps
  // developer-only data-hole guards console-only; owner ruling 2026-12-29
  // aligned this data-hole face off the row channel, retiring its
  // 'range_missing' machine token with the row — the rule-blocked faces keep
  // their rows). The blank-'   ' face is NOT tabled: it takes the same
  // `text == null` branch as undefined, and even without the resolver's trim
  // check the faithful rangeToFeet parse refuses it — no distinct behavior.
  describe('corrupt range face — loud refusal, zero fabricated writes (#1141)', () => {
    it.each([
      { title: 'no range declared', override: { range: undefined } },
      { title: 'unparseable range', override: { range: 'somewhere' } },
    ])('refuses with popup + loud console.error, ZERO row, and commits nothing — $title', async ({ override }) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const result = await setupPath({ actionOverrides: override });

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Blessed Defender',
          description: 'Blessed Defender could not be used — its automation block carries no usable range. Nothing was spent.',
          automation: { ...BASE_AUTOMATION, ...override },
        },
      });

      // Loud developer face — the corrupt row is named in the console.error.
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      consoleErrorSpy.mockRestore();

      // W13-A (refusalLog.js:7-8): a corrupt automation block is NOT a rules
      // refusal row — console-only, NO blessed_defender_refused row (owner
      // ruling 2026-12-29 aligned this data-hole face off the row channel;
      // the rule-blocked faces keep their rows — the refusal table above
      // stays purely the gates').
      expect(logService.addEntry).not.toHaveBeenCalled();

      // ZERO fabricated writes — the te bucket, the uses spend, the dice and
      // the reversal heal all stay untouched (the retired `: 5` tail would
      // have sailed these legs through on a fabricated 5-ft gate).
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
      expect(diceRoller.rollD20.mock.calls).toEqual([]);
      expect(diceRoller.rollDie.mock.calls).toEqual([]);
      expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([]);
      // The corrupt-range guard sits AFTER the preamble gate (trigger-existence
      // first) and BEFORE the position/range channels.
      expect(damageRollback.findLastAttack).toHaveBeenCalledTimes(1);
      expect(targetResolver.resolveMapPositions.mock.calls).toEqual([]);
      expect(rangeCheck.isWithinRange.mock.calls).toEqual([]);
    });
  });

  // #1147: the retired `auto.duration || 'until_start_of_next_turn'` tail is
  // GONE — every healthy producer now authors the duration, so a
  // missing/blank face is corrupt-only: loud console.error + this lane's
  // refusal popup face with defect-naming copy, ZERO fabricated writes, NO
  // logFeatureRefusal row (developer guard — refusalLog law W13-A keeps
  // developer-only data-hole guards console-only; owner ruling 2026-12-29
  // aligned this data-hole face off the row channel, retiring its
  // 'duration_missing' machine token with the row). Unlike the range face,
  // the duration rides VERBATIM onto the te (no parser between guard and
  // write), so the blank face is load-bearing here: without the resolver's
  // trim check, '   ' would pass the guard and be stamped onto the te.
  // Validate-first: the guard sits with the range guard, BEFORE the
  // position/range channels.
  describe('corrupt duration face — loud refusal, zero fabricated writes (#1147)', () => {
    it.each([
      { title: 'no duration declared', override: { duration: undefined } },
      { title: 'blank duration', override: { duration: '   ' } },
    ])('refuses with popup + loud console.error, ZERO row, and commits nothing — $title', async ({ override }) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const result = await setupPath({ actionOverrides: override });

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Blessed Defender',
          description: 'Blessed Defender could not be used — its automation block carries no usable duration. Nothing was spent.',
          automation: { ...BASE_AUTOMATION, ...override },
        },
      });

      // Loud developer face — the corrupt row is named in the console.error.
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      consoleErrorSpy.mockRestore();

      // W13-A (refusalLog.js:7-8): a corrupt automation block is NOT a rules
      // refusal row — console-only, NO blessed_defender_refused row (owner
      // ruling 2026-12-29 aligned this data-hole face off the row channel;
      // the rule-blocked faces keep their rows — the refusal table above
      // stays purely the gates').
      expect(logService.addEntry).not.toHaveBeenCalled();

      // ZERO fabricated writes — the te bucket, the uses spend, the dice and
      // the reversal heal all stay untouched (the retired fabrication tail
      // would have stamped 'until_start_of_next_turn' onto the te and sailed
      // on to the spend).
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
      expect(diceRoller.rollD20.mock.calls).toEqual([]);
      expect(diceRoller.rollDie.mock.calls).toEqual([]);
      expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([]);
      // Validate-first placement: after the preamble + range guards, BEFORE
      // the position/range channels (the gate never runs on a corrupt row).
      expect(damageRollback.findLastAttack).toHaveBeenCalledTimes(1);
      expect(targetResolver.resolveMapPositions.mock.calls).toEqual([]);
      expect(rangeCheck.isWithinRange.mock.calls).toEqual([]);
    });
  });

  describe('protection te upsert — exact-array write census', () => {
    it.each([
      {
        title: 'custom duration from automation (also the in-range PASS gate leg)',
        options: {
          actionOverrides: { duration: '1_round' },
          positions: {
            attackerPos: { gridX: 0, gridY: 0 },
            targetPos: { gridX: 1, gridY: 0 },
          },
        },
        expected: [protectionTe({ duration: '1_round' })],
        reachedRangeGate: true,
      },
      {
        title: 'existing protection te for same defender is replaced in place (source swaps)',
        options: {
          effects: [protectionTe({ source: 'Other', timestamp: EARLIER })],
        },
        expected: [protectionTe()],
        reachedRangeGate: false,
      },
      {
        title: 'other-defender te is kept and the new te is appended',
        options: {
          effects: [protectionTe({ target: 'Orc', source: 'Other', timestamp: EARLIER })],
        },
        expected: [
          protectionTe({ target: 'Orc', source: 'Other', timestamp: EARLIER }),
          protectionTe(),
        ],
        reachedRangeGate: false,
      },
      {
        // The matcher's EFFECT conjunct discriminates: a DIFFERENT registry te
        // on the SAME defender ('no_reactions' — Defensive group) is never
        // clobbered by the protection upsert. A target-only matcher would
        // silently overwrite it (data loss); the Orc case above catches an
        // effect-only matcher, this case catches a target-only one — both
        // conjuncts of the write predicate are now pinned.
        title: 'unrelated-effect te on the same defender is kept and the new te is appended',
        options: {
          effects: [{ effect: 'no_reactions', target: 'Goblin', source: 'Other', duration: 'until_end_of_next_turn', timestamp: EARLIER }],
        },
        expected: [
          { effect: 'no_reactions', target: 'Goblin', source: 'Other', duration: 'until_end_of_next_turn', timestamp: EARLIER },
          protectionTe(),
        ],
        reachedRangeGate: false,
      },
    ])(
      'writes one targetEffects array — $title',
      async ({ options, expected, reachedRangeGate }) => {
        await setupPath(options);

        // The te write is the FIRST setRuntimeValue commit (order matters for
        // the spend-after-commit contract pinned in the success leg). The
        // write rides writeTargetEffectsBucket, which forwards the whole
        // bucket through setRuntimeValue('campaign', 'targetEffects', …).
        expect(useRuntimeState.setRuntimeValue.mock.calls[0]).toEqual([
          'campaign',
          'targetEffects',
          expected,
          campaignName,
        ]);
        if (reachedRangeGate) {
          // #1141 acceptance pin (a distant attacker shooting a NEARBY ally
          // TRIGGERS — book-true): the attacker 'Orc' is never measured; the
          // gate measures the ALLY 'Goblin' against the row's authored '30_ft'
          // and the in-range answer lets the lane proceed. Exact-call census
          // (one call, the ally pair) — a stale attacker-pair handler fails.
          expect(rangeCheck.isWithinRange.mock.calls).toEqual([['Paladin', 'Goblin', 30]]);
        }
      }
    );
  });

  it('applies: ordered commit census (te write, then spendUse), full-shape popup, one ability_use log row', async () => {
    const result = await setupPath();

    // Only the seed-pinned second d20 rolls; no bardic d6 lane on this route.
    expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);
    expect(diceRoller.rollDie.mock.calls).toEqual([]);
    // HIT→MISS reversal heal: exactly ONE call with the FULL campaign context
    // (fixed source defect — campaignName now threads through
    // reverseHitDamage): combatSummary, defender, damage, campaignName.
    expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([
      [{ round: 1, creatures: [] }, 'Goblin', 10, campaignName],
    ]);

    // Ordered full census of the two commits: protection te write FIRST, then
    // the non-preSpent spendUse (1 − 1 = 0 on the real getRuntimeUsesKey name).
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
      ['campaign', 'targetEffects', [protectionTe()], campaignName],
      ['Paladin', 'blessedDefenderUses', 0, campaignName],
    ]);
    // This route commits ONLY through setRuntimeValue (te write + spendUse) —
    // no bardic-style latch/stamp object writes leak into this lane (the
    // refusal table already censuses setRuntimeObject empty; this completes
    // the success leg's write-channel census).
    expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Blessed Defender',
        description: SUCCESS_DESCRIPTION,
        automation: BASE_AUTOMATION,
      },
      defenderHp: 12,
      defenderName: 'Goblin',
      healedAmount: 10,
      resolved: true, // ledger #21 Design I — te written + disadvantage applied (committed use); resolution-leg pin
    });

    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry.mock.calls[0]).toEqual([
      campaignName,
      {
        type: 'ability_use',
        characterName: 'Paladin',
        abilityName: 'Blessed Defender',
        description: SUCCESS_DESCRIPTION,
        targetName: 'Goblin',
        timestamp: FROZEN_NOW,
      },
    ]);
  });
});

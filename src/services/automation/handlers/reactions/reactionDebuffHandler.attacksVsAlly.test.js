// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22 — #1141 (S78, owner ruling #10→(b)) GATE
// REDEFINITION on this lane: the book trigger's range is the ATTACKED ALLY's
// proximity to the holder ("attacks a target other than you that is within 5
// feet of you" — 2014 PHB + 2024 PHB), NOT the attacker's distance. The
// fixture now SPLITS the pair — attacker 'Orc' (distant, NEVER measured) vs
// defender/ally 'Goblin' (the measured face) — so the isWithinRange pins
// prove the book pair (a stale attacker-pair call would be ('Paladin','Orc',
// 30) and fail every pin). The retired `: 5` fabrication tail's corrupt face
// is pinned below (range_missing refusal, zero writes). Pre-#1141 header
// below is preserved where still true.
// @maintained-by-ai 2026-11-27 — attacks-vs-ally lane over reactionDebuffHandler.js
// (effect 'disadvantage_on_attacks_vs_ally' — the Protection fighting-style Reaction,
// live from rules-fightingStyles.js 5e + 2024, dispatched via automation/index.js
// `reaction_debuff` → handle → EFFECT_ROUTES). Test-trim audit 2026-11-27: the four
// gate refusals consolidated into one it.each family (full-shape popup toEqual +
// full-array zero-commit censuses, NOT key-filtered + gate-ORDER short-circuit pins:
// every refusal sits after exactly ONE findLastAttack read, so the debuff executor —
// which re-reads lastAttack — never ran, and pre-range legs never touch the range
// channels). W13=A tail-B (2026-12-15): each of the four refusals now ALSO carries
// its '<blessed_defender>_refused' row via the fleet refusalLog seam (this lane has
// no refusal helper of its own), pinned full-shape under the frozen clock — tokens
// no_recent_attack / no_defender / out_of_range REUSED, self_is_target MINTED
// (PP33 direction-split: this gate is the TARGET direction, IV-B self_attack the
// ATTACKER direction). The upsert legs consolidated into one it.each with exact-array te-write
// censuses under the frozen clock (the custom-duration leg doubles as the only
// in-range-PASS gate pin — #1141: isWithinRange('Paladin','Goblin',30) proving the
// '30_ft' rangeToFeet parse AND that the distance is checked against the ATTACKED
// ALLY, the attacker 'Orc' never measured); the success
// leg carries the ordered two-write commit census (te write BEFORE spendUse, §39)
// + full-shape popup (seed-pinned second d20 face 8 turns HIT into MISS and fires
// the heal-reversal tail) + full-shape single ability_use log row. infoPopup is the
// REAL dependency-free builder now (mirror mock retired — popup shape stays honest).
// No *Once chains, no mid-test re-harnesses, no save-listener strays possible here.
//
// Nine-file seam map over reactionDebuffHandler.js (each lane owns what it pins;
// do not duplicate across lanes):
//  - attacksVsAlly (THIS file): handleAttacksVsAlly (findLastAttack gate, defender
//      gate, self-exclusion gate, range gate, protection-te upsert) + handleDisadvantageDebuff (second-d20
//      sim + reverseHitDamage heal tail — this route is its ONLY caller) +
//      logAttacksVsAllyTail + this route's spendUse channel (setRuntimeValue
//      '<feature>Uses' — the NON-preSpent route; blessedDefenderUses is this lane's,
//      wardingFlareUses stays .wardingFlare's). The default success rig leaves
//      resolveMapPositions resolving undefined — that exercises the no-positions
//      range-gate SKIP branch; the gate-REACHED legs are the refusal/upsert tables.
//  - .branchesOfTheTree.test.js:       teleport_and_slow route — Rage gate,
//      campaign-root activeCreatureName, STR save prompt + save-result
//      teleport/expiration ('refuses when Rage is not active...',
//      'on fail: teleports — stamps branches_of_the_tree_teleport marker te...').
//  - .cuttingWords.latch.test.js:      bardic default path round latch +
//      attack-instance marker ('refuses the same attack roll twice...',
//      'passes campaignName + mapName + playerName to resolveMapPositions...').
//  - .cuttingWords.test.js:            bardic BI d20/damage reduction sim
//      ('reduces d20 by bardic inspiration die...', 'reduces damage and heals target').
//  - .defaultPath.test.js:             handleAttackRollDebuff / handleDamageDebuff
//      detail ('caps reduced d20 at minimum of 1', 'returns popup when damage
//      event has no targetName', 'uses primaryDamage as fallback when totalDamage is 0').
//  - .disadvantage.test.js:            warding-flare route out-of-range +
//      Improved Warding Flare tempHp tail ('returns popup when out of range'
//      for effect disadvantage_on_attack_roll — NOT this lane's same-named
//      refusal leg, which pins handleAttacksVsAlly's gate).
//  - .earlyExits.test.js:              generic handle() guards before routing
//      (requiresShield, uses-exhausted recharge label, no combat context — the
//      no-combat-context refusal is CANONICAL there; not restated here).
//  - .uses.test.js:                    bardic default-path spend via the
//      setRuntimeObject stampPatch channel — this lane pins the setRuntimeValue
//      spendUse channel instead (uses-lane header agrees: "true post-route
//      spendUse is owned on the attacksVsAlly and wardingFlare lanes").
//  - .wardingFlare.test.js:            disadvantage_next_attack te-producer
//      ('spends one use and writes te disadvantage_next_attack...' — its own
//      wardingFlareUses key; blessedDefenderUses stays this lane's).
//
// KNOWN PRODUCTION DEFECTS (ALL FIXED in source — #2/#3 2026-12-14, #1
// fixpass#420 2026-12-17):
//  1. FIXED 2026-12-17 (fixpass#420; was: handleAttacksVsAlly called
//     resolveMapPositions(campaignName, playerName) — 2 args into the 3-arg
//     signature (campaignName, mapName, attackerName) — so live the gate
//     lookup resolved null and the range refusal was silently unreachable,
//     pinned mock-level only). The call now passes (campaignName, _mapName,
//     playerName) — the same 3-arg shape as bardicRangeRefusal — and the
//     gate-REACHED leg below pins the exact arg census (family idiom, cf.
//     cuttingWords.latch).
//  2. FIXED 2026-12-14 (was: handleDisadvantageDebuff called reverseHitDamage
//     with 4 args, dropping the 5th `campaignName` param — reactionDebuffHandler.js:132;
//     compare :74 which passes it — so the miss-reversal heal ran without
//     campaign context). The call now threads campaignName and the success
//     leg pins the exact applyHealingToTarget ARGS incl. the campaign context.
//  3. FIXED 2026-12-14 (was: no ally/self-exclusion gate — Protection fires RAW
//     only when a creature "attacks a target other than you", yet
//     handleAttacksVsAlly accepted ANY defender, including the player themselves).
//     The gate now refuses defender === playerName before any write (defender-side
//     analog of handleWardingFlare's attacker-side self-attack refusal), and the
//     refusal leg is pinned in the gate-refusals it.each table below.
//
// Deterministic: FROZEN Date.now (every timestamped te/log row full-shape pinned);
// runtime/logService/range/rollback/healing/dice fully mocked with BARE vi.fn
// factories and ALL lane defaults re-installed every beforeEach (no clearAllMocks
// residue, no reliance on hoisted factory impls under resetAllMocks). The second
// d20 rolls through the mocked canonical diceRoller lane (fix#169 recipe), face
// seed-pinned to 8. This route never touches createSaveListener, so no afterEach
// stray-listener sweep is needed. No churn expected.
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

// infoPopup deliberately NOT mocked: it is a dependency-free pure builder, so
// the REAL one keeps every full-shape popup toEqual below honest about the
// actual production popup envelope.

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
// full-shape popup (makeAction spreads it unchanged unless overridden).
// #1147 (S81-F1): the fixture AUTHORS duration like every healthy producer
// (the fighting-style synth both rulesets + the 2024 Protection feat row all
// author 'until_start_of_next_turn') — the corrupt-only face is exercised by
// the dedicated duration-refusal pins below.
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
// #1141: the attacker is 'Orc' (distant — never measured by the book-true
// gate); the defender/ally 'Goblin' carries the heal reversal.
const SUCCESS_DESCRIPTION =
  '<b>Blessed Defender</b><br/>Attacker: Orc<br/>' +
  'Attack roll: d20(15) + 5 = 20 vs AC 14 → <b>HIT</b><br/>' +
  'Disadvantage (second d20: 8): d20(8) + 5 = 13 vs AC 14 → <b>MISS</b><br/>' +
  '<br/><i>The attack now misses!</i><br/>Goblin healed for 10 HP.';

function makePlayerStats(overrides = {}) {
  return {
    name: 'Paladin',
    ...overrides,
  };
}

function freshAttackEvent(options = {}) {
  return {
    // #803 rollType gate (ruling 2026-12-19 :1119): the Protection fighting style
    // is an attack-only lane, so the canonical trigger fixture is an attack record.
    // #1141: targetName 'Goblin' is the ATTACKED ALLY — the measured face of the
    // book-true gate (the attacker rides setupPath's attackerName 'Orc', never
    // measured: the book's 5-ft condition is the ally's proximity to the holder).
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

// Merges overrides into a healthy default success path (merge, never replace —
// the makeAction defect fixed repeatedly this week). Default budget of 2 max /
// 1 left makes every zero-commit census meaningful (a spend WOULD have shown).
function setupPath(options = {}) {
  const action = makeAction(options.actionOverrides);
  const ps = makePlayerStats(options.psOverrides);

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
  // #1141: the fixture SPLITS the pair — attacker 'Orc' (distant, never
  // measured by the book-true gate) vs defender/ally 'Goblin' (the measured
  // face). A stale attacker-pair handler would call isWithinRange with 'Orc'
  // and fail the lane's pins.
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
    // SYNCHRONOUS source seam (reactionDebuffHandler.js:27 — no await): a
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
    // #1141 (S78): the handler's ally-proximity range face parses through
    // rangeToFeet (resolveAttacksVsAllyRangeFeet) — install a FAITHFUL
    // scalar-band parse (the real rangeToFeet is pure; its own lane owns it —
    // '30_ft' → 30, '5 ft' → 5, garbage/non-string → null = the resolver's
    // corrupt face). A bare vi.fn() here would hand the resolver undefined
    // and silently refuse every healthy leg.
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
        // refused at the trigger — the save lane stamps attackerName + targetName,
        // so without the gate an enemy-forced save against the holder's ally would
        // fire Protection. Same no_recent_attack face as the missing record.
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
        // holder. The attacker 'Orc' is distant but NEVER measured (a
        // nearby attacker shooting a distant ally is the mirror NO-trigger
        // leg: the ally's out-of-range answer alone refuses).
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
        // spend, no dice, no reversal heal (the W13=A refusal row is pinned
        // per-case below).
        expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
        expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
        expect(diceRoller.rollD20.mock.calls).toEqual([]);
        expect(diceRoller.rollDie.mock.calls).toEqual([]);
        expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([]);

        // W13=A (unlogged-refusal family, tail-B): each refusal now carries
        // exactly one '<blessed_defender>_refused' row via the fleet
        // refusalLog seam (this lane has no refusal helper of its own).
        // FROZEN clock ⇒ full-shape pin incl. timestamp (this file's idiom —
        // the success leg below). Tokens: no_recent_attack / no_defender /
        // out_of_range REUSED; self_is_target MINTED (the PP33 direction-split
        // law: IV-B self_attack is the ATTACKER direction — attackerName ===
        // playerName; this gate is the TARGET direction — defenderName ===
        // playerName — so cross-direction reuse is forbidden).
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
          // #1141 (S78): the range is parsed from automation.range '30_ft' via
          // rangeToFeet and checked against the ATTACKED ALLY ('Goblin', the
          // defender) — the book's pair. The attacker 'Orc' is NEVER measured:
          // the EXACT-call census below proves one call with the ally pair (a
          // stale attacker-pair handler would call ('Paladin','Orc',30) and
          // fail both pins).
          expect(rangeCheck.isWithinRange.mock.calls).toEqual([['Paladin', 'Goblin', 30]]);
          // fixpass#420 arg census: the gate's position lookup passes the
          // full 3-arg shape (campaignName, mapName, holder) — the former
          // 2-arg call made this refusal unreachable live (KNOWN DEFECT #1).
          expect(targetResolver.resolveMapPositions.mock.calls).toEqual([[campaignName, mapName, 'Paladin']]);
        } else {
          // Legs refusing before the range gate never touch its channels.
          expect(targetResolver.resolveMapPositions.mock.calls).toEqual([]);
          expect(rangeCheck.isWithinRange.mock.calls).toEqual([]);
        }
      }
    );
  });

  // #1141 (S78, owner ruling #10→(b) — acceptance pin [6]): the retired
  // `auto.range ? parseInt(...) || 5 : 5` DOUBLE tail is GONE — every healthy
  // producer now authors the range (the fighting-style synth both rulesets +
  // the 2024 Protection feat row), so a missing/blank/unparseable face is
  // corrupt-only: loud console.error + this lane's refusal face (the
  // 'range_missing' machine token — the branches/wardingFlare corrupt-range
  // twin REUSED, same face semantics), ZERO fabricated writes (the te/spend
  // never run — "Nothing was spent." is true pre-spend).
  describe('corrupt range face — loud refusal, zero fabricated writes (#1141)', () => {
    it.each([
      { title: 'no range declared', override: { range: undefined } },
      { title: 'blank range', override: { range: '   ' } },
      { title: 'unparseable range', override: { range: 'somewhere' } },
    ])('refuses with popup + range_missing row and commits nothing — $title', async ({ override }) => {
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

      // The W13=A tail-B refusal row (fleet refusalLog seam), full-shape under
      // the frozen clock.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'blessed_defender_refused',
        reason: 'range_missing',
        characterName: 'Paladin',
        abilityName: 'Blessed Defender',
        description: 'Blessed Defender refused: the automation block carries no usable range. Nothing spent.',
        timestamp: FROZEN_NOW,
      });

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

  // #1147 (S81-F1 — the THIRD tail on the Protection face, #1141's census):
  // the retired `auto.duration || 'until_start_of_next_turn'` tail is GONE —
  // every healthy producer now authors the duration (the fighting-style synth
  // both rulesets + the 2024 Protection feat row), so a missing/blank face is
  // corrupt-only: loud console.error + this lane's refusal face (the
  // 'duration_missing' machine token — the 'range_missing' twin REUSED, same
  // face semantics), ZERO fabricated writes (the te/spend never run —
  // "Nothing was spent." is true pre-spend). Validate-first: the guard sits
  // with the range guard, BEFORE the position/range channels.
  describe('corrupt duration face — loud refusal, zero fabricated writes (#1147)', () => {
    it.each([
      { title: 'no duration declared', override: { duration: undefined } },
      { title: 'blank duration', override: { duration: '   ' } },
      { title: 'non-string duration', override: { duration: 5 } },
    ])('refuses with popup + duration_missing row and commits nothing — $title', async ({ override }) => {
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

      // The W13=A tail-B refusal row (fleet refusalLog seam), full-shape under
      // the frozen clock.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'blessed_defender_refused',
        reason: 'duration_missing',
        characterName: 'Paladin',
        abilityName: 'Blessed Defender',
        description: 'Blessed Defender refused: the automation block carries no usable duration. Nothing spent.',
        timestamp: FROZEN_NOW,
      });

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
    ])(
      'writes one targetEffects array — $title',
      async ({ options, expected, reachedRangeGate }) => {
        await setupPath(options);

        // The te write is the FIRST setRuntimeValue commit (order matters for
        // the §39 spend-after-commit contract pinned in the success leg).
        expect(useRuntimeState.setRuntimeValue.mock.calls[0]).toEqual([
          'campaign',
          'targetEffects',
          expected,
          campaignName,
        ]);
        if (reachedRangeGate) {
          // #1141 acceptance pin [1] (distant attacker shooting a NEARBY ally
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
    // (fixed source defect #2 — campaignName now threads through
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

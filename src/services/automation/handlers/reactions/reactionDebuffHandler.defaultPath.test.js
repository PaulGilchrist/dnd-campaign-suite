// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — DEFAULT-ROUTE detail lane over
// reactionDebuffHandler.js (handle → DEFAULT_EFFECT_ROUTE → handleBardicRoll →
// handleAttackRollDebuff; automation/index.js `reaction_debuff` → handle,
// auto.effect '' → default route). This file owns, in three $-titled families:
//   APPLIED-CONTENT it.each (full-shape popup toEqual via the REAL infoPopup
//   builder, seed-pinned 1d8 face 4 through the canonical rollDie lane):
//   - 'still hits': the canonical 'Attack still hits.' prose + exact HIT
//     ladder (shed by cuttingWords.main, canonical repo-wide);
//   - d20 floor-at-1: max(1, d20 − die) exact reduced line;
//   - effectiveAc shadows a present targetAc (the AC-ladder precedence leg
//     cuttingWords.main does NOT cover — its event omits effectiveAc, pinning
//     the targetAc fallback instead);
//   - both ACs null: 'AC —' dash + N/A reduced outcome, no outcome prose.
//   REFUSAL it.each (full-shape popup WITHOUT a defenderHp key, ordered
//   exact-arity getRuntimeValue read censuses, full-array log-row +
//   commit zero-spend censuses, zero findLastAttack re-read, zero dice):
//   - CANONICAL home of the damage-lane no_defender gate refusal (exact
//     string + cutting_words_refused row full-shape under the frozen clock +
//     reason token). gateBardicReaction refuses BEFORE dispatch, so the
//     one-call findLastAttack census also proves handleDamageDebuff's own
//     :94 no-targetName guard is unreachable;
//   - the no-recent-roll exit via attacker-name mismatch (exact full string;
//     W13=A logs one cutting_words_refused no_recent_roll row) — the
//     no-recent-roll gate short-circuits before gateBardicReaction, so the
//     read census pins ZERO latch/marker reads (gate-ORDER pin). The
//     null-event trigger (`!attackEvent`) is behaviorally identical at this
//     gate — same popup, same row, same census — and is subsumed by this
//     mismatch leg, so it is not restated here.
//   G2 PASS it.each (owner ruling 2026-12-15 session 10 / run2#3408
//   coverage gap): the immunity-0 damage face — the shared isDamageLane gate
//   (:671, untouched) passes a damageTypes-stamped totalDamage-0 event →
//   handleDamageDebuff's executor guard (conjunct dropped by the ruling)
//   fires → exact 'Original damage: 0 / Reduced damage: 0' popup, zero heal,
//   spend baked, ability_use row written; the negative-totalDamage
//   Math.max(0) floor rides the same census as a PASS-FACE (formula-level
//   reachability unverified per the ruling — no behavior-change claim).
//
// NOT this lane (nine-lane seam map in .attacksVsAlly.test.js header): damage
// lane prose/full-shape content + targetAc-fallback + already-missed/now-
// misses prose + the 1d6 die-size pin (.cuttingWords.test.js CONTENT_CASES —
// this file's former damage-routing pin with its expect.any(Number) heal arg
// was a strict-subset duplicate and is removed); exact-arg applyHealingToTarget
// pins, latch/marker/identity, resolveMapPositions 3-arg reference shape and
// rejecting-log survivor legs (.cuttingWords.latch.test.js, #1880 handoff:
// both sibling lanes use an ARG-DERIVED clamp + exact-arg censuses there — the
// old "cuttingWords pins exact floor args" note pointed at a moved pin);
// ordered stamp bake→flush commit censuses + budget arithmetic (.uses.test.js);
// front-door guards + no-combat-context (.earlyExits.test.js); second-d20
// rollD20 lane + the reverseHitDamage campaignName thread (former SOURCE BUG
// #2, fixed 2026-12-14) — .attacksVsAlly.test.js owns handleDisadvantageDebuff.
//
// Deterministic: FROZEN Date.now in beforeEach + vi.resetAllMocks with ALL
// lane defaults re-installed every test (bare vi.fn factories, no
// clearAllMocks residue, no factory-set impls); infoPopup is the REAL
// dependency-free builder (family-wide mirror-mock purge) so the envelope +
// automation echo stay honest; applyHealingToTarget is an ARG-DERIVED sync
// clamp even though every kept leg is zero-heal (the clamp makes any future
// wrong-amount leak surface instead of hiding behind undefined); the 3rd
// campaignName on gate reads is silently ignored by the 2-param
// getRuntimeValue (useRuntimeState.js:63, family arity truth) — read censuses
// pin the EXACT source arity. No *Once chains, no mid-test re-harnesses
// (per-case fixture installs only), no save-listener strays possible here.
// No churn expected.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './reactionDebuffHandler.js';

// ── Mocks BEFORE imports (bare vi.fn factories — every default is re-installed
//    in beforeEach; infoPopup is NOT mocked: real pure builder) ───────────────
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

// getDistanceFeet dropped: nothing in this handler's import graph consumes it.
vi.mock('../../../rules/combat/rangeValidation.js', () => ({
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

// Canonical dice lane mock (fix#169 recipe): the bardic d8 rolls through
// diceRoller.rollDie, never raw Math.random.
vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollDie: vi.fn(),
}));

import * as targetResolver from '../../common/targetResolver.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as diceRoller from '../../../dice/diceRoller.js';

const campaignName = 'test-campaign';
const mapName = 'TestMap';
const playerName = 'Bard';
const attackerName = 'Goblin';
const defenderName = 'Orc';
const FROZEN_NOW = 1735689600000;
const BI_FACE = 4;
const HEAL_BASE_HP = 157;

function makePlayerStats() {
  return {
    name: playerName,
    proficiency: 2,
    level: 3,
    class: {
      name: 'Bard',
      class_levels: [
        { level: 1, bardic_die: 6 },
        { level: 2, bardic_die: 6 },
        { level: 3, bardic_die: 8 },
      ],
    },
    abilities: [
      { name: 'Wisdom', bonus: 2 },
      { name: 'Charisma', bonus: 4 },
    ],
    characterAdvancement: [],
    _trackedResources: {
      bardicInspirationUses: { current: 4, max: 4 },
    },
  };
}

const AUTO = {
  type: 'reaction_debuff',
  range: '60_ft',
  effect: '',
  uses_expression: null,
  recharge: 'long_rest',
};

function makeAction() {
  return { name: 'Cutting Words', automation: AUTO };
}

// REAL infoPopup envelope (mirror mock purged family-wide): refusal envelopes
// have NO defenderHp key; handleAttackRollDebuff adds it via extraProps — and
// ledger #21 Design I stamps `resolved: true` on the APPLIED (committed) legs
// only, so the defenderHp-present branch carries the resolution marker (the
// defenderHp-absent branch stays the unmarked refusal shape).
const popupFor = (description, defenderHp) =>
  defenderHp === undefined
    ? { type: 'popup', payload: { type: 'automation_info', name: 'Cutting Words', description, automation: AUTO } }
    : { ...popupFor(description), defenderHp, resolved: true };

// handleAttackRollDebuff header block: Attacker then the die line (no Defender
// line — that is the damage lane's shape, owned by .cuttingWords.test.js).
const ATTACK_HEADER =
  `<b>Cutting Words</b><br/>Attacker: ${attackerName}<br/>` +
  `Bardic Inspiration die: 1d8 = <b>${BI_FACE}</b><br/>`;

const NO_RECENT_ROLL =
  `No recent roll found for ${attackerName} (attack, damage, or ability check). ` +
  'Cutting Words must be used shortly after the roll.';
const NO_DEFENDER = `Could not determine who ${attackerName} damaged. Cannot apply Cutting Words.`;

// Attack-lane lastAttack result (isDamageLane false ⇒ totalDamage 0 +
// damageTypes []; MERGES the event/damage overrides).
function attackLaneResult(attackEvent, damage = {}) {
  return {
    attackEvent: { targetName: attackerName, timestamp: FROZEN_NOW, ...attackEvent },
    attackerName,
    targetName: attackerName,
    primaryDamage: 0,
    secondaryDamage: 0,
    totalDamage: 0,
    damageTypes: [],
    ...damage,
  };
}

const EMPTY_RESULT = {
  attackEvent: null,
  attackerName: null,
  targetName: null,
  primaryDamage: 0,
  secondaryDamage: 0,
  totalDamage: 0,
  damageTypes: [],
};

describe('reactionDebuffHandler — default path: attack-roll content + gate refusals', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);

    // All lane defaults re-installed EVERY test (no impl residue).
    useRuntimeState.getRuntimeValue.mockReturnValue(undefined);
    useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    useRuntimeState.setRuntimeObject.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    rangeCheck.isWithinRange.mockResolvedValue(true);
    damageUtils.getCombatContext.mockResolvedValue({ round: 1, creatures: [] });
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: attackerName } });
    targetResolver.resolveMapPositions.mockResolvedValue(null); // range-skip default
    // The bardic range face parses through rangeToFeet (resolveBardicRangeFeet,
    // validate-first before bardicRangeRefusal) — install a FAITHFUL scalar-band
    // parse (the real rangeToFeet is pure; its own lane owns it — '60_ft' → 60,
    // garbage/non-string → null = the resolver's corrupt face). A bare vi.fn()
    // here would hand the resolver undefined and silently refuse every healthy
    // leg.
    rangeValidation.rangeToFeet.mockImplementation((range) => {
      if (typeof range === 'number') return range;
      if (!range || typeof range !== 'string') return null;
      const match = range.toLowerCase().trim().replace(/_/g, ' ').match(/^(-?\d+(?:\.\d+)?)\s*(feet|foot|ft\.?)?$/);
      return match ? parseFloat(match[1]) : null;
    });
    damageRollback.findLastAttack.mockResolvedValue(EMPTY_RESULT);
    // ARG-DERIVED sync clamp (source seam is unawaited). Every kept leg here is
    // zero-heal; the clamp keeps that honest if a fixture ever drifts.
    applyHealing.applyHealingToTarget.mockImplementation((cs, name, amount) => ({
      newHp: HEAL_BASE_HP + amount,
      actualHeal: amount,
    }));
    // Seed pin (fix#169): BI face 4; rollD20 belongs to the disadvantage route.
    diceRoller.rollDie.mockReturnValue(BI_FACE);
    diceRoller.rollD20.mockReturnValue(10);
  });

  const CONTENT_CASES = [
    {
      title: 'still hits: canonical HIT ladder + "Attack still hits." prose, zero heal, null defenderHp',
      event: { d20: 20, bonus: 5, targetAc: 14, hit: true },
      description:
        ATTACK_HEADER +
        'Attack roll: d20(20) + 5 = 25 vs AC 14 → <b>HIT</b><br/>' +
        'Reduced: d20(16) + 5 = 21 vs AC 14 → <b>HIT</b><br/>' +
        '<br/><i>Attack still hits.</i>',
    },
    {
      title: 'caps reduced d20 at minimum of 1: max(1, 1−4) exact reduced line on an already-missed attack',
      event: { d20: 1, bonus: 5, targetAc: 20, hit: false },
      description:
        ATTACK_HEADER +
        'Attack roll: d20(1) + 5 = 6 vs AC 20 → <b>MISS</b><br/>' +
        'Reduced: d20(1) + 5 = 6 vs AC 20 → <b>MISS</b><br/>' +
        '<br/><i>The attack already missed — no effect.</i>',
    },
    {
      title: 'effectiveAc shadows a present targetAc: AC 20 ladder, zero-damage reversal-failure prose',
      // A targetAc fallback would print "vs AC 14" — the exact literal below
      // subsumes the old not.toContain('vs AC 14') negative.
      event: { d20: 14, bonus: 3, targetAc: 14, effectiveAc: 20, hit: true },
      description:
        ATTACK_HEADER +
        'Attack roll: d20(14) + 3 = 17 vs AC 20 → <b>HIT</b><br/>' +
        'Reduced: d20(10) + 3 = 13 vs AC 20 → <b>MISS</b><br/>' +
        '<br/><i>The attack now misses!</i><br/><i>No damage event found to reverse for Goblin.</i>',
    },
    {
      title: 'both ACs null: "AC —" dash on both lines, N/A reduced outcome, no outcome prose',
      event: { d20: 14, bonus: 3, targetAc: null, effectiveAc: null, hit: true },
      description:
        ATTACK_HEADER +
        'Attack roll: d20(14) + 3 = 17 vs AC \u2014 → <b>HIT</b><br/>' +
        'Reduced: d20(10) + 3 = 13 vs AC \u2014 → <b>N/A</b><br/>',
    },
  ];

  it.each(CONTENT_CASES)('$title', async (c) => {
    damageRollback.findLastAttack.mockResolvedValue(attackLaneResult(c.event));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    // Full-shape popup via the REAL builder: envelope, automation echo, exact
    // description literal, defenderHp present-and-null on every applied leg.
    expect(result).toEqual(popupFor(c.description, null));

    // Canonical dice lane: exactly one d8 roll (level-3 class lookup), never
    // the second-d20 lane.
    expect(diceRoller.rollDie.mock.calls).toEqual([[8]]);
    expect(diceRoller.rollD20).not.toHaveBeenCalled();

    // Gate read + handleAttackRollDebuff dispatch read: exactly two, and the
    // zero-heal clamp seam is never touched on these fixtures.
    expect(damageRollback.findLastAttack.mock.calls).toEqual([[campaignName], [campaignName]]);
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
  });

  const BUDGET_READ = [playerName, 'bardicInspirationUses'];
  // W13=A: the no-recent-roll gate now logs one cutting_words_refused row
  // (no_recent_roll MINT — roll-generic gate, not the attack-specific
  // no_recent_attack) before the unchanged popup; frozen clock ⇒ full row.
  const NO_RECENT_ROLL_ROWS = [[campaignName, {
    type: 'automation',
    characterName: playerName,
    automationType: 'cutting_words_refused',
    name: 'Cutting Words',
    description: NO_RECENT_ROLL,
    reason: 'no_recent_roll',
    timestamp: FROZEN_NOW,
  }]];
  const REFUSAL_CASES = [
    {
      title: 'no_defender (CANONICAL): damage lane without event targetName refuses at the gate — exact string, reason token, dispatch never ran',
      result: {
        ...EMPTY_RESULT,
        attackEvent: { rawDamage: 5, timestamp: FROZEN_NOW },
        attackerName,
        targetName: null,
        primaryDamage: 5,
        totalDamage: 5,
        damageTypes: ['Fire'],
      },
      description: NO_DEFENDER,
      // Latch + marker reads happened (no_defender is gate #3) but the stamp
      // budget re-read did NOT — dispatch never began. 3rd campaignName is the
      // source's (ignored) arity at :611/:615.
      expectedReads: [
        BUDGET_READ,
        [playerName, '_Cutting_Words_usedRound', campaignName],
        [playerName, '_Cutting_Words_appliedAttack', campaignName],
      ],
      logRows: [[campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'cutting_words_refused',
        name: 'Cutting Words',
        description: NO_DEFENDER,
        reason: 'no_defender',
        timestamp: FROZEN_NOW,
      }]],
    },
    {
      title: 'attacker-name mismatch: no-recent-roll gate exits before the reaction gate — zero latch/marker reads, one refusal row',
      result: attackLaneResult(
        { d20: 15, bonus: 5, targetAc: 14, hit: true },
        { attackerName: 'Orc', totalDamage: 10, damageTypes: ['Piercing'] }
      ),
      description: NO_RECENT_ROLL,
      expectedReads: [BUDGET_READ],
      logRows: NO_RECENT_ROLL_ROWS,
    },
  ];

  it.each(REFUSAL_CASES)('$title', async (c) => {
    damageRollback.findLastAttack.mockResolvedValue(c.result);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    // Refusal envelope via the REAL builder: NO defenderHp key.
    expect(result).toEqual(popupFor(c.description));

    // Ordered EXACT-arity read census proves the gate ORDER: what the refusing
    // branch short-circuited before never got read.
    expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual(c.expectedReads);

    // Full-array log census: every refusal case carries exactly one
    // cutting_words_refused row (frozen clock ⇒ full-row equality).
    expect(logService.addEntry.mock.calls).toEqual(c.logRows);

    // One findLastAttack read: the route never re-reads lastAttack, so the
    // executor (handleDamageDebuff/handleAttackRollDebuff) never ran.
    expect(damageRollback.findLastAttack.mock.calls).toEqual([[campaignName]]);

    // Zero spend, zero stamp, zero heal, zero dice — nothing bought the refusal.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(diceRoller.rollDie).not.toHaveBeenCalled();
  });

  // G2 fixture: the immunity-0 damage face — damageTypes stamped on the
  // EVENT (the real findLastAttack spreads the stored record into
  // attackEvent, damageRollback.js:26-30) with a zero (or negative)
  // totalDamage, so the shared isDamageLane gate's first leg
  // (attackEvent.damageTypes?.length, :671 untouched) routes the event to
  // handleDamageDebuff while the executor guard no longer re-checks damage.
  // Merged through the lane's attackLaneResult override helper.
  function zeroDamageResult(totalDamage) {
    return attackLaneResult(
      { rawDamage: 0, targetName: defenderName, damageTypes: ['Fire'] },
      { primaryDamage: 0, totalDamage }
    );
  }

  // The honest copy falls out of the EXISTING description template: floored
  // original 0 → reduced max(0, 0−4) = 0 → healAmount 0 → no heal prose, no
  // HP suffix, defenderHp null. Nothing hardcoded.
  const ZERO_DAMAGE_DESCRIPTION =
    `<b>Cutting Words</b><br/>Attacker: ${attackerName}<br/>Defender: ${defenderName}<br/>` +
    `Bardic Inspiration die: 1d8 = <b>${BI_FACE}</b><br/>` +
    'Original damage: 0<br/>Reduced damage: <b>0</b><br/>';

  // Round 1, event timestamp FROZEN_NOW ⇒ identity String(FROZEN_NOW);
  // bardic channel max 4, stored undefined ⇒ current 4 ⇒ stamp 3.
  const G2_STAMP = {
    _Cutting_Words_usedRound: { round: 1, activeCreature: 'Bard' },
    _Cutting_Words_appliedAttack: String(FROZEN_NOW),
    bardicInspirationUses: 3,
  };

  const G2_PASS_CASES = [
    {
      title: 'immunity-0 face (G2 fix): gate passes → executor fires → exact 0/0 popup, zero heal, spend baked, ability_use row',
      totalDamage: 0,
    },
    {
      title: 'negative totalDamage renders the same honest floored 0/0 copy (Math.max(0) floor PASS-FACE; formula-level reachability unverified per ruling — no behavior-change claim)',
      totalDamage: -3,
    },
  ];

  it.each(G2_PASS_CASES)('$title', async (c) => {
    damageRollback.findLastAttack.mockResolvedValue(zeroDamageResult(c.totalDamage));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    // Full-shape popup via the REAL builder: envelope, automation echo, exact
    // 0/0 description literal, defenderHp present-and-null (no heal fired).
    expect(result).toEqual(popupFor(ZERO_DAMAGE_DESCRIPTION, null));

    // Gate + executor each read the last attack once: the two-call census
    // proves the executor FIRED (the pre-fix guard refused after the single
    // gate read under false "No recent damage event found" copy).
    expect(damageRollback.findLastAttack.mock.calls).toEqual([[campaignName], [campaignName]]);

    // Ordered read census: front-door budget probe (2-arg) → latch (3-arg) →
    // marker (3-arg) → stamp budget re-read (2-arg) — the family arity truth.
    expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
      [playerName, 'bardicInspirationUses'],
      [playerName, '_Cutting_Words_usedRound', campaignName],
      [playerName, '_Cutting_Words_appliedAttack', campaignName],
      [playerName, 'bardicInspirationUses'],
    ]);

    // §39 ordered bake→flush census: latch + marker + spend baked into the
    // stamp BEFORE dispatch (skipSync=true), then flushed byte-identical +
    // the frozen flushTs.
    expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([
      [playerName, G2_STAMP, campaignName, true],
      [playerName, { ...G2_STAMP, _Cutting_Words_flushTs: FROZEN_NOW }, campaignName],
    ]);

    // preSpent route: the post-route spendUse never fires (no double-spend).
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);

    // Zero heal: healAmount 0 never reaches applyHealingToTarget.
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();

    // Canonical dice lane: exactly one d8 roll (level-3 class lookup),
    // never the second-d20 lane.
    expect(diceRoller.rollDie.mock.calls).toEqual([[8]]);
    expect(diceRoller.rollD20).not.toHaveBeenCalled();

    // The generic ability_use tail carries the HONEST copy under the frozen
    // clock — full-array census doubles as the times(1) detector; the
    // contradiction with a "No recent damage event found" refusal is gone.
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: 'Cutting Words',
      description: ZERO_DAMAGE_DESCRIPTION,
      targetName: attackerName,
      timestamp: FROZEN_NOW,
    }]]);
  });
});

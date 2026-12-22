// @maintained-by-ai 2026-12-13 — CLA-071: Cutting Words — debuff CONTENT &
// WORDING lane (non-latch sibling).
//
// reactionDebuffHandler octet — lane: CUTTING WORDS content (default route →
// handleBardicRoll → handleAttackRollDebuff / handleDamageDebuff → generic
// ability_use tail; automation/index.js `reaction_debuff` → handle →
// DEFAULT_EFFECT_ROUTE). This file owns the popup composition as FULL-SHAPE
// toEqual literals: the attack-lane heal leg (total 0 + primary 10 routes to
// the ATTACK lane because gateBardicReaction's isDamageLane watches
// damageTypes/totalDamage, not primary — the healed-amount prose + non-null
// defenderHp ON THIS ROUTE are pinned only here; the exact heal ARGS ride
// .cuttingWords.latch.test.js on the same fixture), the damage-lane wording
// (reduction + healed line + HP-suffix; the max(0) floor and the null-heal-
// result shape with no HP-suffix), the 1d6 die-size pin (level-3 class_levels
// lookup), the generic ability_use tail row (DEFAULT_EFFECT_ROUTE, tail:null —
// the only file pinning that row's FULL shape; latch pins only its count), the
// applied-response survivor leg on a rejected tail-log write (latch owns the
// refusal-side survivor), and the bardicUsesMax front-door exhaustion channel
// (the only no-uses_expression budget channel in the octet — earlyExits owns
// the uses_expression-channel refusal, uses.test.js the stamp side).
//
// Seam map: .attacksVsAlly.test.js header carries the full octet map. Trim
// 2026-12-13: the zero-damage reversal-failure and already-missed prose cases
// are REMOVED — both are full-shape pins in .defaultPath.test.js (its
// effectiveAc case carries the "now misses! + No damage event found to
// reverse" prose with null defenderHp and zero heal; its floor case carries
// "already missed — no effect."), and the targetAc-fallback AC ladder is
// pinned by defaultPath's no-effectiveAc cases. Not restated here: "Attack
// still hits." + d20-floor-at-1 + AC-dash + no-recent-roll/mismatch exits +
// no_defender gate → defaultPath.test.js; shield/target/null-combat-context
// exits + uses_expression exhaustion → earlyExits.test.js; latch/marker/
// identity + exact-arg heal args + refusal-log survivor →
// cuttingWords.latch.test.js; budget stamp censuses + key selection →
// uses.test.js; healed prose on the disadvantage route → attacksVsAlly.
//
// Arity note (family rec #1877/#1880): currentUsesFor (:418) reads
// getRuntimeValue with 2 args while the gate reads (:613/:617) pass a
// silently ignored 3rd campaignName; the exhaustion leg pins its ordered
// exact 2-arg read array so a stray read or arity drift at THIS seam fails
// here — the gate-read censuses are latch-owned and not re-pinned.
//
// Deterministic: FROZEN Date.now in beforeEach (tail-row timestamp pinned
// literal); vi.resetAllMocks + ALL lane defaults re-installed every test (bare
// vi.fn factories, no factory-set impls); infoPopup is the REAL
// dependency-free builder so the envelope + automation echo stay honest;
// applyHealingToTarget is an ARG-DERIVED SYNC clamp (source seam is
// unawaited) so a wrong heal amount shifts the pinned prose/defenderHp
// literals instead of hiding behind a hardcoded return; seed-pinned 1d6 face
// 4 through diceRoller.rollDie (never raw Math.random), rollD20-never (the
// second-d20 lane is disadvantage-route owned); ordered findLastAttack
// double-read census on every applied leg; full-array addEntry tail census
// doubles as the times(1) detector. No *Once chains, no mid-test re-harnesses.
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

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(),
  getDistanceFeet: vi.fn(),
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

// Canonical dice lane mock (fix#169 recipe): the bardic d6 rolls through
// diceRoller.rollDie, never raw Math.random — content literals are exact
// seed pins on face 4.
vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollDie: vi.fn(),
}));

import * as targetResolver from '../../common/targetResolver.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as logService from '../../../ui/logService.js';
import * as diceRoller from '../../../dice/diceRoller.js';

const campaignName = 'test-campaign';
const mapName = 'TestMap';
const playerName = 'CuttingWordsBard';
const attackerName = 'Bandit';
const defenderName = 'Goblin';
const FROZEN_NOW = 1735689600000;
const BI_FACE = 4;
const HEAL_BASE_HP = 157;

function makeBardStats() {
  return {
    name: playerName,
    proficiency: 2,
    level: 3,
    class: {
      name: 'Bard',
      class_levels: [
        { level: 1, bardic_die: 6 },
        { level: 2, bardic_die: 6 },
        { level: 3, bardic_die: 6 },
      ],
    },
    abilities: [
      { name: 'Charisma', bonus: 4 },
      { name: 'Intelligence', bonus: 1 },
    ],
    characterAdvancement: [],
    _trackedResources: {
      bardicInspirationUses: { current: 4, max: 4 },
    },
  };
}

const AUTO = {
  type: 'reaction_debuff',
  trigger: 'damage_ability_check_or_attack_roll_within_60ft',
  debuffExpression: 'bardic_inspiration_die',
  subtractive: true,
  range: '60 ft',
  casting_time: '1 reaction',
};

function makeCuttingWordsAction() {
  return { name: 'Cutting Words', automation: AUTO };
}

// REAL infoPopup envelope builder (mirror mock purged family-wide): refusal
// envelopes have NO defenderHp key; applied lanes add it via extraProps — and
// ledger #21 Design I stamps `resolved: true` on the APPLIED (committed) legs
// only, so the defenderHp-present branch carries the resolution marker (the
// defenderHp-absent branch stays the unmarked refusal shape).
const popupFor = (description, defenderHp) =>
  defenderHp === undefined
    ? { type: 'popup', payload: { type: 'automation_info', name: 'Cutting Words', description, automation: AUTO } }
    : { ...popupFor(description), defenderHp, resolved: true };

// Generic DEFAULT_EFFECT_ROUTE tail row (handle()'s addEntry, :788) under the
// frozen clock — description mirrors the popup literal, targetName is the
// applied() attacker.
const tailRow = (description) => ({
  type: 'ability_use',
  characterName: playerName,
  abilityName: 'Cutting Words',
  description,
  targetName: attackerName,
  timestamp: FROZEN_NOW,
});

const BI_HEADER =
  `<b>Cutting Words</b><br/>Attacker: ${attackerName}<br/>` +
  `Bardic Inspiration die: 1d6 = <b>${BI_FACE}</b><br/>`;

// handleDamageDebuff inserts a Defender line between Attacker and the die line.
const DAMAGE_HEADER =
  `<b>Cutting Words</b><br/>Attacker: ${attackerName}<br/>Defender: ${defenderName}<br/>` +
  `Bardic Inspiration die: 1d6 = <b>${BI_FACE}</b><br/>`;

function attackLaneResult(attackEvent, damage) {
  return {
    attackEvent: { targetName: defenderName, timestamp: FROZEN_NOW, ...attackEvent },
    attackerName,
    targetName: defenderName,
    primaryDamage: 0,
    secondaryDamage: 0,
    totalDamage: 0,
    damageTypes: [],
    ...damage,
  };
}

function damageLaneResult(rawDamage) {
  return {
    attackEvent: { rawDamage, targetName: defenderName, timestamp: FROZEN_NOW },
    attackerName,
    targetName: defenderName,
    primaryDamage: rawDamage,
    secondaryDamage: 0,
    totalDamage: rawDamage,
    damageTypes: ['Fire'],
  };
}

// Damage-lane 15−4 wording — shared by the reduction case and the
// rejected-tail-log survivor variant (identical rig, dead log channel).
const DAMAGE_15_DESCRIPTION =
  DAMAGE_HEADER +
  'Original damage: 15<br/>Reduced damage: <b>11</b><br/>Healed Goblin for 4 HP.<br/>Goblin HP: ' +
  (HEAL_BASE_HP + 4);

describe('CLA-071: Cutting Words — content & wording (non-latch lane)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);

    // All lane defaults re-installed EVERY test (no impl residue).
    useRuntimeState.getRuntimeValue.mockReturnValue(undefined);
    useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    useRuntimeState.setRuntimeObject.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    damageUtils.getCombatContext.mockResolvedValue({ round: 1 });
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: attackerName } });
    targetResolver.resolveMapPositions.mockResolvedValue(null); // range-skip default
    // NOTE: isWithinRange is never reached on this lane — positions-null
    // short-circuits bardicRangeRefusal before it (latch owns that gate leg).
    damageRollback.findLastAttack.mockResolvedValue({
      attackEvent: null,
      attackerName: null,
      targetName: null,
      primaryDamage: 0,
      secondaryDamage: 0,
      totalDamage: 0,
      damageTypes: [],
    });
    // ARG-DERIVED sync clamp (source seam is unawaited): a wrong heal amount
    // surfaces in the pinned prose/defenderHp literals instead of hiding
    // behind a hardcoded return that happens to match the fixture. Exact-arg
    // pins live in the latch lane (#1880 handoff).
    applyHealing.applyHealingToTarget.mockImplementation((cs, name, amount) => ({
      newHp: HEAL_BASE_HP + amount,
      actualHeal: amount,
    }));
    // Seed pin (fix#169): BI face 4; rollD20 belongs to other routes' lanes.
    diceRoller.rollDie.mockReturnValue(BI_FACE);
    diceRoller.rollD20.mockReturnValue(10);
  });

  const CONTENT_CASES = [
    {
      title: 'hit→MISS with primaryDamage-only event: fallback heal leg, healed prose + defenderHp surfaced',
      attack: attackLaneResult(
        { d20: 14, bonus: 3, targetAc: 17, hit: true },
        { totalDamage: 0, primaryDamage: 10 }
      ),
      description:
        BI_HEADER +
        'Attack roll: d20(14) + 3 = 17 vs AC 17 → <b>HIT</b><br/>' +
        'Reduced: d20(10) + 3 = 13 vs AC 17 → <b>MISS</b><br/>' +
        '<br/><i>The attack now misses!</i><br/>Goblin healed for 10 HP.',
      defenderHp: HEAL_BASE_HP + 10,
    },
    {
      title: 'damage lane 15−4: reduction wording, healed 4 HP, HP-suffix + defenderHp surfaced',
      attack: damageLaneResult(15),
      description: DAMAGE_15_DESCRIPTION,
      defenderHp: HEAL_BASE_HP + 4,
    },
    {
      title: 'damage lane 1−4: max(0) floor, null heal result → no HP-suffix line, defenderHp null',
      attack: damageLaneResult(1),
      nullHeal: true,
      description:
        DAMAGE_HEADER +
        'Original damage: 1<br/>Reduced damage: <b>0</b><br/>Healed Goblin for 1 HP.',
      defenderHp: null,
    },
    {
      title: 'applied response survives a rejected generic-tail log write',
      attack: damageLaneResult(15),
      rejectLog: true,
      description: DAMAGE_15_DESCRIPTION,
      defenderHp: HEAL_BASE_HP + 4,
    },
  ];

  it.each(CONTENT_CASES)('$title', async (c) => {
    damageRollback.findLastAttack.mockResolvedValue(c.attack);
    if (c.nullHeal) applyHealing.applyHealingToTarget.mockReturnValue(null);
    if (c.rejectLog) {
      logService.addEntry.mockImplementation(() => Promise.reject(new Error('log offline')));
    }

    const result = await handle(makeCuttingWordsAction(), makeBardStats(), campaignName, mapName);

    // Full-shape popup via the REAL builder: envelope, automation echo, exact
    // description literal, and the presence/value of the defenderHp key.
    expect(result).toEqual(popupFor(c.description, c.defenderHp));

    // Canonical dice lane: exactly one d6 roll for the level-3 die size,
    // never the second-d20 lane.
    expect(diceRoller.rollDie.mock.calls).toEqual([[6]]);
    expect(diceRoller.rollD20).not.toHaveBeenCalled();

    // Gate + dispatch each read the last attack once (two-call census).
    expect(damageRollback.findLastAttack.mock.calls).toEqual([[campaignName], [campaignName]]);

    // Every applied leg here heals exactly once; the clamp makes the pinned
    // prose/defenderHp literals prove the AMOUNT, this proves the COUNT.
    expect(applyHealing.applyHealingToTarget).toHaveBeenCalledTimes(1);

    // Generic ability_use tail: full-array census = times(1) detector; the
    // description mirrors the popup literal; survives the rejecting leg.
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, tailRow(c.description)]]);
  });

  // Owner ruling 1.5 (2026-12-21, Theme-1 die family — NEW pins): the die is
  // read DUAL-KEY per ruleset (2024 flat bardic_die / 5e
  // class_specific.bardic_inspiration_die) and VALIDATE-FIRST — the
  // fabricated `|| 6` is DELETED. The 5e Lore rows' bardic_inspiration_die
  // debuffExpression routes through this lane, so the 5e key must resolve to
  // the DATA's die byte-exact; an absent/corrupt die refuses loudly (the
  // corrupt-latch face's shape: popup, NO refusal row — a missing/corrupt die
  // is NOT an already-used row) with zero spend, zero stamp, zero rows.
  it('rolls the 5e class_specific die byte-exact (dual-key read)', async () => {
    damageRollback.findLastAttack.mockResolvedValue(damageLaneResult(15));
    const stats = makeBardStats();
    stats.class = { name: 'Bard', class_levels: [{ level: 3, class_specific: { bardic_inspiration_die: 10 } }] };

    const result = await handle(makeCuttingWordsAction(), stats, campaignName, mapName);

    expect(diceRoller.rollDie.mock.calls).toEqual([[10]]);
    expect(result.payload.description).toContain('Bardic Inspiration die: 1d10');
  });

  it.each([
    ['the level-matching entry has no die keys', [{ level: 1 }, { level: 2 }, { level: 3 }], undefined],
    ['the flat bardic_die is a corrupt 0', [{ level: 3, bardic_die: 0 }], 0],
    ['the 5e class_specific die is non-numeric', [{ level: 3, class_specific: { bardic_inspiration_die: 'abc' } }], 'abc'],
    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
    // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
    // isFinite (the finite-and-positive contract admitted it before).
    ['the flat bardic_die is a FRACTIONAL 1.5', [{ level: 3, bardic_die: 1.5 }], 1.5],
  ])('refuses loudly with zero writes when %s', async (_label, classLevels, rawDie) => {
    damageRollback.findLastAttack.mockResolvedValue(damageLaneResult(15));
    const stats = makeBardStats();
    stats.class = { name: 'Bard', class_levels: classLevels };
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(makeCuttingWordsAction(), stats, campaignName, mapName);

      expect(result).toEqual(popupFor('Cutting Words could not be used — its stored Bardic Inspiration die is missing or corrupt. Nothing was spent.', undefined));
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[reactionDebuffHandler] Refusing Cutting Words — Bardic Inspiration die is missing or corrupt:',
        playerName, rawDie,
      );
      expect(diceRoller.rollDie).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeObject).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('bardic budget exhausted (no uses_expression): front-door refusal via the tracked bardic channel, one 2-arg read, refusal row logged', async () => {
    // Only octet path exercising the no-uses_expression bardicUsesMax budget
    // (earlyExits owns the uses_expression-channel refusal copy; uses.test.js
    // the stamp side). Stored current 0 ⇒ handle() returns BEFORE
    // getCombatContext/dispatch — the ordered read census proves nothing
    // downstream of the front door ran (no latch/marker reads, no spend).
    useRuntimeState.getRuntimeValue.mockReturnValue(0);

    const result = await handle(makeCuttingWordsAction(), makeBardStats(), campaignName, mapName);

    expect(result).toEqual(popupFor('Cutting Words has no uses remaining. Recharges on a Long Rest.'));
    // Ordered EXACT-arity read census (:418 passes 2 args): the single budget
    // read on the tracked bardic key is all that ran.
    expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([[playerName, 'bardicInspirationUses']]);
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    // W13=G12c promotion (G11-b list): one refusal row before the popup.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'cutting_words_refused',
      reason: 'no_uses_remaining',
      description: 'Cutting Words refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
    }));
  });
});
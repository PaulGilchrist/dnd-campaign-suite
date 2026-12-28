// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — CLA-071: Cutting Words reaction-latch lane over
// reactionDebuffHandler.js (default/bardic route: handleBardicRoll →
// bardicRangeRefusal → gateBardicReaction / bardicAttackIdentity /
// buildBardicStampPatch → §39 bake-before-dispatch (skipSync=true) +
// flush-after-dispatch; automation/index.js `reaction_debuff` → handle →
// DEFAULT_EFFECT_ROUTE). This file owns: the once-per-round Reaction latch
// (_Cutting_Words_usedRound), the per-attack-instance marker
// (_Cutting_Words_appliedAttack, timestamp identity AND the no-timestamp fallback
// `d20:{d20}+{bonus}:{attacker}` — pinned NOWHERE else in the octet), the bardic
// out-of-range refusal (routes through bardicRefuse: exactly one
// cutting_words_refused row with the fleet 'out_of_range' reason token), the
// later-round + stale-marker RELEASE semantics (the only applied-leg pin of the
// bardic range-PASS leg), and the exact-arg rollback-heal complements to
// .cuttingWords.test.js's prose pins.
//
// Family seam map (nine lanes over reactionDebuffHandler.js; full map in
// .attacksVsAlly.test.js header). Not restated here:
//  - .defaultPath.test.js: the gate's no_defender leg + the no-recent-roll
//    gates, AND the unset-latch fires-and-stamps baseline — its G2_PASS_CASES
//    pin the full bake→flush census on an unset latch, which is what proves the
//    null-leg finite claim behaviorally; NOT re-pinned here;
//  - .uses.test.js: exact-array budget censuses around the stamp (uses keys,
//    zero double-spend); its stamp values ride a round-1 identity — the
//    later-round + stale-marker release semantics are owned HERE;
//  - .cuttingWords.test.js: popup prose composition + defenderHp surfacing +
//    the single generic ability_use tail row (this file pins only the tail ROW
//    CLASS + COUNT); .earlyExits owns front-door exits; the
//    branchesOfTheTree/wardingFlare lanes own their OWN latch NaN gates — this
//    file pins the bardic-lane gateBardicReaction corrupt face only.
//
// Arity census (family rec #1877): the SOURCE reads latch/marker with
// getRuntimeValue(playerName, key, campaignName) while the uses reads pass
// 2 args — and the REAL signature (hooks/runtime/useRuntimeState.js) is
// (characterKey, propertyName), so the 3rd arg is silently ignored (reported).
// The (charKey, key)-keyed store router ignores arity, so every leg ALSO pins
// the ordered EXACT getRuntimeValue mock.calls arrays: the campaignName
// asymmetry and the gate-ORDER zero-read pins (reaction_spent short-circuits
// BEFORE the marker read; the range refusal short-circuits BEFORE findLastAttack
// and both latch reads) are locked bytes.
//
// Deterministic: FROZEN Date.now in beforeEach (bake/flush/marker/log rows and
// the full refusal-log envelope pinned exact); vi.resetAllMocks + ALL lane
// defaults re-installed every test; infoPopup is the REAL dependency-free
// builder; applyHealingToTarget is an ARG-DERIVED sync clamp (newHp =
// HEAL_BASE + amount, actualHeal = amount) so a wrong-amount call surfaces in
// defenderHp; BI face seed-pinned through the canonical diceRoller lane
// (fix#169, face 4); rejecting-addEntry survivor leg proves the refusal
// response outlives a dead log channel.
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

// Canonical dice lane mock (fix#169 recipe): the BI die arrives via diceRoller,
// never raw Math.random — latch/marker/stamp assertions are die-numeral-free.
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
const playerName = 'CuttingWordsBard';
const attackerName = 'Bandit 1';
const defenderName = 'HeroesFeastBard';
const ATTACK_TS = 1234567890;
const FROZEN_NOW = 1735689600000;
const BI_FACE = 4;
const HEAL_BASE_HP = 157;

// Latch-store defaults: 5/5 BI uses, latch + marker clear. Tests merge seeds.
const LATCH_STORE_DEFAULTS = {
  [`${playerName}.bardicInspirationUses`]: 5,
};

function makeBardStats(overrides = {}) {
  return {
    name: playerName,
    proficiency: 2,
    level: 20,
    class: {
      name: 'Bard',
      class_levels: [
        { level: 3, bardic_die: 6 },
        { level: 20, bardic_die: 12 },
      ],
    },
    abilities: [{ name: 'Charisma', bonus: 5 }],
    characterAdvancement: [],
    _trackedResources: {
      bardicInspirationUses: { current: 5, max: 5 },
    },
    ...overrides,
  };
}

function makeCuttingWordsAction() {
  return {
    name: 'Cutting Words',
    automation: {
      type: 'reaction_debuff',
      trigger: 'damage_ability_check_or_attack_roll_within_60ft',
      debuffExpression: 'bardic_inspiration_die',
      subtractive: true,
      range: '60 ft',
      casting_time: '1 reaction',
    },
  };
}

// (charKey, key)-keyed router (family idiom): never a positional chain, so
// added internal reads cannot shift these values — the exact mock.calls arrays
// in each leg carry the arity/order truth instead.
function seedRuntimeStore(seed = {}) {
  const store = { ...LATCH_STORE_DEFAULTS, ...seed };
  useRuntimeState.getRuntimeValue.mockImplementation(
    (charKey, key) => store[`${charKey}.${key}`]
  );
}

// Damage-lane trigger (damageTypes non-empty ⇒ gate.isDamageLane): d20 17+3 vs
// AC 13 hit, 6 slashing on HeroesFeastBard. timestamp null exercises the
// identity fallback (the key must be present-null, not dropped).
function damageLaneResult({ timestamp = ATTACK_TS } = {}) {
  return {
    attackEvent: { d20: 17, bonus: 3, targetName: defenderName, targetAc: 13, hit: true, timestamp },
    attackerName,
    targetName: defenderName,
    primaryDamage: 6,
    secondaryDamage: 0,
    totalDamage: 6,
    damageTypes: ['Slashing'],
  };
}

const popupFor = (description) => ({
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: 'Cutting Words',
    description,
    automation: makeCuttingWordsAction().automation,
  },
});

const ROUND_SPENT_MSG =
  'Cutting Words has already been used this round — a Reaction can only be taken once per round. It re-arms when the next round begins.';
const ROLL_APPLIED_MSG =
  'Cutting Words has already been applied to this roll — one trigger roll can only be subtracted once. Nothing spent.';

describe('CLA-071: Cutting Words — reaction latch', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);

    // All lane defaults re-installed EVERY test (no impl residue).
    seedRuntimeStore();
    useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    useRuntimeState.setRuntimeObject.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    damageUtils.getCombatContext.mockResolvedValue({ round: 1 });
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: attackerName } });
    targetResolver.resolveMapPositions.mockResolvedValue(null); // range-skip default
    rangeCheck.isWithinRange.mockResolvedValue(true);
    // The bardic range face parses through rangeToFeet (resolveBardicRangeFeet,
    // validate-first before bardicRangeRefusal) — install a FAITHFUL scalar-band
    // parse (the real rangeToFeet is pure; its own lane owns it — '60 ft' → 60,
    // '60_ft' → 60, garbage/non-string → null = the resolver's corrupt face). A
    // bare vi.fn() here would hand the resolver undefined and silently refuse
    // every healthy leg.
    rangeValidation.rangeToFeet.mockImplementation((range) => {
      if (typeof range === 'number') return range;
      if (!range || typeof range !== 'string') return null;
      const match = range.toLowerCase().trim().replace(/_/g, ' ').match(/^(-?\d+(?:\.\d+)?)\s*(feet|foot|ft\.?)?$/);
      return match ? parseFloat(match[1]) : null;
    });
    damageRollback.findLastAttack.mockResolvedValue({
      attackEvent: null,
      attackerName: null,
      targetName: null,
      primaryDamage: 0,
      secondaryDamage: 0,
      totalDamage: 0,
      damageTypes: [],
    });
    // ARG-DERIVED sync clamp (source seam is unawaited — mockReturnValue shape):
    // a wrong heal amount now shifts defenderHp instead of hiding behind a
    // hardcoded return that happens to match the fixture.
    applyHealing.applyHealingToTarget.mockImplementation((cs, name, amount) => ({
      newHp: HEAL_BASE_HP + amount,
      actualHeal: amount,
    }));
    // Seed pin (fix#169): BI face 4; rollD20 belongs to other routes' lanes.
    diceRoller.rollDie.mockReturnValue(BI_FACE);
    diceRoller.rollD20.mockReturnValue(10);
  });

  const REFUSAL_CASES = [
    {
      title: 'round latch equal: refuses, marker never read, reason reaction_spent',
      seed: { [`${playerName}._Cutting_Words_usedRound`]: { round: 1, activeCreature: playerName } },
      round: 1,
      attack: damageLaneResult(),
      description: ROUND_SPENT_MSG,
      reason: 'reaction_spent',
      // gate-ORDER zero-read pin: latch hit short-circuits BEFORE the marker read.
      expectedReads: [
        [playerName, 'bardicInspirationUses'],
        [playerName, '_Cutting_Words_usedRound', campaignName],
      ],
      findLastAttackCalls: 1,
    },
    {
      title: 'marker equals the timestamp identity: refuses, reason attack_already_debuffed',
      seed: { [`${playerName}._Cutting_Words_appliedAttack`]: String(ATTACK_TS) },
      round: 2,
      attack: damageLaneResult({ timestamp: ATTACK_TS }),
      description: ROLL_APPLIED_MSG,
      reason: 'attack_already_debuffed',
      expectedReads: [
        [playerName, 'bardicInspirationUses'],
        [playerName, '_Cutting_Words_usedRound', campaignName],
        [playerName, '_Cutting_Words_appliedAttack', campaignName],
      ],
      findLastAttackCalls: 1,
    },
    {
      title: 'marker equals the no-timestamp fallback identity d20:17+3:Bandit 1: refuses',
      seed: { [`${playerName}._Cutting_Words_appliedAttack`]: 'd20:17+3:Bandit 1' },
      round: 2,
      attack: damageLaneResult({ timestamp: null }),
      description: ROLL_APPLIED_MSG,
      reason: 'attack_already_debuffed',
      expectedReads: [
        [playerName, 'bardicInspirationUses'],
        [playerName, '_Cutting_Words_usedRound', campaignName],
        [playerName, '_Cutting_Words_appliedAttack', campaignName],
      ],
      findLastAttackCalls: 1,
    },
    {
      title: 'out of range: refuses before findLastAttack and both latch reads, one cutting_words_refused row (reason out_of_range)',
      seed: {},
      round: 1,
      attack: null, // never reached — zero-read pin below proves it
      positions: { attackerPos: { gridX: 1, gridY: 1 }, targetPos: { gridX: 9, gridY: 9 } },
      inRange: false,
      description: 'Bandit 1 is out of range.',
      reason: 'out_of_range', // fleet token (branches lane / countercharmHandler census)
      expectedReads: [[playerName, 'bardicInspirationUses']],
      rangeCalls: [[playerName, attackerName, 60]], // '60 ft' → rangeToFeet 60 + range checked vs attacker
      findLastAttackCalls: 0,
    },
    {
      title: 'refusal response survives a rejected refusal-log write',
      seed: { [`${playerName}._Cutting_Words_usedRound`]: { round: 1, activeCreature: playerName } },
      round: 1,
      attack: damageLaneResult(),
      description: ROUND_SPENT_MSG,
      reason: 'reaction_spent',
      rejectLog: true,
      expectedReads: [
        [playerName, 'bardicInspirationUses'],
        [playerName, '_Cutting_Words_usedRound', campaignName],
      ],
      findLastAttackCalls: 1,
    },
  ];

  it.each(REFUSAL_CASES)('$title', async (c) => {
    seedRuntimeStore(c.seed);
    damageUtils.getCombatContext.mockResolvedValue({ round: c.round });
    if (c.attack) damageRollback.findLastAttack.mockResolvedValue(c.attack);
    if (c.positions) targetResolver.resolveMapPositions.mockResolvedValue(c.positions);
    if (c.inRange !== undefined) rangeCheck.isWithinRange.mockResolvedValue(c.inRange);
    if (c.rejectLog) {
      logService.addEntry.mockImplementation(() => Promise.reject(new Error('log offline')));
    }

    const action = makeCuttingWordsAction();
    const result = await handle(action, makeBardStats(), campaignName, mapName);

    // REAL infoPopup envelope: exact-shape also proves no defenderHp leak.
    expect(result).toEqual(popupFor(c.description));
    // Full-array refusal-log census under the frozen clock (strongest form: every
    // leg — range included — logs exactly one cutting_words_refused row).
    expect(logService.addEntry.mock.calls).toEqual(c.reason ? [[campaignName, {
      type: 'automation',
      characterName: playerName,
      automationType: 'cutting_words_refused',
      name: 'Cutting Words',
      description: c.description,
      reason: c.reason,
      timestamp: FROZEN_NOW,
    }]] : []);
    expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual(c.expectedReads);
    // Every leg carries an active map ⇒ the one 3-arg lookup runs.
    expect(targetResolver.resolveMapPositions.mock.calls).toEqual([[campaignName, mapName, playerName]]);
    expect(rangeCheck.isWithinRange.mock.calls).toEqual(c.rangeCalls ?? []);
    expect(damageRollback.findLastAttack.mock.calls).toEqual(
      Array.from({ length: c.findLastAttackCalls }, () => [campaignName])
    );
    // Zero spend, zero stamp, zero heal, zero dice — nothing bought the refusal.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(diceRoller.rollDie).not.toHaveBeenCalled();
  });

  it('releases on a fresh attack in a later round past a stale mismatched marker: range-gate reads, ordered bake→flush commit census, exact heal args', async () => {
    const staleIdentity = '9999999999'; // marker present but ≠ current identity ⇒ must NOT refuse
    seedRuntimeStore({
      [`${playerName}._Cutting_Words_usedRound`]: { round: 1, activeCreature: playerName },
      [`${playerName}._Cutting_Words_appliedAttack`]: staleIdentity,
    });
    const combatSummary = { round: 3 };
    damageUtils.getCombatContext.mockResolvedValue(combatSummary);
    const newTs = ATTACK_TS + 60000;
    damageRollback.findLastAttack.mockResolvedValue(damageLaneResult({ timestamp: newTs }));
    targetResolver.resolveMapPositions.mockResolvedValue({
      attackerPos: { gridX: 1, gridY: 1 },
      targetPos: { gridX: 2, gridY: 2 },
    });

    const action = makeCuttingWordsAction();
    const result = await handle(action, makeBardStats(), campaignName, mapName);

    // 3-arg map lookup (campaignName, mapName, playerName) — the fleet-canonical
    // shape — then range vs the attacker.
    expect(targetResolver.resolveMapPositions.mock.calls).toEqual([[campaignName, mapName, playerName]]);
    expect(rangeCheck.isWithinRange.mock.calls).toEqual([[playerName, attackerName, 60]]);
    // Ordered read census: budget probe (2-arg) → latch (3-arg) → mismatched
    // marker (3-arg) → buildBardicStampPatch's budget re-read (2-arg).
    expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([
      [playerName, 'bardicInspirationUses'],
      [playerName, '_Cutting_Words_usedRound', campaignName],
      [playerName, '_Cutting_Words_appliedAttack', campaignName],
      [playerName, 'bardicInspirationUses'],
    ]);
    // §39 ordered exact-array two-write census: store-only bake BEFORE dispatch
    // carrying the NEW round + identity + spend, then awaited flush with
    // byte-identical economy keys + frozen flushTs.
    const stamp = {
      _Cutting_Words_usedRound: { round: 3, activeCreature: playerName },
      _Cutting_Words_appliedAttack: String(newTs),
      bardicInspirationUses: 4,
    };
    expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([
      [playerName, stamp, campaignName, true],
      [playerName, { ...stamp, _Cutting_Words_flushTs: FROZEN_NOW }, campaignName],
    ]);
    // preSpent route: post-route spendUse never fires (no double-spend).
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    // Damage lane: 6 − max(0, 6−4) = 4 healed, campaignName threaded.
    expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([
      [combatSummary, defenderName, 6 - Math.max(0, 6 - BI_FACE), campaignName],
    ]);
    // Level-20 ladder entry ⇒ the d12 SIZE flows through the canonical dice
    // lane (exact-arg; .cuttingWords.test.js pins the level-3 d6 face).
    expect(diceRoller.rollDie.mock.calls).toEqual([[12]]);
    expect(diceRoller.rollD20).not.toHaveBeenCalled(); // the second-d20 sim is other routes
    // Envelope + clamp round-trip: newHp surfaced is HEAL_BASE + the REAL amount
    // (prose + defenderHp wording owned by .cuttingWords.test.js).
    expect(result).toEqual({
      ...popupFor(expect.any(String)),
      defenderHp: HEAL_BASE_HP + 4,
      resolved: true, // ledger #21 Design I — applied leg (committed use); resolution-leg pin
    });
    // Exactly ONE log row — the generic ability_use tail with the reaction
    // stamps (full-array census = times(1) detector AND row-class detector: a
    // cutting_words_refused row leaking onto the success path fails here).
    // Prose composition is .cuttingWords.test.js's ownership (any(String)).
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, {
      type: 'ability_use',
      characterName: playerName,
      abilityName: 'Cutting Words',
      description: expect.any(String),
      targetName: attackerName,
      timestamp: FROZEN_NOW,
    }]]);
  });

  it('threads the combat summary, defender, full damage and campaignName through the hit-to-miss rollback heal', async () => {
    // Attack-roll lane (no damageTypes, totalDamage 0): 14+3=17 vs AC 17 hit;
    // BI 4 ⇒ 10+3=13 < 17 turns it to a MISS ⇒ heal reversal fires.
    const combatSummary = { round: 1 };
    damageUtils.getCombatContext.mockResolvedValue(combatSummary);
    damageRollback.findLastAttack.mockResolvedValue({
      attackEvent: { d20: 14, bonus: 3, targetName: defenderName, targetAc: 17, hit: true, timestamp: ATTACK_TS },
      attackerName,
      targetName: defenderName,
      primaryDamage: 10,
      secondaryDamage: 0,
      totalDamage: 0,
      damageTypes: [],
    });

    await handle(makeCuttingWordsAction(), makeBardStats(), campaignName, mapName);

    // Exact-arg complement to .cuttingWords.test.js's prose-only hit→miss test:
    // (combatSummary, defender, 10, campaignName) via reverseHitDamage.
    expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([
      [combatSummary, defenderName, 10, campaignName],
    ]);
  });

  // fixpass#849 census F1 — ROUND-LATCH FAMILY FIX WAVE BATCH B: the
  // corrupt-latch NaN gate. Non-record faces and corrupt-.round records are
  // BOTH corrupt under the canonical { round, activeCreature } shape — the
  // guard must fail closed (popup refusal, zero rows, zero spend) instead of
  // answering "not used" and subtracting the bardic bonus again in the same
  // round. The corrupt face is never repaired or overwritten.
  it('round-latch NaN gate: a corrupt latch fails closed — no spend, no stamp, no refusal row, one loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const face of ['Cutting Words', 1, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
        // Corrupt latch face only; the uses budget rides LATCH_STORE_DEFAULTS.
        const latchSeed = { [`${playerName}._Cutting_Words_usedRound`]: face };
        seedRuntimeStore(latchSeed);
        damageRollback.findLastAttack.mockResolvedValue(damageLaneResult());
        errSpy.mockClear();

        const result = await handle(makeCuttingWordsAction(), makeBardStats(), campaignName, mapName);

        expect(result).toEqual(popupFor('Cutting Words could not be used — its stored round latch is invalid. Nothing was spent.'));
        expect(logService.addEntry.mock.calls).toEqual([]); // no refusal row, no tail row
        expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
        expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
        expect(diceRoller.rollDie).not.toHaveBeenCalled();
        expect(latchSeed[`${playerName}._Cutting_Words_usedRound`]).toBe(face); // never repaired or overwritten
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  // Class A (ADJUDICATION BATCH 2026-12-27 item #1): the retired
  // `auto.range ? parseInt(...) || 60 : 60` DOUBLE tail inside
  // bardicRangeRefusal is GONE — every healthy producer authors the range
  // (classes.json Cutting Words "60 ft", both rulesets), so a
  // missing/unparseable face is corrupt-only: loud console.error + this
  // lane's refusal face (the 'range_missing' machine token — the
  // attacksVsAlly #1141 corrupt-range twin REUSED, same face semantics),
  // ZERO fabricated writes (the stamp never bakes — "Nothing was spent." is
  // true pre-spend). The gate consumes the validated face
  // (resolveBardicRangeFeet, validate-first BEFORE the range gate — the
  // #1141 placement law). The blank-'   ' face is NOT tabled: it takes the
  // same `text == null` branch as undefined (the attacksVsAlly #1141 twin).
  describe('corrupt range face — loud refusal, zero fabricated writes (2026-12-27 adjudication batch item #1)', () => {
    it.each([
      { title: 'no range declared', override: { range: undefined } },
      { title: 'unparseable range', override: { range: 'somewhere' } },
    ])('refuses with popup + range_missing row and commits nothing — $title', async ({ override }) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Cutting Words', automation: { ...makeCuttingWordsAction().automation, ...override } };
      try {
        const result = await handle(action, makeBardStats(), campaignName, mapName);

        // Full-shape popup via the REAL builder (the automation echo carries
        // the corrupt face).
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Cutting Words',
            description: 'Cutting Words could not be used — its automation block carries no usable range. Nothing was spent.',
            automation: action.automation,
          },
        });

        // Loud developer face — the corrupt row is named in the console.error.
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[reactionDebuffHandler] Refusing Cutting Words — automation block carries no usable range; corrupt row, zero writes (never fabricate):',
          action.automation,
        );

        // The refusal row (this lane's bardicRefuse canon), full-shape under
        // the frozen clock — the 'range_missing' token, NOT out_of_range.
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
          type: 'automation',
          characterName: playerName,
          automationType: 'cutting_words_refused',
          name: 'Cutting Words',
          description: 'Cutting Words could not be used — its automation block carries no usable range. Nothing was spent.',
          reason: 'range_missing',
          timestamp: FROZEN_NOW,
        });

        // ZERO fabricated writes — the stamp, the spend, the dice and the heal
        // all stay untouched (the retired `: 60` tail would have sailed these
        // legs through on a fabricated 60-ft gate).
        expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
        expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
        expect(diceRoller.rollDie).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();

        // Gate ORDER: the guard sits AFTER the target gate (resolveTarget ran)
        // and BEFORE the position/range channels + findLastAttack — the
        // corrupt face never reaches the fabricated gate.
        expect(targetResolver.resolveTarget).toHaveBeenCalledTimes(1);
        expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
        expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
        expect(damageRollback.findLastAttack).not.toHaveBeenCalled();
        // The front-door budget probe is the only store read.
        expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([[playerName, 'bardicInspirationUses']]);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });
});

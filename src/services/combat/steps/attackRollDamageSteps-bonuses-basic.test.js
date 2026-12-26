// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// attackRollDamageSteps basic-bonus lane: owns the three calc steps composed by
// attackRollDamageSteps.js — twoWeaponFighting, targetEffects, superiorityDieBonuses.
// Names, index order, and the subscribe/emit chain are pinned by attackRollDamageSteps.test.js
// (golden census); generic modal/oncePerTurn/uses/stamp guards are CANON in
// attackRollDamageSteps-automationBonuses.test.js (#1029/#2208) — not duplicated here.
// Steps are looked up by NAME (decoy: a builder-swap positional mutant still runs the
// named contract here and dies in the sibling census). Family CANON (#2205-#2208):
// argument-keyed stateful strict store fake that THROWS on unknown owner/key/campaign
// bytes — getRuntimeValue is 2-param in prod; superiority's ignored 3rd campaignName arg
// is a documented quirk, so the fake pins its observed bytes but never isolates on it.
// Exact bytes hand-derived once (#815/#710); deterministic dice stub follows #1026
// (NdM → each die floor(M/2)+1: 1d4→3, 1d6→4); exact full-acc toEqual never range-only
// (#829/#953/#973); every guard is a latch-falsifier with zero-writes pins (#934/#1029);
// labels distinguishable-bytes (#1022); honest titles (#910); falsifiable (#842);
// no wall-clock (#app). No disk fixtures: these steps read no public/data rules files.
//
// test map (17→13 consolidation: t6/t6b/t6c's targetEffects refusal faces are ONE
// parameterized table — five corrupt-label inputs into one resolver with one refusal
// shape; t12/t13's superiority refusal faces likewise; t8 + the S252 F1 sticky ride
// ONE isMelee gate census — both melee-only keys fold/clear on their own keys in one
// run):
// t1 all three conditions in one table; t2 TWF guard-arm table ×7 + zero-writes;
// t3 TWF gain exact full-acc; t4 targetEffects guard table ×3 + BOTH write lanes silent;
// t5 targetEffects label-ladder incl. expressionless drop leg + null-roll skip leg, exact
// full-acc + exact consumed-clear write; t5b crit face (#B2-1 fleet-rider-crit:
// rollExpressionDoubled + 1d4*2 marker, single-set rolls); t6 EVERY unresolvable-label
// rider face refuses loud — zero dice, zero formula bytes, rider stays in the bucket
// (the fabricated same_as_weapon rung retired, #1249 S131 per B5-13);
// t7 superiority consume-all exact acc + exact 8-writes (#786); t8 lunge + declared-
// maneuver melee/unarmed gate pair; t9 zero-value falsifier; t10 commanderStrike
// default-label fallback vs t7's verbatim source stamp; t11 typeless-attack
// per-source granularity (context-type stickies refuse ARMED + CS folds its own
// label); t12 EVERY unresolvable attack-row label face refuses loud — zero writes,
// sticky armed (#1161 S93).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../../dice/diceRoller.js', () => ({
  // Deterministic stub (#1026): NdM → each die floor(M/2)+1. Unparseable → null (skip).
  rollExpression: vi.fn((formula) => {
    if (!formula || formula === '0') return null;
    const baseFormula = formula.replace(/\s*\[.*?\]\s*/g, '').trim();
    if (!baseFormula) return null;
    const match = baseFormula.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (match) {
      const count = parseInt(match[1], 10);
      const sides = parseInt(match[2], 10);
      const modStr = match[3] ? parseInt(match[3], 10) : 0;
      const rolls = Array(count).fill(Math.floor(sides / 2) + 1);
      const total = rolls.reduce((s, r) => s + r, 0) + modStr;
      return { total, rolls, modifier: modStr };
    }
    const numMatch = baseFormula.match(/^(\d+)$/);
    if (numMatch) {
      const val = parseInt(numMatch[1], 10);
      return { total: val, rolls: [val], modifier: 0 };
    }
    return null;
  }),
  // Used by this lane's siblings' handlers (rollBaseDamage/sneak) AND the
  // targetEffects crit face (t5b — owner ruling 2026-12-20 [B2-1 fleet-rider-crit]).
  rollExpressionDoubled: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
  loadCombatSummary: vi.fn(() => Promise.resolve({ lastAttack: {} })),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  // Strict argument-keyed store installed in beforeEach (#2205 CANON); these
  // defaults only keep OTHER lane files' module graphs assembling inertly.
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
  hasTwoWeaponFighting: vi.fn(() => false),
  collectWeaponMastery: vi.fn(),
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getAttackRiderOptions: vi.fn(() => Promise.resolve([])),
  getAttackRiderOptionsByContext: vi.fn(() => Promise.resolve([])),
}));

vi.mock('../../combat/auras/bardicInspirationState.js', () => ({
  hasBardicInspirationOffense: vi.fn(() => false),
  getBardicInspirationDieSize: vi.fn(() => null),
}));

vi.mock('../../automation/common/buffToggle.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { guid: () => 'test-guid-123' },
}));

vi.mock('./features/index.js', () => ({
  featureModules: [],
}));

vi.mock('../../automation/handlers/combat/weaponMasteryHandler.js', () => ({
  applyMasteryEffect: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 3),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(() => ({ promptId: 'test-prompt-id', promise: Promise.resolve({ success: true }) })),
}));

// ── Imports ──────────────────────────────────────────────────────

const { buildAttackRollDamageSteps } = await import('./attackRollDamageSteps.js');
const { hasTwoWeaponFighting } = await import('../../combat/automation/automationService.js');
const { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } = await import('../../../hooks/runtime/useRuntimeState.js');
const { rollExpression, rollExpressionDoubled } = await import('../../dice/diceRoller.js');

// ── Helpers ───────────────────────────────────────────────────────

function makeCtx(overrides = {}) {
  return {
    attack: {},
    playerStats: {
      name: 'TestChar',
      abilities: [{ name: 'Strength', bonus: 3 }],
      automation: { actions: [], passives: [] },
      level: 5,
      proficiency: 3,
    },
    proceedWithDamage: vi.fn(),
    campaignName: 'test-campaign',
    ...overrides,
  };
}

// Strict argument-keyed store (#2205 CANON): every read/write must target a known
// (owner, key) or the fake THROWS — an owner-swap or key-typo mutant dies instead of
// silently reading another lane's value. Campaign bytes are pinned on writes; on reads
// the ignored 3rd campaignName arg (superiority passes it, prod getRuntimeValue is
// 2-param) must be absent or carry the observed 'test-campaign' bytes — never used to
// isolate rows (documented quirk). Unseeded known keys read null.
const STORE_KEYS = new Set([
  'campaign/targetEffects',
  'TestChar/feintingAttackDieValue',
  'TestChar/pendingRiposteDieValue',
  'TestChar/attackRiderDieValue',
  'TestChar/lungingAttackDieValue',
  // S252 F1: the declared-maneuver die (2014 Lunging Attack declaration lane)
  // — folded inside the same isMelee gate, its OWN key (the 2024 dash sticky's
  // persist envelope stays untouched — manifest MN-010).
  'TestChar/declaredManeuverDieValue',
  'TestChar/commanderStrikeBonus',
  'TestChar/commanderStrikeActive',
  'TestChar/commanderStrikeSource',
]);

let values;
function seed(owner, key, value) {
  const addr = `${owner}/${key}`;
  if (!STORE_KEYS.has(addr)) throw new Error(`seed target not in store schema: ${addr}`);
  values.set(addr, value);
}
function seedPending(pending) {
  for (const [key, value] of Object.entries(pending)) seed('TestChar', key, value);
}

// ── Tests ────────────────────────────────────────────────────────

describe('attackRollDamageSteps basic-bonus lane — twoWeaponFighting, targetEffects, superiorityDieBonuses', () => {
  let steps;
  let twf;
  let targetEffects;
  let superiority;

  beforeEach(() => {
    vi.resetAllMocks();
    values = new Map();
    getRuntimeValue.mockImplementation(function (owner, key, campaignName) {
      const addr = `${owner}/${key}`;
      if (!STORE_KEYS.has(addr)) throw new Error(`unexpected getRuntimeValue read: ${addr}`);
      if (campaignName !== undefined && campaignName !== 'test-campaign') {
        throw new Error(`getRuntimeValue ignored 3rd arg carried unexpected campaign bytes: ${campaignName}`);
      }
      return values.has(addr) ? values.get(addr) : null;
    });
    setRuntimeValue.mockImplementation((owner, key, value, campaignName) => {
      const addr = `${owner}/${key}`;
      if (!STORE_KEYS.has(addr)) throw new Error(`unexpected setRuntimeValue write: ${addr}`);
      if (campaignName !== 'test-campaign') {
        throw new Error(`setRuntimeValue campaign bytes ${campaignName} != 'test-campaign'`);
      }
      values.set(addr, value);
      return Promise.resolve({});
    });
    // Drain-to-evict: the emptied key is DELETEd (address-keyed store law).
    deleteRuntimeKey.mockImplementation((owner, key, campaignName) => {
      const addr = `${owner}/${key}`;
      if (!STORE_KEYS.has(addr)) throw new Error(`unexpected deleteRuntimeKey evict: ${addr}`);
      if (campaignName !== 'test-campaign') {
        throw new Error(`deleteRuntimeKey campaign bytes ${campaignName} != 'test-campaign'`);
      }
      values.delete(addr);
      return Promise.resolve({});
    });
    steps = buildAttackRollDamageSteps();
    // Name-keyed lookup: positional builder-swap decoy (order itself is the golden census's job).
    const byName = (name) => {
      const step = steps.find(s => s.name === name);
      if (!step) throw new Error(`step ${name} missing from composition`);
      return step;
    };
    twf = byName('twoWeaponFighting');
    targetEffects = byName('targetEffects');
    superiority = byName('superiorityDieBonuses');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('t1: conditions — twoWeaponFighting gates on bonus-action attack with playerStats; targetEffects and superiority always run', () => {
    expect(twf.condition(makeCtx({ isBonusActionAttack: true }))).toBe(true);
    expect(twf.condition(makeCtx({ isBonusActionAttack: false }))).toBe(false);
    expect(twf.condition(makeCtx())).toBeFalsy();
    expect(twf.condition(makeCtx({ isBonusActionAttack: true, playerStats: null }))).toBe(false);
    expect(targetEffects.condition({})).toBe(true);
    expect(targetEffects.condition({ attack: null })).toBe(true);
    expect(superiority.condition({})).toBe(true);
  });

  // t2: every early-return arm in one falsifiable table; the step authors NO runtime
  // writes on any path — zero-writes pin falsifies an unconditional-store variant (#934).
  it('t2: twoWeaponFighting adds nothing on every guard path and writes nothing', async () => {
    const light = { properties: ['Light'], abilityName: 'Dexterity' };
    const stats = (bonus) => ({ abilities: [{ name: 'Dexterity', bonus }] });
    const cases = [
      ['no two-weapon-fighting feature', false, { attack: light, playerStats: stats(3), formula: '1d6', total: 4, rolls: [1] }],
      ['weapon property is not Light', true, { attack: { ...light, properties: ['Finesse'] }, playerStats: stats(3), formula: '1d6', total: 4, rolls: [1] }],
      ['attack has no abilityName', true, { attack: { properties: ['Light'] }, playerStats: stats(3), formula: '1d6', total: 4, rolls: [1] }],
      ['ability modifier is 0', true, { attack: light, playerStats: stats(0), formula: '1d6', total: 4, rolls: [4] }],
      ['ability modifier is negative', true, { attack: light, playerStats: stats(-2), formula: '1d6', total: 4, rolls: [4] }],
      ['modifier already folded into formula (compact form)', true, { attack: light, playerStats: stats(3), formula: '1d8+3[Dexterity]', total: 11, rolls: [8] }],
      // run2#3482 regression face: the pipeline's OWN idiom is SPACED (` + N [Label]` —
      // the step's own :195 output, rollBaseDamage's Empowered-Evocation fold, sneakAttack).
      // A compact-only guard regex fails open here and APPENDS THE MODIFIER TWICE.
      ['modifier already folded into formula (spaced pipeline idiom)', true, { attack: light, playerStats: stats(3), formula: '1d8 + 3 [Dexterity]', total: 11, rolls: [8] }],
    ];

    for (const [label, hasFeature, overrides] of cases) {
      hasTwoWeaponFighting.mockReturnValue(hasFeature);
      const result = await twf.handler(makeCtx({ isBonusActionAttack: true, ...overrides }));
      expect(result.data, label).toEqual({});
    }
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('t3: twoWeaponFighting adds the +3 Dexterity modifier to off-hand damage once', async () => {
    hasTwoWeaponFighting.mockReturnValue(true);
    const ctx = makeCtx({
      isBonusActionAttack: true,
      attack: { properties: ['Light'], abilityName: 'Dexterity' },
      playerStats: { abilities: [{ name: 'Dexterity', bonus: 3 }] },
      formula: '1d6',
      total: 4,
      rolls: [1],
    });
    const result = await twf.handler(ctx);

    expect(result.data).toEqual({ formula: '1d6 + 3 [Dexterity]', total: 7, rolls: [1, 3] });
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // t4: guards return exact {} and short-circuit BEFORE the cleanup — BOTH write lanes
  // pinned silent (a removed guard would fall through to writeTargetEffectsBucket([]),
  // which DELETEs the emptied bucket rather than POSTing it).
  it('t4: targetEffects writes nothing when empty store, non-array store, or no damage_bonus entries', async () => {
    const cases = [
      ['empty store', null],
      ['non-array store', 'not-an-array'],
      ['store without damage_bonus entries', [{ effect: 'push', value: 5 }]],
    ];

    for (const [label, raw] of cases) {
      seed('campaign', 'targetEffects', raw);
      const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
      const result = await targetEffects.handler(ctx);
      expect(result.data, label).toEqual({});
    }
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(deleteRuntimeKey).not.toHaveBeenCalled();
  });

  it('t5: targetEffects appends rollable damage_bonus entries with exact labels, skips a null roll, and clears only damage_bonus entries', async () => {
    const push = { effect: 'push', value: 5 };
    seed('campaign', 'targetEffects', [
      { effect: 'damage_bonus', damageExpression: '1d4', label: 'Radiant Hex' },
      { effect: 'damage_bonus', damageExpression: '1d4', damageType: 'Cold' },
      { effect: 'damage_bonus', damageExpression: '1d4' },
      // damage_bonus WITHOUT an expression must never roll AND never survive the clear;
      // one WITH an unparseable expression rolls to null (stub contract) → skipped,
      // yet still consumed by the clear.
      { effect: 'damage_bonus' },
      { effect: 'damage_bonus', damageExpression: 'not-a-dice' },
      push,
    ]);

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3], attack: { damageType: 'Slashing' } });
    const result = await targetEffects.handler(ctx);

    // Label ladder: te.label verbatim > te.damageType lowered > attack damageType lowered.
    // Each 1d4 stubs to 3 (#1026): total 11+3+3+3 = 20.
    expect(result.data).toEqual({
      formula: '1d8+3 + 1d4 [Radiant Hex] + 1d4 [cold] + 1d4 [slashing]',
      total: 20,
      rolls: [8, 3, 3, 3, 3],
    });
    expect(setRuntimeValue.mock.calls).toEqual([['campaign', 'targetEffects', [push], 'test-campaign']]);
  });

  // t6: fixpass#1249 (S131 — item 21 self-adjudicated): the label ladder's fabricated
  // final rung RETIRES per B5-13 — a token is a DECLARATION, never a label. Every
  // unresolvable-label face (all legs absent — the old `|| 'same_as_weapon'` tail
  // fabricated the token HERE; the declared token on the effect OR the attack row;
  // the builder's '' absence idiom; a non-string corrupt type that TypeErrored the
  // old raw chain) receives the lane's loud per-rider refusal: zero formula bytes,
  // ZERO dice (validate-first, #1148 ordering), and the rider is NOT consumed — the
  // bucket POST carries it forward (a GM-placed die is never spent on a corrupt
  // face; no drain-to-evict on a refusal).
  // MUTANT: restore the tail → formula bytes return AND the riders drain; restore
  // the raw chain → the 42 face TypeErrors instead of refusing.
  it('t6: every unresolvable-label rider face refuses loud — zero dice, zero formula bytes, rider stays in the bucket', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cases = [
      ['all legs absent (the old fabricated-tail face)', { effect: 'damage_bonus', damageExpression: '1d6' }, {}],
      ['token on the effect damageType', { effect: 'damage_bonus', damageExpression: '1d6', damageType: 'same_as_weapon' }, {}],
      ['token on the attack row', { effect: 'damage_bonus', damageExpression: '1d6' }, { damageType: 'same_as_weapon' }],
      ["builder '' absence idiom", { effect: 'damage_bonus', damageExpression: '1d6', damageType: '' }, {}],
      ['non-string corrupt damageType', { effect: 'damage_bonus', damageExpression: '1d6', damageType: 42 }, {}],
    ];

    for (const [label, rider, attack] of cases) {
      seed('campaign', 'targetEffects', [rider]);
      setRuntimeValue.mockClear();
      const result = await targetEffects.handler(makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3], attack }));

      expect(result.data, label).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
      expect(setRuntimeValue.mock.calls, label).toEqual([['campaign', 'targetEffects', [rider], 'test-campaign']]);
      expect(deleteRuntimeKey, label).not.toHaveBeenCalled();
    }
    expect(rollExpression).not.toHaveBeenCalled(); // validate-first: zero dice on EVERY refusal
    expect(errSpy).toHaveBeenCalledTimes(5);
    for (const call of errSpy.mock.calls) expect(String(call[0])).toContain('same_as_weapon');
  });

  // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the GM manual damage_bonus die
  // joins the crit doubling — the #833 template shape (rollExpressionDoubled on the
  // crit face + `*2` marker on the appended group + single-set rolls; dice-only
  // doubling). t5/t6 pin the non-crit face; this pins the crit face.
  it('t5b: crit doubles the GM damage_bonus rider die — rollExpressionDoubled + 1d4*2 marker, single-set rolls', async () => {
    seed('campaign', 'targetEffects', [{ effect: 'damage_bonus', damageExpression: '1d4', label: 'Radiant Hex' }]);
    // #1026 stub discipline mirrors the rollExpression factory: 1d4 → 3; doubled
    // total = 2×3 = 6, rolls stay single-set [3].
    rollExpressionDoubled.mockReturnValue({ total: 6, rolls: [3], doubledRolls: [3, 3], modifier: 0 });

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3], attack: { damageType: 'Slashing' }, isCrit: true });
    const result = await targetEffects.handler(ctx);

    expect(rollExpressionDoubled).toHaveBeenCalledWith('1d4');
    expect(rollExpression).not.toHaveBeenCalled(); // the dispatcher gate is ctx.isCrit
    expect(result.data).toEqual({
      formula: '1d8+3 + 1d4*2 [Radiant Hex]',
      total: 17, // 11 + 2×3
      rolls: [8, 3, 3], // single set — the marker is display-only
    });
  });

  // t7: one call consumes ALL pending die stores in pipeline order with
  // distinguishable bytes (2,4,5,6,8,7) — labels lowered, plus the verbatim
  // Commander's Strike source stamp read BEFORE its clear (#1022/#786).
  // (The 'Bardic Inspiration' fold rode the deleted modal-rider's
  // bardicInspirationOffenseValue stash — offense now folds on the popup face.)
  // S252 F1: the declared-maneuver die (8) joined the isMelee census right
  // after the 2024 lunging sticky — the declaration lane's own key.
  it('t7: superiorityDieBonuses consumes every pending die in order, exact damage acc, then clears all eight store keys', async () => {
    seedPending({
      feintingAttackDieValue: 2,
      pendingRiposteDieValue: 4,
      attackRiderDieValue: 5,
      lungingAttackDieValue: 6,
      declaredManeuverDieValue: 8,
      commanderStrikeBonus: 7,
      commanderStrikeSource: "Commander's Fury",
    });

    const ctx = makeCtx({
      formula: '1d8+3',
      total: 11,
      rolls: [8, 3],
      attack: { weaponType: 'melee', damageType: 'Slashing' },
    });
    const result = await superiority.handler(ctx);

    expect(result.data).toEqual({
      formula: "1d8+3 + 2 [slashing] + 4 [slashing] + 5 [slashing] + 6 [slashing] + 8 [slashing] + 7 [Commander's Fury]",
      total: 43,
      rolls: [8, 3, 2, 4, 5, 6, 8, 7],
      isMeleeOrUnarmed: true,
    });
    expect(setRuntimeValue.mock.calls).toEqual([
      ['TestChar', 'feintingAttackDieValue', null, 'test-campaign'],
      ['TestChar', 'pendingRiposteDieValue', null, 'test-campaign'],
      ['TestChar', 'attackRiderDieValue', null, 'test-campaign'],
      ['TestChar', 'lungingAttackDieValue', null, 'test-campaign'],
      ['TestChar', 'declaredManeuverDieValue', null, 'test-campaign'],
      ['TestChar', 'commanderStrikeBonus', null, 'test-campaign'],
      ['TestChar', 'commanderStrikeActive', null, 'test-campaign'],
      ['TestChar', 'commanderStrikeSource', null, 'test-campaign'],
    ]);
  });

  // t8: the isMelee gate census — BOTH melee-only sticky keys (the 2024 lunging
  // sticky and the S252 F1 declared-maneuver die, whose own key never
  // cross-consumes the 2024 dash sticky — MN-010) ride the SAME gate: ranged
  // consumes NEITHER (zero writes, both stay armed); unarmed folds BOTH on their
  // OWN keys in consumption order, carrying the attack's own damage-type label.
  // MUTANT: drop the gate → ranged folds both dice; cross-consume → the exact
  // two-write array reddens.
  it('t8: lunging + declaredManeuver dice are consumed only for melee/unarmed — ranged consumes neither, unarmed folds both on their own keys', async () => {
    seed('TestChar', 'lungingAttackDieValue', 6);
    seed('TestChar', 'declaredManeuverDieValue', 8);

    const ranged = await superiority.handler(makeCtx({
      formula: '1d8+3', total: 11, rolls: [8, 3], attack: { weaponType: 'ranged', damageType: 'Slashing' },
    }));
    expect(ranged.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3], isMeleeOrUnarmed: false });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(values.get('TestChar/lungingAttackDieValue')).toBe(6);
    expect(values.get('TestChar/declaredManeuverDieValue')).toBe(8);

    setRuntimeValue.mockClear();
    const unarmed = await superiority.handler(makeCtx({
      formula: '1d8+3', total: 11, rolls: [8, 3], attack: { weaponType: 'unarmed', damageType: 'bludgeoning' },
    }));
    expect(unarmed.data).toEqual({
      formula: '1d8+3 + 6 [bludgeoning] + 8 [bludgeoning]',
      total: 25,
      rolls: [8, 3, 6, 8],
      isMeleeOrUnarmed: true,
    });
    expect(setRuntimeValue.mock.calls).toEqual([
      ['TestChar', 'lungingAttackDieValue', null, 'test-campaign'],
      ['TestChar', 'declaredManeuverDieValue', null, 'test-campaign'],
    ]);
  });

  it('t9: superiorityDieBonuses consumes nothing and writes nothing when every pending value is zero', async () => {
    seedPending({
      feintingAttackDieValue: 0,
      pendingRiposteDieValue: 0,
      attackRiderDieValue: 0,
      lungingAttackDieValue: 0,
      commanderStrikeBonus: 0,
    });

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3], attack: { weaponType: 'melee' } });
    const result = await superiority.handler(ctx);

    expect(result.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3], isMeleeOrUnarmed: true });
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // t10: discriminator vs t7 — there the source stamp was read; here it is absent,
  // so the fallback label must appear while only the CS trio is cleared.
  it('t10: commanderStrike folds with the default label when the source stamp is absent', async () => {
    seed('TestChar', 'commanderStrikeBonus', 7);

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    const result = await superiority.handler(ctx);

    expect(result.data).toEqual({
      formula: "1d8+3 + 7 [Commander's Strike]",
      total: 18,
      rolls: [8, 3, 7],
      isMeleeOrUnarmed: false,
    });
    expect(setRuntimeValue.mock.calls).toEqual([
      ['TestChar', 'commanderStrikeBonus', null, 'test-campaign'],
      ['TestChar', 'commanderStrikeActive', null, 'test-campaign'],
      ['TestChar', 'commanderStrikeSource', null, 'test-campaign'],
    ]);
  });

  // t11: fixpass#1161 (S93) — per-source granularity under a TYPELESS attack
  // row: the context-type stickies refuse PER-SOURCE (zero writes, sticky
  // stays ARMED, loud err naming each key + the token) WHILE the
  // commanderStrike labelKey source folds its OWN label honestly (the
  // consumer-1 twin of #1154's granularity pin — MN-003's label system is
  // untouched by the context-type refusal).
  // MUTANT: restore the `|| 'same_as_weapon'` tail → the formula reddens to
  // ' + 2 [same_as_weapon] + 3 [same_as_weapon] + 7 [...]' AND both stickies
  // are consumed on faces that must refuse.
  it('t11: typeless attack row — context-type stickies refuse per-source (zero writes, armed) while commanderStrike folds its own label', async () => {
    seedPending({
      feintingAttackDieValue: 2,
      attackRiderDieValue: 3,
      commanderStrikeBonus: 7,
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await superiority.handler(makeCtx({
      formula: '1d8+3', total: 11, rolls: [8, 3], attack: { weaponType: 'melee' },
    }));

    expect(result.data).toEqual({
      formula: "1d8+3 + 7 [Commander's Strike]",
      total: 18,
      rolls: [8, 3, 7],
      isMeleeOrUnarmed: true,
    });
    // The refused stickies stay ARMED (the die survives for the log-wrapper
    // consumer or the next attack) — only the CS trio is cleared.
    expect(values.get('TestChar/feintingAttackDieValue')).toBe(2);
    expect(values.get('TestChar/attackRiderDieValue')).toBe(3);
    expect(setRuntimeValue.mock.calls).toEqual([
      ['TestChar', 'commanderStrikeBonus', null, 'test-campaign'],
      ['TestChar', 'commanderStrikeActive', null, 'test-campaign'],
      ['TestChar', 'commanderStrikeSource', null, 'test-campaign'],
    ]);
    expect(errSpy).toHaveBeenCalledTimes(2);
    expect(String(errSpy.mock.calls[0][0])).toContain('feintingAttackDieValue');
    expect(String(errSpy.mock.calls[0][0])).toContain('same_as_weapon');
    expect(String(errSpy.mock.calls[1][0])).toContain('attackRiderDieValue');
    expect(String(errSpy.mock.calls[1][0])).toContain('same_as_weapon');
  });

  // t12: fixpass#1161 (S93) — every unresolvable attack-row label face (the
  // declared same_as_weapon token, the builder's '' absence idiom, a non-string
  // corrupt type that TypeErrored the old raw chain: `(42).toLowerCase()`)
  // receives the loud per-source refusal: zero formula bytes, ZERO writes, the
  // sticky stays armed/re-armable (#1148/#1154 no-legs ruling — the context-type
  // die sources carry no name stamp). Corrupt/hand-built-only faces: the
  // pipeline attack row is equipment-derived (#1123 typeless-zero).
  // MUTANT: restore the `|| 'same_as_weapon'` tail → '+ 5 [same_as_weapon]' AND
  // the die is consumed; restore the raw chain → the 42 face TypeErrors.
  it('t12: every unresolvable attack-row label face refuses loud — zero writes, sticky stays armed', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cases = [
      ['declared same_as_weapon token', 'same_as_weapon'],
      ["builder '' absence idiom", ''],
      ['non-string corrupt damageType', 42],
    ];

    for (const [label, damageType] of cases) {
      seed('TestChar', 'attackRiderDieValue', 5);
      const result = await superiority.handler(makeCtx({
        formula: '1d8+3', total: 11, rolls: [8, 3], attack: { weaponType: 'melee', damageType },
      }));
      expect(result.data, label).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3], isMeleeOrUnarmed: true });
      expect(values.get('TestChar/attackRiderDieValue'), label).toBe(5);
    }
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(errSpy).toHaveBeenCalledTimes(3);
    for (const call of errSpy.mock.calls) expect(String(call[0])).toContain('same_as_weapon');
  });
});

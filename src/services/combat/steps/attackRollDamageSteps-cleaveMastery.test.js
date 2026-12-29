// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 09:23:31
// Lane: cleaveMastery step ASSEMBLED via buildAttackRollDamageSteps() (attackRollPostDamage.js:586).
// Cleave Mastery (2024 feat): on a hit you may make ONE extra weapon attack against a
// SECOND creature — weapon dice only, ability modifier stripped from damage.
// Family map — cited, not re-pinned here:
// - Structure (name / subscribe 'cleave:check' / emit 'cleave:done' / indices): attackRollDamageSteps.test.js structure lane.
// - WM-001 once-per-turn latch offer/block/re-arm, double-click guard, onSkip dismissal,
//   gridless candidate exclusion (allies/attacker/first-target/dead), consume-on-select
//   latch burn + holder-keyed stamp bytes: attackRollPostDamage.cleaveOncePerTurn.test.js (owner).
// - Mastery collection + weapon-KIND gate (#969/#970): collectWeaponMastery is a boundary
//   here (passives-module lanes own its collection/kind-gate semantics).
// This lane owns: condition arms, handler guard arms with zero-write pins, modal offer
// shape + _cleaveAttackInfo (formula strip), map adjacency gate (5 ft of first / 8 ft
// reach), and the resolve contract — rollDamage receives the stripped weapon-dice formula
// with modifier 0 (no ability bonus on cleave damage), exact BOTH-log-entry bytes (attack
// roll + ability_use), no-callback guards.
// Family CANON (#2205): strict argument-keyed runtime store fake — reads/writes to any
// (owner, key) outside the cleave lane's schema THROW, so owner-swap/key-typo mutants die
// instead of silently reading another lane's value. Campaign bytes pinned on writes; on
// reads the 3rd arg must be absent or carry 'test-campaign'. Zero-write guard pins are
// now unconditional not.toHaveBeenCalled on setRuntimeValue (the store's only writable
// key IS the latch, so any write at all on a guard arm is a violation).
// Deterministic dice per #1026 (NdM -> each die floor(M/2)+1); RNG pinned for the d20.
// Test map (9, all distinct source branches): t1 condition truth-table x4; t2 offer-guard
// arm table x4 + zero-writes/zero-log/zero-modal pins; t3 gridless offer — exact pipeline
// modal bytes + exact UI-setter bytes (featureDescription incl.) + _cleaveAttackInfo strip;
// t4 map-lane adjacency gate (Goblin in, Kobold out) + honest-null damage type on a
// typeless record (fixpass#1159 S87 — the fabricated same_as_weapon tail is retired);
// t5 resolve hit — exact rollDamage payload + exact full addEntry call list; t6 resolve
// guard arms (no rollDamage / empty name) consume nothing; t7 no-formula refusal — loud
// error, ONE honest row, no fabricated '0' roll, latch NOT burned (fixpass#628);
// t8 resolve miss — zero-damage contract (total 0, rolls [], isAutoMiss context, stripped
// formula) + the "— Miss" ability_use row; t9 corrupt-row refusal battery x4 (Class A
// no-fallback, 2026-12-29 — the second-attack bonus refuses loudly before the latch:
// no roll, no latch burn, NO log row (W13-A console-only), modal dismissed).
// Old->new (2026-12-24 pass): header test map was stale (said 6, file held 7 — t7 was
// undocumented) — corrected, and t8 ADDED: the miss resolve branch (resolveCleaveMiss)
// had no byte-level pin anywhere (the latch sibling's miss leg pins latch-burn + an
// objectContaining attack-roll row only). t2 leg-1 label clarified.
// Old->new (prior pass): loose stubRuntime -> strict keyed store; t3 redundant
// objectContaining re-statement of title/targets -> verbatim full setter payload; t5
// find+objectContaining on ability_use -> exact full addEntry call list; guard pins
// simplified to unconditional not.toHaveBeenCalled.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks (module-graph stubs for the assembled pipeline; only cleave-lane
//    behaviors below are asserted) ────────────────────────────────

// Deterministic dice stub (#1026 convention: mid roll = floor(sides/2)+1):
// 1d12 -> rolls [7] total 7; doubled doubles the total; maximized = count*sides.
vi.mock('../../dice/diceRoller.js', () => {
  const parse = (formula) => {
    const base = formula ? formula.replace(/\s*\[.*?\]\s*/g, '').trim() : '';
    const m = base.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (!m) return null;
    return { count: parseInt(m[1], 10), sides: parseInt(m[2], 10), mod: m[3] ? parseInt(m[3], 10) : 0 };
  };
  const mid = (d) => Array(d.count).fill(Math.floor(d.sides / 2) + 1);
  const fallback = (total) => ({ total, rolls: [total], modifier: 0 });
  return {
    rollExpression: vi.fn((formula) => {
      if (!formula || formula === '0') return null;
      const d = parse(formula);
      if (!d) return fallback(6);
      const rolls = mid(d);
      return { total: rolls.reduce((s, r) => s + r, 0) + d.mod, rolls, modifier: d.mod };
    }),
    rollExpressionDoubled: vi.fn((formula) => {
      if (!formula || formula === '0') return null;
      const d = parse(formula);
      if (!d) return fallback(12);
      const rolls = mid(d);
      return { total: rolls.reduce((s, r) => s + r, 0) * 2 + d.mod, rolls, doubledRolls: rolls.concat(rolls), modifier: d.mod };
    }),
    rollExpressionMaximized: vi.fn((formula) => {
      if (!formula) return null;
      const d = parse(formula);
      if (!d) return fallback(12);
      return { total: d.count * d.sides + d.mod, rolls: Array(d.count).fill(d.sides), modifier: d.mod, maximized: true };
    }),
  };
});

vi.mock('../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  // Strict argument-keyed store installed in beforeEach (#2205 CANON); these
  // defaults only keep OTHER lane files' module graphs assembling inertly.
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
  hasTwoWeaponFighting: vi.fn(() => false),
  collectWeaponMastery: vi.fn(),
  playerIsImmuneToCondition: vi.fn(() => false),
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

vi.mock('../../rules/combat/rangeCheck.js', () => ({
  isDistanceInRange: vi.fn((dist, rangeFt) => rangeFt == null || dist == null || dist <= rangeFt),
  isWithinRange: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(() => ({ promptId: 'test-prompt-id', promise: Promise.resolve({ success: true }) })),
}));

// ── Imports ──────────────────────────────────────────────────────

const { buildAttackRollDamageSteps } = await import('./attackRollDamageSteps.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { getCombatContext } = await import('../../rules/combat/damageUtils.js');
const { loadCombatSummary } = await import('../../encounters/combatData.js');
const { addEntry } = await import('../../ui/logService.js');
const { collectWeaponMastery } = await import('../../combat/automation/automationService.js');
const { isWithinRange } = await import('../../rules/combat/rangeCheck.js');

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

// Strict argument-keyed store (#2205 CANON): the cleave lane reads the holder-scoped
// lastAttack and, via the REAL unmocked checkOncePerTurn, its own latch; the resolve
// path stamps that latch through markOncePerTurn. Any other (owner, key) is a mutant.
const STORE_KEYS = new Set(['campaign/lastAttack', 'TestChar/_Cleave_UsedRound']);

let values;
function seed(owner, key, value) {
  const addr = `${owner}/${key}`;
  if (!STORE_KEYS.has(addr)) throw new Error(`seed target not in store schema: ${addr}`);
  values.set(addr, value);
}

const HIT_ON_ORC = {
  hit: true,
  targetName: 'Orc',
  attackName: 'Greataxe',
  damageFormula: '1d12+4',
  damageType: 'slashing',
};

function boardWithGoblin() {
  return {
    creatures: [
      { name: 'Orc', currentHp: 8 },
      { name: 'Goblin', currentHp: 5, maxHp: 7 },
    ],
  };
}

function cleaveStep(steps) {
  return steps.find((s) => s.name === 'cleaveMastery');
}

// ── Tests ────────────────────────────────────────────────────────

describe('cleaveMastery step (assembled)', () => {
  let steps;

  beforeEach(() => {
    vi.resetAllMocks();
    values = new Map();
    getRuntimeValue.mockImplementation((owner, key, campaignName) => {
      const addr = `${owner}/${key}`;
      if (!STORE_KEYS.has(addr)) throw new Error(`unexpected getRuntimeValue read: ${addr}`);
      if (campaignName !== undefined && campaignName !== 'test-campaign') {
        throw new Error(`getRuntimeValue carried unexpected campaign bytes: ${campaignName}`);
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
    getCombatContext.mockResolvedValue({ creatures: [], round: 1 });
    loadCombatSummary.mockResolvedValue({ creatures: [] });
    steps = buildAttackRollDamageSteps();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('t1 condition: armed only with secondary-target UI, a named attack, and automation', () => {
    const step = cleaveStep(steps);
    const arms = [
      ['all present', makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' } }), true],
      ['no setSecondaryTargetModal', makeCtx({ attack: { name: 'Greataxe' } }), false],
      ['attack.name missing', makeCtx({ setSecondaryTargetModal: vi.fn(), attack: {} }), false],
      ['playerStats.automation missing', makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' }, playerStats: { name: 'TestChar' } }), false],
    ];
    for (const [label, ctx, expected] of arms) {
      expect(step.condition(ctx) ? true : false, label).toBe(expected);
    }
  });

  it('t2 offer guards: refuses to offer cleave on every guard miss — data {} and zero writes/stamps/logs/modal', async () => {
    const step = cleaveStep(steps);
    const legs = [
      ['recorded attack missed (hit: false)', () => {
        seed('campaign', 'lastAttack', { hit: false, targetName: 'Orc', attackName: 'Greataxe' });
        collectWeaponMastery.mockReturnValue({ baseMastery: 'Cleave' });
      }],
      ['collectWeaponMastery returns null', () => {
        seed('campaign', 'lastAttack', HIT_ON_ORC);
        collectWeaponMastery.mockReturnValue(null);
      }],
      ['Cleave absent from base+extra list', () => {
        seed('campaign', 'lastAttack', HIT_ON_ORC);
        collectWeaponMastery.mockReturnValue({ baseMastery: 'Push', extraMasteries: ['Graze'] });
      }],
      ['Cleave present but no live second creature', () => {
        seed('campaign', 'lastAttack', HIT_ON_ORC);
        collectWeaponMastery.mockReturnValue({ baseMastery: 'Cleave', extraMasteries: [] });
        loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Orc', currentHp: 8 }, { name: 'Skeleton', currentHp: 0 }] });
      }],
    ];

    for (const [label, setup] of legs) {
      setup();
      const ctx = makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' } });
      const result = await step.handler(ctx);
      expect(result.data, label).toEqual({});
      expect(ctx.setSecondaryTargetModal, label).not.toHaveBeenCalled();
      expect(addEntry, label).not.toHaveBeenCalled();
      // The store's only writable key IS the latch, so ANY write violates the guard.
      expect(setRuntimeValue, label).not.toHaveBeenCalled();
    }
  });

  it('t3 offer: Cleave via extraMasteries — exact pipeline modal bytes, exact UI-setter bytes, attack info with ability bonus stripped', async () => {
    seed('campaign', 'lastAttack', HIT_ON_ORC);
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Push', extraMasteries: ['Cleave'] });
    loadCombatSummary.mockResolvedValue(boardWithGoblin());

    const ctx = makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' } });
    const result = await cleaveStep(steps).handler(ctx);

    expect(result).toEqual({
      data: { _cleavePending: true },
      modal: {
        type: 'cleaveTargetSelection',
        props: {
          title: 'Cleave — Choose Second Target',
          targets: [{ name: 'Goblin', currentHp: 5, maxHp: 7 }],
        },
      },
    });
    expect(ctx._cleaveAttackInfo).toEqual({
      attackName: 'Greataxe',
      damageFormula: '1d12',
      damageType: 'slashing',
      lastTargetName: 'Orc',
    });
    expect(ctx.setSecondaryTargetModal).toHaveBeenCalledTimes(1);
    // Full UI-transport payload bytes (callbacks exercised by t5/t6 and the latch sibling).
    expect(ctx.setSecondaryTargetModal.mock.calls[0][0]).toEqual({
      title: 'Cleave — Choose Second Target',
      targets: [{ name: 'Goblin', currentHp: 5, maxHp: 7 }],
      onTargetSelected: expect.any(Function),
      onSkip: expect.any(Function),
      featureDescription: 'On a hit, the second creature takes weapon damage (no ability modifier to damage unless negative). Once per turn.',
    });
  });

  it('t4 map lane: gates candidates by 5 ft of first target and 8 ft reach; missing damageType carries an honest null — never fabricates same_as_weapon', async () => {
    seed('campaign', 'lastAttack', { hit: true, targetName: 'Orc', attackName: 'Greataxe', damageFormula: '1d12+4' });
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Cleave', extraMasteries: [] });
    loadCombatSummary.mockResolvedValue({
      creatures: [
        { name: 'Orc', position: { x: 0, y: 0 }, currentHp: 8 },
        { name: 'Goblin', position: { x: 3, y: 0 }, currentHp: 5, maxHp: 7 },
        { name: 'Kobold', position: { x: 30, y: 0 }, currentHp: 9 },
      ],
    });
    isWithinRange.mockImplementation((_a, b) => Promise.resolve(b === 'Goblin'));

    const ctx = makeCtx({
      setSecondaryTargetModal: vi.fn(),
      attack: { name: 'Greataxe' },
      playerStats: { name: 'TestChar', abilities: [{ name: 'Strength', bonus: 3 }], automation: { actions: [], passives: [] }, proficiency: 3, mapName: 'test-map' },
    });
    await cleaveStep(steps).handler(ctx);

    expect(isWithinRange).toHaveBeenCalledWith('Orc', 'Goblin', 5);
    expect(isWithinRange).toHaveBeenCalledWith('TestChar', 'Goblin', 8);
    // Exact target list proves the Kobold (30 ft away) was excluded.
    expect(ctx.setSecondaryTargetModal.mock.calls[0][0].targets).toEqual([
      { name: 'Goblin', position: { x: 3, y: 0 }, currentHp: 5, maxHp: 7 },
    ]);
    expect(ctx._cleaveAttackInfo.damageType).toBeNull();
    // fixpass#1159 (S87 — the pipeline cleave stamp): the old face fabricated
    // 'same_as_weapon' here. No declaration source exists on this lane and the
    // record's own damageType IS the source field (nothing to borrow — the 6a
    // ruling), so the corrupt-only absent face carries the honest null (#628's
    // absent-face idiom); the healthy typed record rides verbatim (t3's
    // 'slashing' pin is the byte-identity control).
    // MUTANT: restore the `|| 'same_as_weapon'` tail → this pin reddens.
  });

  it('t5 resolve: selecting a target — stripped weapon dice only (no ability modifier), exact rollDamage payload and exact both-log-entry bytes', async () => {
    seed('campaign', 'lastAttack', HIT_ON_ORC);
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Cleave', extraMasteries: [] });
    loadCombatSummary.mockResolvedValue(boardWithGoblin());
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin', ac: 12 }], round: 1 });
    // Pin RNG: d20 = floor(0.5*20)+1 = 11; bonus = STR 3 + prof 3 = 6; 17 >= AC 12 hit.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const rollDamage = vi.fn();
    const ctx = makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' }, rollDamage });
    await cleaveStep(steps).handler(ctx);

    await ctx.setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin');

    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage).toHaveBeenCalledWith({
      name: 'Greataxe (Cleave)',
      formula: '1d12',
      total: 7,
      rolls: [7],
      modifier: 0,
      context: { targetName: 'Goblin', damageType: 'slashing', attackerName: 'TestChar' },
    });
    expect(ctx.setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    // Full log census for the resolve: attack-roll row then ability_use row, exact bytes.
    expect(addEntry.mock.calls).toEqual([
      ['test-campaign', {
        type: 'roll',
        characterName: 'TestChar',
        rollType: 'attack',
        name: 'Greataxe (Cleave)',
        rolls: [11],
        total: 11,
        bonus: 6,
        bonusDetail: '(+6 to hit)',
        targetName: 'Goblin',
        targetAc: 12,
        effectiveAc: 12,
        hit: true,
        isAutoMiss: false,
        isCrit: false,
      }],
      ['test-campaign', {
        type: 'ability_use',
        characterName: 'TestChar',
        abilityName: 'Cleave',
        description: 'TestChar used Cleave on Greataxe against Goblin',
        targetName: 'Goblin',
      }],
    ]);
    // Latch burn + stamp bytes on this path are owned by cleaveOncePerTurn.test.js.
  });

  it('t6 resolve guards: a selection with no rollDamage capability or no target consumes nothing', async () => {
    seed('campaign', 'lastAttack', HIT_ON_ORC);
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Cleave', extraMasteries: [] });
    loadCombatSummary.mockResolvedValue(boardWithGoblin());

    // Leg A: ctx without rollDamage — selection is a silent no-op.
    const ctxNoRoll = makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' } });
    await cleaveStep(steps).handler(ctxNoRoll);
    await ctxNoRoll.setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin');
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // Leg B: empty selection name is a no-op even with rollDamage armed.
    const rollDamage = vi.fn();
    const ctx = makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' }, rollDamage });
    await cleaveStep(steps).handler(ctx);
    await ctx.setSecondaryTargetModal.mock.calls[0][0].onTargetSelected(null);
    expect(rollDamage).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // fixpass#628 (||-face sweep — no-fallback law): the old
  // `ctx._cleaveAttackInfo?.damageFormula || '0'` rolled a fabricated '0'
  // formula whenever the recorded attack carried no damage formula — the
  // pipeline stamps lastAttack.damageFormula from context.autoDamageFormula
  // (weapon attacks never set it) — so EVERY weapon cleave claimed a 0-damage
  // hit the engine never resolved. Honest refusal BEFORE the latch (WM-001
  // consumes on the attack being made; a refused cleave made none), loud
  // console.error + ONE honest row + modal dismiss, zero damage claims.
  // Mutant-discriminating: revert to `|| '0'` → rollDamage fires with a '0'-
  // formula miss + the latch burns → RED.
  it('t7 refusal: recorded attack carries no damage formula — no roll, no latch burn, ONE honest refusal row', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    seed('campaign', 'lastAttack', { hit: true, targetName: 'Orc', attackName: 'Greataxe' });
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Cleave', extraMasteries: [] });
    loadCombatSummary.mockResolvedValue(boardWithGoblin());

    const rollDamage = vi.fn();
    const ctx = makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' }, rollDamage });
    await cleaveStep(steps).handler(ctx);
    await ctx.setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin');

    expect(errSpy).toHaveBeenCalledWith('[attackRollPostDamage] Refusing Cleave — the recorded attack carries no damageFormula (no fabricated \'0\' roll):', 'Goblin');
    expect(rollDamage).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled(); // the once-per-turn latch is NOT consumed by a refusal
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'TestChar',
      abilityName: 'Cleave',
      description: 'Cleave against Goblin refused — the attack\'s damage formula is not recorded; no cleave damage rolled, once-per-turn use not consumed.',
      targetName: 'Goblin',
    });
    expect(ctx.setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    errSpy.mockRestore();
  });

  it('t8 resolve miss: attack roll below AC — zero damage (total 0, no rolls, isAutoMiss context), the stripped formula is still the rolled formula, and the "— Miss" log row', async () => {
    seed('campaign', 'lastAttack', HIT_ON_ORC);
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Cleave', extraMasteries: [] });
    loadCombatSummary.mockResolvedValue(boardWithGoblin());
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin', ac: 40 }], round: 1 });
    // Pin RNG: d20 = floor(0.5*20)+1 = 11; bonus = STR 3 + prof 3 = 6; 17 < AC 40 -> miss.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const rollDamage = vi.fn();
    const ctx = makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' }, rollDamage });
    await cleaveStep(steps).handler(ctx);
    await ctx.setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin');

    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage).toHaveBeenCalledWith({
      name: 'Greataxe (Cleave)',
      formula: '1d12',
      total: 0,
      rolls: [],
      modifier: 0,
      context: { targetName: 'Goblin', damageType: 'slashing', attackerName: 'TestChar', isAutoMiss: true },
    });
    // Row 0 (the attack-roll row, hit:false) is pinned by the latch sibling; the
    // miss-specific bytes here are the zero-damage contract above + row 1:
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(addEntry.mock.calls[1]).toEqual(['test-campaign', {
      type: 'ability_use',
      characterName: 'TestChar',
      abilityName: 'Cleave',
      description: 'TestChar used Cleave on Greataxe against Goblin — Miss',
      targetName: 'Goblin',
    }]);
    expect(ctx.setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
  });

  // Class A no-fallback law (PB-tail family CLASS C extension, 2026-12-29 —
  // the step-lane twin of the hook lane's computeCleaveAttackBonus): the
  // retired `ability?.bonus || 0` / `proficiency || 0` tails FABRICATED the
  // Cleave second-attack bonus on a corrupt character row — a fabricated attack
  // bonus fabricates the hit/miss verdict + the roll/log row exactly as a
  // fabricated DC fabricates the save verdict. resolveCleaveAttackBonus
  // inspects the first-ability row + PB directly (Number(undefined) → NaN; PB
  // integer > 0) and FAILS CLOSED at the head of the resolve chain — BEFORE the
  // once-per-turn latch (WM-001 consumes on the attack being made; a refused
  // cleave made none) and before ANY roll/log: no fabricated hit/miss, no
  // fabricated attack-roll row. Refusal surface: the resolver's loud
  // console.error ONLY (W13-A console-only — unlike the t7 damageFormula face
  // there is NO log row) + the modal dismiss so the picker never strands. The
  // healthy face (STR 3 + prof 3 → bonus 6) is pinned byte-identical by t5/t8.
  // Mutant-discriminating: restore either `|| 0` tail → the roll fires with a
  // fabricated bonus + the latch burns (RED).
  it.each([
    { desc: 'PB 0', playerStats: { name: 'TestChar', abilities: [{ name: 'Strength', bonus: 3 }], automation: { actions: [], passives: [] }, level: 5, proficiency: 0 }, detail: { abilityName: 'Strength', abilityBonus: 3, proficiency: 0 } },
    { desc: "PB 'abc'", playerStats: { name: 'TestChar', abilities: [{ name: 'Strength', bonus: 3 }], automation: { actions: [], passives: [] }, level: 5, proficiency: 'abc' }, detail: { abilityName: 'Strength', abilityBonus: 3, proficiency: 'abc' } },
    { desc: 'no ability rows (the || STR sentinel resolves to nothing)', playerStats: { name: 'TestChar', abilities: [], automation: { actions: [], passives: [] }, level: 5, proficiency: 3 }, detail: { abilityName: 'STR', abilityBonus: undefined, proficiency: 3 } },
    { desc: "first ability bonus corrupt ('abc')", playerStats: { name: 'TestChar', abilities: [{ name: 'Strength', bonus: 'abc' }], automation: { actions: [], passives: [] }, level: 5, proficiency: 3 }, detail: { abilityName: 'Strength', abilityBonus: 'abc', proficiency: 3 } },
  ])('resolve on corrupt $desc → loud refusal BEFORE the latch: no roll, no latch burn, no log row, modal dismissed', async ({ playerStats, detail }) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    seed('campaign', 'lastAttack', HIT_ON_ORC);
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Cleave', extraMasteries: [] });
    loadCombatSummary.mockResolvedValue(boardWithGoblin());

    const rollDamage = vi.fn();
    const ctx = makeCtx({ setSecondaryTargetModal: vi.fn(), attack: { name: 'Greataxe' }, rollDamage, playerStats });
    await cleaveStep(steps).handler(ctx);
    await ctx.setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin');

    // The loud refusal names the defect and dumps the RAW corrupt bytes (not
    // the laundered values).
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith('[attackRollPostDamage] Refusing Cleave second attack — first ability modifier or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', 'TestChar', detail);
    // Zero-write census: no roll, no damage, NO latch burn (the refusal
    // precedes consumeCleaveLatch — the store's only writable key IS the latch,
    // so any write at all is a violation) and NO log row (W13-A console-only —
    // a corrupt row is NOT a feature-refusal row).
    expect(rollDamage).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    // The modal dismisses so the picker never strands (the t7 refusal shape).
    expect(ctx.setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    errSpy.mockRestore();
  });
});

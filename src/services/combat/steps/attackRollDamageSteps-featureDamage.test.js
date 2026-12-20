// @maintained-by-ai 2026-11-28
// Lane: feature-driven damage in the attack pipeline — the two post-damage-calc steps
// owned by attackRollPostDamage.js. Services (features/*.js, automation handlers) own
// grant/consume store and per-spell internals (#945-#951); THIS lane pins only the
// pipeline-step bytes of the generic featureRiders dispatcher (idx 14) and the
// unarmed damageTypeModifiers step (idx 15).
//
// Composition map (verified against attackRollDamageSteps.js buildAttackRollDamageSteps()):
//   steps[14] = buildFeatureRidersStep()   name 'featureRiders'      subscribe 'celestial:applied' emit 'riders:applied'
//   steps[15] = buildDamageTypeModifiersStep() name 'damageTypeModifiers' subscribe 'riders:applied' emit 'dmg_type:modified'
// Structure (names/order/subscribe-emit chain) is owned by attackRollDamageSteps.test.js
// exact ordered-names toEqual — cited here, not re-pinned. The GRANT side of
// empoweredStrikesDamageType is owned by damageTypeModifierHandler.test.js; this lane
// pins only the step-side consume/clear bytes. This file covers handler behavior only.
//
// fixpass#389 regression (CLA-016 inert-rider family): the damageTypeModifiers rider
// lane token-resolves disk-row damageExpressions (2024 feats.json Unarmed Fighting
// '1d6/1d8 + STR modifier') through resolveDiceExpression BEFORE rolling — the raw
// token string is NULL to diceRoller (NdM/constants only), which made the rider inert
// for every character. Positive-STR + negative-STR (the #385 sign-aware fold rides
// the resolver) legs at the lane tail; the resolver's own bytes are owned by
// automationExpressions.test.js (:290/:313), cited here, not re-pinned.
//
// W6(a) ruling (test-maintain-gated.md, Wave 6 — REPLACEMENT SEMANTICS): the disk
// feat text is literal ('1d6 plus your Strength modifier INSTEAD OF the normal
// damage of an Unarmed Strike' — 2024 feats.json:3248), so the rider lane's stored-
// option composition REPLACES the base unarmed-strike damage roll (formula/total/
// rolls), never adds to it. The #389/#390 pins below flip with the ruling same-
// change; the modal-lane twin flips in useModalHandlers-damage.test.js.
//
// CANON (family #2205-#2209): the runtime fake is a strict argument-keyed store that
// throws on unknown owner|key bytes or off-campaign traffic — a wrong-key read fails
// loudly instead of inheriting a blanket mockReturnValue. Tripwires (must never run in
// this lane): rollExpressionMaximized, parseConstant, rollD20, loadCombatSummary,
// setRuntimeObject. Owner ruling 2026-12-19 [10] REMOVED rollExpressionDoubled from
// the tripwire set: the rider's crit face legitimately rolls the canonical doubled
// dispatcher (crits double damage dice) — the non-crit invariant is now pinned by
// not-called assertions on the replacement tests. Dice stub (deterministic #1026):
// half-max rolls, 1d6 -> [4]/total 4; the '1d4' ctx values are supplied directly —
// this lane rolls only the rider '1d6' bonus (plain or crit-doubled).
// Dead module mocks dropped 2026-11-28: bardicInspirationState (BI-offense rider lane
// deleted), resourceCheck, ui/utils (none reachable from buildAttackRollDamageSteps()).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Strict runtime store (#2205-#2209): only this lane's real traffic ──────
// Reads: empowered-strikes stored damage type, the two oncePerTurn round latches,
// Chosen Rider + Unarmed Fighting selection tokens. Writes: the two token clears.
const CAMPAIGN = 'test-campaign';
const runtimeStore = new Map(); // `owner|key` → value
const READ_KEYS = new Set([
  'TestChar|empoweredStrikesDamageType',
  'TestChar|_Empowered_Strikes_usedRound',
  'TestChar|_Chosen_Rider_usedRound',
  'TestChar|_Chosen_Rider_selectedOption',
  'TestChar|_Unarmed_Fighting_selectedOption',
]);
const WRITE_KEYS = new Set([
  'TestChar|empoweredStrikesDamageType',
  'TestChar|_Chosen_Rider_selectedOption',
  'TestChar|_Unarmed_Fighting_selectedOption',
]);

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../../dice/diceRoller.js', () => {
  const parseNdM = (formula) => {
    // Whitespace-stripped like the live parser (diceRoller.js:82) — resolved
    // rider expressions keep the authored spacing ('1d6 + 3' rolls like '1d6+3').
    const baseFormula = formula.replace(/\s*\[.*?\]\s*/g, '').replace(/\s+/g, '').trim();
    if (!baseFormula) return null;
    const match = baseFormula.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (!match) return null;
    const count = parseInt(match[1], 10);
    const sides = parseInt(match[2], 10);
    const mod = match[3] ? parseInt(match[3], 10) : 0;
    const rolls = Array(count).fill(Math.floor(sides / 2) + 1);
    return { count, sides, mod, rolls, sum: rolls.reduce((s, r) => s + r, 0) };
  };
  return {
    rollExpression: vi.fn((formula) => {
      const p = formula ? parseNdM(formula) : null;
      if (!p) throw new Error(`unexpected roll in feature-damage lane: ${formula}`);
      return { total: p.sum + p.mod, rolls: p.rolls, modifier: p.mod };
    }),
    // Owner ruling 2026-12-19 [10] (rider crit = CRIT-DOUBLES): the rider's
    // crit face legitimately rolls the canonical doubled dispatcher — this
    // stub mirrors the live rollExpressionDoubled shape (crit-ledger-shape
    // twin: single-set rolls, doubledRolls list, total = 2×dice + flat
    // modifier kept once). The NON-CRIT invariant (doubler never rolls off a
    // crit) is pinned by not-called assertions on the replacement tests.
    rollExpressionDoubled: vi.fn((formula) => {
      const p = formula ? parseNdM(formula) : null;
      if (!p) throw new Error(`unexpected doubled roll in feature-damage lane: ${formula}`);
      return { total: p.sum * 2 + p.mod, rolls: p.rolls, doubledRolls: p.rolls.concat(p.rolls), modifier: p.mod };
    }),
    // Tripwires: named exports required by module bindings across the step chain —
    // maximization, constant parsing and d20 saves never roll here.
    rollExpressionMaximized: vi.fn(() => { throw new Error('maximize must not roll in feature-damage lane'); }),
    parseConstant: vi.fn(() => { throw new Error('parseConstant must not run in feature-damage lane'); }),
    rollD20: vi.fn(() => { throw new Error('d20 save rolls must not run in feature-damage lane'); }),
  };
});

vi.mock('../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn((campaignName) => {
    if (campaignName !== CAMPAIGN) throw new Error(`unexpected round-lookup campaign: ${campaignName}`);
    return 1;
  }),
  loadCombatSummary: vi.fn(() => { throw new Error('summary load must not run in feature-damage lane'); }),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((owner, key, campaignName) => {
    const id = `${owner}|${key}`;
    if (!READ_KEYS.has(id)) throw new Error(`unexpected runtime read: ${id}`);
    if (campaignName !== CAMPAIGN) throw new Error(`unexpected read campaign: ${campaignName}`);
    return runtimeStore.get(id) ?? null;
  }),
  setRuntimeValue: vi.fn((owner, key, value, campaignName) => {
    const id = `${owner}|${key}`;
    if (!WRITE_KEYS.has(id)) throw new Error(`unexpected runtime write: ${id}`);
    if (campaignName !== CAMPAIGN) throw new Error(`unexpected write campaign: ${campaignName}`);
    if (value === null) runtimeStore.delete(id);
    else runtimeStore.set(id, value);
    return Promise.resolve();
  }),
  setRuntimeObject: vi.fn(() => { throw new Error('setRuntimeObject must not run in feature-damage lane'); }),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
  hasTwoWeaponFighting: vi.fn(() => false),
  collectWeaponMastery: vi.fn(),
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

vi.mock('../../automation/common/buffToggle.js', () => ({
  getActiveBuffs: vi.fn(() => []),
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
const { setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { rollExpression, rollExpressionDoubled } = await import('../../dice/diceRoller.js');
const { addEntry } = await import('../../ui/logService.js');
const { getCombatContext, getTargetFromAttacker } = await import('../../rules/combat/damageUtils.js');
const { featureModules } = await import('./features/index.js');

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

function makeUnarmedCtx(passives, attackOverrides = {}, playerStatsOverrides = {}) {
  return makeCtx({
    attack: { weaponType: 'unarmed', damageType: 'bludgeoning', ...attackOverrides },
    playerStats: { name: 'TestChar', automation: { passives }, ...playerStatsOverrides },
    formula: '1d4',
    total: 4,
    rolls: [4],
  });
}

const EMPOWERED_STRIKES = {
  name: 'Empowered Strikes',
  type: 'damage_type_modifier',
  trigger: 'unarmed_strike_hit',
  options: [
    { name: 'Force', damageType: 'Force' },
    { name: 'Bludgeoning', damageType: 'Bludgeoning' },
  ],
};

const CHOSEN_RIDER = {
  name: 'Chosen Rider',
  type: 'attack_rider',
  trigger: 'unarmed_strike_hit',
  chooseOne: true,
  options: [
    { name: 'Option A', effect: 'damage_bonus', damageExpression: '1d6', damageType: 'force' },
    { name: 'Option B', effect: 'other' },
  ],
};

// Verbatim automation shape from public/data/2024/feats.json:3250-3272 (Unarmed
// Fighting → Enhanced Unarmed Strike): TOKEN-form damageExpressions — the rows
// the fixpass#389 regression below drives through the step.
const UNARMED_FIGHTING_RIDER = {
  name: 'Unarmed Fighting',
  type: 'attack_rider',
  trigger: 'unarmed_strike_hit',
  weaponTypes: ['unarmed'],
  chooseOne: true,
  maxEffects: 2,
  options: [
    { name: '1d6 Damage', effect: 'damage_bonus', damageExpression: '1d6 + STR modifier', damageType: 'Bludgeoning' },
    { name: '1d8 Damage (No Weapons)', effect: 'damage_bonus', damageExpression: '1d8 + STR modifier', damageType: 'Bludgeoning' },
  ],
};

// ── Tests ────────────────────────────────────────────────────────

describe('featureRiders step (steps[14]) — dispatcher bytes', () => {
  let step;

  beforeEach(() => {
    vi.resetAllMocks();
    runtimeStore.clear();
    step = buildAttackRollDamageSteps()[14];
    featureModules.length = 0;
  });

  it('passes damage through untouched when no feature module fires (missing rolls normalize to [])', async () => {
    featureModules.push({ condition: () => false, handler: vi.fn() });

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(await step.handler(ctx)).toEqual({
      data: { formula: '1d8+3', total: 11, rolls: [8, 3] },
    });

    const noRolls = makeCtx({ formula: '1d8+3', total: 11, rolls: undefined });
    expect(await step.handler(noRolls)).toEqual({
      data: { formula: '1d8+3', total: 11, rolls: [] },
    });
  });

  it('invokes only condition-true features, handing each (ctx, currentData)', async () => {
    const skipped = vi.fn();
    const fired = vi.fn(async () => null);
    featureModules.push(
      { condition: () => false, handler: skipped },
      { condition: () => true, handler: fired },
    );

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    const result = await step.handler(ctx);

    expect(skipped).not.toHaveBeenCalled();
    expect(fired).toHaveBeenCalledWith(ctx, { formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(result).toEqual({ data: { formula: '1d8+3', total: 11, rolls: [8, 3] } });
  });

  it('chains feature data in order: null results are skipped, later data replaces earlier', async () => {
    featureModules.push(
      { condition: () => true, handler: async () => null },
      {
        condition: () => true,
        handler: async () => ({ data: { formula: '1d8+3 + 4 [Smite]', total: 15, rolls: [8, 3, 4] } }),
      },
    );
    const last = vi.fn(async () => ({ data: { formula: '1d8+3 + 4 [Smite] + 5 [Bonus]', total: 20, rolls: [8, 3, 4, 5] } }));
    featureModules.push({ condition: () => true, handler: last });

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    const result = await step.handler(ctx);

    // Third feature must receive the second feature's output, not the original data.
    expect(last).toHaveBeenCalledWith(ctx, { formula: '1d8+3 + 4 [Smite]', total: 15, rolls: [8, 3, 4] });
    expect(result).toEqual({
      data: { formula: '1d8+3 + 4 [Smite] + 5 [Bonus]', total: 20, rolls: [8, 3, 4, 5] },
    });
  });

  it('halts the chain immediately when a feature returns modal or popup', async () => {
    const afterModal = vi.fn(async () => ({ data: { total: 99 } }));
    featureModules.push(
      { condition: () => true, handler: async () => ({ modal: { type: 'test-modal', props: { a: 1 } } }) },
      { condition: () => true, handler: afterModal },
    );

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(await step.handler(ctx)).toEqual({ modal: { type: 'test-modal', props: { a: 1 } } });
    expect(afterModal).not.toHaveBeenCalled();

    featureModules.length = 0;
    const afterPopup = vi.fn(async () => ({ data: { total: 99 } }));
    featureModules.push(
      { condition: () => true, handler: async () => ({ popup: '<b>Smite</b> applied' }) },
      { condition: () => true, handler: afterPopup },
    );

    expect(await step.handler(ctx)).toEqual({ popup: '<b>Smite</b> applied' });
    expect(afterPopup).not.toHaveBeenCalled();
  });

  it('applies feature data then awaits sideEffects', async () => {
    const calls = [];
    featureModules.push({
      condition: () => true,
      handler: async () => ({
        data: { formula: '1d8+3 + 6 [Feature]', total: 17, rolls: [8, 3, 6] },
        sideEffects: async () => {
          await Promise.resolve();
          calls.push('sideEffects');
        },
      }),
    });

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    const result = await step.handler(ctx);

    expect(result).toEqual({ data: { formula: '1d8+3 + 6 [Feature]', total: 17, rolls: [8, 3, 6] } });
    expect(calls).toEqual(['sideEffects']);
  });
});

describe('damageTypeModifiers step (steps[15]) — unarmed damage-type bytes', () => {
  let step;

  beforeEach(() => {
    vi.resetAllMocks();
    runtimeStore.clear();
    step = buildAttackRollDamageSteps()[15];
    featureModules.length = 0;
  });

  it('condition gates on unarmed weaponType with a passives array', () => {
    expect(step.condition(makeCtx({ attack: { weaponType: 'unarmed' } }))).toBe(true);
    expect(step.condition(makeCtx({ attack: { weaponType: 'melee' } }))).toBe(false);
    expect(step.condition(makeCtx({ attack: { weaponType: 'unarmed' }, playerStats: { automation: {} } }))).toBe(false);
  });

  it('returns damage untouched when no passive triggers on unarmed_strike_hit', async () => {
    const ctx = makeUnarmedCtx([{ type: 'attack_rider', trigger: 'hit' }], { damageType: 'bludgeoning' });

    expect(await step.handler(ctx)).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(ctx.attack.damageType).toBe('bludgeoning');
  });

  it('consumes the stored empoweredStrikesDamageType exactly once and clears the token', async () => {
    runtimeStore.set('TestChar|empoweredStrikesDamageType', 'psychic');
    const ctx = makeUnarmedCtx([EMPOWERED_STRIKES]);

    const result = await step.handler(ctx);

    expect(ctx.attack.damageType).toBe('psychic');
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'empoweredStrikesDamageType', null, 'test-campaign');
    expect(result).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
  });

  it('skips a oncePerTurn passive already used this round — before touching any token', async () => {
    // Damage-type arm: the round latch short-circuits the whole passive, so a
    // stored type survives and the strike lands at its normal damage type.
    runtimeStore.set('TestChar|_Empowered_Strikes_usedRound', { round: 1, activeCreature: 'TestChar' });
    runtimeStore.set('TestChar|empoweredStrikesDamageType', 'psychic');
    const modCtx = makeUnarmedCtx([{ ...EMPOWERED_STRIKES, oncePerTurn: true }]);

    expect(await step.handler(modCtx)).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
    expect(modCtx.attack.damageType).toBe('bludgeoning');
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // Rider arm: same latch on the attack_rider path — no bonus dice, no modal.
    // Seed rides the canonical { round, activeCreature } record (owner ruling
    // 2026-12-19 convergence): the reader gates on stored?.round === round.
    setRuntimeValue.mockClear();
    runtimeStore.clear();
    runtimeStore.set('TestChar|_Chosen_Rider_usedRound', { round: 1, activeCreature: 'TestChar' });
    runtimeStore.set('TestChar|_Chosen_Rider_selectedOption', 'Option A');
    const riderCtx = makeUnarmedCtx([{ ...CHOSEN_RIDER, oncePerTurn: true }]);

    expect(await step.handler(riderCtx)).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the
  // corrupt-latch NaN gate on BOTH dynamic-key lanes of this step (the damage-
  // type modifier + the unarmed rider). Non-record faces and corrupt-.round
  // records are BOTH corrupt under the canonical { round, activeCreature }
  // shape — the guard must fail closed (continue-skip, zero writes) instead of
  // answering "not used" and re-applying the modifier/rider in the same round.
  // The corrupt face is never repaired or overwritten. The spent-face and
  // unset-baseline pins stay at the arms above/below (:377 consume-and-clear,
  // :389 spent-face skip, :460 fresh rider replacement).
  it('round-latch NaN gate: corrupt damage-type modifier latch fails closed — token survives, no consume, one loud console.error per face', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const face of ['Empowered Strikes', 4, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
        runtimeStore.clear();
        runtimeStore.set('TestChar|_Empowered_Strikes_usedRound', face);
        runtimeStore.set('TestChar|empoweredStrikesDamageType', 'psychic');
        errSpy.mockClear();
        const modCtx = makeUnarmedCtx([{ ...EMPOWERED_STRIKES, oncePerTurn: true }]);

        expect(await step.handler(modCtx)).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
        expect(modCtx.attack.damageType).toBe('bludgeoning'); // stored type never consumed
        expect(setRuntimeValue).not.toHaveBeenCalled(); // no token clear, no latch stamp
        expect(addEntry).not.toHaveBeenCalled(); // no refusal row
        expect(runtimeStore.get('TestChar|_Empowered_Strikes_usedRound')).toBe(face); // never repaired
        expect(runtimeStore.get('TestChar|empoweredStrikesDamageType')).toBe('psychic'); // never cleared
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
        expect(errSpy).toHaveBeenCalledWith('[attackRollPostDamage] Refusing damage-type modifier "Empowered Strikes" — stored round latch is not a finite number:', 'TestChar', '_Empowered_Strikes_usedRound');
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  it('round-latch NaN gate: corrupt unarmed rider latch fails closed — no replacement dice, selection token survives, one loud console.error per face', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const face of ['Chosen Rider', 4, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
        runtimeStore.clear();
        runtimeStore.set('TestChar|_Chosen_Rider_usedRound', face);
        runtimeStore.set('TestChar|_Chosen_Rider_selectedOption', 'Option A');
        errSpy.mockClear();
        const riderCtx = makeUnarmedCtx([{ ...CHOSEN_RIDER, oncePerTurn: true }]);

        expect(await step.handler(riderCtx)).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
        expect(rollExpression).not.toHaveBeenCalled(); // no replacement rider dice
        expect(setRuntimeValue).not.toHaveBeenCalled(); // no selection consume, no latch stamp
        expect(addEntry).not.toHaveBeenCalled(); // no refusal row
        expect(runtimeStore.get('TestChar|_Chosen_Rider_usedRound')).toBe(face); // never repaired
        expect(runtimeStore.get('TestChar|_Chosen_Rider_selectedOption')).toBe('Option A'); // never cleared
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
        expect(errSpy).toHaveBeenCalledWith('[attackRollPostDamage] Refusing unarmed rider "Chosen Rider" — stored round latch is not a finite number:', 'TestChar', '_Chosen_Rider_usedRound');
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  it('auto-selects Force when the normal damage type is resisted, immune, or resisted case-insensitively — logging each choice', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });

    const cases = [
      { defenses: { name: 'Goblin', resistances: ['Bludgeoning'], immunities: [] }, reason: 'resists' },
      { defenses: { name: 'Goblin', resistances: [], immunities: ['Bludgeoning'] }, reason: 'immune to' },
      { defenses: { name: 'Goblin', resistances: ['BLUDGEONING'], immunities: [] }, reason: 'resists' },
    ];

    for (const { defenses, reason } of cases) {
      addEntry.mockClear();
      getTargetFromAttacker.mockReturnValue(defenses);
      const ctx = makeUnarmedCtx([EMPOWERED_STRIKES]);
      const result = await step.handler(ctx);

      expect(ctx.attack.damageType).toBe('Force');
      expect(result.popup).toBe(`<b>Empowered Strikes</b><br/>Goblin ${reason} Bludgeoning — using <b>Force</b>`);
      expect(result.data).toEqual({ formula: '1d4', total: 4, rolls: [4] });
      expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'ability_use',
        characterName: 'TestChar',
        abilityName: 'Empowered Strikes',
        description: `Empowered Strikes — auto-selected Force damage (Goblin ${reason} Bludgeoning)`,
        targetName: 'Goblin',
      });
    }
  });

  it('prompts via damageTypeChoice modal when nothing forces a choice — target unaffected or absent', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });
    const expectedModal = {
      type: 'damageTypeChoice',
      props: { title: 'Empowered Strikes — Damage Type', types: ['Force', 'Bludgeoning'] },
    };

    getTargetFromAttacker.mockReturnValue({ name: 'Goblin', resistances: ['Piercing'], immunities: [] });
    const resistedOther = makeUnarmedCtx([EMPOWERED_STRIKES]);
    const r1 = await step.handler(resistedOther);
    expect(r1.modal).toEqual(expectedModal);
    expect(r1.data).toEqual({ formula: '1d4', total: 4, rolls: [4], _damageTypeModifier: EMPOWERED_STRIKES });
    expect(resistedOther.attack.damageType).toBe('bludgeoning');

    getTargetFromAttacker.mockReturnValue(null);
    const r2 = await step.handler(makeUnarmedCtx([EMPOWERED_STRIKES]));
    expect(r2.modal).toEqual(expectedModal);
  });

  it('REPLACES the base damage with the stored Chosen Rider damage_bonus exactly and clears the selection token', async () => {
    // stub: rollExpression('1d6') -> { total: 4, rolls: [4] }; W6(a) replacement —
    // the rider roll REPLACES the base 1d4 roll (total 4, rolls [4]), never adds to it.
    runtimeStore.set('TestChar|_Chosen_Rider_selectedOption', 'Option A');
    const ctx = makeUnarmedCtx([CHOSEN_RIDER]);

    const result = await step.handler(ctx);

    expect(result).toEqual({
      data: { formula: '1d6 [force]', total: 4, rolls: [4] },
    });
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_Chosen_Rider_selectedOption', null, 'test-campaign');
  });

  // fixpass#391: the modal return now CARRIES the rider row in data — the pause
  // snapshot (actionPipeline.js:55 spreads result.data) + applyPauseState hand
  // it to pendingDamage._attackRider, the routing key InlineChoiceModals.jsx:159
  // branches on. Pre-fix the data-less return dropped the carry → clicks fell to
  // handleGenericDamageTypeChoice's `${formula} + ${bonusExpr}` composition (the
  // '+ undefined'/NaN face) and handleEnhancedUnarmedChoice was unreachable.
  it('opens the Enhanced Unarmed Strike choice modal CARRYING the rider row when no rider option is stored', async () => {
    const ctx = makeUnarmedCtx([CHOSEN_RIDER]);

    expect(await step.handler(ctx)).toEqual({
      data: { _attackRider: CHOSEN_RIDER },
      modal: {
        type: 'damageTypeChoice',
        props: { title: 'Chosen Rider — Enhanced Unarmed Strike', types: ['Option A', 'Option B'] },
      },
    });
  });

  // ── fixpass#389: CLA-016 inert-rider family regression (disk-row shape) ──
  // Defect-class anchor: rollExpression('1d6 + STR modifier') is NULL against
  // the LIVE parser (diceRoller parses NdM/constants only — parseExpression's
  // regex rejects the token tail; probe-verified at current bytes), so the
  // pre-fix step applied NOTHING for every character — the rider was inert
  // regardless of sign. The step must token-resolve FIRST (assassinate.js:37 /
  // celestialRevelation sibling idiom); the resolver's own bytes are owned by
  // automationExpressions.test.js (:290/:313).

  it('token-resolves the disk-row Unarmed Fighting rider (1d6 + STR modifier, STR +3) and rolls it', async () => {
    runtimeStore.set('TestChar|_Unarmed_Fighting_selectedOption', '1d6 Damage');
    const ctx = makeUnarmedCtx([UNARMED_FIGHTING_RIDER], {}, { abilities: [{ name: 'Strength', bonus: 3 }] });

    const result = await step.handler(ctx);

    // resolveDiceExpression folds 'STR modifier' → 3 in place (non-negative:
    // '1d6 + 3'); stub roll: 1d6 → [4], total 4 + 3 = 7. W6(a) replacement —
    // the rider roll REPLACES the base 1d4 roll (total 7, rolls [4]).
    expect(result).toEqual({
      data: { formula: '1d6 + 3 [Bludgeoning]', total: 7, rolls: [4] },
    });
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_Unarmed_Fighting_selectedOption', null, 'test-campaign');
  });

  it('resolves a NEGATIVE-STR disk-row rider sign-aware (#385 fold rides the resolver) and rolls non-null', async () => {
    runtimeStore.set('TestChar|_Unarmed_Fighting_selectedOption', '1d8 Damage (No Weapons)');
    const ctx = makeUnarmedCtx([UNARMED_FIGHTING_RIDER], {}, { abilities: [{ name: 'Strength', bonus: -2 }] });

    const result = await step.handler(ctx);

    // Sign-aware fold consumes the authored '+': '1d8 + STR modifier' → '1d8-2'
    // (never '+-2', which parseExpression rejects). Stub roll: 1d8 → [5],
    // total 5 − 2 = 3. W6(a) replacement — the rider roll REPLACES the base
    // 1d4 roll (total 3, rolls [5]).
    expect(result).toEqual({
      data: { formula: '1d8-2 [Bludgeoning]', total: 3, rolls: [5] },
    });
  });

  // Owner ruling 2026-12-19 [10] (Enhanced Unarmed Strike rider crit =
  // CRIT-DOUBLES — rules-faithful: crits double damage dice): the rider die is
  // part of THIS attack's damage dice, so a crit rolls it through the canonical
  // doubled dispatcher (the base/sneak lane's own rollExpressionDoubled — never
  // a re-implemented doubling) and stamps the sheet-lane `*2` marker
  // (markCritDoubledGroups — shared zero-import stamp) so the doubled die is
  // visible in the breakdown like every other doubled die. W6(a) REPLACEMENT
  // semantics are UNCHANGED: the crit-doubled rider roll still REPLACES the
  // base payload, never adds to it (the crit-maximized base is replaced, not
  // stacked — the ruling governs the rider die's doubling ONLY).
  it('CRIT-DOUBLES the rider die on a critical hit — doubled total via rollExpressionDoubled, *2 marker, single-set rolls, replacement intact', async () => {
    runtimeStore.set('TestChar|_Unarmed_Fighting_selectedOption', '1d6 Damage');
    const ctx = makeUnarmedCtx([UNARMED_FIGHTING_RIDER], {}, { abilities: [{ name: 'Strength', bonus: 3 }] });
    ctx.isCrit = true;

    const result = await step.handler(ctx);

    // The doubled roller receives the UNMARKED resolved expression (marker is
    // post-roll display — crit-ledger-shape idiom). Stub: 1d6 → [4] half-max;
    // doubled total = 2×4 + 3 (flat STR kept once) = 11; rolls stay single-set.
    expect(rollExpressionDoubled).toHaveBeenCalledWith('1d6 + 3');
    expect(rollExpression).not.toHaveBeenCalled();
    expect(result).toEqual({
      data: { formula: '1d6*2 + 3 [Bludgeoning]', total: 11, rolls: [4] },
    });
    // The selection token is still consumed — replacement semantics untouched.
    expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_Unarmed_Fighting_selectedOption', null, 'test-campaign');
  });

  it('non-crit rider face never touches the doubled roller (dispatcher gate is ctx.isCrit)', async () => {
    runtimeStore.set('TestChar|_Unarmed_Fighting_selectedOption', '1d6 Damage');
    const ctx = makeUnarmedCtx([UNARMED_FIGHTING_RIDER], {}, { abilities: [{ name: 'Strength', bonus: 3 }] });

    const result = await step.handler(ctx);

    expect(rollExpression).toHaveBeenCalledWith('1d6 + 3');
    expect(rollExpressionDoubled).not.toHaveBeenCalled();
    expect(result).toEqual({
      data: { formula: '1d6 + 3 [Bludgeoning]', total: 7, rolls: [4] },
    });
  });

  it('refuses LOUDLY (console.error) on an unresolvable rider expression — the silent-null skip was the inertness face', async () => {
    const brokenRider = {
      ...CHOSEN_RIDER,
      options: [{ name: 'Option A', effect: 'damage_bonus', damageExpression: 'garbage token' }],
    };
    runtimeStore.set('TestChar|_Chosen_Rider_selectedOption', 'Option A');
    const ctx = makeUnarmedCtx([brokenRider]);
    // The lane stub THROWS on unrollable formulas (tripwire against unexpected
    // rolls); the real parser returns null for them (probe-verified), so pin
    // the step's null-handling contract with a faithful once-null face.
    rollExpression.mockImplementationOnce(() => null);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const result = await step.handler(ctx);

      expect(result).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Unresolvable unarmed rider damage expression "garbage token"'));
      // The selection token is still consumed — no re-prompt loop on a corrupt row.
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_Chosen_Rider_selectedOption', null, 'test-campaign');
    } finally {
      errSpy.mockRestore();
    }
  });
});

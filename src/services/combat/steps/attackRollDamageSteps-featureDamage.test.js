// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Lane: the two post-damage-calc pipeline steps owned by attackRollPostDamage.js —
//   steps[14] featureRiders: the generic feature-module dispatcher (condition gate,
//     data chaining, modal/popup interrupt, awaited sideEffects).
//   steps[15] damageTypeModifiers: the unarmed damage-type/rider faces — Empowered
//     Strikes stored-type consume/clear, once-per-turn round latches (corrupt-latch
//     fail-closed, fixpass#849 Batch D), auto-Force on a resisted/immune target,
//     damageTypeChoice modal carries (#391 rider-carry), and the Elemental Attunement
//     Elemental Strikes pause face (B3 fixpass#1137).
// Owned elsewhere (cited, NOT re-pinned here): step composition/order —
// attackRollDamageSteps.test.js golden census; the empoweredStrikesDamageType GRANT —
// damageTypeModifierHandler.test.js; the modal COMMIT lane (choice/skip handlers,
// rider token-resolve rolls) — useModalHandlers-damage.test.js; the shared EA offer
// gate (row-first, active flag, save-contract validation) — elementalStrikesHandler
// .test.js (this lane pins only the pipeline FACE: the pause shape + the token).
// CANON (#2205-#2209): the runtime fake is a strict argument-keyed store that throws
// on unknown owner|key traffic — a wrong-key read fails loudly. Dice stub (deterministic
// #1026): half-max rolls, 1d6 -> [4]/total 4; the '1d4' ctx values are supplied directly.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Strict runtime store (#2205-#2209): only this lane's real traffic ──────
// Reads: empowered-strikes stored damage type, the two oncePerTurn round latches,
// and the Elemental Attunement active flag (read ONLY when the striker carries the
// EA row — row-first gate; every other case has no class.major and short-circuits).
// Writes: the empowered-strikes stored damage-type clear.
const CAMPAIGN = 'test-campaign';
const runtimeStore = new Map(); // `owner|key` → value
const READ_KEYS = new Set([
  'TestChar|empoweredStrikesDamageType',
  'TestChar|_Empowered_Strikes_usedRound',
  'TestChar|_Chosen_Rider_usedRound',
  'TestChar|elementalAttunementActive',
]);
const WRITE_KEYS = new Set([
  'TestChar|empoweredStrikesDamageType',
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
    // Provided because attackRollPostDamage.js imports rollExpressionDoubled
    // (module binding across the step chain — same reason as the tripwires
    // below). No crit-face test runs in this lane; the stub keeps the binding.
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
  // The Elemental Strikes face consumes the EA row's save contract through
  // buildSaveDc — a finite DC so the shared gate's finiteness check passes.
  buildSaveDc: vi.fn(() => 15),
}));

// ── Imports ──────────────────────────────────────────────────────

const { buildAttackRollDamageSteps } = await import('./attackRollDamageSteps.js');
const { setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { rollExpression } = await import('../../dice/diceRoller.js');
const { addEntry } = await import('../../ui/logService.js');
const { getCombatContext, getTargetFromAttacker } = await import('../../rules/combat/damageUtils.js');
const { featureModules } = await import('./features/index.js');
const { buildSaveDc } = await import('../../automation/common/savePrompt.js');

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

  it('gates on condition and chains feature data: false-condition handlers never run, null results skip, each feature receives the previous data', async () => {
    const skipped = vi.fn();
    const fired = vi.fn(async () => null);
    const second = vi.fn(async () => ({ data: { formula: '1d8+3 + 4 [Smite]', total: 15, rolls: [8, 3, 4] } }));
    const last = vi.fn(async () => ({ data: { formula: '1d8+3 + 4 [Smite] + 5 [Bonus]', total: 20, rolls: [8, 3, 4, 5] } }));
    featureModules.push(
      { condition: () => false, handler: skipped },
      { condition: () => true, handler: fired },
      { condition: () => true, handler: second },
      { condition: () => true, handler: last },
    );

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    const result = await step.handler(ctx);

    expect(skipped).not.toHaveBeenCalled();
    expect(fired).toHaveBeenCalledWith(ctx, { formula: '1d8+3', total: 11, rolls: [8, 3] });
    expect(second).toHaveBeenCalledWith(ctx, { formula: '1d8+3', total: 11, rolls: [8, 3] });
    // The fourth feature must receive the third feature's output, not the original data.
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

  it('applies feature data and keeps the step unsettled until sideEffects completes', async () => {
    let releaseGate;
    const gate = new Promise((resolve) => { releaseGate = resolve; });
    let settledWhileGateOpen = false;
    featureModules.push({
      condition: () => true,
      handler: async () => ({
        data: { formula: '1d8+3 + 6 [Feature]', total: 17, rolls: [8, 3, 6] },
        sideEffects: async () => { await gate; },
      }),
    });

    const ctx = makeCtx({ formula: '1d8+3', total: 11, rolls: [8, 3] });
    const pending = step.handler(ctx);
    pending.then(() => { settledWhileGateOpen = true; });
    // Macrotask barrier: a handler that forgot to await sideEffects would have
    // settled by now; the correct handler stays pending on the open gate.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settledWhileGateOpen).toBe(false);

    releaseGate();
    expect(await pending).toEqual({ data: { formula: '1d8+3 + 6 [Feature]', total: 17, rolls: [8, 3, 6] } });
    expect(settledWhileGateOpen).toBe(true);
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
  // The corrupt face is never repaired or overwritten.
  it('round-latch NaN gate: corrupt latches fail closed on BOTH lanes — no consume/replacement, one loud console.error per corrupt read', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const face of ['Empowered Strikes', 'Chosen Rider', 4, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
        // Damage-type modifier lane: stored type survives, nothing consumed.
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

        // Unarmed rider lane: no replacement dice, nothing stamped.
        runtimeStore.clear();
        runtimeStore.set('TestChar|_Chosen_Rider_usedRound', face);
        errSpy.mockClear();
        const riderCtx = makeUnarmedCtx([{ ...CHOSEN_RIDER, oncePerTurn: true }]);

        expect(await step.handler(riderCtx)).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
        expect(rollExpression).not.toHaveBeenCalled(); // no replacement rider dice
        expect(setRuntimeValue).not.toHaveBeenCalled(); // no latch stamp
        expect(addEntry).not.toHaveBeenCalled(); // no refusal row
        expect(runtimeStore.get('TestChar|_Chosen_Rider_usedRound')).toBe(face); // never repaired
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

  // fixpass#391: the rider modal pause CARRIES the rider row in data — the
  // pause snapshot (actionPipeline.js spreads result.data) + applyPauseState
  // hand it to pendingDamage._attackRider, the routing key the modal lane
  // branches on. Pre-fix the data-less return dropped the carry → clicks fell
  // to the generic damage-type composition ('+ undefined'/NaN face).
  it('opens the Enhanced Unarmed Strike choice modal CARRYING the rider row', async () => {
    const ctx = makeUnarmedCtx([CHOSEN_RIDER]);

    expect(await step.handler(ctx)).toEqual({
      data: { _attackRider: CHOSEN_RIDER },
      modal: {
        type: 'damageTypeChoice',
        props: { title: 'Chosen Rider — Enhanced Unarmed Strike', types: ['Option A', 'Option B'] },
      },
    });
  });

  // ── B3 (fixpass#1137) — Elemental Attunement ELEMENTAL STRIKES face ─────────
  // While the attunement is active, an Unarmed Strike hit offers the per-strike
  // damage-type choice (PHB 2024 pp.106-107). The shared OFFER GATE (row-first,
  // active flag, save-contract validation, DC resolution) is pinned directly in
  // elementalStrikesHandler.test.js — this lane pins only the pipeline FACE:
  // the pause shape, the _elementalStrikes token, and the no-double-face gate.
  describe('Elemental Strikes face (B3 fixpass#1137)', () => {
    const EA_ROW = {
      name: 'Elemental Attunement',
      automation: { type: 'elemental_attunement', saveType: 'STR', saveDc: 'ability', saveAbility: 'WIS' },
    };
    const makeEaCtx = (extra = {}) => ({
      ...makeUnarmedCtx([], { damageType: 'bludgeoning' }, { class: { major: { features: [EA_ROW] } } }),
      ...extra,
    });

    it('pauses with the damageTypeChoice chooser + the _elementalStrikes token while EA is active', async () => {
      runtimeStore.set('TestChar|elementalAttunementActive', true);
      const ctx = makeEaCtx({ targetName: 'Goblin' });

      const result = await step.handler(ctx);

      // The row's OWN save contract is consumed (saveType/saveDc/saveAbility verbatim).
      expect(buildSaveDc).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'elemental_attunement', saveType: 'STR', saveDc: 'ability', saveAbility: 'WIS' }),
        ctx.playerStats,
      );
      expect(result.modal).toEqual({
        type: 'damageTypeChoice',
        props: { title: 'Elemental Strikes — Damage Type', types: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'] },
      });
      expect(result.data._elementalStrikes).toEqual({
        featureName: 'Elemental Attunement',
        saveType: 'STR',
        saveDc: 15,
        targetName: 'Goblin',
      });
      // The base damage rides through untouched (the swap is the modal handler's job).
      expect(result.data.formula).toBe('1d4');
      expect(result.data.total).toBe(4);
      expect(result.data.rolls).toEqual([4]);
    });

    it('a stored Empowered-Strikes type OWNS the hit — the Elemental Strikes face stays silent (no double face)', async () => {
      runtimeStore.set('TestChar|empoweredStrikesDamageType', 'psychic');
      runtimeStore.set('TestChar|elementalAttunementActive', true);
      const ctx = makeUnarmedCtx([EMPOWERED_STRIKES], { damageType: 'bludgeoning' }, { class: { major: { features: [EA_ROW] } } });

      const result = await step.handler(ctx);

      expect(ctx.attack.damageType).toBe('psychic');
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'empoweredStrikesDamageType', null, 'test-campaign');
      // No EA modal on top of the applied stored type — the additive face never shadows one.
      expect(result).toEqual({ data: { formula: '1d4', total: 4, rolls: [4] } });
      expect(buildSaveDc).not.toHaveBeenCalled();
    });
  });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 09:23:31
// Lane: toppleMastery step ASSEMBLED via buildAttackRollDamageSteps()
// (attackRollDamageSteps.js; topple step). Mechanics named from source
// (buildToppleMasteryStep attackRollPostDamage.js:1110-1163): post-hit mastery resolution — on
// lastAttack.hit with Topple anywhere in the base/extra/choice union (:1122-1124), prompts the last
// target for a CON save (DC 8 + weapon ability mod + proficiency, resolveToppleSaveDc :1076-1083),
// announces a save_result (success:null), and on a failed save applies prone via the REAL
// addCondition + stamps activeConditionMeta (handleToppleFailure :1085-1108). Save-driven, not
// auto-on-hit: a saved target stays untouched. Gate FIX #1037: the old base-only refusal made the
// union hasTopple (:1124) dead code — extra/choice granted Topple now PROMPTS; only no-union
// Topple, or a choice-only grant already resolved at the tacticalMaster modal (ctx._tacticalMasterPending
// latch — the step returns it at :1069, the runner merges it onto ctx at actionPipeline.js:38; the
// modal confirm lane prompts the save, useCharActionsCleave.js:116-139; latch guard :1136), refuses.
// Consulted bytes census: getRuntimeValue('campaign','lastAttack',campaign) (:1117); collectWeaponMastery(
// lastAttack.attackName, playerStats) (:1120) — NOT ctx.attack.name (byte-source swap pinned in t4);
// writes via addCondition: setRuntimeValue(target,'activeConditions',[...,'prone']) + 'activeConditionMeta'
// (conditionSaveService.js:147-159).
// Never calls applyMasteryEffect (weaponMasteryHandler owns that lane — weaponMasteryHandler.test.js).
// Family map — cited, not re-pinned here:
// - Structure (name / subscribe 'tactical:done' / emit 'mastery:done' / index order):
//   attackRollDamageSteps.test.js structure lane (owner).
// - masteryDone terminal ({ _pipelineComplete:true } riding 'mastery:done' -> 'pipeline:complete'):
//   attackRollPostDamage.masteryDoneTerminal.test.js t1-t2 own it end-to-end through the REAL
//   runner (wiring ownership: attackRollDamageSteps.test.js golden census).
// - Tactical-master auto-apply exclusion of Topple: attackRollDamageSteps-tacticalMaster.test.js (#1036).
// - Cleave offer/resolve: attackRollDamageSteps-cleaveMastery.test.js (#1031).
// - collectWeaponMastery collection + mastery-case gate (#969/#970): passives lanes own it;
//   boundary stub here. addCondition append/dedup replace-not-stack + meta merge:
//   conditionSaveService.conditionManagement.test.js owns it — the stubbed getRuntimeValue here
//   returns null, so t5 pins only the empty-board append face. Aura/immunity suppression:
//   condition-save lanes; stub false here.
// No dice rolled in this lane — dice stubs are inert; the save roll lives behind the mocked
// createSaveListener promise. Guard legs reach their labeled branch: every miss-run pins
// not-called side effects, every armed run pins exact call arrays.
// Coverage map: t1 condition arms; t2 four guard refusals (miss / no-mastery-data / no-Topple /
// choice-with-latch, zero-effect pins); t3 union-gate prompt arms (extra-grant, choice-no-latch,
// base-with-latch dedup-scope) with exact prompt+announce bytes — and the save-SUCCESS no-write
// face (default stub resolves success:true); t4 the DEX branch of resolveToppleSaveDc via the
// lastAttack.attackName lookup (byte-source swap); t5 failed-save resolution: exact prone write +
// meta stamp + full log ledger; t6 corrupt-row refusal battery (Class A no-fallback, 2026-12-29 —
// PB census + ability-row faces refuse loudly before ANY write, latch-free step lane).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks (module-graph stubs for the assembled pipeline; this lane rolls no dice —
//    dice/save-prompt stubs stay inert except where the topple lane consults them) ────

vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionDoubled: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(() => Promise.resolve({})),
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
  isDistanceInRange: vi.fn(),
  isWithinRange: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

const { buildAttackRollDamageSteps } = await import('./attackRollDamageSteps.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { loadCombatSummary } = await import('../../encounters/combatData.js');
const { addEntry } = await import('../../ui/logService.js');
const { collectWeaponMastery } = await import('../../combat/automation/automationService.js');
const { applyMasteryEffect } = await import('../../automation/handlers/combat/weaponMasteryHandler.js');
const { createSaveListener } = await import('../../automation/common/savePrompt.js');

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

// Campaign-keyed runtime stub (#1029): source reads lastAttack under the literal
// characterKey 'campaign' (:1117); activeConditions/activeConditionMeta are consulted
// by the real addCondition via the injected getRuntimeValue.
function stubRuntime(lastAttack, extras = {}) {
  getRuntimeValue.mockImplementation((_characterKey, propertyName) => {
    if (propertyName === 'lastAttack') return lastAttack;
    if (propertyName in extras) return extras[propertyName];
    return null;
  });
}

// Always set the consulted bytes (falsifiability mandate): hit flag, targetName,
// and attackName are all consumed downstream of the guards.
const HIT_ON_ORC = { hit: true, targetName: 'Orc', attackName: 'Greataxe' };

const TOPPLE_BASE = { baseMastery: 'Topple', extraMasteries: [], choiceMasteries: [] };

// Full-literal announce byte pin (STR 3 + prof 3 -> DC 14; no attacks[] entry,
// Strength default resolveToppleSaveDc :1078).
const ANNOUNCE_ORC_14 = ['test-campaign', {
  type: 'save_result',
  characterName: 'TestChar',
  targetName: 'Orc',
  saveType: 'CON',
  saveDc: 14,
  description: 'Topple: Orc must make a DC 14 CON save (weapon Strength) or fall Prone.',
  success: null,
}];

function toppleStep(steps) {
  return steps.find((s) => s.name === 'toppleMastery');
}

function clearEffects() {
  collectWeaponMastery.mockClear();
  applyMasteryEffect.mockClear();
  createSaveListener.mockClear();
  addEntry.mockClear();
  setRuntimeValue.mockClear();
}

// ── Tests ────────────────────────────────────────────────────────

describe('toppleMastery step (assembled)', () => {
  let steps;

  beforeEach(() => {
    vi.resetAllMocks();
    stubRuntime(HIT_ON_ORC);
    loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Orc' }] });
    collectWeaponMastery.mockReturnValue(null);
    // Default save SUCCEEDS — the save-driven negative (saved target untouched:
    // no condition write) is pinned in t3's arms.
    createSaveListener.mockReturnValue({
      promptId: 'test-prompt-id',
      promise: Promise.resolve({ success: true }),
    });
    steps = buildAttackRollDamageSteps();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('t1 condition: armed only with a named attack and playerStats', () => {
    const step = toppleStep(steps);
    const arms = [
      ['armed: attack.name + playerStats', makeCtx({ attack: { name: 'Greataxe' } }), true],
      ['attack.name missing', makeCtx({ attack: {} }), false],
      ['playerStats missing', makeCtx({ attack: { name: 'Greataxe' }, playerStats: null }), false],
    ];
    for (const [label, ctx, expected] of arms) {
      expect(step.condition(ctx) ? true : false, label).toBe(expected);
    }
  });

  it('t2 refuses on guard misses — data {} with zero prompts, logs, or writes', async () => {
    const step = toppleStep(steps);

    // Run A: last attack missed (:1118 guard) — mastery collection never consulted.
    const ctxA = makeCtx({ attack: { name: 'Greataxe' } });
    stubRuntime({ hit: false, targetName: 'Orc', attackName: 'Greataxe' });
    const resA = await step.handler(ctxA);
    expect(resA).toEqual({ data: {} });
    expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', 'test-campaign');
    expect(collectWeaponMastery).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // Run B: hit but weapon has no mastery data (:1120-1121 guard). Byte-source swap:
    // ctx.attack.name is 'Greataxe' but collection must receive lastAttack.attackName (:1120).
    clearEffects();
    const ctxB = makeCtx({ attack: { name: 'Greataxe' } });
    stubRuntime({ hit: true, targetName: 'Orc', attackName: 'Longbow' });
    collectWeaponMastery.mockReturnValue(null);
    const resB = await step.handler(ctxB);
    expect(resB).toEqual({ data: {} });
    expect(collectWeaponMastery).toHaveBeenCalledWith('Longbow', ctxB.playerStats);
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // Run C: weapon has masteries but no Topple anywhere in the union (:1124-1125
    // refuses). Distinguishable from run D by the latch byte, from A/B by a
    // non-null collect return.
    clearEffects();
    const ctxC = makeCtx({ attack: { name: 'Greataxe' } });
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Push', extraMasteries: ['Vex'], choiceMasteries: [] });
    const resC = await step.handler(ctxC);
    expect(resC).toEqual({ data: {} });
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // Run D (FIX #1037 dedup): choice-only Topple already resolved at the
    // tacticalMaster modal — the runner merged its _tacticalMasterPending latch onto this
    // ctx at the pause (actionPipeline.js:38), and the confirm lane owns the CON save
    // (useCharActionsCleave.js:116-139). A Push pick must never force a Topple save,
    // a Topple pick must not double-prompt.
    clearEffects();
    const ctxD = makeCtx({ attack: { name: 'Greataxe' } });
    ctxD._tacticalMasterPending = true;
    collectWeaponMastery.mockReturnValue({ baseMastery: 'Push', extraMasteries: [], choiceMasteries: ['Topple'] });
    const resD = await step.handler(ctxD);
    expect(resD).toEqual({ data: {} });
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('t3 FIX #1037 union gate: Topple via extra, choice-without-modal, or base-with-modal all prompt with exact bytes; a SAVED target gets no writes', async () => {
    const step = toppleStep(steps);

    // Every arm was a silent pre-fix refusal when Topple sat outside baseMastery (old
    // base-only gate); the gate now trusts the hasTopple union (:1122-1124). The default
    // save stub resolves success:true, so each arm ALSO pins the save-driven negative:
    // prompt + announce only, zero condition writes. Failed-save RESOLUTION after the
    // gate is identical code for all arms — the exact prone write/log ledger is owned
    // by t5, not restated per arm.
    const arms = [
      ['extra-granted Topple (weapon_mastery_choice accumulation, automationPassives.js)',
        { baseMastery: 'Push', extraMasteries: ['Topple'], choiceMasteries: [] }, false],
      ['choice-granted Topple with NO modal latch — the step owns the prompt',
        { baseMastery: 'Push', extraMasteries: [], choiceMasteries: ['Topple'] }, false],
      ['base Topple WITH modal latch — dedup stays scoped to choice-only grants (never weakened)',
        { baseMastery: 'Topple', extraMasteries: [], choiceMasteries: ['Topple'] }, true],
    ];
    for (const [label, available, latch] of arms) {
      clearEffects();
      const ctx = makeCtx({ attack: { name: 'Greataxe' } });
      if (latch) ctx._tacticalMasterPending = true;
      stubRuntime(HIT_ON_ORC);
      collectWeaponMastery.mockReturnValue(available);
      const res = await step.handler(ctx);
      expect(res, label).toEqual({ data: {} });
      expect(collectWeaponMastery, label).toHaveBeenCalledWith('Greataxe', ctx.playerStats);
      expect(createSaveListener, label).toHaveBeenCalledWith('test-campaign', {
        targetName: 'Orc',
        saveType: 'CON',
        saveDc: 14,
      });
      expect(addEntry.mock.calls, label).toEqual([ANNOUNCE_ORC_14]);
      expect(setRuntimeValue, label).not.toHaveBeenCalled();
      expect(applyMasteryEffect, label).not.toHaveBeenCalled();
    }
  });

  it('t4 CON save DC resolves the weapon ability from lastAttack.attackName (DEX Longbow -> DC 15, not the STR default)', async () => {
    const step = toppleStep(steps);

    // resolveToppleSaveDc (:1077-1078) looks the weapon up under lastAttack.attackName —
    // ctx.attack.name 'Greataxe' (STR) must be ignored: 'Longbow' resolves to Dexterity 4,
    // prof 3 -> DC 15 (the STR default would give DC 13), and the announce names the
    // weapon ability. Every other byte on this path is already pinned in t2/t3.
    const ctx = makeCtx({
      attack: { name: 'Greataxe' },
      playerStats: {
        name: 'TestChar',
        abilities: [{ name: 'Strength', bonus: 3 }, { name: 'Dexterity', bonus: 4 }],
        automation: { actions: [], passives: [] },
        proficiency: 3,
        attacks: [{ name: 'Longbow', abilityName: 'Dexterity' }],
      },
    });
    stubRuntime({ hit: true, targetName: 'Goblin', attackName: 'Longbow' });
    collectWeaponMastery.mockReturnValue(TOPPLE_BASE);
    await step.handler(ctx);

    expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
      targetName: 'Goblin',
      saveType: 'CON',
      saveDc: 15,
    });
    expect(addEntry.mock.calls).toEqual([['test-campaign', {
      type: 'save_result',
      characterName: 'TestChar',
      targetName: 'Goblin',
      saveType: 'CON',
      saveDc: 15,
      description: 'Topple: Goblin must make a DC 15 CON save (weapon Dexterity) or fall Prone.',
      success: null,
    }]]);
  });

  it('t5 failed save: exact prone write + meta stamp + full log ledger', async () => {
    const step = toppleStep(steps);
    const ctx = makeCtx({ attack: { name: 'Greataxe' } });
    stubRuntime(HIT_ON_ORC);
    collectWeaponMastery.mockReturnValue(TOPPLE_BASE);
    createSaveListener.mockReturnValue({
      promptId: 'test-prompt-id',
      promise: Promise.resolve({ success: false }),
    });

    const result = await step.handler(ctx);

    expect(result).toEqual({ data: {} });
    // Real addCondition (conditionSaveService.js:147-159): dedupe-append prone,
    // then stamp meta with DC.
    expect(setRuntimeValue.mock.calls).toEqual([
      ['Orc', 'activeConditions', ['prone'], 'test-campaign'],
      ['Orc', 'activeConditionMeta', { prone: { dc: 14, ability: 'CON' } }, 'test-campaign'],
    ]);
    // announce (success:null) -> failed save_result -> ability_use, in order, exact bytes.
    expect(addEntry.mock.calls).toEqual([
      ANNOUNCE_ORC_14,
      ['test-campaign', {
        type: 'save_result',
        characterName: 'TestChar',
        rollType: 'save-topple',
        targetName: 'Orc',
        saveDc: 14,
        saveType: 'CON',
        success: false,
        description: 'Orc failed CON save vs Topple. Gains Prone condition.',
      }],
      ['test-campaign', {
        type: 'ability_use',
        characterName: 'TestChar',
        abilityName: 'Topple',
        description: 'TestChar used Topple on Orc — target failed CON save (DC 14, weapon Strength), fell Prone.',
        targetName: 'Orc',
      }],
    ]);
    expect(applyMasteryEffect).not.toHaveBeenCalled();
  });

  // Class A no-fallback law (PB-tail Topple family, 2026-12-29 — the step-lane
  // mirror of the hook pair's adjudicated resolvers in useCharActionsCleave.js /
  // useAttackDamageResolution.js): the retired `ability?.bonus || 0` /
  // `proficiency || 0` tails FABRICATED a lower CON DC on a corrupt character
  // row. resolveToppleSaveDc inspects the weapon-ability row + PB directly and
  // FAILS CLOSED before ANY write on this lane (no save prompt, no announce
  // row, no prone, no meta — the step degrades to { data: {} }; the attack
  // itself is adjudicated upstream). The `|| 'Strength'` weapon-ability default
  // is rules-true and stays — the corrupt faces below corrupt the ABILITY ROW /
  // PB, not the default. Mutant-discriminating: restore either `|| 0` tail →
  // the prompt arms with a fabricated DC (RED).
  it('t6 corrupt character row → loud refusal BEFORE the prompt — zero prompts, rows, or writes (no prone, no meta)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const step = toppleStep(steps);
    const baseStats = { name: 'TestChar', abilities: [{ name: 'Strength', bonus: 3 }], automation: { actions: [], passives: [] } };
    const arms = [
      ['PB 0', { ...baseStats, proficiency: 0 }, { abilityName: 'Strength', abilityBonus: 3, proficiency: 0 }],
      ["PB 'abc'", { ...baseStats, proficiency: 'abc' }, { abilityName: 'Strength', abilityBonus: 3, proficiency: 'abc' }],
      ['PB 2.5 (non-integer)', { ...baseStats, proficiency: 2.5 }, { abilityName: 'Strength', abilityBonus: 3, proficiency: 2.5 }],
      ['no ability rows at all', { ...baseStats, abilities: [], proficiency: 3 }, { abilityName: 'Strength', abilityBonus: undefined, proficiency: 3 }],
      ['weapon abilityName points at a missing row (Greataxe→Dexterity, no DEX row)', { ...baseStats, proficiency: 3, attacks: [{ name: 'Greataxe', abilityName: 'Dexterity' }] }, { abilityName: 'Dexterity', abilityBonus: undefined, proficiency: 3 }],
    ];
    for (const [label, playerStats, detail] of arms) {
      clearEffects();
      errSpy.mockClear();
      stubRuntime(HIT_ON_ORC);
      collectWeaponMastery.mockReturnValue(TOPPLE_BASE);
      const ctx = makeCtx({ attack: { name: 'Greataxe' }, playerStats });
      const res = await step.handler(ctx);
      expect(res, label).toEqual({ data: {} });
      expect(errSpy, label).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0], label).toEqual(['[attackRollPostDamage] Refusing Topple — weapon ability modifier or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', 'TestChar', detail]);
      expect(createSaveListener, label).not.toHaveBeenCalled();
      expect(addEntry, label).not.toHaveBeenCalled();
      expect(setRuntimeValue, label).not.toHaveBeenCalled();
      expect(applyMasteryEffect, label).not.toHaveBeenCalled();
    }
    errSpy.mockRestore();
  });
});

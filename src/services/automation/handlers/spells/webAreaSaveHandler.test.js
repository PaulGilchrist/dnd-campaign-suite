// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — IMPROVE-AND-TRIM pass: 8→8 cases. CONSOLIDATED the twin-call exact-config test: the full exact config census (incl. dcSuccess:'none') now lives once in the default-selection test; the dead-heightenTarget test slimmed to the single stamp run (B7-A #30 falsifier — the identical-clean-twin call was redundant). STRENGTHENED: missing-duration refusal pins the FULL popup string; the no-creatures gate adds the addEntry/setRuntimeValue zero-spend pins ("touches nothing" was under-pinned); the concentration test uses a marker summary object so a fabricated-empty-object pass-through fails deep equality. All seam-map line refs re-verified vs current bytes (index.js :266→:274/:538→:560, useSimpleSpellHandlers :412→:580 path moved under useSpellMetamagicFlow/, summary :265-267→buildWebSummary :240-244); .cast-immunity added to the sibling map.
// ── webAreaSave QUINTET #1992 (main) — handle() CAST ORCHESTRATION ──
// Full seam map: webAreaSaveHandler.areaSave.test.js header (#1989, owns the
// recurring processWebAreaSave lane). Liveness: automation/index.js:274
// import, :560 'web_area_save' → handle; fired by
// useSpellMetamagicFlow/useSimpleSpellHandlers.js:580
// areaExecute('web_area_save','DEX') — re-verified at source 2026-12-25.
// THIS FILE owns the cast lane: combat-context gate; target selection
//   (areaSpellUtils.js:19-22 resolveSelectedSpellTargets — no-metaCtx default
//   is ALL creatures INCLUDING the caster, run honestly); exact
//   createSaveListener config + dead heightenTarget byte inert (B7-A #30,
//   S268 sweep); success/fail
//   commit censuses (activeConditions + recurring-STR activeConditionMeta —
//   the cast lane owns the meta, the recurring lane never writes it;
//   addTargetResult ledgers; ordered ability_use/condition/save_result
//   full-string rows); storeSpellLastAttack rollback anchor; summary full
//   strings BOTH branches (buildWebSummary :240-244, call site :376); mixed
//   multi-target loop; concentration positive leg (dc 15 from
//   spellAbilities.saveDc — areaSpellUtils.js:28-29; the fallback legs live
//   in #1990).
// NOT here (verified owned by siblings): recurring-lane internals → #1989
//   .areaSave; guard shapes (no-match selection, null combatSummary, fallback
//   DCs, missing automation, roll-less saveResult) → #1990 .edgeCases; [web]
//   console.error catch legs → #1991 .errors; _web_<caster> tracking key, web
//   te stamps, merged expirations (finite 600 + until:'rest' — the ≥1-hour
//   ladder class, sweepClassForRounds(600)) → #1993 .zone; cast-time
//   condition-immunity gate → .cast-immunity (#34(iii), REAL immunities
//   module).
// No range gating in the cast lane: handle() never calls isWithinRange —
//   negative pin below; the recurring lane's range gate is #1989's.
// No dice (saves faked via captured createSaveListener promises), no timers:
//   promise awaits only. addExpiration + writeTargetEffectsBucket run UNMOCKED
//   and write through the mocked setRuntimeValue; logService rejects are
//   stubbed resolved (the console.error catch legs are #1991's).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  // Imported unmocked-by-lane by targetEffectsBucket (empty-bucket drain path)
  // and expirationQueue; never exercised here, mocked for surface completeness.
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../combat/automation/automationImmunities.js', () => ({
  playerIsImmuneToCondition: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  getCurrentCombatRound: vi.fn().mockReturnValue(1),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn().mockResolvedValue({}),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './webAreaSaveHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as combatData from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import * as damageRollback from '../../common/damageRollback.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

// Only name + spellAbilities.saveDc are read by the cast lane (buildSaveDc is
// mocked; registerSpellConcentration reads spellAbilities?.saveDc).
function makePlayerStats() {
  return {
    name: 'TestCaster',
    spellAbilities: { saveDc: 15 },
  };
}

function makeAction(metaCtx = { targets: ['Goblin'] }) {
  return {
    name: 'Web',
    automation: { type: 'web_area_save', saveType: 'DEX', saveDc: 15 },
    // Class A #1082: the chooser lane threads the sheet row (action.spell) —
    // the duration rides the spell leg exactly as production does (the disk
    // Web rows author 'Concentration, up to 1 hour'). Mirrors .zone sibling.
    spell: { name: 'Web', level: 2, duration: 'Concentration, up to 1 hour' },
    metaCtx,
  };
}

const FAIL = { success: false, roll: 5, total: 5 };
const SAVE = { success: true, roll: 14, total: 14 };

// Captured-promise stub: per-target outcomes, default FAIL. promptId is
// deterministic so log-row pins can reference it.
function stubSaveListener(resultsByTarget = {}, defaultResult = FAIL) {
  savePrompt.createSaveListener.mockImplementation((_campaign, cfg) => ({
    promptId: `web-${cfg.targetName}`,
    promise: Promise.resolve(resultsByTarget[cfg.targetName] ?? defaultResult),
  }));
}

const castContext = () => ({
  creatures: [
    { name: 'Goblin', type: 'monster' },
    { name: 'Orc', type: 'monster' },
    { name: 'TestCaster', type: 'player' },
  ],
});

const logCallsOfType = type =>
  logService.addEntry.mock.calls.filter(c => c[1].type === type);

const conditionWritesFor = name =>
  useRuntimeState.setRuntimeValue.mock.calls.filter(
    c => c[0] === name && c[1] === 'activeConditions',
  );

// ── Tests ──────────────────────────────────────────────────────

describe('webAreaSaveHandler.handle — cast orchestration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // null covers every `|| []` / `|| {}` fallback in the cast lane.
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(castContext());
    savePrompt.buildSaveDc.mockReturnValue(15);
    combatData.getCombatSummary.mockReturnValue({});
    logService.addEntry.mockResolvedValue({});
    damageRollback.addTargetResult.mockResolvedValue({});
    stubSaveListener();
  });

  it('Class A #1082: refuses with zero writes when the spell row carries no duration (the retired literal is DELETED)', async () => {
    // An action with NEITHER an automation duration NOR a spell leg — a corrupt
    // face. The validate-first guard refuses FIRST (before combat context, zone
    // tracking, clock, and saves): loud console.error + honest popup carrying
    // NO spend claim + ZERO writes. S98/#1163 post-spend re-shape: handle() IS
    // the applier and runs AFTER the confirm lane pays (areaExecute —
    // prepareSpellCast BEFORE spec.run), so the W13=A "Nothing spent." refusal
    // row would be a FALSE claim (#1119/#1157/#1163 doctrine) — the guard now
    // mints NO log row at all. Strongest form: addEntry NOT called + exact
    // console.error. The disk Web rows author the duration, so this only ever
    // fires on a corrupt row.
    const corrupt = { name: 'Web', metaCtx: { targets: ['Goblin'] } };

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(corrupt, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Web');
      // Full-string pin (refuseMissingWebDuration composes this exactly).
      expect(result.payload.description).toBe(
        "Web refused: the spell row's duration could not be resolved — zero writes.",
      );
      expect(errSpy).toHaveBeenCalledWith(
        '[webAreaSaveHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        corrupt,
      );
      expect(damageUtils.getCombatContext.mock.calls).toEqual([]); // refuses before any work
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
      // guard writes NOTHING (cast log AND refusal log both absent).
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('returns popup and touches nothing when no creatures in combat', async () => {
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Web',
        description: 'No creatures in combat. Web has no effect.',
      },
    });
    // Gate returns before storeSpellLastAttack (:271) — no rollback, zone,
    // concentration, save, or log work: "touches nothing" in full.
    expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('defaults to ALL creatures INCLUDING the caster when no targets specified', async () => {
    // areaSpellUtils.js:20 — selectedTargetNames falls back to every creature
    // in combat; the caster is promptable too (honest run).
    stubSaveListener({ Orc: SAVE, TestCaster: SAVE });

    const result = await handle(makeAction(null), makePlayerStats(), campaignName, null);

    // Full exact config census: target order AND the complete prompt payload
    // (dcSuccess:'none' is the save-prompt contract — pinned here, the one
    // place the clean-shape exact config lives).
    expect(savePrompt.createSaveListener.mock.calls.map(c => c[1])).toEqual([
      { targetName: 'Goblin', saveType: 'DEX', saveDc: 15, dcSuccess: 'none' },
      { targetName: 'Orc', saveType: 'DEX', saveDc: 15, dcSuccess: 'none' },
      { targetName: 'TestCaster', saveType: 'DEX', saveDc: 15, dcSuccess: 'none' },
    ]);
    expect(conditionWritesFor('Goblin')).toHaveLength(1);
    expect(conditionWritesFor('TestCaster')).toHaveLength(0);
    // Full-string own-composition canonical (1 affected / 2 saved).
    expect(result.payload.description).toBe(
      'Web affects 1 creature(s). Goblin is Restrained. 2 creature(s) saved. ' +
      'Affected creatures are Restrained (Speed 0, attack rolls against them have ' +
      'Advantage, their attacks have Disadvantage, Disadvantage on DEX saves). ' +
      'Restrained creatures can use their action to make a STR (Athletics) check vs DC 15 to break free.',
    );
    // Cast lane never range-gates (recurring-lane seam, #1989).
    expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
  });

  it('the dead heightenTarget byte never reaches the save-prompt config (B7-A #30 inertness)', async () => {
    // B7-A #30 (S268 family sweep): the metaCtx.heightenTarget disadvantage
    // read was DELETED as dead — the lane's only producer (areaExecute) stamps
    // metaCtx { targets } only. If the dead read ever returns, the config
    // grows a disadvantage key and this exact toEqual fails. The
    // no-heightenTarget twin call is redundant: the default-selection test's
    // exact config census already pins the clean shape.
    await handle(
      makeAction({ targets: ['Goblin'], heightenTarget: 'Goblin' }),
      makePlayerStats(),
      campaignName,
      null,
    );

    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveType: 'DEX',
      saveDc: 15,
      dcSuccess: 'none',
    });
  });

  it('success leg: no Restrained writes, exact success ledger and save_result row', async () => {
    stubSaveListener({ Goblin: SAVE });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'Goblin', 'activeConditions', expect.anything(), campaignName,
    );
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'Goblin', 'activeConditionMeta', expect.anything(), campaignName,
    );
    expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: 14,
      total: 14,
      conditions: [],
      appliedDamage: 0,
    });
    expect(logCallsOfType('save_result')).toHaveLength(1);
    expect(logCallsOfType('save_result')[0][1]).toEqual({
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-web',
      targetName: 'Goblin',
      saveDc: 15,
      saveType: 'DEX',
      success: true,
      description: 'Goblin succeeded on DEX save against Web.',
    });
    // Full-string own-composition canonical (unaffected branch).
    expect(result.payload.description).toBe('No creatures affected by Web. 1 creature(s) saved.');
  });

  it('failed save: rollback anchor, Restrained + recurring-STR meta, failure ledger, ordered log rows', async () => {
    // Stored conditions null → filtered [] + append (exact array, not contains).
    await handle(makeAction(), makePlayerStats(), campaignName, null);

    // Rollback anchor composed at handle :271-277.
    expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
      casterName: 'TestCaster',
      spellName: 'Web',
      saveType: 'DEX',
      saveDc: 15,
      attackScope: 'aoe',
    });

    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Goblin', 'activeConditions', ['restrained'], campaignName,
    );
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Goblin', 'activeConditionMeta', { restrained: { dc: 15, ability: 'str' } }, campaignName,
    );
    expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'failure',
      roll: 5,
      total: 5,
      conditions: ['restrained'],
      appliedDamage: 0,
    });

    // Log census: three rows in composition order, full strings.
    expect(logService.addEntry).toHaveBeenCalledTimes(3);
    expect(logService.addEntry.mock.calls.map(c => c[1].type)).toEqual([
      'ability_use', 'condition', 'save_result',
    ]);
    expect(logService.addEntry.mock.calls[0][1]).toEqual({
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Web',
      description: 'TestCaster casts Web! Goblin must make a DEX save (DC 15) or become Restrained by sticky webbing.',
      promptId: 'web-Goblin',
    });
    // condition row carries a prod timestamp — objectContaining, rest exact.
    expect(logService.addEntry.mock.calls[1][1]).toEqual(expect.objectContaining({
      type: 'condition',
      action: 'applied',
      characterName: 'Goblin',
      condition: 'Restrained',
      reason: 'Web spell',
      note: 'Goblin is Restrained by Web: Speed is 0, attack rolls against you have Advantage, your attack rolls have Disadvantage, and you have Disadvantage on Dexterity saving throws. STR save (DC 15) each turn or remain Restrained.',
    }));
    expect(logService.addEntry.mock.calls[2][1]).toEqual({
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-web',
      targetName: 'Goblin',
      saveDc: 15,
      saveType: 'DEX',
      success: false,
      description: 'Goblin failed DEX save against Web. Becomes Restrained by sticky webbing.',
    });
  });

  it('processes every selected target, one save each, mixed outcome summary full string', async () => {
    stubSaveListener({ Goblin: FAIL, Orc: SAVE });

    const result = await handle(
      makeAction({ targets: ['Goblin', 'Orc'] }),
      makePlayerStats(),
      campaignName,
      null,
    );

    const configs = savePrompt.createSaveListener.mock.calls.map(c => c[1]);
    expect(configs.map(c => c.targetName)).toEqual(['Goblin', 'Orc']);
    expect(conditionWritesFor('Goblin')).toHaveLength(1);
    expect(conditionWritesFor('Orc')).toHaveLength(0);
    expect(logCallsOfType('save_result')).toHaveLength(2);
    expect(result.type).toBe('popup');
    // Mixed counts (1 affected / 1 saved) — the default-selection test pins
    // the 1/2 composition; together the two pin dynamic counts.
    expect(result.payload.description).toBe(
      'Web affects 1 creature(s). Goblin is Restrained. 1 creature(s) saved. ' +
      'Affected creatures are Restrained (Speed 0, attack rolls against them have ' +
      'Advantage, their attacks have Disadvantage, Disadvantage on DEX saves). ' +
      'Restrained creatures can use their action to make a STR (Athletics) check vs DC 15 to break free.',
    );
  });

  it('registers concentration with saveDc 15 from spellAbilities and persists the summary', async () => {
    // Marker object: registerSpellConcentration must pass the LIVE combatSummary
    // through to addConcentration + storage.set — a fabricated empty object
    // would fail the deep-equality pins (a mocked {} return cannot tell them
    // apart).
    const summary = { round: 3, combatantCount: 2 };
    combatData.getCombatSummary.mockReturnValue(summary);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(concentrationService.addConcentration).toHaveBeenCalledWith(
      summary, 'TestCaster', 'Web', 15,
    );
    expect(storage.set).toHaveBeenCalledWith('combatSummary', summary, campaignName);
  });
});
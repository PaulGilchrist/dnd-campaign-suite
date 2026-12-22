// @maintained-by-ai 2026-12-13 — IMPROVE-AND-TRIM pass: ALL line refs re-verified vs current bytes (source shifted since the 2026-11-27 pass — refresh :92-93→:108-109, no-match :157-158→:177-179, automation guard :145→:165, success ??0 :37-38→:41-42, failure ??0 :109-110→:125-126, Array.isArray/|| {} :56/:91/:96→:60/:107/:112). Roll-less SUCCESS leg's condition-write census REMOVED as redundant — main (#1992 .test.js:235-240) already pins "no activeConditions/activeConditionMeta writes on success"; the ??0 ledger pins stay (this lane's). makePlayerStats slimmed to the 3 fields the cast lane reads (level/abilities dead weight — buildSaveDc mocked). Full sibling rescan (main/.errors/.zone/.areaSave + expireStaleEffects): all 8 cases unique, none removed — seam map below.
// ── webAreaSave QUINTET #1990 .edgeCases — handle() guards / odd shapes ──
// Full seam map: webAreaSaveHandler.areaSave.test.js header (#1989, the
// recurring processWebAreaSave lane). THIS file imports handle() ONLY and
// pins the guard/odd-shape surface the other four lanes delegate here:
//   • existing-Restrained refresh — restrainWebTarget filters the stale
//     'restrained' + re-apps LAST (:108-109), preserving other conditions;
//     main pins only the null-store append (['restrained']).
//   • no-match selected-names popup (:177-179) + early-return zero-spend
//     census — the DIFFERENT no-creatures gate (:170-172) is main's.
//   • null combatSummary → registerSpellConcentration no-op
//     (areaSpellUtils.js:27): no addConcentration, no storage.set.
//   • fallback concentrationDc (areaSpellUtils.js:28 `saveDc || 8 +
//     (proficiency || 2)` → 12 with prof 4, 10 with prof absent) — the
//     dc-15 positive leg is main (.test.js:351).
//   • missing action.automation → `|| {}` before buildSaveDc (:165).
//   • roll-less saveResult → ??0 ledger pins (roll:0/total:0) on BOTH cast
//     faces: saveSuccess (:41-42) + restrainWebTarget (:125-126); the
//     failure leg doubles as the non-array-store guard (:60/:107/:112).
// OWNED ELSEWHERE (not pinned here): cast orchestration, target-selection
//   default, real-roll ledgers, popup summary prose, activeConditionMeta
//   happy content, concentration dc-15 leg → main #1992 .test.js; [web]
//   console.error catch legs → #1991 .errors; `_web_<caster>` tracking + web
//   te stamps + merged expirations → #1993 .zone; recurring STR-save lane
//   incl its own roll-less ??0 legs + webTargetIsImmune → #1989 .areaSave.
// Note: no-metaCtx defaults to ALL creatures incl caster
//   (areaSpellUtils.js:20) — the missing-automation leg constrains metaCtx to
//   one target so only the :165 guard is exercised; selection mechanics stay
//   in main. No dice (saves faked via createSaveListener promises) → no
//   riggedRandom, no Math.random reads; no timers; setRuntimeValue writes
//   4-arg, campaignName last; getRuntimeValue is 2-PARAM (per #1878) — the
//   3rd campaignName arg at source READ sites is inert and the mocks never
//   assert it. No Date.now pins: handle-lane timestamps live only in
//   tracking-store writes (.zone) and log rows (.errors/main) — no assertion
//   here touches them, so no freeze.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (bare factories; base returns set in beforeEach) ──

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

// rangeCheck/immunities/combatData.getCurrentCombatRound are never called by
// the cast lane — mocked for import-graph honesty only.
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

vi.mock('../../../combat/automation/automationImmunities.js', () => ({
  playerIsImmuneToCondition: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './webAreaSaveHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as storage from '../../../ui/storage.js';
import * as damageRollback from '../../common/damageRollback.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

// Only the three fields the cast lane reads: name (casterName), proficiency
// (fallback DC legs), spellAbilities.saveDc (dc-15 leg — main's). buildSaveDc
// is mocked, so nothing else on playerStats is ever read.
function makePlayerStats() {
  return {
    name: 'TestCaster',
    proficiency: 4,
    spellAbilities: { saveDc: 15 },
  };
}

function statsWithout(keys) {
  const stats = makePlayerStats();
  for (const key of keys) delete stats[key];
  return stats;
}

function makeAction(automation = {}) {
  return {
    name: 'Web',
    automation: { type: 'web_area_save', saveType: 'DEX', saveDc: 15, ...automation },
    // Class A #1082: the chooser lane threads the sheet row (action.spell) —
    // the duration rides the spell leg exactly as production does (the disk
    // Web rows author 'Concentration, up to 1 hour'). Mirrors .zone sibling.
    spell: { name: 'Web', level: 2, duration: 'Concentration, up to 1 hour' },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster' },
    { name: 'Orc', type: 'monster' },
    { name: 'TestCaster', type: 'player' },
  ],
};

// One-target fixture: resolve the faked save with `saveResult`.
async function runOneTarget(action, stats, saveResult) {
  savePrompt.createSaveListener.mockReturnValue({
    promptId: 'web-save-edge',
    promise: Promise.resolve(saveResult),
  });
  return handle({ ...action, metaCtx: { targets: ['Goblin'] } }, stats, campaignName, null);
}

// ── Tests ──────────────────────────────────────────────────────

describe('webAreaSaveHandler.handle - edge cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Base returns re-set AFTER clearing (clearAllMocks keeps prior
    // mockReturnValue — setting them here is the resetAllMocks-safe pattern).
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    savePrompt.buildSaveDc.mockReturnValue(15);
    combatData.getCombatSummary.mockReturnValue({});
    logService.addEntry.mockResolvedValue({});
    damageRollback.addTargetResult.mockResolvedValue({});
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
  });

  it('refreshes an existing Restrained condition: filters then re-apps last, never skips', async () => {
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeConditions') return ['restrained', 'blinded'];
      if (key === 'activeConditionMeta') return { restrained: { dc: 10 } };
      return null;
    });

    await runOneTarget(makeAction(), makePlayerStats(), { success: false, roll: 5, total: 5 });

    // :108-109 — stale 'restrained' dropped, re-appended last, other
    // conditions preserved; 4-arg write with campaignName threaded.
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Goblin',
      'activeConditions',
      ['blinded', 'restrained'],
      campaignName,
    );
  });

  it('returns the :177-179 no-match popup and spends nothing when selected names match no creature', async () => {
    const result = await handle(
      { ...makeAction(), metaCtx: { targets: ['NonExistent'] } },
      makePlayerStats(),
      campaignName,
      null,
    );

    // Real spellNoticePopup builder — full-shape pin of the guard return.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Web',
        description: 'No creatures selected for Web.',
      },
    });
    // Early-return census: the whole cast pipeline stays unspent.
    expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(damageRollback.addTargetResult).not.toHaveBeenCalled();
  });

  it('skips concentration tracking entirely when combatSummary is null', async () => {
    combatData.getCombatSummary.mockReturnValue(null);

    const result = await runOneTarget(makeAction(), makePlayerStats(), { success: true, roll: 14, total: 14 });

    expect(result.type).toBe('popup');
    // areaSpellUtils.js:27 early return: no register, no persist.
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    expect(storage.default.set).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'spellAbilities missing', drop: ['spellAbilities'], expectedDc: 12 },
    { label: 'spellAbilities and proficiency missing', drop: ['spellAbilities', 'proficiency'], expectedDc: 10 },
  ])('fallback concentrationDc — $label → DC $expectedDc (areaSpellUtils.js:28)', async ({ drop, expectedDc }) => {
    const summary = {};
    combatData.getCombatSummary.mockReturnValue(summary);

    await runOneTarget(makeAction(), statsWithout(drop), { success: true, roll: 14, total: 14 });

    expect(concentrationService.addConcentration).toHaveBeenCalledTimes(1);
    expect(concentrationService.addConcentration).toHaveBeenCalledWith(
      summary,
      'TestCaster',
      'Web',
      expectedDc,
    );
    expect(storage.default.set).toHaveBeenCalledWith('combatSummary', summary, campaignName);
  });

  it('defaults missing action.automation to {} before buildSaveDc (:165)', async () => {
    // metaCtx pinned to one target: no-metaCtx defaults to ALL creatures
    // incl the caster (areaSpellUtils.js:20) — selection mechanics belong
    // to main; this leg only exercises the :165 `|| {}` guard. Class A
    // #1082: the spell leg carries the duration (the chooser lane threads the
    // sheet row) so the validate-first guard passes while automation stays
    // ABSENT — exactly the `|| {}` default this leg pins.
    await runOneTarget({ name: 'Web', spell: { duration: 'Concentration, up to 1 hour' }, metaCtx: { targets: ['Goblin'] } }, makePlayerStats(), {
      success: true,
      roll: 14,
      total: 14,
    });

    expect(savePrompt.buildSaveDc).toHaveBeenCalledTimes(1);
    expect(savePrompt.buildSaveDc).toHaveBeenCalledWith({}, makePlayerStats());
  });

  it.each([
    {
      label: 'failed save',
      saveResult: { success: false },
      ledger: {
        targetName: 'Goblin',
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['restrained'],
        appliedDamage: 0,
      },
    },
    {
      label: 'succeeded save',
      saveResult: { success: true },
      ledger: {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: 0,
        total: 0,
        conditions: [],
        appliedDamage: 0,
      },
    },
  ])('roll-less saveResult — $label ledger pins roll:0/total:0 via ??0', async ({ saveResult, ledger }) => {
    if (saveResult.success) {
      // Success leg runs on the beforeEach null-store default. "Saved
      // creature is never condition-touched" is main's census
      // (.test.js:235-240) — not re-pinned here; ??0 is this lane's point.
      await runOneTarget(makeAction(), makePlayerStats(), saveResult);
    } else {
      // Failure leg doubles as the non-array-store guard: every read returns
      // a truthy non-array {}, exercising Array.isArray at :60/:107 while
      // the `|| {}` read at :112 keeps the meta spread safe.
      useRuntimeState.getRuntimeValue.mockReturnValue({});
      await runOneTarget(makeAction(), makePlayerStats(), saveResult);
    }

    expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
    expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, ledger);
  });
});

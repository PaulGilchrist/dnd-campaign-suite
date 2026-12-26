// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ── webAreaSaveHandler.errors — cast-lane log-rejection swallowing ─────────
// Sole owner of the FIVE `[web] Error:` catch sites reachable from handle():
//   ability_use log (handle loop), ability_use log (immune-skip branch),
//   condition log + save_result-fail log (restrainWebTarget), save_result-
//   success log (saveSuccess).
// Sibling lanes own everything else: recurring-lane `[webAreaSave] Error:`
// sites (.areaSave), zone persistence + expirations (.zone), guard shapes and
// ZERO-console.error census (.edgeCases), happy-path content (.test.js).
// All four sites compose the identical literal "[web] Error:" + err, so a
// site is pinned by addEntry rejection ORDINAL + exact Error identity +
// exact console.error call count (anti-slop: no expect.any(Error) on the
// [web] pins). Single deterministic target (Goblin) — ordinal census:
//   fail path:    #1 ability_use → #2 condition → #3 save_result-fail
//   success path: #1 ability_use → #2 save_result-success (terminal)
//   immune-skip path: exactly one addEntry (the skip row) → one catch
// Swallowed rejections never advance or stall game state: catches only
// console.error; the save resolves via the captured createSaveListener
// promise (no timers). Lane separation ("[web]" here vs the recurring
// lane's "[webAreaSave]") is implied by the exact call-count + Nth-identity
// pins — no separate containment helper needed.
// Liveness: handle() is dispatched — automation/index.js 'web_area_save'
// slot (pinned by index.webDispatch.test.js).
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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
import * as combatData from '../../../encounters/combatData.js';
import * as damageRollback from '../../common/damageRollback.js';
import { playerIsImmuneToCondition } from '../../../combat/automation/automationImmunities.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    spellAbilities: { saveDc: 15 },
    ...overrides,
  };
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

function castAtGoblin() {
  return handle(
    { ...makeAction(), metaCtx: { targets: ['Goblin'] } },
    makePlayerStats(),
    campaignName,
    null,
  );
}

// Stub the captured save prompt (no timers — promise captured up front).
function stubSave({ success, roll }) {
  savePrompt.createSaveListener.mockReturnValue({
    promptId: `web-save-${success ? 'ok' : 'fail'}`,
    promise: Promise.resolve({ success, roll, total: roll }),
  });
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster' },
    { name: 'Orc', type: 'monster' },
    { name: 'TestCaster', type: 'player' },
  ],
};

// ── Tests ──────────────────────────────────────────────────────

describe('webAreaSaveHandler.handle - error handling', () => {
  let consoleSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    // null covers every `|| []` / `|| {}` fallback in the cast lane.
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
    savePrompt.buildSaveDc.mockReturnValue(15);
    combatData.getCombatSummary.mockReturnValue({});
    logService.addEntry.mockResolvedValue({});
    consoleSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fail path: all three log rejections swallowed in ordinal order — restraint + failure ledger survive, popup resolves', async () => {
    const errAbilityUse = new Error('ability_use log down');
    const errCondition = new Error('condition log down');
    const errSaveFail = new Error('save_result failure log down');
    stubSave({ success: false, roll: 5 });
    logService.addEntry
      .mockRejectedValueOnce(errAbilityUse) // #1 ability_use (handle loop)
      .mockRejectedValueOnce(errCondition)  // #2 condition (restrainWebTarget)
      .mockRejectedValueOnce(errSaveFail);  // #3 save_result-fail (restrainWebTarget)

    const result = await castAtGoblin();

    // Every log attempt still happens; each rejection is caught at its own site.
    expect(logService.addEntry).toHaveBeenCalledTimes(3);
    expect(consoleSpy).toHaveBeenCalledTimes(3);
    expect(consoleSpy).toHaveBeenNthCalledWith(1, '[web] Error:', errAbilityUse);
    expect(consoleSpy).toHaveBeenNthCalledWith(2, '[web] Error:', errCondition);
    expect(consoleSpy).toHaveBeenNthCalledWith(3, '[web] Error:', errSaveFail);

    // State-write survival: total log failure must not stop the cast.
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Goblin', 'activeConditions', ['restrained'], campaignName,
    );
    expect(damageRollback.addTargetResult).toHaveBeenCalledWith(
      campaignName,
      { targetName: 'Goblin', saveResult: 'failure', roll: 5, total: 5, conditions: ['restrained'], appliedDamage: 0 },
    );
    expect(result.type).toBe('popup');
  });

  it('success path: save_result-success log rejection is swallowed after the success ledger lands — terminal catch, no restraint', async () => {
    const errSaveOkLog = new Error('save_result success log down');
    stubSave({ success: true, roll: 14 });
    logService.addEntry
      .mockResolvedValueOnce({})           // #1 ability_use
      .mockRejectedValueOnce(errSaveOkLog); // #2 save_result success (last op in saveSuccess)

    const result = await castAtGoblin();

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith('[web] Error:', errSaveOkLog);

    // Success ledger is awaited BEFORE the rejected log — must be exact.
    expect(damageRollback.addTargetResult).toHaveBeenCalledWith(
      campaignName,
      { targetName: 'Goblin', saveResult: 'success', roll: 14, total: 14, conditions: [], appliedDamage: 0 },
    );
    // Terminal catch: exactly the two cast-lane logs, and a success never restrains.
    expect(logService.addEntry).toHaveBeenCalledTimes(2);
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'Goblin', 'activeConditions', expect.anything(), campaignName,
    );
    expect(result.type).toBe('popup');
  });

  it('immune-skip path: the skip row log rejection is swallowed — no save prompt, no restraint, saved tallied', async () => {
    const errSkipLog = new Error('immune skip log down');
    playerIsImmuneToCondition.mockReturnValue(true);
    logService.addEntry.mockRejectedValueOnce(errSkipLog); // #1 ability_use (immune-skip branch)

    const result = await handle(
      { ...makeAction(), metaCtx: { targets: ['TestCaster'] } },
      makePlayerStats(),
      campaignName,
      null,
      [{ name: 'TestCaster', computedStats: {} }],
    );

    // Exactly the one skip row is attempted; its rejection is caught in-branch.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith('[web] Error:', errSkipLog);

    // An immune creature never goes through the save: no prompt, no restraint.
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'TestCaster', 'activeConditions', expect.anything(), campaignName,
    );
    expect(result.type).toBe('popup');
  });
});

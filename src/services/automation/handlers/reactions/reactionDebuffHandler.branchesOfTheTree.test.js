// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:21:13
// reactionDebuffHandler octet — lane: BRANCHES OF THE TREE (effect
// 'teleport_and_slow' — 2024 Path of the World Tree lv6 Barbarian Reaction;
// the fixture action shape mirrors public/data/2024/classes.json
// byte-for-byte; dispatched via automation/index.js `reaction_debuff` →
// handle → EFFECT_ROUTES). Nine-file seam map lives in
// .attacksVsAlly.test.js — this lane owns: the Rage gate, campaign-root
// activeCreatureName (+ cached cs-mirror fallback), the once-per-round latch
// (_Branches_of_the_Tree_usedRound, incl. the corrupt-latch NaN gate that
// fails closed), the gateBranchesInRange grid gate + the corrupt
// range/teleportRange validate-first guards, the STR save DC (8+STR+prof),
// the FAILED-SAVE consequence chain (CLA-384 merged te write, §8.1
// teleport-token-move seam OFF/ON, 1-round expiration, save_result rows,
// listener teardown), the single ability_use row (skipUseLogTail), and the
// save-result listener lifecycle incl. the promptId guard.
//
// Deterministic: runtime/logService/range/savePrompt/teleportService fully
// mocked; no Math.random on this route (the d20 sims belong to other lanes);
// Date.now() timestamps unpinned by design. Te writes are pinned through the
// handler's own setRuntimeValue channel (writeTargetEffectsBucket) — registry
// internals belong to targetEffectDefinitions.test.js. infoPopup is the REAL
// dependency-free builder (family mirror-mock purge). Turn-based only: the
// latch matures at round seams, never a wall-clock timer.
//
// Trim 2026-12-24 (20 → 15 tests): the two target-resolution faces folded
// into one it.each; the failed-save legs sharing ONE execution path
// (gridless advisory suffix, expiration, save_result row) + the listener
// teardown folded into the single 'on fail: teleports — ...' consequence-
// chain test (§8.1 ON keeps its own token-move pin); refusal legs
// strengthened to full zero-write censuses. (Historical: the attacksVsAlly
// lane's 2-arg resolveMapPositions defect never touched this lane — the gate
// resolves grid positions from getCombatSummary + areCreaturesPositioned.)

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
  resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
  setRuntimeObject: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(),
  rangeToFeet: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue({ round: 1, creatures: [] }),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn().mockResolvedValue({
    attackEvent: null,
    attackerName: null,
    targetName: null,
    primaryDamage: 0,
    secondaryDamage: 0,
    totalDamage: 0,
    damageTypes: [],
  }),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

// infoPopup deliberately NOT mocked: it is a dependency-free pure builder, so
// the REAL one keeps every popup assertion below honest about the actual
// production popup envelope (family idiom — attacksVsAlly/earlyExits lanes).

vi.mock('../../../encounters/combatData.js', () => ({
  getActiveCreatureName: vi.fn(),
  getCombatSummary: vi.fn(),
  getCurrentCombatRound: vi.fn(() => 1),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
  createSaveListener: vi.fn().mockReturnValue({ promptId: 'test-prompt-id' }),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// L5-003 §8.1: token-move seam — default OFF keeps the advisory log byte-identical.
vi.mock('../../../combat/teleportService.js', () => ({
  applyTeleportTokenMove: vi.fn(async () => ({ moved: false, reason: 'token-moving-off' })),
}));

import { handle } from './reactionDebuffHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as combatData from '../../../encounters/combatData.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as teleportService from '../../../combat/teleportService.js';

const campaignName = 'test-campaign';
const mapName = 'test-map';

let addEventListenerSpy;
let removeEventListenerSpy;

// The lane consumes exactly name / proficiency / abilities (STR modifier) —
// no class fixture: the bardic-die lane belongs to the sibling routes, and a
// barbarian carrying bardic_die here would mislead.
function makeBarbarianStats(overrides = {}) {
  return {
    name: 'Thulgar',
    proficiency: 3,
    level: 6,
    abilities: [
      { name: 'Strength', bonus: 4 },
      { name: 'Dexterity', bonus: 2 },
      { name: 'Constitution', bonus: 3 },
    ],
    ...overrides,
  };
}

// Mirrors the production automation in public/data/2024/classes.json.
// Helpers MERGE overrides, never replace wholesale.
function makeTeleportAction(automation = {}) {
  return {
    name: 'Branches of the Tree',
    automation: {
      type: 'reaction_debuff',
      effect: 'teleport_and_slow',
      saveType: 'STR',
      saveDcExpression: '8 + STR modifier + proficiency_bonus',
      range: '30 ft',
      teleportRange: '5 ft',
      ...automation,
    },
  };
}

// CLA-041: handler is rage-gated — default store has Rage ACTIVE (mirrors
// combatStanceHandler writing activeBuffs {name:'Rage'} on rage press).
function ragingStore(extra = {}) {
  return (key, subkey) => {
    if (subkey === 'activeBuffs') return [{ name: 'Rage', effect: 'stance' }];
    if (Object.prototype.hasOwnProperty.call(extra, `${key}.${subkey}`)) return extra[`${key}.${subkey}`];
    return null;
  };
}

function getSaveHandler() {
  return addEventListenerSpy.mock.calls.find(call => call[0] === 'save-result')?.[1];
}

function failedSave() {
  return getSaveHandler()({ detail: { promptId: 'test-prompt-id', success: false } });
}

function teWrites() {
  return useRuntimeState.setRuntimeValue.mock.calls.filter(
    call => call[0] === 'campaign' && call[1] === 'targetEffects'
  );
}

function teleportedLog() {
  return logService.addEntry.mock.calls
    .map(c => c[1])
    .find(e => e.automationType === 'branches_of_the_tree_teleported');
}

beforeEach(() => {
  vi.clearAllMocks();
  useRuntimeState.getRuntimeValue.mockImplementation(ragingStore());
  useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
  rangeValidation.rangeToFeet.mockReturnValue(30);
  rangeCheck.isWithinRange.mockResolvedValue(true);
  combatData.getActiveCreatureName.mockReturnValue(null);
  combatData.loadCombatSummary.mockResolvedValue(undefined);
  combatData.getCombatSummary.mockReturnValue(null);
  combatData.getCurrentCombatRound.mockReturnValue(1);
  teleportService.applyTeleportTokenMove.mockResolvedValue({ moved: false, reason: 'token-moving-off' });
  addEventListenerSpy = vi.fn();
  removeEventListenerSpy = vi.fn();
  Object.defineProperty(window, 'addEventListener', { value: addEventListenerSpy, writable: true, configurable: true });
  Object.defineProperty(window, 'removeEventListener', { value: removeEventListenerSpy, writable: true, configurable: true });
});

describe('branchesOfTheTree (teleport_and_slow)', () => {
  it('refuses when Rage is not active, logs refusal, opens no save prompt (CLA-041 defect 3)', async () => {
    useRuntimeState.getRuntimeValue.mockImplementation((key, subkey) => {
      if (subkey === 'activeBuffs') return [];
      return null;
    });

    const result = await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toMatch(/refused — Rage is not active/);
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'automation',
        automationType: 'branches_of_the_tree_refused',
        characterName: 'Thulgar',
        reason: 'not_raging',
      })
    );
    // Refusal leg spends nothing — zero writes of any kind (CLA-041).
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // CLA-041 defect 2: campaign-root activeCreatureName is the truth — the
  // cached cs mirror lags (useCharActionsAttackHandlers.js:119 seam). Both
  // faces also pin the STR save DC: 8 + STR 4 + prof 3 = 15.
  it.each([
    { label: 'campaign-root truth wins over the stale cs mirror', root: 'Bandit 1', mirror: 'Wild_Sage_Druid', expected: 'Bandit 1' },
    { label: 'cached cs mirror is the fallback when campaign-root truth is absent', root: null, mirror: 'Goblin', expected: 'Goblin' },
  ])('resolves the trigger target: $label', async ({ root, mirror, expected }) => {
    combatData.getActiveCreatureName.mockReturnValue(mirror);
    useRuntimeState.getRuntimeValue.mockImplementation(ragingStore(
      root ? { 'campaign.activeCreatureName': root } : {}
    ));

    const result = await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    expect(result.type).toBe('popup');
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: expected,
      saveType: 'STR',
      saveDc: 15,
      attackerName: 'Thulgar',
    });
  });

  it('refuses when no active creature, logs refusal, opens no save prompt', async () => {
    const result = await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toContain('No active creature found');
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'automation',
        automationType: 'branches_of_the_tree_refused',
        characterName: 'Thulgar',
        reason: 'no_active_creature',
      })
    );
    // Refusal leg spends nothing — zero writes (no latch stamp, no te).
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('refuses a second press in the same round via reaction latch (CLA-041 defect 5)', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Bandit 1');
    useRuntimeState.getRuntimeValue.mockImplementation(ragingStore({
      'Thulgar._Branches_of_the_Tree_usedRound': { round: 1, activeCreature: 'Thulgar' },
    }));

    const result = await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toMatch(/already been used this round/);
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'automation',
        automationType: 'branches_of_the_tree_refused',
        reason: 'reaction_spent',
      })
    );
    // Refusal leg spends nothing — zero writes (no re-stamp of the latch).
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('stamps the once-per-round latch when the reaction is accepted (CLA-041 defect 5)', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Bandit 1');

    await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Thulgar',
      '_Branches_of_the_Tree_usedRound',
      { round: 1, activeCreature: 'Thulgar' },
      campaignName
    );
  });

  // fixpass#849 census F1 — ROUND-LATCH FAMILY FIX WAVE BATCH B: the
  // corrupt-latch NaN gate. Non-record faces and corrupt-.round records are
  // BOTH corrupt under the canonical { round, activeCreature } shape — the
  // guard must fail closed (popup refusal, zero rows, zero writes) instead of
  // answering "not used" and re-firing the teleport+slow reaction in the same
  // round. The corrupt face is never repaired or overwritten.
  it('round-latch NaN gate: a corrupt latch fails closed — no save prompt, no te, no latch stamp, no refusal row, one loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const face of ['Branches of the Tree', 1, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
        combatData.getActiveCreatureName.mockReturnValue('Bandit 1');
        const latchSeed = { 'Thulgar._Branches_of_the_Tree_usedRound': face };
        useRuntimeState.getRuntimeValue.mockImplementation(ragingStore(latchSeed));
        errSpy.mockClear();

        const result = await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Branches of the Tree could not be used — its stored round latch is invalid. Nothing was spent.');
        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        expect(teWrites()).toHaveLength(0);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(latchSeed['Thulgar._Branches_of_the_Tree_usedRound']).toBe(face); // never repaired or overwritten
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  it('returns popup when out of range (map active, both on map)', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Goblin');
    useRuntimeState.getRuntimeValue.mockImplementation(ragingStore({
      '__map__.activeMapName': 'test-map',
    }));
    const mockCombatSummary = {
      round: 1,
      players: [{ name: 'Thulgar', gridX: 1, gridY: 1 }],
      creatures: [{ name: 'Goblin', gridX: 10, gridY: 10 }],
    };
    combatData.getCombatSummary.mockReturnValue(mockCombatSummary);
    rangeCheck.isWithinRange.mockResolvedValue(false);

    const result = await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toContain('out of range');
    expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('Thulgar', 'Goblin', 30);
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'automation',
        automationType: 'branches_of_the_tree_refused',
        reason: 'out_of_range',
      })
    );
    // Refusal leg spends nothing — zero writes (no latch stamp, no te).
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2): the
  // retired `auto.range || '30_ft'` tail inside gateBranchesInRange is
  // DELETED — a missing/blank range refuses at the lane entry, BEFORE the
  // gate (the gate's refusal row stays purely the out_of_range face). The
  // 2024 disk row authors '30 ft' (the fixture mirrors it byte-for-byte), so
  // this face only ever fired on corrupt rows. Healthy control: the
  // out-of-range pin above + the proceed pins (disk range → byte-identical
  // gate).
  it.each([
    { label: 'range is missing', automation: { range: undefined } },
    { label: 'range is blank', automation: { range: '  ' } },
  ])('refuses with zero writes when the $label (Class A #1115 — the fabricated 30_ft tail is DELETED)', async ({ automation }) => {
    combatData.getActiveCreatureName.mockReturnValue('Goblin');
    useRuntimeState.getRuntimeValue.mockImplementation(ragingStore({
      '__map__.activeMapName': 'test-map',
    }));
    combatData.getCombatSummary.mockReturnValue({
      round: 1,
      players: [{ name: 'Thulgar', gridX: 1, gridY: 1 }],
      creatures: [{ name: 'Goblin', gridX: 10, gridY: 10 }],
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(makeTeleportAction(automation), makeBarbarianStats(), campaignName, mapName);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Branches of the Tree could not be used — its automation block carries no range. Nothing was spent.');
      expect(errSpy).toHaveBeenCalledWith(
        '[reactionDebuffHandler] Refusing Branches of the Tree — automation block carries no range; corrupt row, zero writes (never fabricate):',
        makeTeleportAction(automation).automation,
      );
      // W13-A (refusalLog.js:7-8): a corrupt automation block is NOT a
      // rules refusal row — console-only, NO branches_of_the_tree_refused
      // row (owner ruling 2026-12-29 aligned this data-hole face off the
      // refuse() row channel; the rule-blocked faces keep their rows).
      expect(logService.addEntry).not.toHaveBeenCalled();
      // Zero writes: no range gate, no save prompt, no latch stamp, no te.
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(teWrites()).toHaveLength(0);
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  // Class A #1125 (S53 — the #1115 range-guard twin on the teleportRange face):
  // the retired `rangeToFeet(auto.teleportRange || '5 ft') || 5` DOUBLE tail is
  // DELETED — a missing/blank/unparseable/non-positive teleportRange refuses at
  // the lane entry with the 'teleport_range_missing' reason (zero writes: no
  // gate, no save prompt, no latch stamp, no te). The 2024 disk row authors
  // '5 ft' (the fixture mirrors it byte-for-byte), so this face only ever fired
  // on corrupt rows. Healthy control: the proceed pins below (disk teleportRange
  // → byte-identical te value 5 + maxFeet 5).
  it.each([
    { label: 'teleportRange is missing', automation: { teleportRange: undefined }, feet: null },
    { label: 'teleportRange is blank', automation: { teleportRange: '  ' }, feet: null },
    { label: 'teleportRange is unparseable', automation: { teleportRange: 'abc' }, feet: null },
    { label: 'teleportRange is zero', automation: { teleportRange: '0 ft' }, feet: 0 },
  ])('refuses with zero writes when the $label (Class A #1125 — the fabricated 5-ft double tail is DELETED)', async ({ automation, feet }) => {
    combatData.getActiveCreatureName.mockReturnValue('Goblin');
    useRuntimeState.getRuntimeValue.mockImplementation(ragingStore({
      '__map__.activeMapName': 'test-map',
    }));
    combatData.getCombatSummary.mockReturnValue({
      round: 1,
      players: [{ name: 'Thulgar', gridX: 1, gridY: 1 }],
      creatures: [{ name: 'Goblin', gridX: 10, gridY: 10 }],
    });
    // The corrupt face refuses BEFORE the gate, so rangeToFeet is consulted
    // exactly once — with the corrupt teleportRange text.
    rangeValidation.rangeToFeet.mockReturnValue(feet);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(makeTeleportAction(automation), makeBarbarianStats(), campaignName, mapName);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Branches of the Tree could not be used — its automation block carries no usable teleport range. Nothing was spent.');
      expect(errSpy).toHaveBeenCalledWith(
        '[reactionDebuffHandler] Refusing Branches of the Tree — automation block carries no usable teleportRange; corrupt row, zero writes (never fabricate):',
        makeTeleportAction(automation).automation,
      );
      // W13-A (refusalLog.js:7-8): a corrupt automation block is NOT a
      // rules refusal row — console-only, NO branches_of_the_tree_refused
      // row (owner ruling 2026-12-29; the 'teleport_range_missing' machine
      // token retired with the row).
      expect(logService.addEntry).not.toHaveBeenCalled();
      // Zero writes: no range gate, no save prompt, no latch stamp, no te.
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(teWrites()).toHaveLength(0);
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  // Class A — save-DC input gate (the retired `proficiency || 0` tail is
  // DELETED): a corrupt/missing proficiency bonus or a corrupt/missing STR
  // bonus must FAIL CLOSED instead of laundering to a fabricated LOWER/NaN DC.
  // The STR modifier is validated from the ROW directly (family shape —
  // resolveEnergyRedirectionSaveDc / resolveToppleSaveDc): a missing row, an
  // undefined bonus, or a corrupt bonus all coerce to a non-finite Number(...)
  // → the gate refuses. (The retired getAbilityModifier read laundered a
  // missing/corrupt row to a legal-looking finite 0 via its `?? 0` tail — the
  // missing-row faces below pin that gap closed.) The guard fires BEFORE the
  // first writes (save prompt, latch stamp, ability_use row): loud
  // console.error, defect-naming popup, ZERO writes, NO
  // branches_of_the_tree_refused row (developer guard — refusalLog law W13-A
  // keeps developer-only data-hole guards console-only). PB is a positive
  // integer per the books; the STR modifier is FINITE (negative is LEGAL).
  // Healthy control (last block below): inputs unchanged → DC 15 resolves,
  // prompt fires, latch stamps — the guard never over-fires.
  it('save-DC input gate: corrupt proficiency or STR modifier fails closed — no save prompt, no te, no latch stamp, no log row, one loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      combatData.getActiveCreatureName.mockReturnValue('Bandit 1');

      // Corrupt proficiency faces (STR modifier stays healthy at 4). PB is a
      // positive integer per the books — missing/null/0/negative/non-integer/
      // string/NaN/Infinity are ALL corrupt-only here.
      for (const prof of [undefined, null, 0, -1, 2.5, '3', NaN, Infinity]) {
        useRuntimeState.getRuntimeValue.mockImplementation(ragingStore());
        errSpy.mockClear();

        const result = await handle(makeTeleportAction(), makeBarbarianStats({ proficiency: prof }), campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Branches of the Tree could not be used — its save DC inputs are invalid. Nothing was spent.');
        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        expect(teWrites()).toHaveLength(0);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
      }

      // Corrupt STR-bonus faces (proficiency stays healthy at 3). The STR
      // modifier is validated from the ROW directly, so the corrupt bonus
      // rides the row: 'abc'/NaN/{} all coerce to a non-finite Number(...) →
      // the gate refuses. (Under the retired getAbilityModifier read these same
      // values were passed through verbatim and would have fabricated a
      // string/NaN/object DC — the missing-row faces below are the gap the
      // direct-row tightening closes.)
      for (const strBonus of ['abc', NaN, {}]) {
        useRuntimeState.getRuntimeValue.mockImplementation(ragingStore());
        errSpy.mockClear();

        const result = await handle(makeTeleportAction(), makeBarbarianStats({ abilities: [
          { name: 'Strength', bonus: strBonus },
          { name: 'Dexterity', bonus: 2 },
          { name: 'Constitution', bonus: 3 },
        ] }), campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Branches of the Tree could not be used — its save DC inputs are invalid. Nothing was spent.');
        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        expect(teWrites()).toHaveLength(0);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
      }

      // Class C family tightening — the MISSING-ROW laundering gap: under the
      // retired getAbilityModifier read an absent STR row, a `bonus: undefined`
      // row, or an absent abilities array laundered to a legal-looking finite 0
      // (`?? 0`), PASSED the finiteness gate, and proceeded with a fabricated
      // LOWER DC (8 + 0 + PB). Direct-row inspection coerces Number(undefined)
      // → NaN → the gate refuses. Exact corrupt-input payload (proficiency
      // healthy at 3; the laundered STR modifier now refuses as NaN, never a
      // fabricated 0) + the zero-write census.
      const missingRowAbilities = [
        [{ name: 'Dexterity', bonus: 2 }, { name: 'Constitution', bonus: 3 }], // STR row absent
        [{ name: 'Strength', bonus: undefined }, { name: 'Dexterity', bonus: 2 }, { name: 'Constitution', bonus: 3 }], // STR bonus undefined
        undefined, // abilities array absent
      ];
      for (const abilities of missingRowAbilities) {
        useRuntimeState.getRuntimeValue.mockImplementation(ragingStore());
        errSpy.mockClear();

        const result = await handle(makeTeleportAction(), makeBarbarianStats({ abilities }), campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Branches of the Tree could not be used — its save DC inputs are invalid. Nothing was spent.');
        expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
        expect(teWrites()).toHaveLength(0);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
        expect(errSpy).toHaveBeenCalledWith(
          '[reactionDebuffHandler] Refusing Branches of the Tree — save DC inputs are corrupt (proficiency must be a positive integer, STR modifier must be finite); zero writes (never fabricate):',
          'Thulgar',
          { proficiency: 3, strMod: NaN },
        );
      }

      // Healthy control — inputs unchanged: DC resolves (8 + STR 4 + prof 3 =
      // 15), the save prompt fires, the latch stamps, NO console.error.
      useRuntimeState.getRuntimeValue.mockImplementation(ragingStore());
      errSpy.mockClear();

      const healthy = await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

      expect(healthy.type).toBe('popup');
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Bandit 1',
        saveType: 'STR',
        saveDc: 15,
        attackerName: 'Thulgar',
      });
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Thulgar',
        '_Branches_of_the_Tree_usedRound',
        { round: 1, activeCreature: 'Thulgar' },
        campaignName
      );
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('proceeds when one creature not on map (assumes in range)', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Goblin');
    useRuntimeState.getRuntimeValue.mockImplementation(ragingStore({
      '__map__.activeMapName': 'test-map',
    }));
    const mockCombatSummary = {
      round: 1,
      players: [{ name: 'Thulgar', gridX: 5, gridY: 5 }],
      creatures: [{ name: 'Goblin' }], // no grid position
    };
    combatData.getCombatSummary.mockReturnValue(mockCombatSummary);

    const result = await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('STR saving throw');
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveType: 'STR',
      saveDc: 15,
      attackerName: 'Thulgar',
    });
  });

  it('logs exactly ONE ability_use per press (CLA-041 defect 6 duplicate tail)', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Goblin');

    await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    const abilityUseCalls = logService.addEntry.mock.calls.filter(
      call => call[1]?.type === 'ability_use' && call[1]?.abilityName === 'Branches of the Tree'
    );
    expect(abilityUseCalls).toHaveLength(1);
    expect(abilityUseCalls[0][1].description).toContain('Goblin must make STR save');
  });

  // The FULL failed-save consequence chain in ONE pass — every leg below
  // shares this single execution path (handle → failedSave): CLA-384 merged
  // te write, §8.1 seam-OFF advisory (default moved:false), 1-round
  // expiration, honest save_result row, listener teardown. §8.1 seam ON has
  // its own token-move pin below.
  it('on fail: teleports — stamps branches_of_the_tree_teleport marker te in the SAME merged write, expires speed_reduction, logs save_result, removes listener', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Bandit 1');
    rangeValidation.rangeToFeet.mockImplementation(r => (String(r).includes('5') ? 5 : 30));

    await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);
    await failedSave();

    // ONE merged write (§38): teleport marker (value = RAW teleportRange 5 ft)
    // alongside speed_reduction value 1000, through the setRuntimeValue channel.
    const writes = teWrites();
    expect(writes).toHaveLength(1);
    const teWrite = writes[0];
    expect(teWrite[3]).toBe(campaignName);
    expect(teWrite[2]).toEqual(expect.arrayContaining([
      expect.objectContaining({
        effect: 'branches_of_the_tree_teleport',
        target: 'Bandit 1',
        source: 'Branches of the Tree',
        value: 5,
      }),
      expect.objectContaining({
        effect: 'speed_reduction',
        target: 'Bandit 1',
        source: 'Branches of the Tree',
        value: 1000,
      }),
    ]));
    expect(teWrite[2].filter(te => te.effect === 'branches_of_the_tree_teleport')).toHaveLength(1);
    expect(teWrite[2].filter(te => te.effect === 'speed_reduction')).toHaveLength(1);

    // speed_reduction is removed after 1 round.
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'Thulgar',
      targetName: 'Bandit 1',
      effects: [
        { type: 'remove_target_effect', effectKey: 'speed_reduction', source: 'Branches of the Tree', target: 'Bandit 1' },
      ],
      campaignName,
      rounds: 1,
    });

    // Advisory teleport log — §8.1 seam OFF (default moved:false): gridless
    // suffix preserved, no token-move claim.
    const log = teleportedLog();
    expect(log.targetName).toBe('Bandit 1');
    expect(log.description).toContain('within 5 feet of Thulgar');
    expect(log.description).toContain('GM-enforced gridless');
    expect(log.description).not.toContain('Token moved');

    // Honest save-result row.
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'save_result',
        characterName: 'Thulgar',
        targetName: 'Bandit 1',
        saveType: 'STR',
        saveDc: 15,
        success: false,
        description: expect.stringContaining('failed STR save'),
      })
    );

    // Listener teardown after resolution.
    expect(removeEventListenerSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
  });

  it('§8.1 seam ON ⇒ mover = active creature, anchor = player, log carries coordinates', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Bandit 1');
    rangeValidation.rangeToFeet.mockImplementation(r => (String(r).includes('5') ? 5 : 30));
    teleportService.applyTeleportTokenMove.mockResolvedValue({ moved: true, from: { gridX: 7, gridY: 2 }, to: { gridX: 5, gridY: 2 }, distanceFeet: 10 });

    await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);
    await failedSave();

    expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledWith(
      expect.objectContaining({ creatureName: 'Bandit 1', anchorName: 'Thulgar', maxFeet: 5 }),
    );
    expect(teleportedLog().description).toContain('Token moved (7,2) → (5,2)');
    expect(teleportedLog().description).not.toContain('GM-enforced gridless');
  });

  it('on success: logs save_result with success, no effects', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Orc');

    await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    await getSaveHandler()({ detail: { promptId: 'test-prompt-id', success: true } });

    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'save_result',
        targetName: 'Orc',
        saveType: 'STR',
        saveDc: 15,
        success: true,
        description: expect.stringContaining('succeeded on STR save'),
      })
    );

    expect(teWrites()).toHaveLength(0);
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(teleportService.applyTeleportTokenMove).not.toHaveBeenCalled();
    expect(teleportedLog()).toBeUndefined();
  });

  it('ignores a save-result event for a foreign promptId — nothing applied, listener kept', async () => {
    combatData.getActiveCreatureName.mockReturnValue('Goblin');

    await handle(makeTeleportAction(), makeBarbarianStats(), campaignName, mapName);

    await getSaveHandler()({ detail: { promptId: 'someone-elses-prompt', success: false } });

    expect(teWrites()).toHaveLength(0);
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(removeEventListenerSpy).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({ type: 'save_result' })
    );
  });
});

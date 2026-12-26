// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ── Prismatic Spray Indigo/Violet PER-RAY CONDITION-immunity gate ─
// The ruling (fixpass #1049): condition immunity is EDITION-WIDE (2024 PHB
// p.28), so the status rays' application seam (queueRaySave) consults
// isConditionImmune2024 with the #1037 auto-success face — MIRRORING the
// damage rays' per-ray elemental immunity: immune target → immune
// save_result row naming the condition + zero condition writes + no save
// prompt + all-or-nothing per #34(iv) (the cast continues with the remaining
// rays/targets); non-immune target → the save still arms and a failed save
// still applies the condition (the webAreaSaveHandler/sleetStormHandler
// cast-immunity precedent). Roster = the THREADED 5th arg
// (handleGenericAutomation → executeHandler); the oracle is REAL (unmocked —
// a mock-fed gate would not catch a data-starved gate; the chain is
// import-safe and the player face never touches the bestiary).
// Seam map: damage-regression.test.js — READ FIRST. Sibling lanes: .rays
// owns the status-write shapes + the "rows never consult the cs-row immunity
// list" half of the table contract; .save-results owns damage-row immunity +
// the ability_use entries; .summaries owns the summary prose (the
// '1 ray(s) immune.' template and the damage-immunity sentence).
// Trimmed/merged here (2026-12-25 pass — same-execution-path consolidation):
//   • immune Indigo + immune Violet → 1 parameterized pair (identical shape,
//     row data only). The Violet case carries the unique falsifier: the
//     consulted condition is the ray's IMPOSED condition (Blinded —
//     STATUS_RAY_META.outcome), NOT the row type 'banished'; a 'Blinded'
//     immunity that fails to suppress Violet proves the wiring.
//   • condition-specific (Blinded-immune still takes Indigo) + non-immune
//     saves normally → 1 test, 2 runs (identical handler path: oracle false
//     → prompt → failed save Restrains). The '1 ray(s) immune' summary re-pin
//     moved out: immuneCount++ is pinned in the mixed-cast test alongside the
//     lane-unique status-immunity sentence.
//   • dropped the failed-save condition-log-line pin from the non-immune run:
//     the full condition entry is .rays' lane ("logs the full condition
//     entry").
// Pins: immune PC auto-succeeds on Indigo (Restrained) and on Violet
// (Blinded — the ray's IMPOSED condition, not 'banished'); immunity is
// condition-specific, NOT a spell-level pre-gate (the #1046 disposition's
// core); a non-immune PC still saves normally; an unthreaded roster NEVER
// fabricates immunity; a mixed cast suppresses the immune PC all-or-nothing
// while the non-immune monster still saves.
// Mock rationale: charmImmunity.js deliberately NOT mocked. Everything else
// mirrors the SEXTET seam map.
// ── Mocks BEFORE imports ───────────────────────────────────────
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(() => Promise.resolve()),
  computeDamageAfterSave: vi.fn((raw, success) => (success ? Math.floor(raw / 2) : raw)),
}));

// ── Imports ────────────────────────────────────────────────────
import { handle } from './prismaticSprayHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageRollback from '../../common/damageRollback.js';

const campaignName = 'TestCampaign';
const casterName = 'TestWizard';
const WARDEN = 'FixtureStatusWarden';

const originalRandom = Math.random;

// Rig pickRays' Math.random consumption: floor(Math.random()*sides)+1 === dieValue
function forceRoll(dieValue, sides) {
  Math.random = () => (dieValue - 0.5) / sides;
}

function makeAction(targetNames) {
  return {
    name: 'Prismatic Spray',
    automation: { type: 'prismatic_spray', saveType: 'DEX', saveDc: 15, damage: '12d6' },
    metaCtx: { selectedTargets: targetNames },
  };
}

function makePlayerStats() {
  return { name: casterName, level: 10, proficiency: 4, abilities: [{ name: 'Charisma', bonus: 3 }] };
}

// Plain player cs row — NO weaknessesAndResistivities. The status-ray gate
// reads the THREADED roster, never the cs row: a wrong cs-row wiring fails
// these pins (the cs row carries no immunity to consult).
function wardenCsRow() {
  return { name: WARDEN, type: 'player', currentHp: 1, maxHp: 1 };
}

// Roster row declaring a condition immunity — the isConditionImmune2024
// player face (rules '2024' + declared immunities, case-insensitive exact).
function immuneRosterRow(condition) {
  return { name: WARDEN, rules: '2024', immunities: [condition] };
}

function notImmuneRosterRow() {
  return { name: WARDEN, rules: '2024', immunities: [] };
}

function goblinCsRow() {
  return { name: 'Goblin', type: 'monster', weaknessesAndResistivities: { immunities: [] } };
}

function failedSave() {
  savePrompt.createSaveListener.mockImplementation((_campaign, cfg) => ({
    promptId: `ps-${cfg.targetName}`,
    promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
  }));
}

// Re-arm every lane mock after vi.clearAllMocks() (clears mockResolvedValue/
// mockReturnValue too) — the web cast-immunity lane's re-arm idiom.
function armLane(creatures) {
  vi.clearAllMocks();
  useRuntimeState.getRuntimeValue.mockReturnValue(null);
  savePrompt.buildSaveDc.mockReturnValue(15);
  damageUtils.getCombatContext.mockResolvedValue({
    creatures: [...creatures, { name: casterName, gridX: 5, gridY: 10 }],
    players: [{ name: casterName, gridX: 5, gridY: 10 }],
    placedItems: [],
  });
}

describe('prismaticSprayHandler per-ray condition immunity — Indigo/Violet status rays (#34(iii) follow-on #1)', () => {
  beforeEach(() => {
    armLane([wardenCsRow()]);
  });

  afterEach(() => {
    Math.random = originalRandom;
  });

  it.each([
    { roll: 6, ray: 'Indigo', condition: 'Restrained' },
    { roll: 7, ray: 'Violet', condition: 'Blinded' },
  ])(
    'immune PC auto-succeeds on the $ray ray: no prompt, zero writes, immune save_result row naming $condition',
    async ({ roll, ray, condition }) => {
      forceRoll(roll, 8);
      failedSave(); // falsifier: if the gate failed, this failure would apply the condition

      // Violet's declared immunity is 'Blinded' — the ray's IMPOSED condition
      // (STATUS_RAY_META.outcome), NOT its row type 'banished'.
      await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null, [immuneRosterRow(condition)]);

      // No save prompt armed.
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      // #1037 auto-success face, all-or-nothing per #34(iv): ZERO writes of any
      // kind — no activeConditions/activeConditionMeta, no targetEffects te, no
      // _prismaticSprayIndigo_* tracking key.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      // Exactly one log row: the immune save_result naming the condition. No
      // ability_use "hit by $ray ray — DEX save" claim, no rollback-ledger row.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-prismatic-spray',
        targetName: WARDEN,
        saveDc: 15,
        saveType: 'DEX',
        success: true,
        description: `${WARDEN} automatically succeeds on the save against the ${ray} ray (immune to the ${condition} condition).`,
      });
      expect(damageRollback.addTargetResult).not.toHaveBeenCalled();
    },
  );

  it('only the exact declared condition suppresses: a Blinded-immune PC still takes the Indigo ray, and a non-immune PC saves normally — failed saves Restrained', async () => {
    // Run 1: the Warden IS immune to Blinded — but the Indigo ray imposes
    // Restrained. Condition-specificity, NOT a spell-level pre-gate.
    forceRoll(6, 8);
    failedSave();
    await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null, [immuneRosterRow('Blinded')]);

    // The Indigo ray is fully live for her: prompt armed with the status-ray
    // config, and the failed save still applies the imposed condition.
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: WARDEN,
      saveType: 'DEX',
      saveDc: 15,
      dcSuccess: 'none',
    }));
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(WARDEN, 'activeConditions', ['restrained'], campaignName);

    // Run 2: no declared immunity at all — the same live-ray path.
    armLane([wardenCsRow()]);
    forceRoll(6, 8);
    failedSave();
    await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null, [notImmuneRosterRow()]);

    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(WARDEN, 'activeConditions', ['restrained'], campaignName);
  });

  it('unthreaded roster NEVER fabricates immunity — the PC is still prompted (4-arg and [] are identical)', async () => {
    forceRoll(6, 8); // Indigo
    failedSave();

    // characters undefined (4-arg lane) and [] must both behave identically:
    // no roster hit ⇒ no immunity ⇒ prompt armed.
    await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null);
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);

    armLane([wardenCsRow()]);
    forceRoll(6, 8);
    failedSave();
    await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null, []);
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
  });

  it('mixed targets: the immune PC is suppressed all-or-nothing while the non-immune monster still saves (#34(iv) continue)', async () => {
    armLane([wardenCsRow(), goblinCsRow()]);
    forceRoll(6, 8); // Indigo for every target
    failedSave();

    const result = await handle(makeAction([WARDEN, 'Goblin']), makePlayerStats(), campaignName, null, [immuneRosterRow('Restrained')]);

    // Only the non-immune Goblin is put through a save: the Warden IS in the
    // immunity roster (suppressed); the Goblin is not — a roster miss is never
    // immune, so it still saves.
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'Goblin' }));
    // The immune Warden: immune save_result row + zero condition writes for her.
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      targetName: WARDEN,
      success: true,
      description: `${WARDEN} automatically succeeds on the save against the Indigo ray (immune to the Restrained condition).`,
    }));
    const wardenConditionWrites = useRuntimeState.setRuntimeValue.mock.calls.filter(
      call => call[0] === WARDEN && call[1] === 'activeConditions',
    );
    expect(wardenConditionWrites).toEqual([]);
    // The cast continued: the Goblin still fails and is Restrained.
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['restrained'], campaignName);
    // Summary reports both outcomes (the lane-unique status-immunity sentence +
    // the immune count).
    expect(result.payload.description).toContain('immune to Indigo ray (Restrained immunity)');
    expect(result.payload.description).toContain('1 ray(s) immune');
  });
});
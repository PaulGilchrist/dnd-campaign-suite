// @maintained-by-ai 2026-12-21 — #34(iii) follow-on #1 (fixpass #1049, SESSION 34 wave 2)
// ── Prismatic Spray Indigo/Violet PER-RAY CONDITION-immunity gate ─
// The ruling (ORCHESTRATOR, fixpass #1049): condition immunity is EDITION-WIDE
// (2024 PHB p.28), so the status rays' application seam (queueRaySave) now
// consults isConditionImmune2024 with the #1037 auto-success face — MIRRORING
// the damage rays' per-ray elemental immunity (#1046-verified): immune target
// → immune save_result row naming the condition + zero condition writes + no
// save prompt + all-or-nothing per #34(iv) (the cast continues with the
// remaining rays/targets); non-immune target → the save still arms and a
// failed save still applies the condition (strongest form, the
// webAreaSaveHandler/sleetStormHandler cast-immunity precedent).
// Roster = the THREADED 5th arg (handleGenericAutomation → executeHandler);
// the oracle is REAL (unmocked — CLA-119 doctrine: a mock-fed gate would not
// catch a data-starved gate; the chain is import-safe: charmImmunity →
// monsterUtils → dataLoader/npcStatBlockUtils, no top-level side effects, and
// the player face never touches the bestiary).
// Pins: immune PC auto-succeeds on Indigo (Restrained) and on Violet
// (Blinded — the ray's IMPOSED condition, not 'banished'); immunity is
// condition-specific, NOT a spell-level pre-gate (the #1046 disposition's
// core); a non-immune PC still saves normally; an unthreaded roster NEVER
// fabricates immunity; a mixed cast suppresses the immune PC all-or-nothing
// while the non-immune monster still saves.
// Mock rationale: charmImmunity.js deliberately NOT mocked. Everything else
// mirrors prismaticSprayHandler.save-results.test.js (the SEXTET seam map in
// prismaticSprayHandler.damage-regression.test.js — READ FIRST).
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

  it('immune PC auto-succeeds on the Indigo ray: no prompt, zero writes, immune save_result row naming Restrained', async () => {
    forceRoll(6, 8); // Indigo
    failedSave(); // falsifier: if the gate failed, this failure would Restrained the Warden

    const result = await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null, [immuneRosterRow('restrained')]);

    // No save prompt armed.
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    // #1037 auto-success face, all-or-nothing per #34(iv): ZERO writes of any
    // kind — no activeConditions/activeConditionMeta, no targetEffects te, no
    // _prismaticSprayIndigo_* tracking key.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    // Exactly one log row: the immune save_result naming the condition. No
    // ability_use "hit by Indigo ray — DEX save" claim, no rollback-ledger row.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: casterName,
      rollType: 'save-prismatic-spray',
      targetName: WARDEN,
      saveDc: 15,
      saveType: 'DEX',
      success: true,
      description: `${WARDEN} automatically succeeds on the save against the Indigo ray (immune to the Restrained condition).`,
    });
    expect(damageRollback.addTargetResult).not.toHaveBeenCalled();
    // Summary reports the suppressed ray.
    expect(result.payload.description).toContain('1 ray(s) immune');
  });

  it('immune PC auto-succeeds on the Violet ray: the consulted condition is Blinded (the imposed condition), not banished', async () => {
    forceRoll(7, 8); // Violet
    failedSave(); // falsifier: if the gate failed, this failure would Blinded the Warden

    const result = await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null, [immuneRosterRow('blinded')]);

    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: casterName,
      rollType: 'save-prismatic-spray',
      targetName: WARDEN,
      saveDc: 15,
      saveType: 'DEX',
      success: true,
      description: `${WARDEN} automatically succeeds on the save against the Violet ray (immune to the Blinded condition).`,
    });
    expect(result.payload.description).toContain('1 ray(s) immune');
  });

  it('immunity is condition-specific, NOT a spell-level pre-gate: a Blinded-immune PC still takes the Indigo ray', async () => {
    forceRoll(6, 8); // Indigo — the Warden is immune to Blinded, NOT Restrained
    failedSave();

    await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null, [immuneRosterRow('blinded')]);

    // The Indigo ray is fully live for her: prompt armed, failed save Restrains.
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: WARDEN,
      saveType: 'DEX',
      saveDc: 15,
      dcSuccess: 'none',
    }));
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(WARDEN, 'activeConditions', ['restrained'], campaignName);
  });

  it('non-immune PC still saves normally — a failed Indigo save still Restrains (adjacent behavior)', async () => {
    forceRoll(6, 8); // Indigo
    failedSave();

    await handle(makeAction([WARDEN]), makePlayerStats(), campaignName, null, [notImmuneRosterRow()]);

    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: WARDEN,
      saveType: 'DEX',
      saveDc: 15,
      dcSuccess: 'none',
    }));
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(WARDEN, 'activeConditions', ['restrained'], campaignName);
    // The failed-save path still logs the Restrained condition row.
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'condition',
      characterName: WARDEN,
      condition: 'Restrained',
    }));
  });

  it('unthreaded roster NEVER fabricates immunity — the PC is still prompted (4-arg and [] are byte-identical)', async () => {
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

    const result = await handle(makeAction([WARDEN, 'Goblin']), makePlayerStats(), campaignName, null, [immuneRosterRow('restrained')]);

    // Only the non-immune Goblin is put through a save (the Warden is not in
    // the immunity roster; the Goblin — a monster — never hits the roster).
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
    // Summary reports both outcomes (results join + immune count).
    expect(result.payload.description).toContain(`immune to Indigo ray (Restrained immunity)`);
    expect(result.payload.description).toContain('1 ray(s) immune');
  });
});
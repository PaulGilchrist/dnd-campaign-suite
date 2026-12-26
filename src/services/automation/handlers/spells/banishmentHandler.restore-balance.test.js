// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// Owns the Restore Balance (CLA-295, owner ruling 6.1 2026-12-21 — #911
// observation; mirrors fixpass#907's landed compulsionHandler shape) seam of
// banishmentHandler.handle: NPC targets auto-resolve at cast time — this lane
// rolls the d20 itself (npcBanishmentSaveResult), so it consults
// consumeArmedRestoreBalance exactly like the two #777 save lanes
// (useLoggedDiceRollSaves.restore-balance.test.js — the twin shape), the
// charm lane (charmSpellUtils.restore-balance.test.js) and #907's
// compulsion/dominate/crown twins. The consult gates on EITHER flag the roll
// actually carries and consumption clears BOTH (all-or-nothing — no partial
// effects; either flag means the roll IS affected). A plain save is never
// consulted (the reaction stays armed). The PLAYER branch routes through the
// extended SavePromptModal (#777 covers it) — pinned here as NEVER-consulted
// routing proof. Banishment-specific: the multi-target upcast consults PER
// TARGET — one use answers one affected roll (the consume clears the armed
// flag inside restoreBalanceState.js; this lane pins the per-target consult
// order + the spent-reaction face). The effective flags ride everything
// downstream: the roll and the saveConfig (generic save_result row). Owned
// ELSEWHERE: the consume's campaign-log row + arming/range/blinded internals
// (restoreBalanceState.test.js) — the consume owns the row, this lane stamps
// no second one; the prompt-free NPC lane + defensive branches
// (banishmentHandler.edge-cases.test.js / .handle.test.js). Edition scope:
// Restore Balance is a 2024 PHB Clockwork Sorcery feature (level 3) — the
// app's 2024/classes.json row; the 2014/5e data carries none — but the seam
// is ruleset-agnostic (it reads the armed flag off any holder in range).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
  createAutoResolvedSave: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn((campaignName, entry) => { logEntries.push(entry); return Promise.resolve(); }),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  // Imported by the real targetEffectsBucket.js (empty-bucket evict lane —
  // unreachable from the success corridor these pins drive).
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  rollSaveForCreature: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
  isRestoreBalanceArmed: vi.fn(() => false),
  armRestoreBalance: vi.fn(async () => {}),
  RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
  RESTORE_BALANCE_RANGE_FT: 60,
}));

import { handle } from './banishmentHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';
import { campaignName, makePlayerStats } from './banishmentHandler.test-utils.js';

const logEntries = [];
// 16 ≠ automation.saveDc 15 → pins that DC flows from buildSaveDc (twin fixture).
const DC = 16;

function makeAction(overrides = {}) {
  const { automation: automationOverrides, ...rest } = overrides;
  return {
    name: 'Banishment',
    automation: { type: 'banishment', saveType: 'CHA', saveDc: 15, targetName: 'Goblin', ...automationOverrides },
    ...rest,
  };
}

// getCombatContext is fetched TWICE per cast (the target board + the
// concentration leg) — mockResolvedValue serves the SAME object to both, so
// the consult's combatSummary argument is the board the dice read from.
function setupBaseMocks(saveResult = { success: true }, isNpc = false) {
  const creature = { name: 'Goblin', type: isNpc ? 'npc' : 'player', monsterType: 'humanoid', saveBonuses: { CHA: 2 } };
  const cs = { creatures: [creature] };
  getCombatContext.mockResolvedValue(cs);
  buildSaveDc.mockReturnValue(DC);
  const lane = {
    promptId: isNpc ? null : 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  };
  createSaveListener.mockReturnValue(lane);
  createAutoResolvedSave.mockReturnValue(lane);
  return { cs, creature };
}

// The save-honest consult argument shape: campaign, live combat summary, the
// ROLLER (the save target), the spell name, rollType 'save' — the #777
// vocabulary for a saving throw.
const EXPECTED_CONSUME_ARGS = (cs) => [campaignName, cs, 'Goblin', 'Banishment', 'save'];

function castLine() {
  return logEntries.find(e => e.type === 'ability_use')?.description;
}

describe('Restore Balance seam in banishmentHandler.handle (CLA-295, ruling 6.1)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    logEntries.length = 0;
    // resetAllMocks clears implementations — pin the defaults.
    rollSaveForCreature.mockReturnValue({ roll: 15, total: 17, bonus: 2, success: true, rawRolls: [15, 4] });
    consumeArmedRestoreBalance.mockResolvedValue(null);
  });

  it('NPC + advantage + armed holder ⇒ the WHOLE roll forces to normal (dice + saveConfig)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const { cs } = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    // All-or-nothing: BOTH flags the roll carries clear — net-mode face: a plain d20.
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'CHA', DC, false, false,
    );
    // The generic save_result row reads the EFFECTIVE mode (honest row).
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: false,
    }), expect.anything());
  });

  // Ruling 6.1's core face (#911 observation): the Heightened disadvantage
  // transports to the NPC dice (CLA-219), so a Heightened-only NPC save IS an
  // affected roll — the consult gates on EITHER flag and the armed holder
  // cancels BOTH to a plain d20 (all-or-nothing, the #777/charm-lane doctrine).
  it('NPC + Heightened-only save + armed holder ⇒ consults on the disadvantage and cancels BOTH flags to a plain d20 (ruling 6.1)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const { cs } = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'CHA', DC, false, false,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: false,
    }), expect.anything());
  });

  // Strongest form: with no armed holder the Heightened disadvantage RIDES
  // THE NPC DICE (rollSaveForCreature's 4th positional — 2d20 keep-low) and
  // rides EVERYTHING downstream — the honest saveConfig row.
  it('NPC + Heightened-only save + consume miss ⇒ the disadvantage rides the NPC dice and the saveConfig', async () => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    setupBaseMocks({ success: true }, true);

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalled();
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'CHA', DC, true, false,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: true,
    }), expect.anything());
  });

  // All-or-nothing across BOTH flags (the #777/charm-lane doctrine): ONE
  // consumption per armed reaction cancels the whole affected roll — no
  // partial effects (the advantage-only flag does not survive a disadvantage
  // consumption, and vice versa).
  it('NPC + advantage + Heightened + armed holder ⇒ ONE consumption clears BOTH flags (all-or-nothing)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const { cs } = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ automation: { advantage: true }, metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(1);
    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'CHA', DC, false, false,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: false,
    }), expect.anything());
  });

  it('NPC + advantage + consume miss ⇒ the computed mode stands (reaction stays armed)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    const { cs } = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'CHA', DC, false, true,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: true,
    }), expect.anything());
  });

  // Routing proof: the PLAYER branch of the banishment lane arms a save
  // prompt (createSaveListener → pendingSavePrompts → the extended
  // SavePromptModal, #777) — the lane itself NEVER consults the armed flag
  // for it. The Heightened disadvantage still rides the prompt leg (CLA-219).
  it('PLAYER target + Heightened ⇒ the lane never consults (the extended modal lane covers it)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    setupBaseMocks({ success: true }, false);

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: true,
    }));
    expect(rollSaveForCreature).not.toHaveBeenCalled();
  });

  it('NPC + plain save ⇒ never consults Restore Balance — the reaction stays armed', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    setupBaseMocks({ success: true }, true);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'CHA', DC, false, false,
    );
  });

  // Banishment-specific economy face: a multi-target upcast consults PER
  // TARGET. One armed use answers the FIRST affected roll; the consume
  // clears the armed flag (restoreBalanceState.js owns that mechanic), so
  // the second affected target consults an already-spent reaction (null)
  // and its save keeps the Heightened disadvantage.
  it('multi-target upcast: ONE armed use answers the first affected target; the second keeps its mode', async () => {
    consumeArmedRestoreBalance
      .mockResolvedValueOnce('ArmedHolder')
      .mockResolvedValue(null);
    const goblin = { name: 'Goblin', type: 'npc', monsterType: 'humanoid', saveBonuses: { CHA: 2 } };
    const orc = { name: 'Orc', type: 'npc', monsterType: 'humanoid', saveBonuses: { CHA: 1 } };
    const cs = { creatures: [goblin, orc] };
    getCombatContext.mockResolvedValue(cs);
    buildSaveDc.mockReturnValue(DC);
    createAutoResolvedSave.mockReturnValue({
      promptId: null,
      promise: Promise.resolve({ success: true, roll: 15, total: 17, bonus: 2 }),
    });

    await handle(makeAction({
      metaCtx: { banishmentTargets: ['Goblin', 'Orc'], metamagicHeighten: true },
    }), makePlayerStats(), campaignName, null);

    // One consult per affected target, in target order, each save-honest.
    expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(2);
    expect(consumeArmedRestoreBalance).toHaveBeenNthCalledWith(1, campaignName, cs, 'Goblin', 'Banishment', 'save');
    expect(consumeArmedRestoreBalance).toHaveBeenNthCalledWith(2, campaignName, cs, 'Orc', 'Banishment', 'save');
    // First affected target: the armed reaction answered it — a plain d20.
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'CHA', DC, false, false,
    );
    // Second affected target: the reaction is spent — the Heightened
    // disadvantage rides its dice.
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Orc' }),
      'CHA', DC, true, false,
    );
    const configs = createAutoResolvedSave.mock.calls.map(c => c[1]);
    expect(configs[0]).toEqual(expect.objectContaining({ targetName: 'Goblin', advantage: false, disadvantage: false }));
    expect(configs[1]).toEqual(expect.objectContaining({ targetName: 'Orc', advantage: false, disadvantage: true }));
  });

  // Sanity: the lane's own log funnel carries NO reaction row — the consume owns
  // the Restore Balance row (restoreBalanceState.test.js pins it there; the
  // mocked consume never doubles it here). The saved leg's own rows
  // (ability_use cast + save_result) are untouched.
  it('the lane stamps no second log row for the reaction (consume owns the row)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    setupBaseMocks({ success: true }, true);

    await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

    expect(logEntries.map(e => e.type)).toEqual(['ability_use', 'save_result']);
    expect(logEntries.some(e => e.abilityName === 'Restore Balance')).toBe(false);
    // The cast line is mode-tail-free on this lane (#911 landed shape) —
    // the consume changes no copy here.
    expect(castLine()).toBe('TestCaster casts Banishment on Goblin! Goblin must make a CHA save (DC 16) or be banished.');
  });
});
// @maintained-by-ai 2026-12-20
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-20 B4-2) seam of
// crownOfMadnessHandler.handle: the NPC branch auto-resolves at cast time —
// this lane rolls the d20 itself (rollNpcSave), so it consults
// consumeArmedRestoreBalance exactly like the #777 save lanes and the
// compulsionHandler BATCH-2 gate (the twin shape — maybeCancelSaveForcedMode,
// the #858 complexity-18 extraction). The NPC auto-roll carries saveAdvantage
// ALONE (the pinned Heightened asymmetry — the crown lane's honest dispatch
// arity: the NPC dice never carry disadvantage; the saveConfig disadvantage
// flag rides the PLAYER prompt only), so the consult gates on the ONE flag the
// roll actually carries: a Heightened-only NPC save is a plain d20 and NEVER
// spends the reaction. All-or-nothing: the flag clears on consumption and rides
// EVERYTHING downstream (saveConfig's generic save_result row, the roll, the
// ability_use cast line) — one honest mode across the lane. A consume miss
// leaves the computed mode standing (the reaction stays armed); a normal save
// is never consulted. The PLAYER branch routes through the extended
// SavePromptModal (#777 covers it) — pinned here as NEVER-consulted routing
// proof. rollNpcSave stays PURE (the #858 ruling). Owned ELSEWHERE: the
// consume's campaign-log row + arming/range/blinded internals
// (restoreBalanceState.test.js); rollNpcSave's mode math
// (charmSpellUtils.metamagic-disadvantage.test.js); the crown cast-seam/charm-
// composition canon (crownOfMadnessHandler.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const logEntries = [];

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
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

// rollNpcSave is the delegation seam this twin pins (consult BEFORE delegation);
// its internals are charm-pair canon, never re-driven here.
vi.mock('./charmSpellUtils.js', () => ({
  rollNpcSave: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: { set: vi.fn() },
}));

vi.mock('../../../combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
  isRestoreBalanceArmed: vi.fn(() => false),
  armRestoreBalance: vi.fn(async () => {}),
  RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
  RESTORE_BALANCE_RANGE_FT: 60,
}));

import { handle } from './crownOfMadnessHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { rollNpcSave } from './charmSpellUtils.js';
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';

const CAMPAIGN = 'test-campaign';
// 14 ≠ shell saveDc 15 → pins that DC flows from buildSaveDc (DC trap pattern).
const DC = 14;

const SAVED = { success: true, roll: 15, total: 17, bonus: 2 };

function makePlayerStats() {
  return { name: 'TestCaster', level: 10, proficiency: 4, abilities: [{ name: 'Charisma', bonus: 3 }] };
}

function makeAction({ advantage = false, metaCtx = {} } = {}) {
  return {
    name: 'Crown of Madness',
    automation: { type: 'crown_of_madness', saveType: 'WIS', saveDc: 15, advantage },
    metaCtx,
  };
}

// The live combat summary rides the resolveTarget envelope — the consume's
// second argument is that SAME reference (identity pin, #858 convention).
function npcTarget() {
  const creature = { name: 'Goblin', type: 'npc', saveBonuses: { wis: 2 } };
  const envelope = { target: creature, cs: { creatures: [creature] } };
  resolveTarget.mockResolvedValue(envelope);
  return envelope;
}

function playerTarget() {
  const creature = { name: 'Goblin', type: 'player', saveBonuses: { wis: 2 } };
  const envelope = { target: creature, cs: { creatures: [creature] } };
  resolveTarget.mockResolvedValue(envelope);
  createSaveListener.mockReturnValue({ promptId: 'player-prompt', promise: Promise.resolve(SAVED) });
  return envelope;
}

// The save-honest consult argument shape: campaign, live combat summary, the
// ROLLER (the save target), the spell name, rollType 'save' — the #777
// vocabulary for a saving throw.
function expectedConsumeArgs(cs) {
  return [CAMPAIGN, cs, 'Goblin', 'Crown of Madness', 'save'];
}

function castLine() {
  return logEntries.find(e => e.type === 'ability_use')?.description;
}

beforeEach(() => {
  vi.clearAllMocks();
  logEntries.length = 0;
  buildSaveDc.mockReturnValue(DC);
  createAutoResolvedSave.mockReturnValue({ promptId: null, promise: Promise.resolve(SAVED) });
  rollNpcSave.mockReturnValue({ roll: 15, total: 17, bonus: 2, success: true, rawRolls: [15, 9] });
  // clearAllMocks does not reset implementations — pin the no-holder default.
  consumeArmedRestoreBalance.mockResolvedValue(null);
});

describe('Restore Balance seam in crownOfMadnessHandler.handle (CLA-295, B4-2)', () => {
  it('NPC + advantage + armed holder ⇒ the WHOLE roll forces to normal (roll + saveConfig + cast line)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const { cs } = npcTarget();

    await handle(makeAction({ advantage: true }), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    // All-or-nothing: the one flag the roll carries clears — a plain d20.
    expect(rollNpcSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), DC, false);
    // The generic save_result row reads the EFFECTIVE mode (honest row).
    expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ advantage: false }), expect.anything());
    expect(castLine()).toBe('TestCaster casts Crown of Madness on Goblin! Goblin must make a WIS save (DC 14) or become Charmed.');
  });

  // The gate doctrine (the compulsionHandler BATCH-2 precedent): the NPC dice
  // never carry the Heightened disadvantage — an unaffected (plain d20) roll
  // never spends the reaction.
  it('NPC + Heightened-only save + armed holder ⇒ never consults — the NPC dice are already a plain d20', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    npcTarget();

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollNpcSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), DC, false);
    // The saveConfig disadvantage flag rides the PLAYER prompt leg only (the
    // pinned asymmetry) — untouched by the gate.
    expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ advantage: false, disadvantage: true }), expect.anything());
  });

  it('NPC + advantage + consume miss ⇒ the computed mode stands (reaction stays armed)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    const { cs } = npcTarget();

    await handle(makeAction({ advantage: true }), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    expect(rollNpcSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), DC, true);
    expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ advantage: true }), expect.anything());
    expect(castLine()).toBe('TestCaster casts Crown of Madness on Goblin! Goblin must make a WIS save (DC 14) with Advantage or become Charmed.');
  });

  it('NPC + normal save ⇒ never consults Restore Balance — the reaction stays armed', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    npcTarget();

    await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollNpcSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), DC, false);
  });

  // Routing proof: the PLAYER branch of the crown lane arms a save prompt
  // (createSaveListener → pendingSavePrompts → the extended SavePromptModal,
  // #777) — the lane itself NEVER consults the armed flag for it.
  it('PLAYER target + advantage ⇒ the lane never consults (the extended modal lane covers it)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    playerTarget();

    await handle(makeAction({ advantage: true }), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ advantage: true }));
    expect(rollNpcSave).not.toHaveBeenCalled();
  });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:47:08
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-20 B4-2; #23
// Heightened forwarding, owner ruling 2026-12-20 SESSION 29) seam of
// dominateHandler.handle: the NPC branch auto-resolves at cast time — this lane
// rolls the d20 itself (rollNpcSave), so it consults consumeArmedRestoreBalance
// exactly like the #777 save lanes and the charm-lane CLA-295 gate (the twin
// shape — maybeCancelSaveForcedMode, the #858 complexity-18 extraction).
// #23 DELIBERATELY FLIPPED B4-2's pinned Heightened asymmetry (B4-2 documented
// the twins existed to be flipped by exactly this forwarding fix): the Heightened
// disadvantage now TRANSPORTS to the NPC dice (rollNpcSave's 4th arg — CLA-219
// chokepoint fold, "should behave like all other spells"), so the consult gates
// on EITHER flag the roll actually carries and consumption clears BOTH
// (all-or-nothing — no partial effects; either flag means the roll IS affected).
// The flags then ride EVERYTHING downstream (saveConfig's generic save_result
// row, the roll, the ability_use cast line) — one honest mode across the lane. A
// consume miss leaves the computed mode standing (the reaction stays armed); a
// normal save is never consulted. The PLAYER branch routes through the extended
// SavePromptModal (#777 covers it) — pinned here as NEVER-consulted routing
// proof. rollNpcSave stays PURE (the #858 ruling). Owned ELSEWHERE: the
// consume's campaign-log row + arming/range/blinded internals
// (restoreBalanceState.test.js); rollNpcSave's mode math
// (charmSpellUtils.metamagic-disadvantage.test.js); the trio's cast-seam/clock
// canon incl. the NPC advantage delegation chain through the REAL rollNpcSave
// and the Ruling 5.7 immunity gate (dominateHandler.beast.test.js); the
// compulsion gate twin (compulsionHandler.restore-balance.test.js — the same
// Heightened asymmetry was flipped THERE too; both twins now share this shape).
// 2026-12-27 trim pass: 7 tests → 4. The three armed-holder legs (advantage-
// only / Heightened-only / both flags) and the two consume-miss legs (advantage
// / Heightened) consolidated into parameterized it.each blocks — same scenarios,
// nothing weaker; the armed block additionally pins exactly ONE consumption in
// EVERY case (the both-flags leg previously held that pin alone), and the miss
// block pins BOTH saveConfig flag positions (the advantage leg previously
// pinned advantage alone). The restoreBalanceState mock dropped its four dead
// exports (the handler imports only consumeArmedRestoreBalance).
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

// The handler imports ONLY consumeArmedRestoreBalance from this module — the
// mock carries exactly that export, no dead siblings.
vi.mock('../../../combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
}));

import { handle } from './dominateHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { rollNpcSave } from './charmSpellUtils.js';
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';

const CAMPAIGN = 'test-campaign';
// 14 ≠ shell saveDc 15 → pins that DC flows from buildSaveDc (DC trap pattern).
const DC = 14;
const SPELL = 'Dominate Person';

const SAVED = { success: true, roll: 15, total: 17, bonus: 2 };

function makePlayerStats() {
  return { name: 'TestCaster', level: 10, proficiency: 4, abilities: [{ name: 'Charisma', bonus: 3 }] };
}

function makeAction({ advantage = false, metaCtx = {} } = {}) {
  return {
    name: SPELL,
    automation: { type: 'dominate_person', saveDc: 15, advantage },
    metaCtx,
  };
}

// The live combat summary rides the resolveTarget envelope — the consume's
// second argument is that SAME live summary (the #858 convention).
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
  return [CAMPAIGN, cs, 'Goblin', SPELL, 'save'];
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

describe('Restore Balance seam in dominateHandler.handle (CLA-295, B4-2; #23)', () => {
  // Armed-holder path: the consult gates on EITHER flag the roll carries and
  // ONE consumption clears BOTH to a plain d20 (all-or-nothing — no partial
  // effects, the #777/charm-lane doctrine). Cases: advantage-only /
  // Heightened-only (the #23 flip — a Heightened-only NPC save IS an affected
  // roll) / BOTH flags together.
  it.each([
    { label: 'advantage-only', action: { advantage: true } },
    { label: 'Heightened-only (#23 flip)', action: { metaCtx: { metamagicHeighten: true } } },
    { label: 'advantage + Heightened', action: { advantage: true, metaCtx: { metamagicHeighten: true } } },
  ])('NPC + $label + armed holder ⇒ ONE consult clears BOTH flags — plain d20 everywhere (roll + saveConfig + cast line)', async ({ action }) => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const { cs } = npcTarget();

    await handle(makeAction(action), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(1);
    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    // All-or-nothing: BOTH flag positions clear — a plain d20.
    expect(rollNpcSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), DC, false, false);
    // The generic save_result row reads the EFFECTIVE mode (honest row).
    expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ advantage: false, disadvantage: false }), expect.anything());
    expect(castLine()).toBe('TestCaster casts Dominate Person on Goblin! Goblin must make a WIS save (DC 14) or become Charmed.');
  });

  // Consume miss: the computed mode STANDS (the reaction stays armed) and rides
  // EVERYTHING downstream — the dice, the honest saveConfig row and the cast
  // line. The Heightened case is the #23 forwarding proof (the disadvantage
  // transports to the NPC dice like every other spell); the advantage case
  // pins the other flag position.
  it.each([
    { label: 'advantage', action: { advantage: true }, flags: [true, false], tail: ' with Advantage' },
    { label: 'Heightened (#23)', action: { metaCtx: { metamagicHeighten: true } }, flags: [false, true], tail: ' with Disadvantage' },
  ])('NPC + $label + consume miss ⇒ the computed mode stands (reaction stays armed) on dice, saveConfig and cast line', async ({ action, flags, tail }) => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    const { cs } = npcTarget();

    await handle(makeAction(action), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    expect(rollNpcSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), DC, flags[0], flags[1]);
    expect(createAutoResolvedSave).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ advantage: flags[0], disadvantage: flags[1] }), expect.anything());
    expect(castLine()).toBe(`TestCaster casts Dominate Person on Goblin! Goblin must make a WIS save (DC 14)${tail} or become Charmed.`);
  });

  it('NPC + normal save ⇒ never consults Restore Balance — the reaction stays armed', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    npcTarget();

    await handle(makeAction(), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollNpcSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Goblin' }), DC, false, false);
  });

  // Routing proof: the PLAYER branch of the dominate lane arms a save prompt
  // (createSaveListener → pendingSavePrompts → the extended SavePromptModal,
  // #777) — the lane itself NEVER consults the armed flag for it, and never
  // takes the NPC auto-resolve lane.
  it('PLAYER target + advantage ⇒ the lane never consults (the extended modal lane covers it)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    playerTarget();

    await handle(makeAction({ advantage: true }), makePlayerStats(), CAMPAIGN, null);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ advantage: true }));
    expect(createAutoResolvedSave).not.toHaveBeenCalled();
    expect(rollNpcSave).not.toHaveBeenCalled();
  });
});
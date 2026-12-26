// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Owns the Restore Balance (CLA-295, owner ruling 6.1 2026-12-21 — #911
// observation; mirrors fixpass#907's landed compulsionHandler shape) seam of
// imprisonmentHandler.handle: NPC targets auto-resolve at cast time — this
// lane rolls the d20 itself (rollNpcImprisonmentSave), so it consults
// consumeArmedRestoreBalance exactly like the two #777 save lanes
// (useLoggedDiceRollSaves.restore-balance.test.js — the twin shape), the
// charm lane (charmSpellUtils.restore-balance.test.js) and #907's
// compulsion/dominate/crown twins. The consult gates on EITHER flag the roll
// actually carries and consumption clears BOTH (all-or-nothing — no partial
// effects; either flag means the roll IS affected). A plain save is never
// consulted (the reaction stays armed). The PLAYER branch routes through the
// extended SavePromptModal (#777 covers it) — pinned here as NEVER-consulted
// routing proof. The effective flags ride everything downstream: the roll
// and the saveConfig (generic save_result row). Owned ELSEWHERE: the
// consume's campaign-log row + arming/range/blinded internals
// (restoreBalanceState.test.js) — the consume owns the row, this lane stamps
// no second one; the prompt-free NPC lane + class-5 duration law
// (imprisonmentHandler.test.js / .helpers.test.js). Edition scope: Restore
// Balance is a 2024 PHB Clockwork Sorcery feature (level 3) — the app's
// 2024/classes.json row; the 2014/5e data carries none — but the seam is
// ruleset-agnostic (it reads the armed flag off any holder in range).
//
// Re-audit 2026-12-25 (trim pass, 8 → 4 runs-groups, same behavioral surface):
//  - CONSOLIDATED the three armed-holder clears (advantage-only / Heightened-
//    only / both) into one it.each — identical corridor; the unique assertion
//    of the 'both' case (ONE consumption, toHaveBeenCalledTimes(1)) now runs
//    for every case (stronger).
//  - FOLDED the 'no second log row' test into the same it.each — its setup was
//    byte-identical to the advantage+armed case; the log-funnel assertion now
//    pins all three flag shapes.
//  - CONSOLIDATED the two consume-miss stands (advantage / Heightened) into
//    one it.each; STRENGTHENED: the saveConfig now pins BOTH flags (the old
//    advantage-only case never asserted disadvantage:false).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
  createAutoResolvedSave: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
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

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  rollSaveForCreature: vi.fn(),
}));

vi.mock('../../../combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
  isRestoreBalanceArmed: vi.fn(() => false),
  armRestoreBalance: vi.fn(async () => {}),
  RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
  RESTORE_BALANCE_RANGE_FT: 60,
}));

import { handle } from './imprisonmentHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';

const logEntries = [];
const campaignName = 'test-campaign';
// 16 ≠ automation.saveDc 15 → pins that DC flows from buildSaveDc (twin fixture).
const DC = 16;

function makePlayerStats(overrides = {}) {
  return { name: 'TestCaster', ...overrides };
}

function makeAction(overrides = {}) {
  const { automation: automationOverrides, ...rest } = overrides;
  return {
    name: 'Imprisonment',
    // fixpass#1205 S133: the handler's validate-first guard refuses an envelope
    // with no authored options[0] (the `|| 'Slumber'` fabrication tail is
    // retired) — the fixture carries the production options list (the sole
    // producer + the 2024 disk row both author 'Burial' first).
    automation: { type: 'imprisonment', saveType: 'WIS', saveDc: 15, options: ['Burial', 'Chaining', 'Hedged Prison', 'Minimus Containment', 'Slumber'], ...automationOverrides },
    ...rest,
  };
}

function setupBaseMocks(saveResult = { success: true }, isNpc = false) {
  const creature = { name: 'Goblin', type: isNpc ? 'npc' : 'player', saveBonuses: { WIS: 2 } };
  const cs = { creatures: [creature] };
  getCombatContext.mockResolvedValue(cs);
  resolveTarget.mockResolvedValue({ target: creature });
  buildSaveDc.mockReturnValue(DC);
  const lane = {
    promptId: isNpc ? null : 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  };
  createSaveListener.mockReturnValue(lane);
  createAutoResolvedSave.mockReturnValue(lane);
  return cs;
}

// The save-honest consult argument shape: campaign, live combat summary, the
// ROLLER (the save target), the spell name, rollType 'save' — the #777
// vocabulary for a saving throw.
const EXPECTED_CONSUME_ARGS = (cs) => [campaignName, cs, 'Goblin', 'Imprisonment', 'save'];

describe('Restore Balance seam in imprisonmentHandler.handle (CLA-295, ruling 6.1)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    logEntries.length = 0;
    // resetAllMocks clears implementations — pin the defaults.
    rollSaveForCreature.mockReturnValue({ roll: 15, total: 17, bonus: 2, success: true, rawRolls: [15, 4] });
    consumeArmedRestoreBalance.mockResolvedValue(null);
  });

  // Ruling 6.1's core face (#911 observation): the consult gates on EITHER
  // flag the roll carries (the Heightened disadvantage transports to the NPC
  // dice — CLA-219 — so a Heightened-only save IS an affected roll) and
  // consumption clears BOTH (all-or-nothing — the #777/charm-lane doctrine:
  // ONE consumption per armed reaction, no partial effects). The lane's own
  // log funnel stamps NO reaction row — the consume owns the Restore Balance
  // row (restoreBalanceState.test.js pins it there; the mocked consume never
  // doubles it here).
  it.each([
    ['advantage only', { automation: { advantage: true } }],
    ['Heightened-only', { metaCtx: { metamagicHeighten: true } }],
    ['advantage + Heightened', { automation: { advantage: true }, metaCtx: { metamagicHeighten: true } }],
  ])('NPC + %s + armed holder ⇒ ONE consumption clears BOTH flags to a plain d20 (roll + saveConfig), no second log row', async (_label, actionOverrides) => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const cs = setupBaseMocks({ success: true }, true);

    await handle(makeAction(actionOverrides), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(1);
    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    // All-or-nothing: BOTH flags the roll carries clear — net-mode face: a plain d20.
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'WIS', DC, false, false,
    );
    // The generic save_result row reads the EFFECTIVE mode (honest row).
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: false,
    }), expect.anything());
    // The success leg's own rows (ability_use cast + save_result) are the
    // ONLY log rows — no reaction row from this lane.
    expect(logEntries.map(e => e.type)).toEqual(['ability_use', 'save_result']);
    expect(logEntries.some(e => e.abilityName === 'Restore Balance')).toBe(false);
  });

  // Strongest form of the miss leg: with no armed holder the computed mode
  // RIDES THE NPC DICE (rollSaveForCreature's 4th positional is the
  // disadvantage, the 5th the advantage — 2d20 keep-low for the Heightened
  // leg) and rides EVERYTHING downstream — the honest saveConfig row.
  it.each([
    ['advantage', { automation: { advantage: true } }, { advantage: true, disadvantage: false }],
    ['Heightened-only', { metaCtx: { metamagicHeighten: true } }, { advantage: false, disadvantage: true }],
  ])('NPC + %s + consume miss ⇒ the computed mode stands on the dice and saveConfig (reaction stays armed)', async (_label, actionOverrides, effectiveFlags) => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    const cs = setupBaseMocks({ success: true }, true);

    await handle(makeAction(actionOverrides), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'WIS', DC, effectiveFlags.disadvantage, effectiveFlags.advantage,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      ...effectiveFlags,
    }), expect.anything());
  });

  // Routing proof: the PLAYER branch of the imprisonment lane arms a save
  // prompt (createSaveListener → pendingSavePrompts → the extended
  // SavePromptModal, #777) — the lane itself NEVER consults the armed flag
  // for it. The Heightened disadvantage still rides the prompt leg (CLA-219).
  it('PLAYER target + advantage ⇒ the lane never consults (the extended modal lane covers it)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    setupBaseMocks({ success: true }, false);

    await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: true,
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
      'WIS', DC, false, false,
    );
  });
});

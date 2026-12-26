// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2; #23
// Heightened forwarding, owner ruling 2026-12-20 SESSION 29 — fixpass#907's
// landed shape) seam of compulsionHandler.handle: the NPC branch auto-resolves
// at cast time — this lane rolls the d20 itself (rollNpcCompulsionSave), so it
// consults consumeArmedRestoreBalance exactly like the two #777 save lanes
// (useLoggedDiceRollSaves.restore-balance.test.js — the twin shape) and
// #907's dominate/crown twins. #907 DELIBERATELY FLIPPED the pinned Heightened
// asymmetry that used to stand here (compulsionHandler.test.js header pinned
// it): the Heightened disadvantage now TRANSPORTS to the NPC dice
// (rollSaveForCreature's 4th positional — CLA-219: "every save lane honours
// the disadvantage"), so the consult gates on EITHER flag the roll actually
// carries and consumption clears BOTH (all-or-nothing — no partial effects;
// either flag means the roll IS affected). A plain save is never consulted
// (the reaction stays armed). The PLAYER branch routes through the extended
// SavePromptModal (#777 covers it) — pinned here as NEVER-consulted routing
// proof. The effective flags ride everything downstream: the roll, the
// saveConfig (generic save_result row) and the ability_use cast line. Owned
// ELSEWHERE: the consume's campaign-log row + arming/range/blinded internals
// (restoreBalanceState.test.js) — the consume owns the row, this lane stamps
// no second one; the prompt-free NPC lane + fallback dice (compulsionHandler
// .test.js).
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
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  rollSaveForCreature: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}));

vi.mock('../../../combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
  isRestoreBalanceArmed: vi.fn(() => false),
  armRestoreBalance: vi.fn(async () => {}),
  RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
  RESTORE_BALANCE_RANGE_FT: 60,
}));

import { handle } from './compulsionHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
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
    name: 'Compulsion',
    automation: { type: 'compulsion', saveType: 'WIS', saveDc: 15, ...automationOverrides },
    ...rest,
  };
}

function setupBaseMocks(saveResult = { success: true }, isNpc = false) {
  const cs = {
    creatures: [
      { name: 'Goblin', type: isNpc ? 'npc' : 'player', saveBonuses: { WIS: 2 } },
    ],
  };
  resolveTarget.mockResolvedValue({
    target: { name: 'Goblin', type: isNpc ? 'npc' : 'player' },
    cs,
  });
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
const EXPECTED_CONSUME_ARGS = (cs) => [campaignName, cs, 'Goblin', 'Compulsion', 'save'];

function castLine() {
  return logEntries.find(e => e.type === 'ability_use')?.description;
}

describe('Restore Balance seam in compulsionHandler.handle (CLA-295, BATCH-2)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    logEntries.length = 0;
    // resetAllMocks clears implementations — pin the defaults.
    rollSaveForCreature.mockReturnValue({ roll: 15, total: 17, bonus: 2, success: true, rawRolls: [15, 4] });
    consumeArmedRestoreBalance.mockResolvedValue(null);
  });

  it('NPC + advantage + armed holder ⇒ the WHOLE roll forces to normal (roll + saveConfig + cast line)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const cs = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    // All-or-nothing: BOTH flags the roll carries clear — net-mode face: a plain d20.
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      { name: 'Goblin', type: 'npc', saveBonuses: { WIS: 2 } },
      'WIS', DC, false, false,
    );
    // The generic save_result row reads the EFFECTIVE mode (honest row).
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: false,
    }), expect.anything());
    expect(castLine()).toBe('TestCaster casts Compulsion on Goblin! Goblin must make a WIS save (DC 16) or become Charmed.');
  });

  // #23/fixpass#907 (owner ruling 2026-12-20 SESSION 29 — "should behave like
  // all other spells") DELIBERATELY FLIPPED the pinned Heightened asymmetry:
  // the Heightened disadvantage now transports to the NPC dice, so a
  // Heightened-only NPC save IS an affected roll — the consult gates on
  // EITHER flag and the armed holder cancels BOTH to a plain d20
  // (all-or-nothing, the #777/charm-lane doctrine).
  it('NPC + Heightened-only save + armed holder ⇒ consults on the disadvantage and cancels BOTH flags to a plain d20 (#907 flip)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const cs = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'WIS', DC, false, false,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: false,
    }), expect.anything());
    expect(castLine()).toBe('TestCaster casts Compulsion on Goblin! Goblin must make a WIS save (DC 16) or become Charmed.');
  });

  // #907 strongest form: with no armed holder the Heightened disadvantage
  // RIDES THE NPC DICE (rollSaveForCreature's 4th positional — 2d20 keep-low)
  // and rides EVERYTHING downstream — the honest saveConfig row + cast line.
  it('NPC + Heightened-only save + consume miss ⇒ the disadvantage rides the NPC dice, saveConfig and cast line (#907)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    const cs = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'WIS', DC, true, false,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: true,
    }), expect.anything());
    expect(castLine()).toBe('TestCaster casts Compulsion on Goblin! Goblin must make a WIS save (DC 16) with Disadvantage or become Charmed.');
  });

  // All-or-nothing across BOTH flags (the #777/charm-lane doctrine): ONE
  // consumption per armed reaction cancels the whole affected roll — no
  // partial effects (the advantage-only flag does not survive a disadvantage
  // consumption, and vice versa).
  it('NPC + advantage + Heightened + armed holder ⇒ ONE consumption clears BOTH flags (#907 all-or-nothing)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const cs = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ automation: { advantage: true }, metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledTimes(1);
    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'WIS', DC, false, false,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: false,
      disadvantage: false,
    }), expect.anything());
    expect(castLine()).toBe('TestCaster casts Compulsion on Goblin! Goblin must make a WIS save (DC 16) or become Charmed.');
  });

  it('NPC + advantage + consume miss ⇒ the computed mode stands (reaction stays armed)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    const cs = setupBaseMocks({ success: true }, true);

    await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...EXPECTED_CONSUME_ARGS(cs));
    expect(rollSaveForCreature).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Goblin' }),
      'WIS', DC, false, true,
    );
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Goblin',
      advantage: true,
    }), expect.anything());
    expect(castLine()).toBe('TestCaster casts Compulsion on Goblin! Goblin must make a WIS save (DC 16) with Advantage or become Charmed.');
  });

  // Routing proof: the PLAYER branch of the compulsion lane arms a save prompt
  // (createSaveListener → pendingSavePrompts → the extended SavePromptModal,
  // #777) — the lane itself NEVER consults the armed flag for it.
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

  // Sanity: the lane's own log funnel carries NO reaction row — the consume owns
  // the Restore Balance row (restoreBalanceState.test.js pins it there; the
  // mocked consume never doubles it here). The success leg's own rows
  // (ability_use cast + save_result) are untouched.
  it('the lane stamps no second log row for the reaction (consume owns the row)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    setupBaseMocks({ success: true }, true);

    await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

    expect(logEntries.map(e => e.type)).toEqual(['ability_use', 'save_result']);
    expect(logEntries.some(e => e.abilityName === 'Restore Balance')).toBe(false);
  });
});
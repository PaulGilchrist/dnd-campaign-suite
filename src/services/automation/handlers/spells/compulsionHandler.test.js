// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// compulsionHandler lane — canonical home for Compulsion (SP-027): WIS save-or-suck charm,
// concentration, direction-pull prose. Single-target handler; no clock — the charm latch and
// addExpiration ride the turn seams (new initiative / rests clear them); the spell's
// "repeat the save" text is GM-adjudicated downstream (useInitiativeEffects.js 'Compulsion'→
// 'compulsion' concentration clearing, own lane, concentrationClearing2.test.js).
//
// Lane status (grep re-verified 2026-12-13; registration REMOVED 2026-12-21 #932 Class-E):
// automation/index.js NO LONGER imports this handle — the `compulsion: handleCompulsion`
// HANDLER_MAP entry was DELETED as a dead twin (zero in-repo producers of a type-'compulsion'
// envelope: the former compulsionService.triggerCompulsion dead export was deleted in #1348;
// it stamped app-fabricated automation.advantage — disk prose grants none, so the straight-save
// stamp advantage:false/disadvantage:false is the disk-honest shape). The REAL spell rows
// (public/data/spells.json, 2024/spells.json) carry NO automation.type (mirrored in
// triggerSpells.test.js), so the live sheet cast runs spellGates.gateCompulsion →
// pendingCompulsion → handleCompulsionConfirm → applyCompulsionEffect — that multi-target
// confirm lane NEVER enters this file (pinned in compulsionEffect.test.js /
// confirm-payloads.test.js). Tests below pin the handler contract of an UNREGISTERED,
// currently-unproduced lane — handle is imported directly here (the dispatch seam is gone);
// a future data row authoring automation.type 'compulsion' would need re-registration.
//
// Distinctness vs siblings: compelledDuel owns the compelled_duel targetEffect lane; the charm
// pair #1884/#1885 covers charmSpellUtils internals only. UNIQUE here: per-creature
// activeConditions 'charmed' write (dedup + case-fold + preserve), rollType 'save-compulsion'
// logs, rollNpcCompulsionSave (creature positional passthrough + no-creature fallback: bare d20,
// bonus 0, disadvantage keeps LOW / advantage keeps HIGH — the charmSpellUtils.rollNpcSave mode
// resolution — >= dc boundary), and the prompt-free NPC lane
// (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-after-auto-resolve):
// createAutoResolvedSave receives (campaignName, saveConfig, roll); createSaveListener/
// sendSaveResult/window 'save-result' dispatch NEVER fire for an auto-rolled save. The
// concentration backstop expiration runs through the REAL clauseDurationClock (unmocked):
// 'Up to 1 minute' → {rounds:10, until:'combat'}.
// Heightened (metaCtx.metamagicHeighten) transports to EVERYTHING — the prompt disadvantage
// AND the NPC auto-roll dice (#23 Heightened forwarding, fixpass#907's landed shape —
// CLA-219 "every save lane honours the disadvantage"; the old prompt-only asymmetry was
// deliberately flipped): rollNpcCompulsionSave carries the disadvantage onto
// rollSaveForCreature's 4th positional, and the restore-balance consume seam
// (compulsionHandler.restore-balance.test.js) gates on EITHER flag, clearing BOTH.
// DC: buildSaveDc stubbed to 16 (≠ automation.saveDc 15) so every downstream pin proves the DC
// source. The log-service .catch arms all share the '[compulsion] Error:' prefix and are
// character-identical one-liners — ONE row (the failure leg's condition rejection) proves the
// idiom plus latch/popup survival.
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
  addEntry: vi.fn(() => Promise.resolve()),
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

import { handle } from './compulsionHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { rollD20 } from '../../../dice/diceRoller.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';

const campaignName = 'test-campaign';
// 16 ≠ automation.saveDc 15 → pins that DC flows from buildSaveDc, not the action row.
const DC = 16;

function makePlayerStats(overrides = {}) {
  // handle() consumes only playerStats.name (buildSaveDc is stubbed).
  return { name: 'TestCaster', ...overrides };
}

// MERGE-style helper: automation overrides splice into the base automation; top-level
// overrides (metaCtx, name) land on the shell without replacing it.
function makeAction(overrides = {}) {
  const { automation: automationOverrides, ...rest } = overrides;
  return {
    name: 'Compulsion',
    automation: { type: 'compulsion', saveType: 'WIS', saveDc: 15, ...automationOverrides },
    ...rest,
  };
}

function setupBaseMocks(saveResult = { success: true }, isNpc = false) {
  resolveTarget.mockResolvedValue({
    target: { name: 'Goblin', type: isNpc ? 'npc' : 'player' },
    cs: {
      creatures: [
        { name: 'Goblin', type: isNpc ? 'npc' : 'player', saveBonuses: { WIS: 2 } },
      ],
    },
  });
  buildSaveDc.mockReturnValue(DC);
  const lane = {
    promptId: 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  };
  createSaveListener.mockReturnValue(lane);
  createAutoResolvedSave.mockReturnValue(lane);
}

describe('compulsionHandler.handle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('no target: rollback stored with exact keys (DC from buildSaveDc), no-effect popup, no prompt, no logs', async () => {
    resolveTarget.mockResolvedValue(null);
    buildSaveDc.mockReturnValue(DC);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
      casterName: 'TestCaster',
      spellName: 'Compulsion',
      saveType: 'WIS',
      saveDc: DC,
      attackScope: 'single',
    });
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Compulsion',
        description: 'No target selected. Compulsion has no effect.',
      },
    });
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(createAutoResolvedSave).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('player cast seam: resolveTarget → buildSaveDc → prompt config + ability_use log, exact strings', async () => {
    setupBaseMocks();
    const action = makeAction();

    await handle(action, makePlayerStats(), campaignName, 'some-map');

    // Seam contract: mapName is inert; resolveTarget keyed on campaign+caster;
    // buildSaveDc fed the action's automation + caster stats.
    expect(resolveTarget).toHaveBeenCalledWith(campaignName, 'TestCaster');
    expect(buildSaveDc).toHaveBeenCalledWith(action.automation, expect.objectContaining({ name: 'TestCaster' }));
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      attackerName: 'TestCaster',
      saveType: 'WIS',
      saveDc: DC,
      dcSuccess: 'none',
      advantage: false,
      disadvantage: false,
      condition: 'charmed',
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Compulsion',
      description: 'TestCaster casts Compulsion on Goblin! Goblin must make a WIS save (DC 16) or become Charmed.',
      promptId: 'test-prompt-id',
    });
  });

  it('transports automation.advantage (prompt + cast log) and metaCtx.metamagicHeighten (prompt disadvantage)', async () => {
    setupBaseMocks();

    await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

    expect(createSaveListener).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({
      advantage: true,
      disadvantage: false,
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      description: 'TestCaster casts Compulsion on Goblin! Goblin must make a WIS save (DC 16) with Advantage or become Charmed.',
    }));

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(createSaveListener).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({
      advantage: false,
      disadvantage: true,
    }));
  });

  describe('NPC auto-save (prompt-free createAutoResolvedSave lane)', () => {
    it('creature in combat summary: positional rollSaveForCreature passthrough resolves via the auto lane — no prompt, no booking, no dispatch; advantage rides the 5th positional', async () => {
      setupBaseMocks({ success: false }, true);
      rollSaveForCreature.mockReturnValue({ roll: 8, total: 10, bonus: 2, success: false, rawRolls: [8, 12] });
      const dispatchEventSpy = vi.spyOn(window, 'dispatchEvent');

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(rollSaveForCreature).toHaveBeenCalledWith(
        { name: 'Goblin', type: 'npc', saveBonuses: { WIS: 2 } },
        'WIS', DC, false, false,
      );
      // Regression (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-
      // after-auto-resolve): the auto-rolled save rides the prompt-free lane.
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        attackerName: 'TestCaster',
        saveType: 'WIS',
        saveDc: DC,
        dcSuccess: 'none',
        advantage: false,
        disadvantage: false,
        condition: 'charmed',
      }, { roll: 8, total: 10, bonus: 2, success: false, rawRolls: [8, 12] });

      // #907 shape: BOTH flags ride the dice — the advantage-only cast here
      // keeps disadvantage:false (the Heightened transport is pinned in the
      // restore-balance lane + the fallback table below).
      await handle(makeAction({ automation: { advantage: true } }), makePlayerStats(), campaignName, null);

      expect(rollSaveForCreature).toHaveBeenLastCalledWith(
        expect.objectContaining({ name: 'Goblin' }),
        'WIS', DC, false, true,
      );
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(sendSaveResult).not.toHaveBeenCalled();
      expect([...dispatchEventSpy.mock.calls].some(([e]) => e.type === 'save-result')).toBe(false);
      dispatchEventSpy.mockRestore();
    });

    // No-creature fallback: bare d20, bonus 0, mode resolution mirrors
    // charmSpellUtils.rollNpcSave (disadvantage keeps LOW, advantage keeps
    // HIGH), >= dc boundary. Per-row dice make EACH branch falsifiable:
    // plain [16,8]→16 (min would give 8), advantage [8,16]→16 (r1 would give
    // 8; 16 = DC pins the >= boundary), disadvantage [16,8]→8 (r1 would
    // give 16).
    it.each([
      { label: 'plain keeps r1', automation: { advantage: false }, metaCtx: undefined, dice: [16, 8], roll: 16, success: true },
      { label: 'advantage keeps high (>= dc)', automation: { advantage: true }, metaCtx: undefined, dice: [8, 16], roll: 16, success: true },
      { label: 'Heightened disadvantage keeps low (CLA-219)', automation: { advantage: false }, metaCtx: { metamagicHeighten: true }, dice: [16, 8], roll: 8, success: false },
    ])('fallback roll when creature missing from summary ($label)', async ({ automation, metaCtx, dice, roll, success }) => {
      resolveTarget.mockResolvedValue({ target: { name: 'Goblin', type: 'npc' }, cs: { creatures: [] } });
      buildSaveDc.mockReturnValue(DC);
      createAutoResolvedSave.mockReturnValue({
        promptId: null,
        promise: Promise.resolve({ success }),
      });
      rollD20.mockReturnValueOnce(dice[0]).mockReturnValueOnce(dice[1]);

      await handle(makeAction({ automation, metaCtx }), makePlayerStats(), campaignName, null);

      expect(rollSaveForCreature).not.toHaveBeenCalled();
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.anything(), {
        roll,
        total: roll,
        bonus: 0,
        success,
        rawRolls: dice,
      });
    });
  });

  it('success leg: rollback ledger + save_result log + popup strings, zero charm writes; missing roll metadata defaults to 0', async () => {
    setupBaseMocks({ success: true, roll: 12, total: 17 });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: 12,
      total: 17,
      conditions: [],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-compulsion',
      targetName: 'Goblin',
      saveDc: DC,
      saveType: 'WIS',
      success: true,
      description: 'Goblin succeeded on WIS save against Compulsion.',
    });
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Compulsion',
        description: 'Goblin succeeded on WIS save against Compulsion.',
      },
    });
    // Success ledger: exactly cast + save logs, no condition entry, no charm writes.
    expect(addEntry.mock.calls.map(c => c[1].type)).toEqual(['ability_use', 'save_result']);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();

    // Second cast with no roll metadata: ?? 0 defaults pin the rollback ledger shape.
    setupBaseMocks({ success: true });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addTargetResult).toHaveBeenLastCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: 0,
      total: 0,
      conditions: [],
      appliedDamage: 0,
    });
  });

  it('failure leg end-to-end: charmed latch + backstop expiration + full logs + popup strings; missing roll metadata defaults to 0', async () => {
    setupBaseMocks({ success: false, roll: 5, total: 7 });
    getRuntimeValue.mockReturnValue([]);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(getRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'failure',
      roll: 5,
      total: 7,
      conditions: ['charmed'],
      appliedDamage: 0,
    });
    expect(addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestCaster',
      targetName: 'Goblin',
      effects: [{ type: 'charmed', condition: 'charmed' }],
      campaignName,
      rounds: 10,
      until: 'combat',
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'condition',
      action: 'applied',
      characterName: 'Goblin',
      condition: 'Charmed',
      reason: 'Compulsion spell',
      note: 'Goblin is Charmed by TestCaster. As a bonus action on each of its turns, Goblin must use its movement to travel to the nearest space that is furthest away from TestCaster.',
      timestamp: expect.any(Number),
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-compulsion',
      targetName: 'Goblin',
      saveDc: DC,
      saveType: 'WIS',
      success: false,
      description: 'Goblin failed WIS save against Compulsion and is Charmed.',
    });
    // Popup head diverges from the condition note head — full strings keep both honest.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Compulsion',
        description: 'Goblin failed WIS save and is Charmed by Compulsion. As a bonus action on each of its turns, Goblin must use its movement to travel to the nearest space that is furthest away from TestCaster.',
      },
    });
    expect(addEntry.mock.calls.map(c => c[1].type)).toEqual(['ability_use', 'condition', 'save_result']);

    // Failure-leg ?? 0 defaults (distinct code line from the success leg).
    setupBaseMocks({ success: false });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addTargetResult).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({
      saveResult: 'failure',
      roll: 0,
      total: 0,
      conditions: ['charmed'],
    }));
  });

  it('activeConditions write: case-folds CHARMED + preserves others; null store → lone charmed', async () => {
    setupBaseMocks({ success: false });
    getRuntimeValue.mockReturnValue(['CHARMED', 'frightened']);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(setRuntimeValue).toHaveBeenLastCalledWith('Goblin', 'activeConditions', ['frightened', 'charmed'], campaignName);

    getRuntimeValue.mockReturnValue(null);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(setRuntimeValue).toHaveBeenLastCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
  });

  // One row covers the catch idiom: all four .catch arms are character-identical
  // one-liners (console.error("[compulsion] Error:", e)), and the failure leg's
  // condition row is the richest — it proves the latch AND the popup survive a
  // rejected log write.
  it('log rejection on the failure leg is caught once with the shared prefix; latch and popup intact', async () => {
    setupBaseMocks({ success: false });
    getRuntimeValue.mockReturnValue([]);
    addEntry.mockImplementation((campaign, entry) => (
      entry.type === 'condition' ? Promise.reject(new Error('log error')) : Promise.resolve()
    ));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    await vi.waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledTimes(1);
    });
    expect(consoleSpy).toHaveBeenCalledWith('[compulsion] Error:', expect.any(Error));
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(result.type).toBe('popup');
    consoleSpy.mockRestore();
  });
});
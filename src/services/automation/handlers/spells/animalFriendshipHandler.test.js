// @maintained-by-ai 2026-10-16
// animalFriendshipHandler lane (#1858). DISTINCT spell from animalShapes (#1859-#1861) —
// charm/friend here, polymorph family there; no shared coverage.
// Pins this handler's delegation contract only: savePrompt, damageRollback, expirations,
// logService and runtime-store internals are owned by their own suites.
// Lanes:
//   handle — config guards (no targets / no automation), storeSpellLastAttack aoe pin,
//     NPC auto-roll (positional args → sendSaveResult + save_result log), player listener
//     lane (never auto-rolled), failed-save writes (charmed state, addTargetResult,
//     SP-002 expiration (24h disk duration ⇒ combat-scoped sentinel per the
//     owner-approved 2026-11-16 policy T3, AGENTS.md: "Anything ≥1 minute is
//     combat-scoped — lasts the whole combat, cleared by a new initiative
//     roll, a short rest, or a long rest" — the retired SP-002 §5 hours×600
//     14,400-round pin is flipped; the took-damage early-end leg stays the
//     engine's only sub-combat expiry, exactly as the old clock — which could
//     only mature at turn boundaries and never at wall-clock 24h — always
//     was), condition + save_result logs, campaign tracking key),
//     slot-level target cap (lv2 caps at 2 and never touches Snake; lv3 scales to 3),
//     SP-002 multi-Beast adjudication, all-saved no-side-effect guard.
//   endEarly — charmed strip preserving others, tracking-key clear, inactive no-op, log.
//   isActive — exact tracking-key boolean read.
//   resilience — targeted addEntry rejections (once-queue at real call sites) never block
//     state writes, later logs, or the popup.
// Deterministic: all deps mocked, saves resolve via prebuilt promises, no timers.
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
  // Reached by the real-queue seam regression below (clearExpirationEffects
  // strips the charmed leg through the merged-write API, :62).
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  rollSaveForCreature: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 10),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// Read by the real-queue seam regression below (the real addExpiration
// anchors appliedRound; unmocked, combatData would fetch disk in jsdom).
vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

import { handle, endAnimalFriendshipEarly, isAnimalFriendshipActive } from './animalFriendshipHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addTargetResult, storeSpellLastAttack } from '../../common/damageRollback.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Wisdom', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}, actionOverrides = {}) {
  return {
    name: 'Animal Friendship',
    automation: { type: 'animal_friendship', saveType: 'WIS', saveDc: 15, targetNames: ['Wolf'], ...automation },
    ...actionOverrides,
  };
}

function setupBaseMocks(saveResult = { success: true }) {
  buildSaveDc.mockReturnValue(15);
  const lane = {
    promptId: 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  };
  createSaveListener.mockReturnValue(lane);
  createAutoResolvedSave.mockReturnValue(lane);
}

// Auto-rolling Beast Wolf that succeeds via the listener promise.
function autoRollWolfSucceeds(roll = { roll: 15, total: 17, bonus: 2, success: true, rawRolls: [15] }) {
  setupBaseMocks({ success: true });
  getCombatContext.mockResolvedValue({ creatures: [{ name: 'Wolf', type: 'npc', saveBonuses: { WIS: 2 } }] });
  rollSaveForCreature.mockReturnValue(roll);
}

// Failed save against an empty stored-conditions list.
function castFailedSave(action = makeAction()) {
  setupBaseMocks({ success: false });
  getRuntimeValue.mockReturnValue([]);
  return handle(action, makePlayerStats(), campaignName, null);
}

describe('animalFriendshipHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Neutral defaults: mockClear keeps mockReturnValue impls, so reset the
    // stateful mocks explicitly to prevent cross-lane leakage.
    buildSaveDc.mockReturnValue(15);
    getRuntimeValue.mockReturnValue(undefined);
    getCombatContext.mockResolvedValue(undefined);
    rollSaveForCreature.mockReset();
    addEntry.mockResolvedValue({});
    addTargetResult.mockResolvedValue({});
  });

  describe('handle', () => {
    it('returns popup when no targetNames provided', async () => {
      setupBaseMocks({ success: true });

      const result = await handle(makeAction({ targetNames: [] }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('No creatures affected by Animal Friendship. 0 creature(s) saved.');
      expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('handles action without automation property (no crash, popup returned)', async () => {
      setupBaseMocks({ success: true });

      const result = await handle({ name: 'Animal Friendship', automation: undefined }, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(buildSaveDc).toHaveBeenCalledWith({}, expect.objectContaining({ name: 'TestCaster' }));
    });

    it('stores spell last attack with aoe scope', async () => {
      setupBaseMocks({ success: true });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(storeSpellLastAttack).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          casterName: 'TestCaster',
          spellName: 'Animal Friendship',
          saveType: 'WIS',
          saveDc: 15,
          attackScope: 'aoe',
        }),
      );
    });

    it('NPC lane: auto-rolls the save through the prompt-free auto-resolve lane, logs save_result', async () => {
      autoRollWolfSucceeds();

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(rollSaveForCreature).toHaveBeenCalledWith({ name: 'Wolf', type: 'npc', saveBonuses: { WIS: 2 } }, 'WIS', 15, false, false);
      // Regression (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-
      // after-auto-resolve): a save this handler rolls itself never arms a
      // prompt — no arrival key, no books, no result booking.
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, {
        targetName: 'Wolf',
        saveType: 'WIS',
        saveDc: 15,
        dcSuccess: 'none',
        disadvantage: undefined,
        condition: 'charmed',
      }, { roll: 15, total: 17, bonus: 2, success: true, rawRolls: [15] });
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(sendSaveResult).not.toHaveBeenCalled();
      expect(result.type).toBe('popup');
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'save_result',
          rollType: 'save-animal-friendship',
          targetName: 'Wolf',
          success: true,
        }),
      );
    });

    it('player lane: resolves via save listener, never auto-rolls', async () => {
      setupBaseMocks({ success: true });
      getCombatContext.mockResolvedValue({ creatures: [{ name: 'Wolf', type: 'player' }] });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Wolf',
        saveType: 'WIS',
        saveDc: 15,
        dcSuccess: 'none',
        condition: 'charmed',
      }));
      expect(rollSaveForCreature).not.toHaveBeenCalled();
      expect(result.type).toBe('popup');
    });

    it('failed save: writes charmed condition to target store', async () => {
      await castFailedSave();

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Wolf',
        'activeConditions',
        expect.arrayContaining(['charmed']),
        campaignName,
      );
    });

    it('failed save: handles null activeConditions (|| [] guard)', async () => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue(null);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Wolf',
        'activeConditions',
        ['charmed'],
        campaignName,
      );
    });

    it('failed save: records addTargetResult delegation with zero damage', async () => {
      await castFailedSave();

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Wolf',
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['charmed'],
        appliedDamage: 0,
      });
    });

    it('failed save: adds SP-002 expiration on the finite 14,400-round DAY-SCALE clock (24h at 1 round = 6 sec + until:longRest)', async () => {
      await castFailedSave();

      // OWNER-LAW reversion + fix#40 producer flip (AGENTS.md 2026-11-29):
      // disk '24 hours' both rulesets ⇒ FINITE 14,400 rounds (24h × 60 min ×
      // 10 rounds/hr) + the DAY-SCALE sweep marker until:'longRest'
      // (AGENTS.md names Animal Friendship in the ≥24-hour class;
      // expirationQueue.js:222-234 SWEEP_CLASS_SEAMS — cleared ONLY by a long
      // rest, count maturity, or a manual GM action; NEVER by a new
      // initiative roll or a short rest — the until:'combat' blanket wiped a
      // RAW 24-hour charm at the next initiative roll). The fix#24-era
      // rounds:Infinity sentinel is RETIRED. The count matures only at round
      // seams; never wall-clock.
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'Wolf',
        effects: expect.arrayContaining([expect.objectContaining({ type: 'charmed', condition: 'charmed' })]),
        campaignName,
        rounds: 14400,
        until: 'longRest',
      });
    });

    it('failed save: logs condition entry', async () => {
      await castFailedSave();

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'condition',
          action: 'applied',
          characterName: 'Wolf',
          condition: 'Charmed',
          reason: 'Animal Friendship spell',
        }),
      );
    });

    it('failed save: logs save_result entry', async () => {
      await castFailedSave();

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'save_result',
          rollType: 'save-animal-friendship',
          targetName: 'Wolf',
          saveDc: 15,
          success: false,
        }),
      );
    });

    it('failed save: tracks target for early end under exact campaign key', async () => {
      await castFailedSave();

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        '_animalFriendship_TestCaster_Wolf',
        true,
        campaignName,
      );
    });

    it('lv2 slot caps targets at 2 and never processes Snake', async () => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue([]);
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Wolf', type: 'npc', saveBonuses: { WIS: 2 } },
          { name: 'Hawk', type: 'npc', saveBonuses: { WIS: 1 } },
          { name: 'Snake', type: 'npc', saveBonuses: { WIS: 0 } },
        ],
      });
      rollSaveForCreature
        .mockReturnValueOnce({ roll: 5, total: 7, bonus: 2, success: false, rawRolls: [5] })
        .mockReturnValueOnce({ roll: 8, total: 9, bonus: 1, success: false, rawRolls: [8] });

      const action = makeAction(
        { targetNames: ['Wolf', 'Hawk', 'Snake'], saveDc: 15 },
        { spellSlotLevel: 2 },
      );

      await handle(action, makePlayerStats(), campaignName, null);

      expect(createAutoResolvedSave).toHaveBeenCalledTimes(2);
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(rollSaveForCreature).toHaveBeenCalledTimes(2);
      expect(addEntry.mock.calls.some(c => c[1]?.targetName === 'Snake')).toBe(false);
    });

    it('lv3 slot lifts the cap and charms all three targets', async () => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue([]);
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Wolf', type: 'npc', saveBonuses: { WIS: 2 } },
          { name: 'Hawk', type: 'npc', saveBonuses: { WIS: 1 } },
          { name: 'Snake', type: 'npc', saveBonuses: { WIS: 0 } },
        ],
      });
      rollSaveForCreature
        .mockReturnValueOnce({ roll: 5, total: 7, bonus: 2, success: false, rawRolls: [5] })
        .mockReturnValueOnce({ roll: 8, total: 9, bonus: 1, success: false, rawRolls: [8] })
        .mockReturnValueOnce({ roll: 3, total: 3, bonus: 0, success: false, rawRolls: [3] });

      const action = makeAction(
        { targetNames: ['Wolf', 'Hawk', 'Snake'], saveDc: 15 },
        { spellSlotLevel: 3 },
      );

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(createAutoResolvedSave).toHaveBeenCalledTimes(3);
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(rollSaveForCreature).toHaveBeenCalledTimes(3);
      expect(result.payload.description).toContain('affects 3 creature');
    });

    it('SP-002: lv2 slot adjudicates two Beasts with own saves and charms on fails', async () => {
      setupBaseMocks({ success: false });
      buildSaveDc.mockReturnValue(17);
      getRuntimeValue.mockReturnValue([]);
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Wolf 1', type: 'npc', saveBonuses: { WIS: 2 } },
          { name: 'Wolf 2', type: 'npc', saveBonuses: { WIS: 1 } },
        ],
      });
      rollSaveForCreature
        .mockReturnValueOnce({ roll: 5, total: 7, bonus: 2, success: false, rawRolls: [5] })
        .mockReturnValueOnce({ roll: 8, total: 9, bonus: 1, success: false, rawRolls: [8] });

      const action = makeAction(
        { targetNames: ['Wolf 1', 'Wolf 2'], saveDc: 17 },
        { spellSlotLevel: 2 },
      );

      const result = await handle(action, makePlayerStats(), campaignName, null);

      // One auto-resolved save + one NPC auto-roll + one ability_use per
      // Beast — the prompt-free NPC lane never arms a listener.
      expect(createAutoResolvedSave).toHaveBeenCalledTimes(2);
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(rollSaveForCreature).toHaveBeenCalledTimes(2);
      const abilityUses = addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use');
      expect(abilityUses.length).toBe(2);
      const saveResults = addEntry.mock.calls.filter(c => c[1]?.type === 'save_result');
      expect(saveResults.length).toBe(2);
      expect(saveResults.map(c => c[1].targetName).sort()).toEqual(['Wolf 1', 'Wolf 2']);
      expect(saveResults.every(c => c[1].saveDc === 17 && c[1].success === false)).toBe(true);
      expect(result.payload.description).toContain('affects 2 creature');
    });

    it('all saves succeed: no charmed state, records success addResult', async () => {
      autoRollWolfSucceeds({ roll: 20, total: 22, bonus: 2, success: true, rawRolls: [20] });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('saved');
      expect(addExpiration).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalledWith('Wolf', 'activeConditions', expect.anything(), campaignName);
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Wolf',
        saveResult: 'success',
        roll: 0,
        total: 0,
        conditions: [],
        appliedDamage: 0,
      });
    });

    // Regression: bug-animal-friendship-charms-defeated-corpse — the handler had
    // no death gate, so a target that died mid-picker-dwell (stale listing past
    // the resolveBeasts gate) auto-rolled its save against the corpse and wrote
    // charmed + clock + tracking key + log rows onto it.
    it('death-gate belt: refuses a 0-HP corpse with one animal_friendship_refused row and zero writes', async () => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue([]);
      getCombatContext.mockResolvedValue({
        creatures: [{ name: 'Wolf', type: 'npc', currentHp: 0, maxHp: 11, saveBonuses: { WIS: 2 } }],
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      // No save listener armed, no auto-roll, no adjudication, no state writes.
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(rollSaveForCreature).not.toHaveBeenCalled();
      expect(sendSaveResult).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(addTargetResult).not.toHaveBeenCalled();
      // The refusal row is the ONLY log written for the dead target.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'automation',
          automationType: 'animal_friendship_refused',
          reason: 'dead_target',
          characterName: 'TestCaster',
          targetName: 'Wolf',
          description: 'Wolf is dead — Animal Friendship requires a living Beast. No effect.',
        }),
      );
      expect(result.payload.description).toContain('No creatures affected');
      expect(result.payload.description).toContain('1 target(s) refused — Animal Friendship requires a living Beast.');
    });

    it('death-gate belt: a live Beast beside a corpse still saves and charms normally', async () => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue([]);
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Wolf 1', type: 'npc', currentHp: 0, maxHp: 11, saveBonuses: { WIS: 2 } },
          { name: 'Wolf 2', type: 'npc', currentHp: 7, maxHp: 7, saveBonuses: { WIS: 1 } },
        ],
      });
      rollSaveForCreature.mockReturnValue({ roll: 2, total: 3, bonus: 1, success: false, rawRolls: [2] });

      const action = makeAction(
        { targetNames: ['Wolf 1', 'Wolf 2'], saveDc: 17 },
        { spellSlotLevel: 2 },
      );

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(createAutoResolvedSave).toHaveBeenCalledTimes(1);
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(rollSaveForCreature).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('Wolf 2', 'activeConditions', ['charmed'], campaignName);
      expect(setRuntimeValue).not.toHaveBeenCalledWith('Wolf 1', 'activeConditions', expect.anything(), campaignName);
      expect(result.payload.description).toContain('affects 1 creature');
      expect(result.payload.description).toContain('1 target(s) refused');
    });
  });

  describe('endAnimalFriendshipEarly', () => {
    it('removes charmed condition when ending early', () => {
      getRuntimeValue.mockImplementation((store, key) => {
        if (key === '_animalFriendship_TestCaster_Wolf') return true;
        if (key === 'activeConditions') return ['charmed', 'poisoned'];
        return null;
      });

      endAnimalFriendshipEarly('TestCaster', 'Wolf', campaignName);

      expect(setRuntimeValue).toHaveBeenCalledWith('Wolf', 'activeConditions', ['poisoned'], campaignName);
    });

    it('clears tracking key', () => {
      getRuntimeValue.mockImplementation((store, key) => {
        if (key === '_animalFriendship_TestCaster_Wolf') return true;
        return null;
      });

      endAnimalFriendshipEarly('TestCaster', 'Wolf', campaignName);

      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', '_animalFriendship_TestCaster_Wolf', null, campaignName);
    });

    it('does nothing when spell is not active', () => {
      getRuntimeValue.mockReturnValue(false);

      endAnimalFriendshipEarly('TestCaster', 'Wolf', campaignName);

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('logs ability_use entry when ending early', () => {
      getRuntimeValue.mockImplementation((store, key) => {
        if (key === '_animalFriendship_TestCaster_Wolf') return true;
        return null;
      });

      endAnimalFriendshipEarly('TestCaster', 'Wolf', campaignName);

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          abilityName: 'Animal Friendship',
          description: expect.stringContaining('ends early'),
        }),
      );
    });
  });

  describe('isAnimalFriendshipActive', () => {
    it('returns true only when the exact tracking key is strictly true', () => {
      getRuntimeValue.mockReturnValue(true);

      expect(isAnimalFriendshipActive('TestCaster', 'Wolf', campaignName)).toBe(true);
      expect(getRuntimeValue).toHaveBeenCalledWith('campaign', '_animalFriendship_TestCaster_Wolf', campaignName);
    });

    it('returns false when tracking key is not strictly true', () => {
      getRuntimeValue.mockReturnValue(null);

      expect(isAnimalFriendshipActive('TestCaster', 'Wolf', campaignName)).toBe(false);
    });
  });

  describe('log rejection resilience', () => {
    it('ability_use rejection mid-success-path still returns popup and logs save_result', async () => {
      autoRollWolfSucceeds();
      addEntry.mockRejectedValueOnce(new Error('log error'));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ type: 'save_result', success: true }),
      );
    });

    it('condition-log rejection mid-failure-path still writes state and logs save_result', async () => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue([]);
      // Call order: ability_use (resolve), condition (reject), save_result (resolve).
      addEntry
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(new Error('log error'));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(setRuntimeValue).toHaveBeenCalledWith('Wolf', 'activeConditions', ['charmed'], campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', '_animalFriendship_TestCaster_Wolf', true, campaignName);
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ type: 'save_result', success: false }),
      );
    });
  });
});

// DURATION POLICY regression (fix#9 pattern, wardingBondHandler.test.js
// twin; 2026-11-29 OWNER-LAW reversion + fix#40 producer flip): feed the
// PRODUCED charm stamp through the REAL expirationQueue consumer — the
// finite 14,400-round clock (disk '24 hours' at 1 round = 6 seconds) does
// not mature before its horizon, and the DAY-SCALE class ('longRest',
// expirationQueue.js:222-234) drains it at a LONG rest ONLY — a new
// initiative roll or a short rest must never wipe a RAW 24-hour charm
// (the fix#24-era rounds:Infinity sentinel is RETIRED).
describe('animalFriendship day-scale finite clock (policy regression)', () => {
  it('never ticks at round 9999 (pre-14,400 horizon), survives newCombat + shortRest sweeps, drains at the longRest seam', async () => {
    vi.clearAllMocks();
    const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
    addEntry.mockResolvedValue({});
    addTargetResult.mockResolvedValue({});

    await castFailedSave();

    const args = addExpiration.mock.calls[0][0];
    expect(args.rounds).toBe(14400);
    expect(args.until).toBe('longRest');

    // Producer args feed the real queue (runtime store mocked).
    queue.addExpiration(args);
    const armed = setRuntimeValue.mock.calls
      .filter(c => c[1] === 'pendingExpirations')
      .at(-1)[2];
    expect(armed).toHaveLength(1);
    expect(armed[0]).toMatchObject({
      target: 'Wolf', expiryRounds: 14400, until: 'longRest', expireOnCreatureName: null,
    });

    // Round seam below the finite horizon: 9999 < appliedRound + 14,400 —
    // retained SILENT, zero writes (counts advance only at maturity or sweep).
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(queue.processExpirationList(armed, 9999, 'TestCaster', campaignName, 'Wolf'))
      .toEqual({ processed: armed, expiredCount: 0, changed: false });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();

    getRuntimeValue.mockImplementation((name, key) =>
      (name === 'TestCaster' && key === 'pendingExpirations' ? armed : undefined));
    // Lower seams are CLASS-EXCLUDED (AGENTS.md: day-scale ≥24h clears ONLY
    // at a long rest): zero swept, zero rewrites — the entry byte-survives.
    expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestCaster', seam: 'newCombat' })).toBe(0);
    expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestCaster', seam: 'shortRest' })).toBe(0);
    expect(setRuntimeValue.mock.calls
      .filter(c => c[1] === 'pendingExpirations')
      .at(-1)[2]).toBe(armed);
    // Long-rest seam: the charmed leg runs, the queue empties.
    expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestCaster', seam: 'longRest' })).toBe(1);
    expect(setRuntimeValue.mock.calls
      .filter(c => c[1] === 'pendingExpirations')
      .at(-1)[2]).toEqual([]);
  });
});

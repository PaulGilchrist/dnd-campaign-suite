// @maintained-by-ai 2026-12-11
// animalFriendshipHandler lane (#1858). DISTINCT spell from animalShapes (#1859-#1861) —
// charm/friend here, polymorph family there; no shared coverage. The picker/gate side
// (resolveBeasts, beast-only listing) lives in hooks/combat/spellGates.animalFriendship.test.js
// and the trigger service in rules/features/animalFriendshipService.test.js — this file
// pins the HANDLER's delegation contract and lanes only:
//   handle — config guards (no targets / no automation), storeSpellLastAttack aoe pin,
//     NPC auto-roll (positional args → sendSaveResult + save_result log), player listener
//     lane (never auto-rolled), failed-save writes (charmed state incl. the dedupe filter,
//     addTargetResult, SP-002 expiration producer — 24h disk duration ⇒ finite 14,400
//     rounds + until:'longRest' per the owner duration law 2026-11-29 — condition +
//     save_result logs), campaign-key dead-write resurrection guard, slot-level target
//     cap, all-saved no-side-effect path, death-gate belt (dead_target refusal).
//   resilience — addEntry rejections (once-queue at real call sites) never block state
//     writes, later logs, or the popup.
//   policy regression — the produced charm stamp drains through the REAL expirationQueue
//     at a LONG rest ONLY (queue seams/ladder are covered verbatim in
//     rules/effects/expirationQueue.test.js; this chain is the one test tying the
//     handler's real output to the real consumer).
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
  // Reached by the policy-regression chain below (clearExpirationEffects
  // strips the charmed leg through the merged-write API).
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

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// Read by the policy-regression chain below (the real addExpiration
// anchors appliedRound; unmocked, combatData would fetch disk in jsdom).
vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

import { handle } from './animalFriendshipHandler.js';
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
    // Class A #1077: the default fixture authors Animal Friendship's disk-true
    // base slot (public/data/spells.json + 2024/spells.json index
    // "animal-friendship" level 1 — 1 beast at the base slot) — the handler's
    // slot guard refuses a slotless row (no fabrication tail anymore), so the
    // neutral fixture must be honest. Slotless refusal is pinned separately.
    spellSlotLevel: 1,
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
    it.each([
      { label: 'empty targetNames', action: makeAction({ targetNames: [] }) },
      // Class A #1077 fixture honesty: the slotless row now refuses (the
      // retired `|| 1` tail fabricated the base slot) — the pin's ORIGINAL
      // intent (missing automation → informational popup, no save lane) rides
      // an honest slot. The slotless refusal is pinned separately below.
      { label: 'a missing automation property', action: { name: 'Animal Friendship', spellSlotLevel: 1 } },
    ])('returns an informational popup with no save lane armed when $label', async ({ action }) => {
      setupBaseMocks({ success: true });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('No creatures affected by Animal Friendship. 0 creature(s) saved.');
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(rollSaveForCreature).not.toHaveBeenCalled();
    });

    // No-fallback law (charter Class A — fixpass#1077, #1072-fu2 handler-side
    // slot family): the retired `|| 1` tail FABRICATED Animal Friendship's base
    // slot onto a corrupt cast row (no paid slot) — the fabricated value drove
    // maxTargets (the target-cap slice) and the save lane. handle() now
    // validates FIRST: loud console.error + null refusal (console-only per the
    // B3-1/A5 family shape), ZERO writes — the guard sits BEFORE
    // storeSpellLastAttack, so no tracking write, no save prompt, no condition
    // write, no log row.
    it('Class A #1077: refuses a slotless row: null, loud, zero writes', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(
          { name: 'Animal Friendship', automation: { type: 'animal_friendship', targetNames: ['Wolf'] } },
          makePlayerStats(),
          campaignName,
          null,
        );

        expect(result).toBeNull();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain('animalFriendshipHandler');
        expect(errSpy.mock.calls[0][0]).toContain('no slot level resolves');
        expect(storeSpellLastAttack).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(createAutoResolvedSave).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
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

    // fixpass#1256 (S225 staged plan batch 1 — the #1253 payment seam): the
    // economy charges the upcast slot while the gated confirm runner forwards
    // the CLA-086 carrier (SP-002) — the stamp must record the PAID level so
    // the Counterspell resolver resolves the slot, not the base. MUTANT:
    // revert the handler's overchannelSpellLevel cfg line → RED here.
    it('fixpass#1256 upcast falsifier: an upcast cast stamps the PAID slot level, not the base', async () => {
      setupBaseMocks({ success: true });

      // Paid lv2 (the selector offered it + the economy charged the 2nd-level
      // slot); the spell face carries the disk-true base (lv1) — a spell.level
      // read would stamp 1 and redden this pin.
      await handle(
        {
          name: 'Animal Friendship',
          automation: { type: 'animal_friendship', saveType: 'WIS', saveDc: 15, targetNames: ['Wolf'] },
          spell: { name: 'Animal Friendship', level: 1 },
          spellSlotLevel: 2,
        },
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(storeSpellLastAttack).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          spellName: 'Animal Friendship',
          overchannelSpellLevel: 2,
        }),
      );
    });

    it('NPC lane: auto-rolls the save through the prompt-free auto-resolve lane, logs save_result', async () => {
      autoRollWolfSucceeds();

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(rollSaveForCreature).toHaveBeenCalledWith({ name: 'Wolf', type: 'npc', saveBonuses: { WIS: 2 } }, 'WIS', 15, false, false);
      // Regression (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-
      // after-auto-resolve): a save this handler rolls itself never arms a
      // prompt — no arrival key, no books, no result booking. (B7-A #25:
      // the dead metaCtx.metamagicHeighten disadvantage threading was
      // deleted, so the config carries no disadvantage key.)
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, {
        targetName: 'Wolf',
        saveType: 'WIS',
        saveDc: 15,
        dcSuccess: 'none',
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

    it.each([
      { label: 'an empty condition list', stored: [], expected: ['charmed'] },
      { label: 'a null (missing) stored key', stored: null, expected: ['charmed'] },
      { label: 'a stale charmed entry already present', stored: ['prone', 'charmed'], expected: ['prone', 'charmed'] },
    ])('failed save: writes exactly one charmed condition over $label', async ({ stored, expected }) => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue(stored);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith('Wolf', 'activeConditions', expected, campaignName);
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

    it('failed save: adds the SP-002 expiration on the finite 14,400-round DAY-SCALE clock (24h at 1 round = 6 sec + until:longRest)', async () => {
      await castFailedSave();

      // Owner duration law (AGENTS.md, 2026-11-29): disk '24 hours' ⇒ FINITE
      // 14,400 rounds (24h × 60 min × 10 rounds/hr) + the DAY-SCALE sweep
      // marker until:'longRest' (expirationQueue.js SWEEP_CLASS_SEAMS) —
      // cleared ONLY by a long rest, count maturity, or a manual GM action;
      // NEVER by a new initiative roll or a short rest. The fix#24-era
      // rounds:Infinity sentinel is RETIRED; counts mature only at round
      // seams, never wall-clock.
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'Wolf',
        effects: expect.arrayContaining([expect.objectContaining({ type: 'charmed', condition: 'charmed' })]),
        campaignName,
        rounds: 14400,
        until: 'longRest',
      });
    });

    it('failed save: logs the condition application and the failed save_result', async () => {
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

    it('failed save: writes NO campaign-level Animal-Friendship tracking key (dead-write resurrection guard)', async () => {
      // The track/untrack/isActive/endEarly trio was deleted 2026-12-04: it
      // stamped a campaign key with ZERO production readers — the generic
      // removeCombatConditionsOnDamage lane strips the charm honestly.
      // The charm lane performs ZERO campaign-level writes (resurrection
      // guard: any re-armed campaign tracking producer fails this pin).
      await castFailedSave();

      expect(setRuntimeValue.mock.calls.some(c => c[0] === 'campaign')).toBe(false);
    });

    it.each([
      { slot: 2, count: 2, affected: ['Wolf', 'Hawk'] },
      { slot: 3, count: 3, affected: ['Wolf', 'Hawk', 'Snake'] },
    ])('lv$slot slot: processes at most $count of 3 targets, one save + one log row each', async ({ slot, count, affected }) => {
      setupBaseMocks({ success: false });
      buildSaveDc.mockReturnValue(17);
      getRuntimeValue.mockReturnValue([]);
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Wolf', type: 'npc', saveBonuses: { WIS: 2 } },
          { name: 'Hawk', type: 'npc', saveBonuses: { WIS: 1 } },
          { name: 'Snake', type: 'npc', saveBonuses: { WIS: 0 } },
        ],
      });
      rollSaveForCreature.mockReturnValue({ roll: 5, total: 7, bonus: 2, success: false, rawRolls: [5] });

      const result = await handle(
        makeAction({ targetNames: ['Wolf', 'Hawk', 'Snake'], saveDc: 17 }, { spellSlotLevel: slot }),
        makePlayerStats(),
        campaignName,
        null,
      );

      // Prompt-free NPC lane: one auto-resolved save + one auto-roll per
      // processed Beast, never a listener.
      expect(rollSaveForCreature).toHaveBeenCalledTimes(count);
      expect(createAutoResolvedSave).toHaveBeenCalledTimes(count);
      expect(createSaveListener).not.toHaveBeenCalled();

      const saveRows = addEntry.mock.calls.filter(c => c[1]?.type === 'save_result');
      expect(saveRows.map(c => c[1].targetName).sort()).toEqual([...affected].sort());
      expect(saveRows.every(c => c[1].saveDc === 17 && c[1].success === false)).toBe(true);
      expect(addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use')).toHaveLength(count);
      // Capped-out targets (lv2: Snake) appear on NO log row.
      const excluded = ['Wolf', 'Hawk', 'Snake'].filter(n => !affected.includes(n));
      expect(addEntry.mock.calls.some(c => excluded.includes(c[1]?.targetName) || excluded.includes(c[1]?.characterName))).toBe(false);
      expect(result.payload.description).toContain(`affects ${count} creature`);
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

  describe('log rejection resilience', () => {
    // Every addEntry call site (ability_use, condition, save_result) carries an
    // inline .catch; rejecting ALL of them proves no site can block the lane.
    // (A site that lost its .catch surfaces as an unhandled rejection, which
    // fails the vitest run.)
    it('every addEntry rejection is survivable: the charm still lands, save_result is attempted, popup returns', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      addEntry.mockRejectedValue(new Error('log error'));

      const result = await castFailedSave();

      expect(result.type).toBe('popup');
      expect(setRuntimeValue).toHaveBeenCalledWith('Wolf', 'activeConditions', ['charmed'], campaignName);
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ type: 'save_result', success: false }),
      );
      spy.mockRestore();
    });
  });
});

// DURATION POLICY producer→consumer regression (wardingBondHandler.test.js
// twin; 2026-11-29 OWNER-LAW reversion + fix#40 producer flip): feed the
// PRODUCED charm stamp through the REAL expirationQueue — the DAY-SCALE
// class ('longRest', expirationQueue.js SWEEP_CLASS_SEAMS) drains it at a
// LONG rest ONLY; a new initiative roll or a short rest must never wipe a
// RAW 24-hour charm (the fix#24-era rounds:Infinity sentinel is RETIRED).
describe('animalFriendship day-scale finite clock (policy regression)', () => {
  it('a cast charm survives newCombat + shortRest sweeps and drains at the longRest seam', async () => {
    vi.clearAllMocks();
    const queue = await vi.importActual('../../../rules/effects/expirationQueue.js');
    addEntry.mockResolvedValue({});
    addTargetResult.mockResolvedValue({});

    await castFailedSave();

    // Producer args feed the real queue (runtime store mocked).
    queue.addExpiration(addExpiration.mock.calls[0][0]);
    const armed = setRuntimeValue.mock.calls
      .filter(c => c[1] === 'pendingExpirations')
      .at(-1)[2];
    expect(armed).toHaveLength(1);
    expect(armed[0]).toMatchObject({ target: 'Wolf', expiryRounds: 14400, until: 'longRest' });

    getRuntimeValue.mockImplementation((name, key) =>
      (name === 'TestCaster' && key === 'pendingExpirations' ? armed : undefined));
    // Lower seams are CLASS-EXCLUDED (day-scale ≥24h clears ONLY at a long
    // rest): zero swept.
    expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestCaster', seam: 'newCombat' })).toBe(0);
    expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestCaster', seam: 'shortRest' })).toBe(0);
    // Long-rest seam: the charmed leg runs, the queue empties.
    expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: 'TestCaster', seam: 'longRest' })).toBe(1);
    expect(setRuntimeValue.mock.calls
      .filter(c => c[1] === 'pendingExpirations')
      .at(-1)[2]).toEqual([]);
  });
});

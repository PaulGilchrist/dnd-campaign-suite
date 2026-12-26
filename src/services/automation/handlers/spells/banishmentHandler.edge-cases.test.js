// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * banishment QUINTET seam map — lanes sharing banishmentHandler.js:
 *  - #1872 banishmentHandler.handle.test.js — handle() core loop SHAPE: no-target /
 *        no-creatures popups, single/multi-target loop legs, log-rejection resilience,
 *        upcast threading (fixpass#1260). Its own comments delegate the saveConfig /
 *        storeSpellLastAttack payload contents and the addExpiration payload contents
 *        to THIS lane.
 *  - #1873 banishmentHandler.helpers.test.js — gap-complement over the exported gate
 *        isBanishmentBlocked. (2026-12-11 audit: after #1874's documented absorption,
 *        ~all of #1873 is redundant with #1874 — reported to the orchestrator; not
 *        touched from this file.)
 *  - #1874 banishmentHandler.isBanishmentBlocked.test.js — canonical home for the gate
 *        (live consumers: hooks/combat/attackBlockers.js, blockChecks.js,
 *        attackRollHousekeeping.js).
 *  - #959 banishmentHandler.restore-balance.test.js — owns the Restore Balance
 *        consume seam (owner ruling 6.1 2026-12-21, #911 observation; mirrors
 *        compulsionHandler.restore-balance.test.js): armed/unarmed consult faces, the
 *        two-flag gate, the per-target reaction economy, AND the Heightened-disadvantage
 *        transport onto the NPC dice + saveConfig (its consume-miss face).
 *  - #1875 RETIRED 2026-11-30 (owner ruling W7=A): dead-export trapped-check lane.
 *  - THIS LANE (edge-cases) — defensive/edge branches of handle() NOT pinned by #1872,
 *        reached only through handle (its private callees are unexported, so they are
 *        honestly tested here rather than in separate lanes):
 *        resolveBanishmentTargets precedence chain (metaCtx.banishmentTargets >
 *        automation.targetName > action.targetName > resolveTarget success leg) +
 *        missing-automation `|| {}`; the FULL save-lane options (dcSuccess:'none',
 *        two-flag config) + cast-side side effects (storeSpellLastAttack payload,
 *        ability_use log); NPC-auto-roll vs player-listener dispatch gate (the rolled
 *        save rides the auto lane as its 3rd arg); the second getCombatContext null
 *        concentration guard; banishFailingTarget falsy/non-array condition reads +
 *        incap dedupe; meta merge-not-replace; targetEffects same-target-AND-same-source
 *        replace (rides writeTargetEffectsBucket → the mocked setRuntimeValue); `?? 0`
 *        save-roll fallbacks on BOTH legs (failure / saved); PERMANENT_BANISHMENT_TYPES
 *        strict table via monsterType normalization; exact-ordered addExpiration payload
 *        with the REAL clauseDurationClock parse (#1872 pins counts + targetName only);
 *        summary ternary full strings on both branches.
 *
 * Trim/audit notes (verified at source 2026-12-25):
 *  - REMOVED 'metamagicHeighten disadvantage rides config + NPC dice' — redundant with
 *        #959's consume-miss face ('NPC + Heightened-only save + consume miss ⇒ the
 *        disadvantage rides the NPC dice and the saveConfig'), which pins it stronger
 *        (exact rollSaveForCreature positionals + saveConfig flags).
 *  - REMOVED 'null campaign targetEffects seeds exactly one banishment effect' — the
 *        concentration-guard test already pins the exact single-row write from an empty
 *        bucket and the replace test pins the append semantics; the null-vs-[] read
 *        distinction adds no confidence.
 *  - REMOVED the saved-branch test's no-write negatives (setRuntimeValue/addExpiration
 *        not-called) — pinned by #1872's save-success test; this test now pins only the
 *        `?? 0` saved leg, the saved summary, and the exact addConcentration args.
 *  - Consolidated: the three single-target precedence legs into one it.each; the
 *        storedConditions null/non-array/dedupe legs into one it.each.
 *  - 'Concentration, up to 1 minute' parses through the REAL clauseDurationClock (pure
 *        parser, deliberately unmocked): the addExpiration pin is rounds:10/until:'combat'
 *        (owner duration law — 1 round = 6 s, combat-class ladder).
 *  - PERMANENT_BANISHMENT_TYPES: one strict table over all five types + case/space
 *        normalization + negatives. 'Fey Creature' → 'feycreature' can never match the
 *        space-stripped set — the multi-word false quirk is pinned (disk monster types
 *        in public/data/monsters.json are all single words; the normalization is
 *        defensive only).
 *  - savePromptService/sendSaveResult mock + pins REMOVED (2026-12-11) — the handler no
 *        longer imports it; the old 'not called' pins were vacuous.
 *
 * Turn-based: 'Concentration, up to 1 minute' is a latch string cleared at
 * concentration/initiative seams, never a clock; no timers in this file.
 */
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
  // Imported by the real targetEffectsBucket.js (empty-bucket evict lane —
  // unreachable from banishment, which always appends ≥1 row).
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

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 10),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

import { handle } from './banishmentHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { campaignName, makePlayerStats } from './banishmentHandler.test-utils.js';

const DC = 15;

const goblinNpc = () => ({
  name: 'Goblin', type: 'npc', monsterType: 'humanoid',
  saveBonuses: { CHA: 2 }, currentHp: 15, maxHp: 30,
});
const failSave = { success: false, roll: 3, total: 5, bonus: 2 };
const failRoll = { ...failSave, rawRolls: [3] };

// MERGES automation overrides (does not replace the block wholesale).
function makeBanishmentAction({ automation: automationOverrides, ...rest } = {}) {
  return {
    name: 'Banishment',
    ...rest,
    automation: { type: 'banishment', saveType: 'CHA', saveDc: DC, ...automationOverrides },
  };
}

// Exact-key router over `${key}:${subKey}`; overrides replace their exact key only.
function runtimeRouter(overrides = {}) {
  const routes = {
    'campaign:targetEffects': [],
    'Goblin:activeConditions': [],
    'Goblin:activeConditionMeta': {},
    ...overrides,
  };
  return (key, subKey) => routes[`${key}:${subKey}`];
}

function primeDefaults() {
  getRuntimeValue.mockImplementation(runtimeRouter());
  getCombatContext.mockResolvedValue({ creatures: [goblinNpc()] });
  buildSaveDc.mockReturnValue(DC);
  rollSaveForCreature.mockReturnValue(failRoll);
  const lane = {
    promptId: 'prompt-1',
    promise: Promise.resolve(failSave),
  };
  createSaveListener.mockReturnValue(lane);
  createAutoResolvedSave.mockReturnValue(lane);
}

function lastTargetEffectsWrite() {
  const call = [...vi.mocked(setRuntimeValue).mock.calls].reverse()
    .find(c => c[0] === 'campaign' && c[1] === 'targetEffects');
  return call?.[2];
}

describe('banishmentHandler.handle edge cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    primeDefaults();
  });

  describe('target resolution chain', () => {
    it('metaCtx.banishmentTargets beats automation.targetName', async () => {
      getRuntimeValue.mockImplementation(runtimeRouter({
        'Orc:activeConditions': [],
        'Orc:activeConditionMeta': {},
      }));
      getCombatContext.mockResolvedValue({
        creatures: [goblinNpc(), { name: 'Orc', type: 'npc', monsterType: 'humanoid', saveBonuses: { CHA: 1 } }],
      });

      const action = makeBanishmentAction({
        automation: { targetName: 'Goblin' },
        metaCtx: { banishmentTargets: ['Goblin', 'Orc'] },
      });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      // NPC targets ride the prompt-free auto lane (regression: stale
      // interactive prompt after cast-time auto-resolve).
      expect(createAutoResolvedSave).toHaveBeenCalledTimes(2);
      expect(createAutoResolvedSave.mock.calls.map(c => c[1].targetName)).toEqual(['Goblin', 'Orc']);
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('2 creature(s) banished: Goblin, Orc. 0 creature(s) saved: .');
    });

    it.each([
      ['empty metaCtx.banishmentTargets falls through to automation.targetName',
        { automation: { targetName: 'Goblin' }, metaCtx: { banishmentTargets: [] } }],
      ['automation.targetName beats action.targetName',
        { automation: { targetName: 'Goblin' }, targetName: 'Orc' }],
      ['action.targetName is used when automation carries none',
        { automation: {}, targetName: 'Goblin' }],
    ])('named target precedence: %s', async (_label, actionOverrides) => {
      await handle(makeBanishmentAction(actionOverrides), makePlayerStats(), campaignName, null);

      expect(resolveTarget).not.toHaveBeenCalled();
      expect(createAutoResolvedSave).toHaveBeenCalledTimes(1);
      expect(createAutoResolvedSave.mock.calls[0][1].targetName).toBe('Goblin');
      expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('falls back to resolveTarget when there is no automation object at all', async () => {
      // Pins `action.automation || {}` and the resolveTarget success leg;
      // the null-result popup leg is owned by #1872.
      resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
      const action = { name: 'Banishment' };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(resolveTarget).toHaveBeenCalledWith(campaignName, 'TestCaster');
      expect(result.payload.description).toBe('1 creature(s) banished: Goblin. 0 creature(s) saved: .');
    });
  });

  describe('save-lane options and NPC/player dispatch gate', () => {
    it('pins full save-lane options (auto lane on the NPC board) and its cast-side side effects', async () => {
      const stats = makePlayerStats();
      const action = makeBanishmentAction({ automation: { targetName: 'Goblin' } });

      await handle(action, stats, campaignName, null);

      expect(buildSaveDc).toHaveBeenCalledWith(action.automation, stats);
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin', saveType: 'CHA', saveDc: DC, dcSuccess: 'none', advantage: false, disadvantage: false,
      }, expect.anything());
      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName: 'TestCaster', spellName: 'Banishment', saveType: 'CHA', saveDc: DC, attackScope: 'single',
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Banishment',
        description: 'TestCaster casts Banishment on Goblin! Goblin must make a CHA save (DC 15) or be banished.',
        promptId: 'prompt-1',
      });
    });

    it('resolves the NPC auto-roll via the prompt-free auto lane — the rolled save rides the lane', async () => {
      rollSaveForCreature.mockReturnValue({ success: true, roll: 15, total: 16, bonus: 1, rawRolls: [15] });
      createAutoResolvedSave.mockReturnValue({
        promptId: null,
        promise: Promise.resolve({ success: true, roll: 15, total: 16, bonus: 1 }),
      });

      const action = makeBanishmentAction({ automation: { targetName: 'Goblin' } });
      await handle(action, makePlayerStats(), campaignName, null);

      expect(rollSaveForCreature).toHaveBeenCalledWith(goblinNpc(), 'CHA', DC, false, false);
      // Regression (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-
      // after-auto-resolve): the rolled save rides (campaign, config, roll)
      // into the shared auto lane — no interactive prompt is armed.
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.anything(), {
        success: true, roll: 15, total: 16, bonus: 1, rawRolls: [15],
      });
      expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('player target gets the listener lane: no auto-roll, no auto-lane', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [{ name: 'Goblin', type: 'player', saveBonuses: { CHA: 5 }, currentHp: 20, maxHp: 40 }],
      });

      const action = makeBanishmentAction({ automation: { targetName: 'Goblin' } });
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(createAutoResolvedSave).not.toHaveBeenCalled();
      expect(rollSaveForCreature).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('1 creature(s) banished: Goblin. 0 creature(s) saved: .');
    });
  });

  describe('concentration guard', () => {
    it('second getCombatContext resolving null skips concentration but still banishes', async () => {
      // Positional chain: first call feeds the target loop, second feeds concentration.
      getCombatContext
        .mockResolvedValueOnce({ creatures: [goblinNpc()] })
        .mockResolvedValueOnce(null);

      const action = makeBanishmentAction({ automation: { targetName: 'Goblin' } });
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(addConcentration).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('1 creature(s) banished: Goblin. 0 creature(s) saved: .');
      expect(lastTargetEffectsWrite()).toEqual([
        {
          effect: 'banishment', target: 'Goblin', source: 'TestCaster',
          duration: 'Concentration, up to 1 minute', permanent: false,
        },
      ]);
    });
  });

  describe('banishFailingTarget defensive writes', () => {
    it.each([
      ['null storedConditions', null, ['incapacitated']],
      ['non-array storedConditions', 'incapacitated', ['incapacitated']],
      ['existing incapacitated is deduped and re-applied last',
        ['incapacitated', 'restrained'], ['restrained', 'incapacitated']],
    ])('%s → exactly one activeConditions write', async (_label, storedConditions, expected) => {
      getRuntimeValue.mockImplementation(runtimeRouter({ 'Goblin:activeConditions': storedConditions }));

      await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', expected, campaignName);
    });

    it.each([
      ['null activeConditionMeta becomes the exact incapacitated entry', null,
        { incapacitated: { dc: DC, ability: 'cha' } }],
      ['merge keeps unrelated keys and pre-existing incapacitated notes',
        { frightened: { reason: 'aura' }, incapacitated: { note: 'keep me' } },
        { frightened: { reason: 'aura' }, incapacitated: { note: 'keep me', dc: DC, ability: 'cha' } }],
    ])('%s', async (_label, storedMeta, expectedMeta) => {
      getRuntimeValue.mockImplementation(runtimeRouter({ 'Goblin:activeConditionMeta': storedMeta }));

      await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditionMeta', expectedMeta, campaignName);
    });

    it('replaces only same-target AND same-source banishment when appending', async () => {
      getRuntimeValue.mockImplementation(runtimeRouter({
        'campaign:targetEffects': [
          { effect: 'banishment', target: 'Goblin', source: 'TestCaster', duration: 'stale', permanent: true },
          { effect: 'banishment', target: 'Goblin', source: 'RivalCaster', duration: 'other', permanent: false },
          { effect: 'banishment', target: 'Orc', source: 'TestCaster', duration: 'orc', permanent: false },
          { effect: 'stunned', target: 'Goblin', source: 'TestCaster', duration: 'other', permanent: false },
        ],
      }));

      await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

      expect(lastTargetEffectsWrite()).toEqual([
        { effect: 'banishment', target: 'Goblin', source: 'RivalCaster', duration: 'other', permanent: false },
        { effect: 'banishment', target: 'Orc', source: 'TestCaster', duration: 'orc', permanent: false },
        { effect: 'stunned', target: 'Goblin', source: 'TestCaster', duration: 'other', permanent: false },
        { effect: 'banishment', target: 'Goblin', source: 'TestCaster', duration: 'Concentration, up to 1 minute', permanent: false },
      ]);
    });
  });

  describe('save-roll nullish fallbacks and the saved branch', () => {
    it('null roll/total on failure lands as 0 in the addTargetResult payload', async () => {
      createAutoResolvedSave.mockReturnValue({
        promptId: null,
        promise: Promise.resolve({ success: false, roll: null, total: null, bonus: 2 }),
      });

      await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin', saveResult: 'failure', roll: 0, total: 0,
        conditions: ['incapacitated'], appliedDamage: 0,
      });
    });

    it('undefined roll/total on success lands as 0: saved-branch summary + concentration latches with exact args', async () => {
      createAutoResolvedSave.mockReturnValue({
        promptId: null,
        promise: Promise.resolve({ success: true }),
      });

      const result = await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin', saveResult: 'success', roll: 0, total: 0,
        conditions: [], appliedDamage: 0,
      });
      expect(result.payload.description).toBe('No creatures banished. 1 creature(s) saved: Goblin.');
      // Concentration latches the caster even when every target saves — exact args
      // (no-write negatives are pinned by #1872's save-success test):
      expect(addConcentration).toHaveBeenCalledWith({ creatures: [goblinNpc()] }, 'TestCaster', 'Banishment', DC);
    });
  });

  describe('PERMANENT_BANISHMENT_TYPES table', () => {
    it('table: listed types (case/space normalized) banish permanently; others stay temporary', async () => {
      const table = [
        ['aberration', true],
        ['celestial', true],
        ['elemental', true],
        ['fey', true],
        ['fiend', true],
        ['Celestial', true],   // lowercase normalization
        [' FEY ', true],       // whitespace strip normalization
        ['humanoid', false],
        ['giant', false],
        ['Fey Creature', false], // 'feycreature' ∉ set — multi-word types never match
        ['', false],              // missing monsterType
      ];

      for (const [monsterType, expected] of table) {
        vi.clearAllMocks();
        primeDefaults();
        getCombatContext.mockResolvedValue({
          creatures: [{ name: 'Goblin', type: 'npc', monsterType, saveBonuses: { CHA: 2 } }],
        });

        await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

        const effect = lastTargetEffectsWrite().find(te => te.effect === 'banishment');
        expect(effect.permanent, `monsterType ${JSON.stringify(monsterType)}`).toBe(expected);
      }
    });
  });

  describe('target missing from initiative', () => {
    it('banishes from the listener promise with exact addExpiration when target is off-initiative', async () => {
      getCombatContext.mockResolvedValue({ creatures: [{ name: 'TestCaster', type: 'player' }] });

      const action = makeBanishmentAction({ automation: { targetName: 'Goblin' } });
      const result = await handle(action, makePlayerStats(), campaignName, null);

      // No creature found → listener lane, no rollSaveForCreature.
      expect(rollSaveForCreature).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('1 creature(s) banished: Goblin. 0 creature(s) saved: .');
      expect(lastTargetEffectsWrite()).toEqual([{
        effect: 'banishment', target: 'Goblin', source: 'TestCaster',
        duration: 'Concentration, up to 1 minute', permanent: false,
      }]);
      // #1872 pins counts + targetName only; the exact-ordered effects array and the
      // real-clauseDurationClock payload (1 minute → 10 rounds, 'combat' class) live here:
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'Goblin',
        effects: [
          { type: 'condition', condition: 'incapacitated' },
          { type: 'remove_target_effect', effectKey: 'banishment', target: 'Goblin', source: 'TestCaster' },
          { type: 'break_concentration', spell: 'Banishment' },
        ],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });
  });
});
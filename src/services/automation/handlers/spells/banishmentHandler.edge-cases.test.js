// @maintained-by-ai 2026-12-11
/**
 * banishment QUINTET seam map — lanes sharing banishmentHandler.js:
 *  - #1872 banishmentHandler.handle.test.js — handle() core loop SHAPE: no-target /
 *        no-creatures popups, single/multi-target loop legs (counts, target order,
 *        branch selection), log-rejection resilience.
 *  - #1873 banishmentHandler.helpers.test.js — gap-complement over the exported gate
 *        isBanishmentBlocked. (2026-12-11 audit: after #1874's documented absorption,
 *        ~all of #1873 is redundant with #1874 — reported to the orchestrator; not
 *        touched from this file.)
 *  - #1874 banishmentHandler.isBanishmentBlocked.test.js — canonical home for the gate
 *        (live consumers: hooks/combat/attackBlockers.js, blockChecks.js,
 *        attackRollHousekeeping.js).
 *  - #959 banishmentHandler.restore-balance.test.js — owns the Restore Balance
 *        consume seam (owner ruling 6.1 2026-12-21, #911 observation; mirrors
 *        compulsionHandler.restore-balance.test.js): armed/unarmed consult
 *        faces, the two-flag gate, the per-target reaction economy.
 *  - #1875 RETIRED 2026-11-30 (owner ruling W7=A): dead-export trapped-check lane
 *        deleted together with the export isCreatureTrappedInBanishment.
 *  - THIS LANE (edge-cases) — defensive/edge branches of handle() NOT pinned by #1872,
 *        reached only through handle (its private callees are unexported, so they are
 *        honestly tested here rather than in separate lanes):
 *        resolveBanishmentTargets precedence chain L143-170 (metaCtx > automation.targetName
 *        > action.targetName > resolveTarget success leg) + missing-automation `|| {}` L204;
 *        save-lane options L248-254 (dcSuccess:'none', metamagicHeighten → disadvantage on
 *        BOTH the config and the NPC dice — CLA-219, #907 shape; the two-flag
 *        advantage/disadvantage config shape is ruling 6.1/#959, consume faces
 *        owned by the restore-balance lane above);
 *        NPC-auto-roll vs player-listener dispatch gate L246/L258-262; second
 *        getCombatContext null concentration guard L234-237; banishFailingTarget falsy and
 *        non-array condition reads + incap dedupe L68-71; meta merge-not-replace L74-82;
 *        targetEffects same-target-AND-same-source replace L92-103 (rides
 *        writeTargetEffectsBucket → the mocked setRuntimeValue); `?? 0` save-roll
 *        fallbacks L108-109 (failure) / L186-187 (saved); PERMANENT_BANISHMENT_TYPES
 *        strict table L58-64 via L85-86; storeSpellLastAttack payload L225-231;
 *        exact-ordered addExpiration payload L115-119 (#1872 pins counts + targetName
 *        only); summary ternary L285-287 full strings on both branches.
 *
 * Trim/audit notes (verified at source 2026-12-11):
 *  - savePromptService/sendSaveResult mock + pins REMOVED — the handler no longer imports
 *        it (NPC saves ride createAutoResolvedSave's auto lane; player saves ride the
 *        createSaveListener promise), so the old 'not called' pins were vacuous. The
 *        'save-result' window-event listener went with it (nothing in the handler graph
 *        dispatches such an event).
 *  - REMOVED 'scores a save from the listener promise when target is off-initiative':
 *        every assertion is pinned elsewhere — promise-driven resolution off-initiative +
 *        the dead-d20 pins live in the banish variant below; the saved-leg `?? 0` +
 *        summary in the saved-branch test; 'no writes on save' in #1872's save-success test.
 *  - 'Concentration, up to 1 minute' parses through the REAL clauseDurationClock (pure
 *        parser, deliberately unmocked): the addExpiration pin is rounds:10/until:'combat'
 *        (owner duration law — 1 round = 6 s, combat-class ladder).
 *  - PERMANENT_BANISHMENT_TYPES: one strict table over all five types + case/space
 *        normalization + negatives. 'Fey Creature' → 'feycreature' can never match the
 *        space-stripped set — the multi-word false quirk is pinned.
 *  - Consolidated this pass: null/non-array storedConditions → one it.each; null/merge
 *        activeConditionMeta → one it.each; saved-leg `?? 0` + saved summary + no-writes +
 *        addConcentration args → one test.
 *
 * Turn-based: 'Concentration, up to 1 minute' is a latch string cleared at concentration/
 * initiative seams, never a clock; no timers in this file (Date.now() at L139 is a benign
 * log timestamp inside the mocked logService).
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

  describe('target resolution chain (L143-170)', () => {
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

    it('empty metaCtx.banishmentTargets array falls through to automation.targetName', async () => {
      const action = makeBanishmentAction({
        automation: { targetName: 'Goblin' },
        metaCtx: { banishmentTargets: [] },
      });

      await handle(action, makePlayerStats(), campaignName, null);

      expect(resolveTarget).not.toHaveBeenCalled();
      expect(createAutoResolvedSave).toHaveBeenCalledTimes(1);
      expect(createAutoResolvedSave.mock.calls[0][1].targetName).toBe('Goblin');
      expect(createSaveListener).not.toHaveBeenCalled();
    });

    it.each([
      ['automation.targetName beats action.targetName', { automation: { targetName: 'Goblin' }, targetName: 'Orc' }],
      ['action.targetName is used when automation carries none', { automation: {}, targetName: 'Goblin' }],
    ])('named target precedence: %s', async (_label, actionOverrides) => {
      await handle(makeBanishmentAction(actionOverrides), makePlayerStats(), campaignName, null);

      expect(resolveTarget).not.toHaveBeenCalled();
      expect(createAutoResolvedSave).toHaveBeenCalledTimes(1);
      expect(createAutoResolvedSave.mock.calls[0][1].targetName).toBe('Goblin');
    });

    it('falls back to resolveTarget when there is no automation object at all', async () => {
      // Pins `action.automation || {}` (L204) and the resolveTarget success leg (L154-169);
      // the null-result popup leg is owned by #1872.
      resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
      const action = { name: 'Banishment' };

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(resolveTarget).toHaveBeenCalledWith(campaignName, 'TestCaster');
      expect(result.payload.description).toBe('1 creature(s) banished: Goblin. 0 creature(s) saved: .');
    });
  });

  describe('save-lane options and NPC/player dispatch gate (L244-262)', () => {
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

    it('flags disadvantage when metaCtx.metamagicHeighten is set — and it RIDES the NPC dice (CLA-219, #907 shape)', async () => {
      const action = makeBanishmentAction({
        automation: { targetName: 'Goblin' },
        metaCtx: { metamagicHeighten: true },
      });

      await handle(action, makePlayerStats(), campaignName, null);

      // NPC target (primeDefaults boards goblinNpc): the prompt-free auto
      // lane carries the same config (bug-animal-friendship-npc-saveroll-
      // prompt-mounts-stale-after-auto-resolve)...
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin', saveType: 'CHA', saveDc: DC, dcSuccess: 'none', advantage: false, disadvantage: true,
      }, expect.anything());
      // ...and the Heightened disadvantage transports onto the NPC dice
      // (rollSaveForCreature's 4th positional — disadvantage), like every
      // other spell's save lane. Ruling 6.1 (#959): the lane now consults
      // Restore Balance per target — no armed holder under primeDefaults'
      // store router, so the EFFECTIVE flags equal the cast-time flags and
      // ride both legs (the consume faces are owned by
      // banishmentHandler.restore-balance.test.js).
      expect(rollSaveForCreature).toHaveBeenCalledWith(goblinNpc(), 'CHA', DC, true, false);
      expect(createSaveListener).not.toHaveBeenCalled();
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

  describe('concentration guard (L234-237)', () => {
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

  describe('banishFailingTarget defensive writes (L66-103)', () => {
    it.each([
      ['null storedConditions', null],
      ['non-array storedConditions', 'incapacitated'],
    ])('%s is replaced by exactly [incapacitated]', async (_label, storedConditions) => {
      getRuntimeValue.mockImplementation(runtimeRouter({ 'Goblin:activeConditions': storedConditions }));

      await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['incapacitated'], campaignName);
    });

    it('existing incapacitated is deduped and re-applied last', async () => {
      getRuntimeValue.mockImplementation(runtimeRouter({
        'Goblin:activeConditions': ['incapacitated', 'restrained'],
      }));

      await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['restrained', 'incapacitated'], campaignName);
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

    it('null campaign targetEffects seeds exactly one banishment effect', async () => {
      getRuntimeValue.mockImplementation(runtimeRouter({ 'campaign:targetEffects': null }));

      await handle(makeBanishmentAction({ automation: { targetName: 'Goblin' } }), makePlayerStats(), campaignName, null);

      expect(lastTargetEffectsWrite()).toEqual([{
        effect: 'banishment', target: 'Goblin', source: 'TestCaster',
        duration: 'Concentration, up to 1 minute', permanent: false,
      }]);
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

  describe('save-roll nullish fallbacks and the saved branch (L105-112 / L182-201)', () => {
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

    it('undefined roll/total on success lands as 0: saved-branch summary, no banish writes, concentration still latches', async () => {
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
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      // Concentration latches the caster even when every target saves:
      expect(addConcentration).toHaveBeenCalledWith({ creatures: [goblinNpc()] }, 'TestCaster', 'Banishment', DC);
    });
  });

  describe('PERMANENT_BANISHMENT_TYPES table (L58-64 via L85-86)', () => {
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

  describe('target missing from initiative (L245-262)', () => {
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
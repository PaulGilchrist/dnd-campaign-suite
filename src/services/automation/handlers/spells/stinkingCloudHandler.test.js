// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — IMPROVE-AND-TRIM pass: 17→16 cases.
// Consolidated the two spell.duration-fallback rows (same cast — the clock
// shape AND the tracking-claim byte are two observables of one handle());
// slimmed the multi-target row (dropped the dead heightenTarget fixture — the
// exact savePrompt pin in 'target selection' fails on ANY re-added key — and
// the savePrompt/addExpiration censuses already pinned by the sibling rows).
// Cast-lane handle() ownership: gate refusals, zone-placement commits,
// per-creature save-driven effect application, and the ordered commit/read
// censuses. Siblings own the adjacent lanes:
// stinkingCloudHandler.areaSave.test.js (turn-start sweep + turn-end shed),
// stinkingCloudHandler.cast-immunity.test.js (cast-time immunity gate),
// stinkingCloudHandler.results-payload.test.js (results records + envelope),
// zoneDurationClock.test.js (duration parser math).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

// Bucket-write spy — exists SOLELY for the await-seam regression row in
// 'commit censuses' (fixpass#494): the real writeTargetEffectsBucket is
// synchronous (returns undefined), so the await at applyCloudPoisonedTarget
// is only observable when the write resolves late. The factory keeps every
// other export real, and beforeEach reinstalls the real implementation after
// resetAllMocks — all existing censuses keep seeing the real normalized
// 4-arg/5-arg writes through the mocked runtime store.
const bucketSpy = vi.hoisted(() => ({ real: null, fn: null }));

vi.mock('../../../combat/conditions/targetEffectsBucket.js', async (importOriginal) => {
  const actual = await importOriginal();
  bucketSpy.real = actual.writeTargetEffectsBucket;
  bucketSpy.fn = vi.fn();
  return { ...actual, writeTargetEffectsBucket: bucketSpy.fn };
});

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: {
    set: vi.fn(),
  },
}));

import { handle } from './stinkingCloudHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';

const campaignName = 'test-campaign';
// Frozen wall clock: Date.now() here is write-metadata only (log/tracking
// timestamps), never a game timer — freezing pins the honest full bytes.
const FROZEN_NOW = 1700000000000;

function makePlayerStats(overrides = {}) {
  return { name: 'TestWizard', level: 10, ...overrides };
}

// Class A #1089: the default spell leg carries the disk-authored duration
// (the retired literal value — 'Concentration, up to 1 minute' ⇒ the zone
// clock outputs stay byte-identical). It mirrors BOTH production lanes: the
// service envelope threads spell.duration onto the synthesized automation,
// and the sheet-chooser lane (useSimpleSpellHandlers areaAction) threads the
// sheet row as the spell leg. A row with NO duration anywhere is now a
// REFUSAL face (dedicated pin below) — the handler's validate-first guard
// refuses it with zero writes.
function makeAction(automation = {}, metaCtx = {}, spell = { duration: 'Concentration, up to 1 minute' }) {
  return {
    name: 'Stinking Cloud',
    spell,
    automation: { type: 'stinking_cloud', ...automation },
    metaCtx,
  };
}

const singleTargetCombat = { creatures: [{ name: 'EnemyGoblin' }] };
const multiTargetCombat = { creatures: [{ name: 'EnemyGoblin' }, { name: 'EnemyOrc' }] };

// ── Expected commit rows (this lane's own bytes, pinned exactly) ──────────
// Owner duration law (AGENTS.md restated 2026-11-29): ≥1-minute authored
// durations carry the FINITE count at 1 round = 6 seconds
// (minutes×10 / hours×600) + until:'combat' sweep marker
// (expirationQueue.js:9-26, drained early at a new initiative roll / short
// rest / long rest) — the 2026-10 rounds: Infinity sentinel is RETIRED.
// Sub-minute "N rounds" keeps
// its finite clock with an explicit until: null.
const zoneExpiration = (rounds, until = null) => ({
  attackerName: 'TestWizard',
  targetName: 'TestWizard',
  effects: [
    { type: 'clear_runtime_value', creatureName: 'TestWizard', key: '_stinkingCloud_TestWizard' },
    { type: 'remove_target_effect', effectKey: 'stinking_cloud', source: 'TestWizard' },
    { type: 'remove_target_effect', effectKey: 'no_action_and_bonus_action', source: 'TestWizard' },
  ],
  campaignName,
  rounds,
  until,
});

const concentrationExpiration = {
  attackerName: 'TestWizard',
  targetName: 'EnemyGoblin',
  effects: [{ type: 'condition', condition: 'poisoned' }],
  campaignName,
  // G2 D1=B (owner ruling 2026-11-29): the per-target Poisoned designed-hold is
  // now the authored-minute fix#32-Hex BACKSTOP clock {10,'combat'} (disk 5e
  // 'Up to 1 minute' / 2024 'Concentration, up to 1 minute'); concentration +
  // the zone-tracking clock above remain the primary/own enders.
  rounds: 10,
  until: 'combat',
};

const stinkingTe = {
  target: 'EnemyGoblin',
  effect: 'stinking_cloud',
  source: 'TestWizard',
  conditions: ['poisoned'],
  dc: 13,
  duration: 'concentration',
};

const blockTe = {
  target: 'EnemyGoblin',
  effect: 'no_action_and_bonus_action',
  source: 'TestWizard',
  duration: 'until_end_of_current_turn',
  reason: "Poisoned by Stinking Cloud (can't take an Action or Bonus Action)",
};

// Full spell-save stamp storeSpellLastAttack commits before the target loop
// (real damageRollback through the mocked store) — the rollback consumer's
// contract, pinned here so the cast's commit census stays honest.
const lastAttackStamp = {
  attackerName: 'TestWizard',
  attackName: 'Stinking Cloud',
  rollType: 'spell-save',
  spellSchool: null,
  saveType: 'CON',
  saveDc: 13,
  attackScope: 'aoe',
  damageFormula: null,
  damageType: null,
  damageTypes: [],
  damageOnSuccess: 0,
  damageOnFailure: 0,
  targetResults: [],
  affectedTargets: [],
  statusEffects: [],
  rawDamage: 0,
  primaryDamage: 0,
  actualDamage: 0,
  damageApplied: false,
  timestamp: FROZEN_NOW,
};

const castAbilityUse = (target, promptId) => [campaignName, {
  type: 'ability_use',
  characterName: 'TestWizard',
  abilityName: 'Stinking Cloud',
  description: `TestWizard casts Stinking Cloud! ${target} must make a CON save (DC 13) or become Poisoned.`,
  promptId,
}];

const conditionApplied = (target) => [campaignName, {
  type: 'condition',
  action: 'applied',
  characterName: target,
  condition: 'Poisoned',
  reason: 'Stinking Cloud spell',
  note: `${target} is Poisoned by Stinking Cloud. While Poisoned, the creature can't take an Action or Bonus Action.`,
  timestamp: FROZEN_NOW,
}];

const saveResultLog = (target, success) => [campaignName, {
  type: 'save_result',
  characterName: 'TestWizard',
  rollType: 'save-stinking-cloud',
  targetName: target,
  saveDc: 13,
  saveType: 'CON',
  success,
  description: success
    ? `${target} succeeded on CON save against Stinking Cloud.`
    : `${target} failed CON save against Stinking Cloud and is Poisoned.`,
}];

// (B7-A #30/S268: the dead heightenTarget disadvantage key is gone.)
const savePrompt = (target) => [campaignName, {
  targetName: target,
  saveType: 'CON',
  saveDc: 13,
  dcSuccess: 'none',
}];

const writesFor = (key, field) =>
  setRuntimeValue.mock.calls.filter((call) => call[0] === key && call[1] === field);

const POISONED_SUMMARY_TAIL =
  " Affected creatures are Poisoned (can't take Actions or Bonus Actions) until the end of their current turn.";

describe('stinkingCloudHandler cast lane (handle)', () => {
  let promptSeq;

  beforeEach(() => {
    // resetAllMocks drops EVERY prior implementation (clearAllMocks leaks
    // getRuntimeValue.mockImplementation across tests); ALL defaults are
    // re-installed here.
    vi.resetAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    buildSaveDc.mockReturnValue(13);
    getCombatContext.mockResolvedValue(singleTargetCombat);
    getCombatSummary.mockReturnValue(null);
    addEntry.mockResolvedValue(undefined);
    getRuntimeValue.mockReturnValue(undefined);
    // resetAllMocks drops the bucket spy's implementation too — reinstall the
    // real drain-to-evict writer so the census rows see the real normalized
    // te writes (the spy only exists to gate the await-seam regression row).
    bucketSpy.fn.mockImplementation(bucketSpy.real);
    promptSeq = 0;
    // Distinct promptId per arming (constant-promptId stray-drain detector).
    createSaveListener.mockImplementation(() => ({
      promptId: `prompt-${++promptSeq}`,
      promise: Promise.resolve({ success: true }),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('cast-gate refusals', () => {
    it.each([
      ['missing combat context', null, makeAction(), 'No creatures in combat. Stinking Cloud has no effect.'],
      ['empty combat roster', { creatures: [] }, makeAction(), 'No creatures in combat. Stinking Cloud has no effect.'],
      ['empty target selection', multiTargetCombat, makeAction({}, { targets: [] }), 'No creatures selected for Stinking Cloud.'],
    ])('%s: plain automation_info refusal with a full zero-spend census', async (_label, combat, action, description) => {
      getCombatContext.mockResolvedValue(combat);

      const result = await handle(action, makePlayerStats(), campaignName, null);

      // REAL spellNoticePopup bytes (areaSpellUtils, unmocked).
      expect(result).toEqual({
        type: 'popup',
        payload: { type: 'automation_info', name: 'Stinking Cloud', description },
      });
      // Gate-order: refusals return BEFORE storeSpellLastAttack / zone commit.
      expect(createSaveListener.mock.calls).toEqual([]);
      expect(setRuntimeValue.mock.calls).toEqual([]);
      expect(addExpiration.mock.calls).toEqual([]);
      expect(addConcentration.mock.calls).toEqual([]);
      expect(addEntry.mock.calls).toEqual([]);
    });
  });

  describe('Class A #1089 duration guard', () => {
    it('refuses with zero writes when NO duration exists anywhere (the retired `|| \'Concentration, up to 1 minute\'` fabrication is DELETED)', async () => {
      // validate-first guard at the TOP of handle() — before buildSaveDc,
      // storeSpellLastAttack, the zone tracking claim, the zone clock and
      // concentration. S98/#1163 post-spend re-shape: handle() IS the applier
      // and runs AFTER the confirm lane pays (runStinkingCloud —
      // prepareSpellCast BEFORE spec.run), so the W13=A "Nothing spent."
      // refusal row would be a FALSE claim (#1119/#1157/#1163 doctrine) — the
      // guard mints NO log row. The fabricated duration never launders onto the
      // tracking claim or the zone clock. Strongest form: addEntry NOT called
      // + exact console.error.
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      const corruptAction = { name: 'Stinking Cloud', automation: { type: 'stinking_cloud' }, metaCtx: {} };

      const result = await handle(corruptAction, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Stinking Cloud');
      expect(result.payload.description).toContain('refused');
      expect(result.payload.description).toContain('— zero writes.');
      expect(consoleSpy).toHaveBeenCalledWith(
        '[stinkingCloudHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        corruptAction
      );
      // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
      // guard writes NOTHING (cast log AND refusal log both absent).
      expect(addEntry).not.toHaveBeenCalled();
      // Zero game writes: no zone tracking, no lastAttack, no expiration, no concentration, no save prompt.
      expect(setRuntimeValue.mock.calls).toEqual([]);
      expect(addExpiration.mock.calls).toEqual([]);
      expect(addConcentration.mock.calls).toEqual([]);
      expect(createSaveListener.mock.calls).toEqual([]);
      consoleSpy.mockRestore();
    });
  });

  describe('target selection', () => {
    it.each([
      ['no metaCtx selection arms one CON save per creature, in roster order', {}, ['EnemyGoblin', 'EnemyOrc']],
      ['metaCtx selection arms saves ONLY for the chosen subset', { targets: ['EnemyGoblin'] }, ['EnemyGoblin']],
    ])('%s', async (_label, metaCtx, expectedTargets) => {
      getCombatContext.mockResolvedValue(multiTargetCombat);

      await handle(makeAction({}, metaCtx), makePlayerStats(), campaignName, null);

      // savePrompt pins the exact CON config (saveType/saveDc/dcSuccess).
      expect(createSaveListener.mock.calls).toEqual(
        expectedTargets.map((name) => savePrompt(name)),
      );
    });
  });

  describe('commit censuses', () => {
    it('successful saves: zone + lastAttack commits, concentration registration, ordered logs, zero effect writes, full results popup', async () => {
      const combatSummary = { creatures: [{ name: 'TestWizard' }] };
      getCombatSummary.mockReturnValue(combatSummary);
      createSaveListener.mockReturnValue({
        promptId: 'goblin-prompt',
        promise: Promise.resolve({ success: true }),
      });

      const result = await handle(makeAction(), makePlayerStats({ spellAbilities: { saveDc: 13 } }), campaignName, 'test-map');

      // Zone-placement commit: the _stinkingCloud_<caster> tracking store the
      // turn-start sweep (areaSave lane) reads at every turn start.
      // Class A #1089: the claim rides the validate-first-PROVEN duration
      // (the retired 'Concentration, up to 1 minute' fabrication fallback is
      // GONE — a row with no duration refuses at the guard with zero writes).
      // The default spell leg carries the disk-authored value, so the outputs
      // stay byte-identical.
      expect(writesFor('TestWizard', '_stinkingCloud_TestWizard')).toEqual([[
        'TestWizard',
        '_stinkingCloud_TestWizard',
        {
          caster: 'TestWizard',
          mapName: 'test-map',
          campaignName,
          saveDc: 13,
          saveType: 'CON',
          radius: 20,
          timestamp: FROZEN_NOW,
          duration: 'Concentration, up to 1 minute',
        },
        campaignName,
      ]]);
      expect(writesFor('campaign', 'lastAttack')).toEqual([[
        'campaign', 'lastAttack', lastAttackStamp, campaignName,
      ]]);
      // Positive save leg: nothing applied to the target.
      expect(writesFor('EnemyGoblin', 'activeConditions')).toEqual([]);
      expect(writesFor('EnemyGoblin', 'activeConditionMeta')).toEqual([]);
      expect(writesFor('campaign', 'targetEffects')).toEqual([]);
      // Success path arms ONLY the zone expiration (finite+marker:
      // 'Concentration, up to 1 minute' is ≥1 minute — rounds 10 at
      // 1 round = 6 s + until:'combat', drained early at new
      // initiative/short rest/long rest; never a wall-clock timer).
      expect(addExpiration.mock.calls).toEqual([[zoneExpiration(10, 'combat')]]);
      // registerSpellConcentration real chain (areaSpellUtils is unmocked).
      expect(getCombatSummary).toHaveBeenCalledWith(campaignName);
      expect(addConcentration.mock.calls).toEqual([[combatSummary, 'TestWizard', 'Stinking Cloud', 13]]);
      expect(storage.set.mock.calls).toEqual([['combatSummary', combatSummary, campaignName]]);
      expect(addEntry.mock.calls).toEqual([
        castAbilityUse('EnemyGoblin', 'goblin-prompt'),
        saveResultLog('EnemyGoblin', true),
      ]);
      expect(getRuntimeValue.mock.calls).toEqual([
        ['campaign', 'lastAttack', campaignName],
      ]);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'aoe_condition_results',
          name: 'Stinking Cloud',
          // Full-string own-composition pin — empty immune slot leaves a trailing space.
          description: 'No creatures affected by Stinking Cloud. 1 creature(s) saved. ',
          conditionLabel: 'Poisoned',
          saveDc: 13,
          results: [{ targetName: 'EnemyGoblin', success: true, roll: 0, total: 0, saveBonus: 0, conditionApplied: false }],
        },
      });
    });

    it('failed save: ordered condition/meta/te commits, both expirations, three logs, real 5-arg skipSync block-te write', async () => {
      getRuntimeValue.mockImplementation((key, field) => {
        if (key === 'campaign' && field === 'targetEffects') return [];
        return undefined;
      });
      createSaveListener.mockReturnValue({
        promptId: 'goblin-prompt',
        promise: Promise.resolve({ success: false }),
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, 'test-map');

      expect(writesFor('EnemyGoblin', 'activeConditions')).toEqual([[
        'EnemyGoblin', 'activeConditions', ['poisoned'], campaignName,
      ]]);
      expect(writesFor('EnemyGoblin', 'activeConditionMeta')).toEqual([[
        'EnemyGoblin', 'activeConditionMeta', { poisoned: { dc: 13, ability: 'con' } }, campaignName,
      ]]);
      // Exactly two te commits: this lane's 4-arg stinking_cloud marker write
      // then the REAL registerTargetEffect write (targetEffectDefinitions.js,
      // skipSync=true — SSE-echo safe, shed by applyStinkingCloudTurnEnd).
      // The 5-arg pin distinguishes it from the 4-arg marker write.
      expect(writesFor('campaign', 'targetEffects')).toEqual([
        ['campaign', 'targetEffects', [stinkingTe], campaignName],
        ['campaign', 'targetEffects', [blockTe], campaignName, true],
      ]);
      // Zone expiry commits first (pre-loop), then the poisoned/concentration
      // expiry for the failing creature.
      expect(addExpiration.mock.calls).toEqual([[zoneExpiration(10, 'combat')], [concentrationExpiration]]);
      expect(addEntry.mock.calls).toEqual([
        castAbilityUse('EnemyGoblin', 'goblin-prompt'),
        conditionApplied('EnemyGoblin'),
        saveResultLog('EnemyGoblin', false),
      ]);
      // Ordered read census with EXACT source arity: the lane's own te read
      // (applyCloudPoisonedTarget) is 2-arg; getRuntimeValue's signature is
      // 2-param, extra campaignName args elsewhere are silently ignored.
      expect(getRuntimeValue.mock.calls).toEqual([
        ['EnemyGoblin', 'activeConditions', campaignName],
        ['EnemyGoblin', 'activeConditionMeta', campaignName],
        ['campaign', 'lastAttack', campaignName],
        ['campaign', 'targetEffects'],
        ['campaign', 'targetEffects', campaignName],
      ]);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'aoe_condition_results',
          name: 'Stinking Cloud',
          // Full-string own-composition pin: the empty immune slot renders as
          // the double space before "Affected".
          description: `Stinking Cloud affects 1 creature(s). EnemyGoblin is Poisoned. 0 creature(s) saved. ${POISONED_SUMMARY_TAIL}`,
          conditionLabel: 'Poisoned',
          saveDc: 13,
          results: [{ targetName: 'EnemyGoblin', success: false, roll: 0, total: 0, saveBonus: 0, conditionApplied: true }],
        },
      });
    });

    it('failed save: the poison leg AWAITS its own bucket write before the block-te registration write', async () => {
      getRuntimeValue.mockImplementation((key, field) => {
        if (key === 'campaign' && field === 'targetEffects') return [];
        return undefined;
      });
      createSaveListener.mockReturnValue({
        promptId: 'goblin-prompt',
        promise: Promise.resolve({ success: false }),
      });

      // fixpass#494 regression (defect class of #493's :245 fix): gate the
      // lane's OWN 4-arg marker write (applyCloudPoisonedTarget :556) on a
      // deferred. Both canonical twins (:62 turn-end, :245 save-success) await
      // the bucket write; WITHOUT the await at :556 the lane runs straight
      // through to registerTargetEffect and BOTH bucket writes land before
      // the gate releases. The real helper is synchronous, so the gate is the
      // only honest way to observe the seam.
      let releaseMarkerWrite;
      const markerWriteGate = new Promise((resolve) => { releaseMarkerWrite = resolve; });
      const bucketCalls = [];
      bucketSpy.fn.mockImplementation((rows, writeCampaign, skipSync) => {
        bucketCalls.push(skipSync);
        return skipSync === undefined ? markerWriteGate : undefined;
      });

      const handlePromise = handle(makeAction(), makePlayerStats(), campaignName, null);

      // Bounded microtask flush until the lane reaches its marker write (the
      // combat-context/save/rollback awaits above resolve in single ticks).
      for (let i = 0; i < 50 && bucketCalls.length === 0; i++) {
        await Promise.resolve();
      }
      // Lane is SUSPENDED at the awaited bucket write — the block-te
      // registration (5-arg skipSync write) must not have landed yet.
      expect(bucketCalls).toEqual([undefined]);

      releaseMarkerWrite();
      await handlePromise;

      // Gate released: the real registerTargetEffect write follows.
      expect(bucketCalls).toEqual([undefined, true]);
    });

    it('re-poisoning a target rewrites activeConditions poisoned-last without duplicating it', async () => {
      getRuntimeValue.mockImplementation((key, field) => {
        if (field === 'activeConditions') return ['poisoned', 'stunned'];
        return undefined;
      });
      createSaveListener.mockReturnValue({
        promptId: 'goblin-prompt',
        promise: Promise.resolve({ success: false }),
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(writesFor('EnemyGoblin', 'activeConditions')).toEqual([[
        'EnemyGoblin', 'activeConditions', ['stunned', 'poisoned'], campaignName,
      ]]);
    });

    it('a re-cast on a clouded target REPLACES its stinking_cloud te row instead of pushing a duplicate', async () => {
      getRuntimeValue.mockImplementation((key, field) => {
        if (key === 'campaign' && field === 'targetEffects') {
          return [{ target: 'EnemyGoblin', effect: 'stinking_cloud', source: 'OldCaster', dc: 10 }];
        }
        return undefined;
      });
      createSaveListener.mockReturnValue({
        promptId: 'goblin-prompt',
        promise: Promise.resolve({ success: false }),
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // The lane's own 4-arg marker write: exactly one row, OldCaster gone.
      const markerWrite = writesFor('campaign', 'targetEffects')[0];
      expect(markerWrite).toEqual(['campaign', 'targetEffects', [stinkingTe], campaignName]);
    });
  });

  describe('zone duration policy (finite owner-law count + marker ≥1 minute, finite rounds sub-minute)', () => {
    // Parser math (minutes×10 / hours×600, sub-minute rounds, unmatched text)
    // is owned by zoneDurationClock.test.js — this lane only pins its wiring:
    // source precedence (auto.duration → action.spell.duration; NO handler
    // default — a row without one refuses, pinned in the Class A #1089 guard
    // above; the fixture default 'Concentration, up to 1 minute' → (10,'combat')
    // is pinned by the success census) and which clock shape each branch arms.
    it('a sub-minute automation duration passes through as a finite rounds clock with no sweep marker', async () => {
      await handle(makeAction({ duration: '3_rounds' }), makePlayerStats(), campaignName, null);

      expect(addExpiration.mock.calls).toEqual([[zoneExpiration(3, null)]]);
    });

    it('falls back to action.spell.duration when automation omits one — the SAME authored byte drives the zone clock and the tracking claim (fixpass#663)', async () => {
      await handle(makeAction({}, {}, { duration: '4_minutes' }), makePlayerStats(), campaignName, null);

      // ≥1 minute ⇒ FINITE minutes×10 count (owner duration law
      // 2026-11-29: 1 round = 6 seconds) + until:'combat' marker.
      expect(addExpiration.mock.calls).toEqual([[zoneExpiration(40, 'combat')]]);
      // #482 idiom: the tracking claim rides the SAME authored-byte parse as
      // the clock — the spell row's byte, never a laundered literal.
      expect(writesFor('TestWizard', '_stinkingCloud_TestWizard')[0][2].duration)
        .toBe('4_minutes');
    });

    it('an unmatched duration string arms no zone expiration', async () => {
      await handle(makeAction({ duration: 'until dispelled' }), makePlayerStats(), campaignName, null);

      // MA-1215: never invent a clock — the concentration-loss sweep owns that
      // boundary.
      expect(addExpiration.mock.calls).toEqual([]);
    });
  });

  describe('multi-target adjudication', () => {
    // Prompt config exactness is pinned by 'target selection' above (the exact
    // savePrompt toEqual fails on ANY re-added key — the dead heightenTarget
    // read of B7-A #30/S268 can never reappear undetected); this row owns the
    // mixed-outcome loop: per-target write isolation, promptId-paired ordered
    // logs, and the combined summary tally.
    it('mixed outcomes: only the failing target receives writes, and the per-target logs stay promptId-paired in roster order', async () => {
      getCombatContext.mockResolvedValue(multiTargetCombat);
      createSaveListener.mockImplementation((campaign, opts) => ({
        promptId: `prompt-${++promptSeq}`,
        promise: Promise.resolve({ success: opts.targetName === 'EnemyOrc' }),
      }));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Only the failing goblin receives writes — and its rows carry its OWN
      // prompt pairing (no cross-target drain); the saving orc gets nothing.
      expect(writesFor('EnemyGoblin', 'activeConditions')).toEqual([[
        'EnemyGoblin', 'activeConditions', ['poisoned'], campaignName,
      ]]);
      expect(writesFor('EnemyOrc', 'activeConditions')).toEqual([]);
      expect(writesFor('campaign', 'targetEffects')).toEqual([
        ['campaign', 'targetEffects', [stinkingTe], campaignName],
        ['campaign', 'targetEffects', [blockTe], campaignName, true],
      ]);
      expect(addEntry.mock.calls).toEqual([
        castAbilityUse('EnemyGoblin', 'prompt-1'),
        conditionApplied('EnemyGoblin'),
        saveResultLog('EnemyGoblin', false),
        castAbilityUse('EnemyOrc', 'prompt-2'),
        saveResultLog('EnemyOrc', true),
      ]);
      expect(result.payload.description).toBe(
        `Stinking Cloud affects 1 creature(s). EnemyGoblin is Poisoned. 1 creature(s) saved. ${POISONED_SUMMARY_TAIL}`
      );
    });
  });

  describe('resilience', () => {
    it('rejected log writes never abort the cast: effects commit and each catch logs', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      addEntry.mockRejectedValue(new Error('log down'));
      createSaveListener.mockReturnValue({
        promptId: 'goblin-prompt',
        promise: Promise.resolve({ success: false }),
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(writesFor('EnemyGoblin', 'activeConditions')).toEqual([[
        'EnemyGoblin', 'activeConditions', ['poisoned'], campaignName,
      ]]);
      expect(result.payload.description).toContain('EnemyGoblin is Poisoned');
      // Three log rows armed for the failed save, each .catch logs once.
      expect(spy).toHaveBeenCalledTimes(3);
      expect(spy).toHaveBeenCalledWith('[stinkingCloud] Error:', expect.any(Error));
    });
  });
});

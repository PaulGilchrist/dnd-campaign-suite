// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ── slow LANE seam map (subject: slowHandler.js — handle() cast-time lane) ──
// lane (this) — slowHandler.handle() end-to-end: DC → per-target WIS save
//   prompt → slow condition + activeConditionMeta stamp → targetEffects rewrite
//   → addExpiration backstop clock → caster concentration → logs → summary
//   popup. Sole owner of handle() internals: slowService.test.js covers the
//   producer envelope (handler mocked), slowEffects.test.js the cleanup,
//   damageRollback.test.js the lastAttack default shape.
// LIVE-wired (grep-verified): automation/index.js HANDLER_MAP `slow:
//   handleSlow` via executeHandler. Producers: (1) spellCast lane —
//   spellCastService/execution → triggerSpells.handleSlow →
//   rules/features/slowService.js builds the action WITHOUT metaCtx → aoe
//   branch + all non-caster targets; (2) metamagic target-confirm lane —
//   useSimpleSpellHandlers runSlow stamps metaCtx.targets = confirm result,
//   which is creatureNames: STRINGS (the selected-target pins below feed
//   STRING targets — `[object Object]` would leak into prompts/logs).
//   automationRouter.js 'slow' is UI row routing only, NOT this handle().
//   spellCastService's identically-named handleSlow is a DISTINCT module
//   delegating here — not a dupe lane.
// RAW check (verified vs public/data/spells.json + data/2024/spells.json):
//   WIS save, dcSuccess none. Both repo rows: Speed halved, −2 AC penalty,
//   DEX-save disadvantage, no reactions, action OR bonus action, 1 attack
//   max. 25% somatic failure = 2024 RAW; the 5e row's d20≥11 delay-cast
//   text is simplified to the same chance model for both rulesets (house
//   simplification, pinned). Speed halving itself is CONDITION-driven
//   (conditionEffects case 'slow'); the tes written here are badge +
//   cleanup-scope markers (savePromptUtils dex fallback; cleanup
//   slowEffects.js removeSlowEffectsForTarget).
// Duration policy (no-timers + owner duration law 2026-11-29): the slow
//   condition's expiration arms the AUTHORED 1-minute backstop clock via
//   clauseDurationClock ⇒ {rounds:10, until:'combat'} (G2 fix#32-Hex
//   BACKSTOP). CONCENTRATION remains the primary ender; first seam wins.
//   Zero setTimeout/setInterval in module. The recurring end-of-turn save is
//   consumed downstream: createRollConditionSaveHandler key 'slow' →
//   handleSlowSuccess → removeSlowEffectsForTarget.
// targetEffects writes go through writeTargetEffectsBucket (canonical
//   drain-to-evict bucket writer, owner ruling 2026-12-01).
// damageRollback.js is REAL (unmocked): storeSpellLastAttack/addTargetResult
//   run for real; the full lastAttack default-shape pin lives in
//   damageRollback.test.js — the pins here cover the handler-owned stamp
//   (attacker/attack/saveType/saveDc/attackScope) only. Guard early-returns
//   while the mocked runtime store returns falsy for 'lastAttack'.
// Flags (verified 2026-12-11, reported not fixed — test-only lane):
//   • targetEffectDefinitions.js registry lacks 'action_limit',
//     'single_attack_limit', 'somatic_failure_chance' (AGENTS.md registry
//     rule); mechanics ride the condition, tes are markers. Consolidation
//     candidate for the conditions lane.
//   (B7-A #30, 2026-12-20: the former 'heightenTarget save-disadvantage
//   branch is prod-unreachable' flag is RESOLVED — the dead branch was
//   deleted; neither producer ever stamped metaCtx.heightenTarget.)
// 2026-12-25 trim: dedup + store-coercion guards merged into one it.each
//   dirty-store case; automation {} default folded into the no-combat popup
//   test; all-fail summary merged into the mixed-outcomes test (2 affected +
//   1 saved in one run); caster-only edge dropped (caster exclusion pinned by
//   the AOE 3-prompt test, else-branch text by the saved-popup test); the
//   redundant DC→prompt assertion dropped (prompt-config test pins the flow).
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach } from 'vitest';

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

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

import { handle } from './slowHandler.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import storage from '../../../ui/storage.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';

const campaignName = 'test-campaign';
const casterName = 'Wizard1';
const targetName = 'Goblin';
const saveDc = 15;

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Slow',
    automation: { type: 'slow', ...automation },
  };
}

const baseCombatContext = {
  creatures: [
    { name: casterName, type: 'player', gridX: 5, gridY: 10 },
    { name: targetName, type: 'npc', currentHp: 7, maxHp: 7 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

// Effect list written on every fail (source order; SP-109: no ac_penalty te —
// the CONDITION carries -2 AC, a te would double-count).
function ownSlowTes(target) {
  const base = { source: casterName, duration: 'concentration', condition: 'slow' };
  return [
    { target, effect: 'no_reactions', ...base },
    { target, effect: 'dex_save_disadvantage', ...base },
    { target, effect: 'action_limit', ...base },
    { target, effect: 'single_attack_limit', ...base },
    { target, effect: 'somatic_failure_chance', ...base, chance: 25 },
  ];
}

function resolveSave(success, promptId = 'prompt') {
  createSaveListener.mockReturnValue({
    promptId,
    promise: Promise.resolve({ success }),
  });
}

// ─── handle ───

describe('slowHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations — restore the resolving default so
    // a rejecting seam set by one test never leaks into the next.
    addEntry.mockImplementation(() => Promise.resolve());
  });

  describe('cast-time setup', () => {
    it('defaults automation to {} for buildSaveDc and returns popup when no creatures in combat', async () => {
      getCombatContext.mockResolvedValue(null);
      // No automation on the action — handle() must still forward {} to buildSaveDc.
      const result = await handle({ name: 'Slow' }, makePlayerStats(), campaignName, null);
      expect(buildSaveDc).toHaveBeenCalledWith({}, expect.objectContaining({ name: casterName }));
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Slow');
      expect(result.payload.description).toBe('No creatures in combat. Slow has no effect.');
    });
  });

  describe('target selection and save prompts', () => {
    it('prompts once per non-caster creature when untargeted and stamps an aoe-scoped lastAttack', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: casterName, type: 'player', gridX: 5, gridY: 10 },
          { name: 'Goblin', type: 'npc' },
          { name: 'Orc', type: 'npc' },
          { name: 'Skeleton', type: 'npc' },
        ],
        players: [{ name: casterName, gridX: 5, gridY: 10 }],
        placedItems: [],
      });
      buildSaveDc.mockReturnValue(saveDc);
      resolveSave(true);
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(createSaveListener).toHaveBeenCalledTimes(3);
      // Handler-owned stamp only; the default-shape pin (damage fields,
      // spellSchool, targetResults) lives in damageRollback.test.js.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign', 'lastAttack',
        expect.objectContaining({
          attackerName: casterName,
          attackName: 'Slow',
          rollType: 'spell-save',
          saveType: 'WIS',
          saveDc,
          attackScope: 'aoe',
        }),
        campaignName,
      );
    });

    it('opens the per-target WIS prompt with the prod RAW config and logs ability_use', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      buildSaveDc.mockReturnValue(saveDc);
      resolveSave(true, 'prompt-config');
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      // (B7-A #30, 2026-12-20: the dead metaCtx.heightenTarget disadvantage
      // read was deleted — neither producer stamps it — so the config
      // carries no disadvantage key; buildPromptPayload normalizes it.)
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveType: 'WIS',
        saveDc,
        dcSuccess: 'none',
      });
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Slow',
          description: `${casterName} casts Slow! ${targetName} must make a WIS save (DC ${saveDc}) or be slowed.`,
          promptId: 'prompt-config',
        }),
      );
    });

    it('selects metaCtx.targets (prod confirm lane emits STRINGS) and stamps single scope', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: casterName, type: 'player', gridX: 5, gridY: 10 },
          { name: 'Goblin', type: 'npc' },
          { name: 'Orc', type: 'npc' },
          { name: 'Skeleton', type: 'npc' },
        ],
        players: [{ name: casterName, gridX: 5, gridY: 10 }],
        placedItems: [],
      });
      buildSaveDc.mockReturnValue(saveDc);
      resolveSave(true);
      await handle(
        { name: 'Slow', automation: { type: 'slow' }, metaCtx: { targets: ['Goblin', 'Orc'] } },
        makePlayerStats(), campaignName, null,
      );
      expect(createSaveListener).toHaveBeenCalledTimes(2);
      expect(createSaveListener.mock.calls[0][1].targetName).toBe('Goblin');
      expect(createSaveListener.mock.calls[1][1].targetName).toBe('Orc');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign', 'lastAttack',
        expect.objectContaining({ attackScope: 'single' }),
        campaignName,
      );
    });
  });

  describe('failed save - slow applied', () => {
    function setupFailedSave(existingEffects = []) {
      getCombatContext.mockResolvedValue(baseCombatContext);
      buildSaveDc.mockReturnValue(saveDc);
      getRuntimeValue.mockImplementation((_entity, keyOrProp, _camp) => {
        if (keyOrProp === 'activeConditions') return [];
        if (keyOrProp === 'activeConditionMeta') return {};
        if (keyOrProp === 'targetEffects') return existingEffects;
        return null;
      });
      resolveSave(false, 'prompt-fail');
    }

    it.each([
      {
        label: 'dedupes a stale capitalized slow and preserves other conditions',
        conditions: ['poisoned', 'Slow'],
        effects: [],
        expectedConditions: ['poisoned', 'slow'],
      },
      {
        label: 'coerces a null conditions store and a non-array effects store to arrays',
        conditions: null, // `|| []` guard
        effects: 'not-an-array', // Array.isArray guard
        expectedConditions: ['slow'],
      },
    ])('applies slow onto dirty stores — $label', async ({ conditions, effects, expectedConditions }) => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      buildSaveDc.mockReturnValue(saveDc);
      getRuntimeValue.mockImplementation((_entity, keyOrProp, _camp) => {
        if (keyOrProp === 'activeConditions') return conditions;
        if (keyOrProp === 'activeConditionMeta') return {};
        if (keyOrProp === 'targetEffects') return effects;
        return null;
      });
      resolveSave(false, 'prompt-dirty');
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(setRuntimeValue).toHaveBeenCalledWith(
        targetName, 'activeConditions', expectedConditions, campaignName,
      );
    });

    it('arms the authored 1-minute concentration BACKSTOP clock as {rounds:10, until:"combat"} — concentration remains the primary ender (no-timers: round-seam sweep, never wall-clock)', async () => {
      setupFailedSave();
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: casterName,
        targetName,
        effects: [{ type: 'condition', condition: 'slow' }],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });

    it('posts condition-applied and failed save_result logs with full compositions', async () => {
      setupFailedSave();
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'condition', action: 'applied', characterName: targetName,
          condition: 'Slow', reason: 'Slow spell',
        }),
      );
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'save_result', rollType: 'save-slow',
          characterName: casterName, targetName,
          saveDc, saveType: 'WIS', success: false,
          description: 'Goblin failed WIS save against Slow. Speed halved, -2 AC, disadvantage on DEX saves, no reactions, action/bonus action (not both), one attack max, and 25% somatic spell failure chance.',
        }),
      );
    });

    it('rewrites targetEffects: strips same-source slow keys (incl. ac_penalty), keeps foreign rows, appends exactly five fresh tes', async () => {
      setupFailedSave([
        { target: 'Other', effect: 'no_reactions', source: 'OtherCaster' },
        { target: targetName, effect: 'ac_penalty', source: casterName },
        { target: targetName, effect: 'no_reactions', source: 'SomeOtherCaster' },
      ]);
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      const teWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects');
      expect(teWrites).toHaveLength(1);
      // Triple-scoped filter (target+source+SLOW_TE_EFFECTS key): the
      // caster's own ac_penalty te is stripped even though the handler no
      // longer writes it (SP-109: the CONDITION carries -2 AC — te would
      // double-count); foreign rows survive byte-identical; five fresh
      // condition-linked tes appended in source order.
      expect(teWrites[0][2]).toEqual([
        { target: 'Other', effect: 'no_reactions', source: 'OtherCaster' },
        { target: targetName, effect: 'no_reactions', source: 'SomeOtherCaster' },
        ...ownSlowTes(targetName),
      ]);
    });
  });

  describe('successful save - target resists', () => {
    function setupSuccessfulSave() {
      getCombatContext.mockResolvedValue(baseCombatContext);
      buildSaveDc.mockReturnValue(saveDc);
      resolveSave(true, 'prompt-success');
    }

    it('returns the saved popup, applies zero slow state, and logs the successful save', async () => {
      setupSuccessfulSave();
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No creatures affected by Slow. 1 creature(s) saved.');
      expect(setRuntimeValue).not.toHaveBeenCalledWith(
        targetName, 'activeConditions', expect.anything(), campaignName,
      );
      expect(setRuntimeValue).not.toHaveBeenCalledWith(
        'campaign', 'targetEffects', expect.anything(), campaignName,
      );
      expect(addExpiration).not.toHaveBeenCalled();
      expect(addConcentration).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'save_result', rollType: 'save-slow',
          characterName: casterName, targetName,
          saveDc, saveType: 'WIS', success: true,
          description: 'Goblin succeeded on WIS save against Slow.',
        }),
      );
    });
  });

  describe('multiple targets', () => {
    const multiContext = {
      creatures: [
        { name: casterName, type: 'player', gridX: 5, gridY: 10 },
        { name: 'Goblin', type: 'npc' },
        { name: 'Orc', type: 'npc' },
        { name: 'Skeleton', type: 'npc' },
      ],
      players: [{ name: casterName, gridX: 5, gridY: 10 }],
      placedItems: [],
    };

    it('reports mixed outcomes with exact counts and joined affected names in the summary', async () => {
      getCombatContext.mockResolvedValue(multiContext);
      buildSaveDc.mockReturnValue(saveDc);
      getRuntimeValue.mockReturnValue(null);
      // First two targets fail, third saves — exercises the affected join,
      // the mixed counts, and both record lanes in one run.
      let callCount = 0;
      createSaveListener.mockImplementation(() => {
        callCount++;
        return {
          promptId: `prompt-mixed-${callCount}`,
          promise: Promise.resolve({ success: callCount > 2 }),
        };
      });
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Slow');
      expect(result.payload.description).toBe(
        'Slow affects 2 creature(s). Goblin is slowed. Orc is slowed. ' +
        '1 creature(s) saved. Affected creatures have Speed halved, -2 AC penalty, ' +
        'disadvantage on DEX saves, no reactions, action or bonus action (not both), ' +
        'one attack max, and 25% somatic spell failure chance.'
      );
    });
  });

  describe('edge cases', () => {
    it('survives addEntry rejections on every log seam', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      buildSaveDc.mockReturnValue(saveDc);
      getRuntimeValue.mockReturnValue(null);
      // Reject EVERY seam (ability_use, condition, both save_result sites) so
      // a dropped .catch surfaces as an unhandled rejection in either run.
      addEntry.mockRejectedValue(new Error('log error'));

      resolveSave(true, 'prompt-catch-success');
      await expect(
        handle(makeAction(), makePlayerStats(), campaignName, null),
      ).resolves.toBeDefined();

      resolveSave(false, 'prompt-catch-fail');
      await expect(
        handle(makeAction(), makePlayerStats(), campaignName, null),
      ).resolves.toBeDefined();
      expect(addEntry).toHaveBeenCalled();
    });
  });

  describe('SP-109: real save DC stamp, concentration persistence', () => {
    function setupFailedSaveWithDc(dc) {
      getCombatContext.mockResolvedValue(baseCombatContext);
      buildSaveDc.mockReturnValue(dc);
      getCombatSummary.mockReturnValue({
        creatures: [
          { name: casterName, type: 'player' },
          { name: targetName, type: 'npc' },
        ],
      });
      getRuntimeValue.mockImplementation((_entity, keyOrProp) => {
        if (keyOrProp === 'activeConditions') return [];
        if (keyOrProp === 'activeConditionMeta') return {};
        if (keyOrProp === 'targetEffects') return [];
        return null;
      });
      resolveSave(false, 'prompt-sp109');
    }

    it('stamps the real save DC into activeConditionMeta for the recurring WIS save lane', async () => {
      setupFailedSaveWithDc(17);
      await handle(makeAction({ saveDc: 17 }), makePlayerStats(), campaignName, null);
      // The DC→prompt flow itself is pinned by the prompt-config test above;
      // the meta stamp is what createRollConditionSaveHandler consumes later.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        targetName, 'activeConditionMeta',
        expect.objectContaining({ slow: expect.objectContaining({ dc: 17, ability: 'wis' }) }),
        campaignName,
      );
    });

    it('persists caster concentration with the real DC and stores combatSummary', async () => {
      setupFailedSaveWithDc(17);
      await handle(makeAction({ saveDc: 17 }), makePlayerStats(), campaignName, null);
      expect(addConcentration).toHaveBeenCalledWith(
        expect.objectContaining({ creatures: expect.any(Array) }),
        casterName, 'Slow', 17,
      );
      expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.objectContaining({ creatures: expect.any(Array) }), campaignName);
    });

    it('does not overwrite an existing concentration record for the same spell', async () => {
      setupFailedSaveWithDc(17);
      getCombatSummary.mockReturnValue({
        creatures: [
          { name: casterName, type: 'player', concentration: { spell: 'Slow', dc: 17 } },
          { name: targetName, type: 'npc' },
        ],
      });
      await handle(makeAction({ saveDc: 17 }), makePlayerStats(), campaignName, null);
      expect(addConcentration).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      // The slow condition itself still lands — only the concentration write is skipped.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        targetName, 'activeConditions', ['slow'], campaignName,
      );
    });
  });
});
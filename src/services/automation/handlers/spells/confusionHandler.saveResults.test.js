// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * confusion TRIO seam map — two modules, three lanes:
 *  - THIS LANE (#1889, saveResults) — confusionHandler.js save-result outcome side:
 *        the two per-target outcome helpers reached from handle()'s target loop —
 *        recordConfusionSaveSuccess and applyConfusionFailure.
 *        Owns: save_result log + addTargetResult shape on SUCCESS (incl. the ?? 0
 *        roll/total fallback, the per-target dispatch of both output surfaces,
 *        the success no-write guard, and the addEntry .catch resilience), and on
 *        FAILURE: the incapacitated+speed_zero condition
 *        write (owner ruling 4.3 re-model — a confused creature is NOT
 *        charmed; case-insensitive dedupe, survivor order/casing, append-at-end, exact
 *        4-arg call), the own-composition 'condition applied' log string, the
 *        strict 3-effect addExpiration tuple, and the campaign targetEffects te
 *        write. The te write routes through the REAL writeTargetEffectsBucket
 *        (unmocked — the canonical drain-to-evict home), so the pins assert the
 *        normalized 4-arg setRuntimeValue('campaign', 'targetEffects', …) the
 *        bucket emits, incl. replace-in-place semantics. The expiration tuple's
 *        rounds/until come from the REAL clauseDurationClock parse of the
 *        handler's 'Up to 1 minute' backstop constant — the strict
 *        {rounds: 10, until: 'combat'} pin verifies the owner duration law
 *        (1 minute → 10 rounds, combat class) end-to-end at this seam.
 *        Production liveness: handle dispatched via automation/index.js
 *        `confusion: handleConfusion` (automation type 'confusion').
 *  - #1890 confusionHandler.test.js (main) — SAME module, handle() orchestration:
 *        no-creatures popup, concentration registration + storage/event,
 *        storeSpellLastAttack, target selection (metaCtx / caster-exclusion /
 *        name-resolution), createSaveListener prompt params (WIS, dcSuccess 'none',
 *        no condition param, dead heightenTarget byte inert — B7-A #30/S268),
 *        ability_use log CONTENT, popup summary strings, and the Ruling 5.7
 *        2024 condition-immunity auto-success face. Both lanes mock the same
 *        seams; ownership split by assertion target, not file — see overlap
 *        flags below.
 *  - #1891 confusionTurnStartHandler.test.js — DIFFERENT module
 *        (confusionTurnStartHandler.js): the turn-start 1d10 behavior table,
 *        end-of-turn save prompt assembly, and effect removal. THE CAST-INITIATED
 *        HANDOFF FROM THIS LANE: the te row this lane's failure path writes
 *        ({target, effect:'confusion', source, dc, conditions, duration:
 *        'concentration'}) is the input handleConfusionTurnStart reads (te.dc)
 *        and the same te createRollConditionSaveHandler.handleConfusionSuccess
 *        uses to remove incapacitated+speed_zero + te on the initiative-reroll WIS save.
 *        #1891, your dc/source pins should agree with the shape pinned here.
 *
 * Overlap flags for later lanes (exact test names):
 *  - #1890 owns ability_use content; THIS lane only COUNTS ability_use beside
 *        save_result (inside 'on success, logs exactly ability_use + save_result
 *        and writes no conditions, targetEffects, or expirations'). If per-target
 *        log entry counts change, re-sync #1890's 'posts an ability_use entry for
 *        each target' (toHaveBeenCalledTimes(4)).
 *  - #1890 owns createSaveListener option pins and popup summary strings. This
 *        lane never re-pins prompt options or summary prose, and owns the
 *        'computes the save DC once per cast, not per target' seam (delegated
 *        to #1889 by #1890's header).
 *  - 4.3 'not charmed' negative face: enforced by the EXACT pins on every
 *        failure-path write surface (the activeConditions 4-arg call, the te
 *        row, the condition log entry, the expiration tuple, the rollback
 *        record) plus the surviving foreign 'Charmed' in the conditions pin;
 *        #1890 pins the prompt-option face (no condition param).
 *
 * 2026-12-11 pass (source drifted since 2026-10-16: te writes moved to
 * writeTargetEffectsBucket; the expiration duration moved to clauseDurationClock):
 *  - Merged the success-lane exact save_result entry + exact addTargetResult pins
 *        into one test (two output surfaces of one helper, one cast).
 *  - Merged the three activeConditions-order tests (empty seed / rich seed /
 *        all-confusion seed) into ONE exact 4-arg pin with a mixed-case seed:
 *        'INCAPACITATED' dedupes case-insensitively, 'Blinded' survives with
 *        casing, a foreign 'Charmed' survives untouched (4.3: confusion is not
 *        a charm), both confusion conditions append at the end. The
 *        all-confusion seed was a strict subset of the same filter logic the
 *        rich seed exercises.
 *  - Merged the two malformed-activeConditions resilience tests into one it.each
 *        (non-array vs undefined — the `|| []` and Array.isArray guard branches
 *        are still each exercised once per run).
 *  - Folded the standalone addEntry-count test into the success no-write guard.
 *  - Added deleteRuntimeKey to the useRuntimeState mock: targetEffectsBucket.js
 *        (real, unmocked) imports it; the evict branch is unreachable in this lane
 *        (the failure path always keeps ≥1 row), but the mock must cover the
 *        module's real imports.
 *
 * 2026-12-25 pass (trim pass — same seams, fewer tests):
 *  - Merged the two success-lane multi-target tests into the single two-target
 *        'records every saving target with the exact save_result entry and
 *        rollback record': one cast now proves BOTH the exact entry/record shape
 *        AND per-target dispatch (order + one call per target), which the old
 *        single-target shape pin could not.
 *  - Dropped the standalone '4.3 negative face … no charmed claim' scan: every
 *        failure-path write surface is already pinned EXACTLY (the activeConditions
 *        4-arg call, the te row, the condition log entry, the expiration tuple,
 *        the rollback record), and the surviving-conditions pin asserts a foreign
 *        'Charmed' is left untouched. The JSON.stringify scan was a weaker
 *        restatement of those pins — it could only fire on a surface none of them
 *        covers, and none exists.
 *  - CLEARED the #1891 liveness question the old header left open:
 *        applyEndOfTurnConfusionSave and removeConfusionEffect no longer exist
 *        anywhere in src/ (grep: zero hits outside this file's header). The
 *        turn-start lane is a single export, handleConfusionTurnStart, so there
 *        is nothing left to audit or trim there.
 *
 * Turn-based: te.duration 'concentration' is a latch string cleared at the
 * concentration-break / expiration / reroll-save seams, never wall-clock; the 1d10
 * behavior roll lives at the turn-start seam (#1891). No timers in this file —
 * Date.now() only appears as a log timestamp (pinned expect.any(Number)).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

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

// deleteRuntimeKey is imported by targetEffectsBucket.js (real, unmocked —
// the canonical te-write home); see header note.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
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
    set: vi.fn(() => Promise.resolve()),
  },
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './confusionHandler.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addTargetResult } from '../../common/damageRollback.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    spellAbilities: { saveDc: 13 },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Confusion',
    automation: {
      type: 'confusion',
      saveType: 'WIS',
      saveDc: 13,
      ...automation,
    },
  };
}

function makeCombatContext(creatures) {
  return {
    creatures,
    players: [],
    placedItems: [],
  };
}

function failSaveListener() {
  return {
    promptId: 'confusion-prompt',
    promise: Promise.resolve({ success: false, roll: 5, total: 7 }),
  };
}

function successSaveListener() {
  return {
    promptId: 'confusion-prompt',
    promise: Promise.resolve({ success: true, roll: 18, total: 20 }),
  };
}

// Key-router: handler reads getRuntimeValue(target, 'activeConditions', campaign)
// and getRuntimeValue('campaign', 'targetEffects') — route by the runtime key
// (2nd arg) so resilience tests exercise ONE read each.
function mockRuntime(reads = {}) {
  getRuntimeValue.mockImplementation((_owner, key) => {
    if (key === 'activeConditions') return reads.activeConditions ?? [];
    if (key === 'targetEffects') return reads.targetEffects ?? [];
    return undefined;
  });
}

function setCallsForKey(runtimeKey) {
  return setRuntimeValue.mock.calls.filter(call => call[1] === runtimeKey);
}

// ── Tests ──────────────────────────────────────────────────────

describe('confusionHandler - save results', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRuntime();
  });

  describe('on successful save', () => {
    it('records every saving target with the exact save_result entry and rollback record', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      // Two targets in ONE cast: the exact entry shape AND the per-target
      // dispatch of both output surfaces (a helper moved out of the target
      // loop would fire once, not per target).
      const ctx = makeCombatContext([{ name: 'Goblin' }, { name: 'Orc' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(20);
      createSaveListener.mockReturnValue(successSaveListener());

      await handle(action, ps, campaignName, null);

      // One save_result log entry per saving target, in cast order; the first
      // is pinned field-for-field.
      const saveResultEntries = addEntry.mock.calls.filter(
        call => call[1].type === 'save_result',
      );
      expect(saveResultEntries.map(c => c[1].targetName)).toEqual(['Goblin', 'Orc']);
      expect(saveResultEntries[0][1]).toEqual({
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-confusion',
        targetName: 'Goblin',
        saveDc: 20,
        saveType: 'WIS',
        success: true,
        description: 'Goblin succeeded on WIS save against Confusion.',
      });
      // One rollback record per target, in cast order; the first is pinned
      // field-for-field.
      expect(addTargetResult.mock.calls.map(c => c[1].targetName)).toEqual(['Goblin', 'Orc']);
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: 18,
        total: 20,
        conditions: [],
        appliedDamage: 0,
      });
    });

    it('falls back to roll/total 0 in the rollback record when the save result omits them', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      createSaveListener.mockReturnValue({
        promptId: 'confusion-prompt',
        promise: Promise.resolve({ success: true }),
      });

      await handle(action, ps, campaignName, null);

      // The ?? 0 fallback must land in the rollback record, not as undefined.
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Goblin',
        saveResult: 'success',
        roll: 0,
        total: 0,
      }));
    });

    it('on success, logs exactly ability_use + save_result and writes no conditions, targetEffects, or expirations', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(20);
      createSaveListener.mockReturnValue(successSaveListener());

      await handle(action, ps, campaignName, null);

      // 1 ability_use + 1 save_result — nothing else may be logged.
      expect(addEntry).toHaveBeenCalledTimes(2);
      expect(addExpiration).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('completes the cast and still logs the save_result when the ability_use log rejects', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(20);
      createSaveListener.mockReturnValue(successSaveListener());
      addEntry.mockRejectedValueOnce(new Error('log down'));

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(addEntry).toHaveBeenCalledTimes(2);
      expect(addEntry.mock.calls[1][1].type).toBe('save_result');
      expect(addTargetResult).toHaveBeenCalledTimes(1);
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('on failed save', () => {
    it('writes incapacitated + speed_zero after surviving conditions — deduped case-insensitively, order and casing preserved, a foreign Charmed untouched — with the exact 4-arg call', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      // 4.3 re-model negative face baked in: a 'Charmed' from ANOTHER source
      // survives untouched — confusion neither strips nor adds charmed.
      mockRuntime({ activeConditions: ['Charmed', 'INCAPACITATED', 'frightened', 'speed_zero', 'Blinded'] });
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      // 'INCAPACITATED' dedupes case-insensitively, 'Blinded' survives with its
      // casing, 'Charmed' survives (confusion is not a charm), and both
      // confusion conditions append at the end.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Goblin', 'activeConditions',
        ['Charmed', 'frightened', 'Blinded', 'incapacitated', 'speed_zero'],
        campaignName,
      );
    });

    it.each([
      ['a non-array value', 'not-an-array'],
      ['undefined', undefined],
    ])('still writes incapacitated + speed_zero when stored activeConditions is %s', async (_label, stored) => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      // 'not-an-array' survives `|| []` (truthy) and hits the Array.isArray
      // guard; undefined hits the `|| []` guard itself. One read per run.
      getRuntimeValue.mockImplementation((_owner, key) =>
        key === 'activeConditions' ? stored : []);
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Goblin', 'activeConditions', ['incapacitated', 'speed_zero'], campaignName,
      );
    });

    it('tracks the confusion targetEffect via the exact campaign-owner write', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      mockRuntime();
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      // 'campaign' owner key + campaignName tail, via the real
      // writeTargetEffectsBucket — NOT the registerTargetEffect skipSync path
      // (registry internals owned by targetEffectDefinitions.test.js).
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [{
        target: 'Goblin',
        effect: 'confusion',
        source: casterName,
        conditions: ['incapacitated', 'speed_zero'],
        dc: 10,
        duration: 'concentration',
      }], campaignName);
    });

    it('replaces an existing same-target confusion effect in place, preserving other effects', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      const orcEffect = { target: 'Orc', effect: 'confusion', source: 'OldCaster', dc: 12 };
      mockRuntime({
        targetEffects: [
          { target: 'Goblin', effect: 'confusion', source: 'OldCaster', dc: 12 },
          orcEffect,
        ],
      });
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      const effectCalls = setCallsForKey('targetEffects');
      const effects = effectCalls[effectCalls.length - 1][2];
      // replace-IN-PLACE at index 0 (not pop-and-push): Orc's te survives untouched
      expect(effects).toEqual([{
        target: 'Goblin',
        effect: 'confusion',
        source: casterName,
        conditions: ['incapacitated', 'speed_zero'],
        dc: 10,
        duration: 'concentration',
      }, orcEffect]);
    });

    it('tolerates non-array targetEffects by rebuilding a fresh array', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      mockRuntime({ targetEffects: 'not-an-array' });
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      const effectCalls = setCallsForKey('targetEffects');
      expect(effectCalls.length).toBe(1);
      expect(effectCalls[0][2]).toEqual([expect.objectContaining({
        target: 'Goblin',
        effect: 'confusion',
        source: casterName,
        dc: 10,
      })]);
    });

    it('posts a condition log entry with exact own-composition fields', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      mockRuntime();
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: 'Goblin',
        condition: 'Confused',
        reason: 'Confusion spell',
        note: "Goblin is Confused: Incapacitated and Speed 0. The GM adjudicates its behavior each turn (1d10 at the start of each turn). End of turn: repeat WIS save (DC 10) to end effect.",
        timestamp: expect.any(Number),
      });
    });

    it('registers the exact three expiration effects including cleanup matchers', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      mockRuntime();
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      // Strict tuple: remove_target_effect carries the target+source cleanup
      // matchers AND doubles as the behavior-roll stopper — the clock's drain
      // removes the confusion te that confusionTurnStartHandler gates on
      // (#1891), so no separate expiration leg is armed for the turn-start
      // lane. 4.3: the incapacitated leg rides the generic 'condition' type
      // (the tashasLaughter/HP_TUPLE idiom); the typed 'charmed' leg is
      // retired with the re-model. rounds/until come from the REAL
      // clauseDurationClock parse of the 'Up to 1 minute' backstop (owner
      // duration law: 1 minute → 10 rounds, 'combat' sweep class).
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: casterName,
        targetName: 'Goblin',
        effects: [
          { type: 'condition', condition: 'incapacitated' },
          { type: 'speed_zero', condition: 'speed_zero' },
          { type: 'remove_target_effect', effectKey: 'confusion', target: 'Goblin', source: casterName },
        ],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });

    it('posts save_result via addTargetResult with failure params', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      mockRuntime();
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'failure',
        roll: 5,
        total: 7,
        conditions: ['incapacitated', 'speed_zero'],
        appliedDamage: 0,
      });
    });

    it('computes the save DC once per cast, not per target', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      const ctx = makeCombatContext([{ name: 'Goblin' }, { name: 'Orc' }]);
      getCombatContext.mockResolvedValue(ctx);
      buildSaveDc.mockReturnValue(10);
      mockRuntime();
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      // Two targets prompted, DC built once up-front.
      expect(createSaveListener).toHaveBeenCalledTimes(2);
      expect(buildSaveDc).toHaveBeenCalledTimes(1);
      expect(buildSaveDc).toHaveBeenCalledWith(action.automation, ps);
    });
  });
});
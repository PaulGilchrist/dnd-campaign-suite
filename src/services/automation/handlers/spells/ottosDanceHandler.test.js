// @maintained-by-ai 2026-12-20
/**
 * ottoDanceHandler — initial-cast lane for Otto's Irresistible Dance,
 * ruleset-gated by fix#37 (owner ruling SESSION 29 wave-77 "approve
 * ruleset-gating the initial save (5e: none; 2024: keep)"; both book texts
 * web-verified 2026-12-20):
 *  - 2024 (PHB'24 p.303): the initial WIS save EXISTS — "One creature that
 *    you can see within range must make a Wisdom saving throw"; success
 *    dances until end of next turn, failure is Charmed + speed_zero with the
 *    action-based repeat save.
 *  - 5e (SRD 5.1): NO initial save — "The target begins a comic dance in
 *    place"; the dance applies IMMEDIATELY (speed_zero + dance te; NO Charmed
 *    — the 2014 charm line is the immunity clause, not a condition grant),
 *    escape is the action-based WIS save on the te reroll lane.
 * Everything is pinned through `handle`, the only production entry point
 * (automation/index.js handleOttoDance dispatch): the exported
 * `processOttoDanceSuccessSave` helper has no other caller, so direct
 * tests would only re-exercise the same lane.
 *
 * Rules-critical pins (owner duration law, 2026-11-29):
 *  - 2024 failed save / 5e dance ⇒ {rounds:10, until:'combat'} concentration
 *    BACKSTOP clock (CONCENTRATION remains the primary ender — first seam
 *    wins);
 *  - 2024 successful save ⇒ speed_zero with rounds:undefined +
 *    expireOnCreatureName (end-of-next-turn anchor, NOT a hold).
 *
 * zoneDurationClock and targetEffectsBucket run REAL (behavioural duration
 * parsing / canonical bucket writes); the useRuntimeState mock therefore
 * also stubs deleteRuntimeKey, which the bucket's empty-bucket evict
 * branch imports. The reroll-and-escape lane (rollType 'save-ottos-dance')
 * is owned by createRollConditionSaveHandler.test.jsx, not here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './ottosDanceHandler.js';

import {
  makePlayerStats,
  makeAction,
  setupCast,
} from './__tests__/ottosDance.test-utils.js';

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
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

// B2-4 charm-immunity-service-law: the oracle is mocked wholesale here — this
// file owns the handler's CONSULTATION of the gate (immune → no effect), not the
// oracle's two faces (charmImmunity.test.js owns those). Default false keeps
// every pre-existing pin byte-identical (clearAllMocks preserves this factory impl).
// Ruling 5.7 adds the 2024 general condition-immunity face (isConditionImmune2024)
// to the same import surface — same false-default discipline (re-seeded below).
vi.mock('../../../rules/features/charmImmunity.js', () => ({
  isCharmedImmune: vi.fn(() => Promise.resolve(false)),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { isCharmedImmune, isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const campaignName = 'test-campaign';

const castSetup = (opts = {}) => setupCast({
  getCombatContext,
  buildSaveDc,
  resolveTarget,
  getRuntimeValue,
  createSaveListener,
  ...opts,
});

// fix#37: assertions over the 5e lane's writes — 'charmed' must NEVER be
// written as a condition, and no activeConditionMeta row may be orphaned
// (the escape reroll DC rides te.dc; the applyDamage charm-strip hygiene
// family forbids meta without its condition).
const charmedConditionWrites = () => setRuntimeValue.mock.calls.filter(
  ([, key, value]) => key === 'activeConditions' && (value || []).some(c => String(c).toLowerCase() === 'charmed')
);
const conditionMetaWrites = () => setRuntimeValue.mock.calls.filter(
  ([, key]) => key === 'activeConditionMeta'
);
const saveResultLogRows = () => addEntry.mock.calls.filter(
  ([, entry]) => entry.type === 'save_result'
);

beforeEach(() => {
  vi.clearAllMocks();
  // B2-4: clearAllMocks PRESERVES implementations — re-seed the oracle default
  // here so a gate test's mockResolvedValue(true) never leaks into the next test.
  // Ruling 5.7: the 2024 general-rule oracle gets the same re-seed discipline.
  isCharmedImmune.mockResolvedValue(false);
  isConditionImmune2024.mockResolvedValue(false);
});

describe('ottosDanceHandler.handle', () => {
  // ── Shared pre-gate lane (ruleset-agnostic — all return before the fix#37 gate) ──
  it('returns popup when combat context is missing or has no creatures', async () => {
    for (const combatContext of [null, { creatures: [] }]) {
      getCombatContext.mockResolvedValue(combatContext);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No creatures in combat');
    }
  });

  it('returns popup when no target selected', async () => {
    castSetup();
    resolveTarget.mockResolvedValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('No target selected');
  });

  // ── B2-4 charm-immunity-service-law (W12(a) precedent) ─────────────────────
  it('a charm-immune target is UNAFFECTED — no save prompt, save_result success + null-roll ledger, immune popup, NO charmed/speed_zero/expiration write (BOTH legs bypassed)', async () => {
    castSetup();
    isCharmedImmune.mockResolvedValue(true);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

    // The oracle is consulted with the resolved target row + the transported roster (5th arg).
    expect(isCharmedImmune).toHaveBeenCalledWith({ name: 'Goblin' }, [{ name: 'Goblin' }]);
    // No save prompt is armed for an immune target.
    expect(createSaveListener).not.toHaveBeenCalled();
    // Auto-success ledger + save_result (roll/total null — no roll occurred).
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: null,
      total: null,
      conditions: [],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      rollType: 'save-ottos-dance',
      targetName: 'Goblin',
      success: true,
      description: "Goblin automatically succeeds against Otto's Irresistible Dance (immune to being charmed) — the spell has no effect.",
    }));
    // NO condition/effect writes (both legs bypassed — no speed_zero, no charmed), NO expiration.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    // Honest immune popup.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: "Otto's Irresistible Dance",
        description: "Goblin is immune to being charmed — Otto's Irresistible Dance has no effect.",
      },
    });
  });

  // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity rule ──
  it('a 2024 Charmed-immune target is UNAFFECTED regardless of the CASTER edition — no save prompt, save_result success + null-roll ledger, immune popup, NO charmed/speed_zero/expiration write (BOTH legs bypassed)', async () => {
    // A 5E caster (makePlayerStats default — no rules field) targeting a 2024
    // immune creature: the target's immunity is enforced whatever the caster's
    // rules field says (the gate sits BEFORE the fix#37 caster-edition branch).
    castSetup();
    // The 5e clause gate stays dark for a 2024 target (is5eCharmContext skips);
    // the ruling-5.7 general-rule oracle is the enforcing face.
    isCharmedImmune.mockResolvedValue(false);
    isConditionImmune2024.mockResolvedValue(true);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

    // The oracle is consulted with the resolved target row + roster + the condition
    // THIS effect imposes ('charmed') — the general oracle, not a charm reimplementation.
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [{ name: 'Goblin' }], 'charmed');
    // No save prompt is armed for an immune target.
    expect(createSaveListener).not.toHaveBeenCalled();
    // Auto-success ledger + save_result (roll/total null — no roll occurred), mirroring
    // the 5e gate's face exactly; the description names the GENERAL-RULE basis.
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: null,
      total: null,
      conditions: [],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      rollType: 'save-ottos-dance',
      targetName: 'Goblin',
      success: true,
      description: "Goblin automatically succeeds against Otto's Irresistible Dance (immune to the Charmed condition) — the spell has no effect.",
    }));
    // NO condition/effect writes (both legs bypassed — no speed_zero, no charmed), NO expiration.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    // Honest immune popup.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: "Otto's Irresistible Dance",
        description: "Goblin is immune to the Charmed condition — Otto's Irresistible Dance has no effect.",
      },
    });
  });

  it('stores spell last attack for rollback before the save resolves', async () => {
    castSetup({ dc: 20 });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
      casterName: 'TestCaster',
      spellName: "Otto's Irresistible Dance",
      saveType: 'WIS',
      saveDc: 20,
      attackScope: 'single',
    });
  });

  // ── fix#37 — 2024 edition: the initial WIS save is KEPT (PHB'24 p.303) ──────
  describe('2024 ruleset — initial WIS save KEPT (PHB 2024 p.303)', () => {
    it('FALSIFIER: a NON-immune target takes the normal save (oracle false → prompt armed, charmed+speed_zero on fail)', async () => {
      castSetup({ saveResult: { success: false } });
      isCharmedImmune.mockResolvedValue(false);

      await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null, []);

      expect(isCharmedImmune).toHaveBeenCalled();
      expect(createSaveListener).toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed', 'speed_zero'], campaignName);
    });

    it('builds WIS save prompt for resolved target, links ability_use log, Heightened adds disadvantage', async () => {
      castSetup({ promptId: 'otto-prompt' });

      await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

      expect(resolveTarget).toHaveBeenCalledWith(campaignName, 'TestCaster');
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'WIS',
        saveDc: 15,
        dcSuccess: 'none',
        disadvantage: false,
      });
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'TestCaster',
          abilityName: "Otto's Irresistible Dance",
          promptId: 'otto-prompt',
        }),
      );

      castSetup({ dc: 20 });
      await handle(makeAction({}, { metaCtx: { metamagicHeighten: true } }), makePlayerStats({ rules: '2024' }), campaignName, null);

      expect(createSaveListener).toHaveBeenLastCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'WIS',
        saveDc: 20,
        dcSuccess: 'none',
        disadvantage: true,
      });
    });

    describe('successful save', () => {
      it('records save result, re-adds speed_zero case-insensitively preserving others, anchors expiration to the caster, logs the condition, and returns full popup copy', async () => {
        castSetup({
          saveResult: { success: true, roll: 18, total: 22 },
          activeConditions: ['SPEED_ZERO', 'frightened'],
        });

        const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
          targetName: 'Goblin',
          saveResult: 'success',
          roll: 18,
          total: 22,
          conditions: [],
          appliedDamage: 0,
        });
        expect(setRuntimeValue).toHaveBeenCalledWith(
          'Goblin',
          'activeConditions',
          ['frightened', 'speed_zero'],
          campaignName,
        );
        expect(addExpiration).toHaveBeenCalledWith({
          attackerName: 'TestCaster',
          targetName: 'Goblin',
          effects: [{ type: 'speed_zero', condition: 'speed_zero' }],
          campaignName,
          rounds: undefined,
          expireOnCreatureName: 'TestCaster',
        });
        expect(addEntry).toHaveBeenCalledWith(
          campaignName,
          expect.objectContaining({
            type: 'condition',
            action: 'applied',
            characterName: 'Goblin',
            condition: 'Speed 0',
            reason: "Otto's Irresistible Dance (successful save)",
          }),
        );
        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
          'Goblin succeeded on WIS save and dances comically until the end of its next turn, spending all movement in place.',
        );
      });

      it('defaults missing roll/total to 0 in the save result', async () => {
        castSetup({ saveResult: { success: true } });

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
          targetName: 'Goblin',
          saveResult: 'success',
          roll: 0,
          total: 0,
          conditions: [],
          appliedDamage: 0,
        });
      });
    });

    describe('failed save', () => {
      it('persists Charmed + speed_zero (deduped, preserving others) with merged condition meta, condition log, and rules-text popup', async () => {
        castSetup({
          saveResult: { success: false },
          activeConditions: ['charmed', 'speed_zero', 'frightened'],
          activeConditionMeta: { frightened: { dc: 13, ability: 'wis' } },
        });

        const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(setRuntimeValue).toHaveBeenCalledWith(
          'Goblin',
          'activeConditions',
          ['frightened', 'charmed', 'speed_zero'],
          campaignName,
        );
        expect(setRuntimeValue).toHaveBeenCalledWith(
          'Goblin',
          'activeConditionMeta',
          {
            frightened: { dc: 13, ability: 'wis' },
            charmed: { dc: 15, ability: 'wis' },
          },
          campaignName,
        );
        expect(addEntry).toHaveBeenCalledWith(
          campaignName,
          expect.objectContaining({
            type: 'condition',
            action: 'applied',
            characterName: 'Goblin',
            condition: 'Charmed, Speed 0',
            reason: "Otto's Irresistible Dance",
          }),
        );
        expect(result.payload.description).toBe(
          "Goblin failed WIS save and is Charmed with Speed 0. While Charmed, the target has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it.",
        );
      });

      it('registers the concentration dance targetEffect, replacing an existing effect from the same caster', async () => {
        const danceEffect = {
          target: 'Goblin',
          effect: 'ottos_irresistible_dance',
          source: 'TestCaster',
          dc: 15,
          duration: 'concentration',
          conditions: ['charmed', 'speed_zero'],
        };

        castSetup({ saveResult: { success: false } });

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(setRuntimeValue).toHaveBeenCalledWith(
          'campaign',
          'targetEffects',
          [danceEffect],
          campaignName,
        );

        castSetup({
          saveResult: { success: false },
          targetEffects: [{ ...danceEffect, dc: 12, conditions: ['charmed'] }],
        });

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(setRuntimeValue).toHaveBeenLastCalledWith(
          'campaign',
          'targetEffects',
          [danceEffect],
          campaignName,
        );
      });

      it('tolerates null and non-array stored collections', async () => {
        castSetup({
          saveResult: { success: false },
          activeConditions: null,
          targetEffects: null,
          activeConditionMeta: null,
        });

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(setRuntimeValue).toHaveBeenCalledWith(
          'Goblin',
          'activeConditions',
          ['charmed', 'speed_zero'],
          campaignName,
        );
        expect(setRuntimeValue).toHaveBeenCalledWith(
          'campaign',
          'targetEffects',
          [expect.objectContaining({ target: 'Goblin', effect: 'ottos_irresistible_dance' })],
          campaignName,
        );
        expect(setRuntimeValue).toHaveBeenCalledWith(
          'Goblin',
          'activeConditionMeta',
          expect.objectContaining({ charmed: { dc: 15, ability: 'wis' } }),
          campaignName,
        );

        castSetup({ saveResult: { success: false }, activeConditions: 'not-an-array' });
        setRuntimeValue.mockClear();

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(setRuntimeValue).toHaveBeenCalledWith(
          'Goblin',
          'activeConditions',
          ['charmed', 'speed_zero'],
          campaignName,
        );
      });

      it('logs save_result with DC and roll outcome, defaulting missing roll/total to 0', async () => {
        castSetup({ saveResult: { success: false, roll: 7, total: 11 } });

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(addEntry).toHaveBeenCalledWith(
          campaignName,
          expect.objectContaining({
            type: 'save_result',
            rollType: 'save-ottos-dance',
            characterName: 'TestCaster',
            targetName: 'Goblin',
            saveDc: 15,
            saveType: 'WIS',
            success: false,
          }),
        );
        expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
          targetName: 'Goblin',
          saveResult: 'failure',
          roll: 7,
          total: 11,
          conditions: ['charmed', 'speed_zero'],
          appliedDamage: 0,
        });

        castSetup({ saveResult: { success: false } });

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(addTargetResult).toHaveBeenLastCalledWith(campaignName, {
          targetName: 'Goblin',
          saveResult: 'failure',
          roll: 0,
          total: 0,
          conditions: ['charmed', 'speed_zero'],
          appliedDamage: 0,
        });
      });

      it('adds the concentration backstop expiration clock (authored 1 minute ⇒ 10 rounds, combat-scoped)', async () => {
        castSetup({ saveResult: { success: false } });

        await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(addExpiration).toHaveBeenCalledWith({
          attackerName: 'TestCaster',
          targetName: 'Goblin',
          effects: [
            { type: 'charmed', condition: 'charmed' },
            { type: 'speed_zero', condition: 'speed_zero' },
          ],
          campaignName,
          rounds: 10,
          until: 'combat',
        });
      });

      it('still applies the conditions and returns the Charmed popup when every log write rejects', async () => {
        castSetup({ saveResult: { success: false } });
        addEntry
          .mockRejectedValueOnce(new Error('log error'))
          .mockRejectedValueOnce(new Error('log error'))
          .mockRejectedValueOnce(new Error('log error'));

        const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

        expect(setRuntimeValue).toHaveBeenCalledWith(
          'Goblin',
          'activeConditions',
          ['charmed', 'speed_zero'],
          campaignName,
        );
        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Charmed');
      });
    });
  });

  // ── fix#37 — 5e edition: NO initial save (SRD 5.1 "begins a comic dance") ───
  describe('5e ruleset — NO initial save (SRD 5.1)', () => {
    it('FALSIFIER: a NON-immune 5e target takes NO initial save — the dance applies immediately (no save prompt, speed_zero written, charmed NEVER written, no meta orphan)', async () => {
      castSetup();

      const result = await handle(makeAction(), makePlayerStats({ rules: '5e' }), campaignName, null, []);

      // THE defect pin: no initial save prompt is armed under 5e.
      expect(createSaveListener).not.toHaveBeenCalled();
      // The dance applies directly — speed_zero, no charmed (the 2014 spell
      // grants no Charmed condition; its charm line is the immunity clause).
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['speed_zero'], campaignName);
      expect(charmedConditionWrites()).toHaveLength(0);
      expect(conditionMetaWrites()).toHaveLength(0);
      // Honest popup — no save claim.
      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        'Goblin begins a comic dance in place — no saving throw (5e rules). It must use all its movement to dance in place, has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it.',
      );
    });

    it('an ABSENT rules field defaults to the 5e lane (is2024 explicit-wins, defaults \'5e\')', async () => {
      castSetup();

      // makePlayerStats() carries NO rules field — the production shape of a
      // legacy/absent character; the canonical reader must route it to 5e.
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['speed_zero'], campaignName);
    });

    it('re-adds speed_zero case-insensitively preserving other conditions', async () => {
      castSetup({ activeConditions: ['SPEED_ZERO', 'frightened'] });

      await handle(makeAction(), makePlayerStats({ rules: '5e' }), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'activeConditions',
        ['frightened', 'speed_zero'],
        campaignName,
      );
    });

    it('registers the dance targetEffect with conditions [speed_zero] ONLY, replacing an existing effect from the same caster', async () => {
      const danceEffect = {
        target: 'Goblin',
        effect: 'ottos_irresistible_dance',
        source: 'TestCaster',
        dc: 15,
        duration: 'concentration',
        conditions: ['speed_zero'],
      };

      castSetup();

      await handle(makeAction(), makePlayerStats({ rules: '5e' }), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [danceEffect],
        campaignName,
      );

      castSetup({
        targetEffects: [{ ...danceEffect, dc: 12, conditions: ['charmed', 'speed_zero'] }],
      });

      await handle(makeAction(), makePlayerStats({ rules: '5e' }), campaignName, null);

      expect(setRuntimeValue).toHaveBeenLastCalledWith(
        'campaign',
        'targetEffects',
        [danceEffect],
        campaignName,
      );
    });

    it('arms the concentration backstop expiration clock (authored 1 minute ⇒ 10 rounds, combat-scoped) with the speed_zero effect only', async () => {
      castSetup();

      await handle(makeAction(), makePlayerStats({ rules: '5e' }), campaignName, null);

      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'Goblin',
        effects: [{ type: 'speed_zero', condition: 'speed_zero' }],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });

    it('records the counterspell-rollback ledger with the applied condition and no roll (saveless-application precedent)', async () => {
      castSetup();

      await handle(makeAction(), makePlayerStats({ rules: '5e' }), campaignName, null);

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['speed_zero'],
        appliedDamage: 0,
      });
    });

    it('logs the cast and the condition honestly — NO save_result row (no save was rolled, B2-3 no-save-no-claim)', async () => {
      castSetup();

      await handle(makeAction(), makePlayerStats({ rules: '5e' }), campaignName, null);

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'TestCaster',
          abilityName: "Otto's Irresistible Dance",
          description: "TestCaster casts Otto's Irresistible Dance on Goblin! Goblin begins a comic dance in place — the 5e spell grants no initial saving throw.",
        }),
      );
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'condition',
          action: 'applied',
          characterName: 'Goblin',
          condition: 'Speed 0',
          reason: "Otto's Irresistible Dance",
          note: expect.stringContaining('begins a comic dance in place'),
        }),
      );
      // B2-3: no save was rolled ⇒ no save_result row may claim one.
      expect(saveResultLogRows()).toHaveLength(0);
    });
  });
});
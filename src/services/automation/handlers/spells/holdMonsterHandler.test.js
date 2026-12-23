// @maintained-by-ai 2026-12-11
/**
 * Behavioral lane for holdMonsterHandler.handle (save execution / paralysis of
 * the Hold Monster + Hold Person twins). Sibling coverage, NOT duplicated here:
 *   • holdMonsterService.test.js — producer-side envelope builder (triggerHoldMonster)
 *     AND the turn-END repeat-save consumer (applyHoldTurnEnd — owner ruling
 *     2026-12-19 Q13 item 1, #756 B/D template);
 *   • concentrationBackstopDrainMatrix.test.js — clauseDurationClock parsing of the
 *     'Up to 1 minute' backstop duration (this file pins only that the handler ARMS
 *     that clock with the right attacker/target/effects shape).
 * 2026-12-19 Q13 pass: the failed-save meta pin now carries the holdRepeatSave
 * lane marker (HOLD_REPEAT_SAVE_MARKER — the turn-end consumer's key; the
 * consumer's adjudication pins live in holdMonsterService.test.js).
 * 2026-12-11 pass: consolidated twins/conditions/meta/success/senses/immunity into
 * parameterized rows; added the Heightened-Spell disadvantage mapping and the
 * petrified-condition immunity branch; dropped the addConcentration per-target
 * COUNT pin (addConcentration is an idempotent overwrite, concentrationService.js
 * creature.concentration = {...} — counting calls pins no behavior) and the
 * all-save multi-summary row (same summary branch as the single-target success test).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle (isConditionImmune2024) mocked wholesale: this lane owns the handler's
// CONSULTATION of the roster-based gate (placed AFTER the existing cs-row
// isImmuneToParalysis bestiary gate, which player cs rows never satisfy), not the
// oracle's faces (charmImmunity.test.js owns those). importActual-spread keeps
// every other export real (the #990 / DURABLE-INFRA discipline); the false default
// keeps every pre-existing pin byte-identical.
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

import { handle, HOLD_REPEAT_SAVE_MARKER } from './holdMonsterHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addEntry } from '../../../ui/logService.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';
const targetName = 'Goblin';
const orcName = 'Orc';

// Mirrors production PlayerStats shape: abilities is an ARRAY of {name, bonus}
// with FULL ability names (verified in public/campaigns/test-campaign/*.json and
// abilityCalc.js output). The concentration DC lane reads it by name via
// getAbilityModifier, so CON bonus 2 counts: 8 + proficiency(4) + 2 = 14.
function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }, { name: 'Constitution', bonus: 2 }],
    ...overrides,
  };
}

function makeAction(automation = {}, metaCtx = {}) {
  return {
    name: 'Hold Monster',
    automation: { type: 'hold_monster', saveType: 'WIS', saveDc: 15, ...automation },
    metaCtx,
  };
}

const baseCombatContext = {
  creatures: [
    { name: targetName, type: 'monster', currentHp: 5, maxHp: 7 },
    { name: orcName, type: 'monster', currentHp: 15, maxHp: 22 },
    { name: casterName, gridX: 5, gridY: 10, senses: [] },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

// ─── handle ───

describe('holdMonsterHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-establish deterministic defaults after clear (clearAllMocks keeps prior
    // implementations, which would leak DCs/save results across tests).
    getCombatContext.mockResolvedValue(baseCombatContext);
    buildSaveDc.mockImplementation(auto => auto?.saveDc ?? 15);
    resolveTarget.mockResolvedValue(null);
    getRuntimeValue.mockImplementation((_entity, key) =>
      key === 'activeConditions' ? [] : {},
    );
    createSaveListener.mockImplementation((_campaign, opts) => ({
      promptId: `hold-${opts.targetName}`,
      promise: Promise.resolve({ success: false }),
    }));
    addEntry.mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('combat context validation', () => {
    it('returns popup when combat context has no creatures', async () => {
      getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload).toEqual({
        type: 'automation_info',
        name: 'Hold Monster',
        description: 'No creatures in combat. Hold Monster has no effect.',
      });
      expect(createSaveListener).not.toHaveBeenCalled();
    });
  });

  describe('target selection', () => {
    it('falls back to resolveTarget when metaCtx targets are missing or empty', async () => {
      resolveTarget.mockResolvedValue({ target: { name: targetName } });

      await handle(makeAction(), makePlayerStats(), campaignName, null);
      await handle(makeAction({}, { holdMonsterTargets: [] }), makePlayerStats(), campaignName, null);

      expect(resolveTarget).toHaveBeenCalledTimes(2);
      expect(resolveTarget).toHaveBeenCalledWith(campaignName, casterName);
    });

    it('returns popup when resolveTarget returns no target', async () => {
      resolveTarget.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No target selected. Hold Monster has no effect.');
      expect(createSaveListener).not.toHaveBeenCalled();
    });

    // Both twin lanes share the hold_monster handler; the metamagic flow tells
    // them apart ONLY via the metaCtx key. Row 2 pins SP-066: Hold Person lands
    // the same WIS repeat-save meta as Hold Monster.
    it.each([
      { key: 'holdMonsterTargets' },
      { key: 'holdPersonTargets' },
    ])('uses metaCtx.$key without consulting resolveTarget', async ({ key }) => {
      await handle(makeAction({}, { [key]: [targetName] }), makePlayerStats(), campaignName, null);

      expect(resolveTarget).not.toHaveBeenCalled();
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveType: 'WIS',
        saveDc: 15,
        dcSuccess: 'none',
        disadvantage: false,
      });
      expect(setRuntimeValue).toHaveBeenCalledWith(
        targetName,
        'activeConditionMeta',
        { paralyzed: { dc: 15, ability: 'wis', [HOLD_REPEAT_SAVE_MARKER]: { source: casterName, featureName: 'Hold Monster' } } },
        campaignName,
      );
    });

    it('maps Heightened Spell (metamagicHeighten) to save disadvantage', async () => {
      await handle(
        makeAction({}, { holdMonsterTargets: [targetName], metamagicHeighten: true }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(createSaveListener).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ targetName, disadvantage: true }),
      );
    });
  });

  describe('single target - failed save', () => {
    function handleFailedSave(automation = {}, metaCtx = { holdMonsterTargets: [targetName] }) {
      return handle(makeAction(automation, metaCtx), makePlayerStats(), campaignName, null);
    }

    it.each([
      // Disk-cased 'Paralyzed' proves the dedupe filter is case-insensitive.
      { label: 'replacing an existing paralyzed', existing: ['Paralyzed', 'poisoned'], expected: ['poisoned', 'paralyzed'] },
      { label: 'appending to other conditions', existing: ['Frightened'], expected: ['Frightened', 'paralyzed'] },
      { label: 'starting from no conditions', existing: [], expected: ['paralyzed'] },
    ])('writes activeConditions exactly once per application: $label', async ({ existing, expected }) => {
      getRuntimeValue.mockImplementation((_entity, key) =>
        key === 'activeConditions' ? existing : {},
      );

      await handleFailedSave();

      expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'activeConditions', expected, campaignName);
    });

    // saveDc 17 (≠ the default 15) pins that the handler writes buildSaveDc's
    // OUTPUT into the repeat-save meta, not a hardcoded constant (upcast DCs).
    it.each([
      { label: 'explicit saveType', automation: { saveDc: 17 } },
      { label: 'missing saveType defaults to WIS', automation: { saveType: undefined, saveDc: 17 } },
    ])('records repeat-save meta with exact DC, lowercased WIS ability and the turn-end lane marker ($label)', async ({ automation }) => {
      await handleFailedSave(automation);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        targetName,
        'activeConditionMeta',
        { paralyzed: { dc: 17, ability: 'wis', [HOLD_REPEAT_SAVE_MARKER]: { source: casterName, featureName: 'Hold Monster' } } },
        campaignName,
      );
    });

    it('preserves unrelated and existing paralyzed meta when merging', async () => {
      getRuntimeValue.mockImplementation((_entity, key) => {
        if (key === 'activeConditions') return [];
        if (key === 'activeConditionMeta') {
          return { stunned: { dc: 12, ability: 'con' }, paralyzed: { dc: 8, ability: 'con', source: 'earlier' } };
        }
        return {};
      });

      await handleFailedSave();

      expect(setRuntimeValue).toHaveBeenCalledWith(
        targetName,
        'activeConditionMeta',
        {
          stunned: { dc: 12, ability: 'con' },
          paralyzed: { dc: 15, ability: 'wis', source: 'earlier', [HOLD_REPEAT_SAVE_MARKER]: { source: casterName, featureName: 'Hold Monster' } },
        },
        campaignName,
      );
    });

    it('registers concentration on the caster with computed DC', async () => {
      await handleFailedSave();

      // 8 + proficiency(4) + CON bonus(2) via name-based array lookup
      expect(addConcentration).toHaveBeenCalledWith(baseCombatContext, casterName, 'Hold Monster', 14);
    });

    it('records lastAttack stamp, failed target result, expiration and log entries', async () => {
      await handleFailedSave();

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName,
        spellName: 'Hold Monster',
        saveType: 'WIS',
        saveDc: 15,
        attackScope: 'single',
      });
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['paralyzed'],
        appliedDamage: 0,
      });
      // Concentration backstop clock: clauseDurationClock('Up to 1 minute')
      // ⇒ {rounds: 10, until: 'combat'} (parser law pinned in
      // concentrationBackstopDrainMatrix.test.js; this pins the handler's arm).
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: casterName,
        targetName,
        effects: [{ type: 'condition', condition: 'paralyzed' }],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Hold Monster',
          promptId: 'hold-Goblin',
        }),
      );
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'save_result',
          rollType: 'save-hold-monster',
          targetName,
          saveDc: 15,
          success: false,
          description: 'Goblin failed WIS save against Hold Monster and is Paralyzed.',
        }),
      );
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'condition',
          action: 'applied',
          characterName: targetName,
          condition: 'Paralyzed',
          reason: 'Hold Monster',
          note: 'Goblin is Paralyzed by Hold Monster.',
        }),
      );
    });
  });

  // fixpass#1260 (S225 staged plan batch 2 — Hold Monster + 2024 Hold Person):
  // the CLA-312 face. holdMonsterService.js:28 carries `spell` through untouched
  // (level = the disk base, upcastLevel = the paid slot IFF upcast —
  // SpellDetailPopup :592/:602). The runner metaOf is BARE (:549-550), so the
  // service's action.spellSlotLevel stays BASE — the paid level rides ONLY the
  // spell face (#1253 trace §4).
  describe('upcast threading (fixpass#1260, CLA-312 face)', () => {
    it('upcast cast stamps the PAID slot level, not the base', async () => {
      await handle(
        { ...makeAction({}, { holdMonsterTargets: [targetName] }), spell: { name: 'Hold Monster', level: 5, upcastLevel: 6 } },
        makePlayerStats(), campaignName, null,
      );

      // Paid 6 vs the fixture spell face's base 5 — a `spell.level` read would
      // stamp 5 and redden; an unthreaded cfg stamps nothing.
      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName,
        expect.objectContaining({ spellName: 'Hold Monster', overchannelSpellLevel: 6 }));
    });

    it('base cast (no upcastLevel) stamps the base level — the derivation `?? level` leg', async () => {
      await handle(
        { ...makeAction({}, { holdMonsterTargets: [targetName] }), spell: { name: 'Hold Monster', level: 5 } },
        makePlayerStats(), campaignName, null,
      );

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName,
        expect.objectContaining({ spellName: 'Hold Monster', overchannelSpellLevel: 5 }));
    });
  });

  describe('single target - successful save', () => {
    it('paralyzes nothing on a success: summary, no condition writes, no concentration, success target result', async () => {
      resolveTarget.mockResolvedValue({ target: { name: targetName } });
      createSaveListener.mockReturnValue({
        promptId: 'hold-prompt-success',
        promise: Promise.resolve({ success: true }),
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No creatures paralyzed. 1 creature(s) saved: Goblin.');
      expect(setRuntimeValue).not.toHaveBeenCalledWith(targetName, 'activeConditions', expect.anything(), campaignName);
      expect(setRuntimeValue).not.toHaveBeenCalledWith(targetName, 'activeConditionMeta', expect.anything(), campaignName);
      expect(addConcentration).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveResult: 'success',
        roll: 0,
        total: 0,
        conditions: [],
        appliedDamage: 0,
      });
    });
  });

  describe('multi-target', () => {
    function setupMultiTarget(goblinSave, orcSave) {
      let callIndex = 0;
      createSaveListener.mockImplementation((_camp, _opts) => {
        const idx = callIndex++;
        const success = [goblinSave, orcSave][idx] ?? true;
        return {
          promptId: `hold-multi-${idx}`,
          promise: Promise.resolve({ success }),
        };
      });
    }

    it('paralyzes every failed target and summarizes both names', async () => {
      setupMultiTarget(false, false);

      const result = await handle(
        makeAction({}, { holdMonsterTargets: [targetName, orcName] }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'activeConditions', ['paralyzed'], campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith(orcName, 'activeConditions', ['paralyzed'], campaignName);
      expect(result.payload.description).toBe('2 creature(s) paralyzed: Goblin, Orc. 0 creature(s) saved: .');
    });

    it('handles mixed save results', async () => {
      setupMultiTarget(false, true);

      const result = await handle(
        makeAction({}, { holdMonsterTargets: [targetName, orcName] }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.payload.description).toBe('1 creature(s) paralyzed: Goblin. 1 creature(s) saved: Orc.');
      expect(setRuntimeValue).not.toHaveBeenCalledWith(orcName, 'activeConditions', expect.anything(), campaignName);
    });

    it('counts unknown targets as saved (not found) without a save prompt', async () => {
      setupMultiTarget(false, false);

      const result = await handle(
        makeAction({}, { holdMonsterTargets: [targetName, 'NonExistent'] }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.payload.description).toBe('1 creature(s) paralyzed: Goblin. 1 creature(s) saved: NonExistent (not found).');
      expect(createSaveListener).toHaveBeenCalledTimes(1);
    });

    it.each([
      {
        label: 'listed as immune to Paralyzed',
        context: {
          ...baseCombatContext,
          creatures: [
            { name: targetName, type: 'monster', currentHp: 5, maxHp: 7, immunities: ['Paralyzed'] },
            ...baseCombatContext.creatures.slice(1),
          ],
        },
      },
      {
        // A petrified creature is already paralysis-immune: the condition maps
        // to the immunity check even with an empty immunities list.
        label: 'petrified (paralysis-immune by condition)',
        context: baseCombatContext,
        conditions: ['petrified'],
      },
    ])('skips a target $label without a save prompt', async ({ context, conditions }) => {
      getCombatContext.mockResolvedValue(context);
      if (conditions) {
        getRuntimeValue.mockImplementation((_entity, key) =>
          key === 'activeConditions' ? (_entity === targetName ? conditions : []) : {},
        );
      }

      const result = await handle(
        makeAction({}, { holdMonsterTargets: [targetName, orcName] }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.payload.description).toBe('1 creature(s) paralyzed: Orc. 1 creature(s) saved: Goblin (immune).');
      expect(setRuntimeValue).not.toHaveBeenCalledWith(targetName, 'activeConditions', expect.anything(), campaignName);
      expect(createSaveListener).toHaveBeenCalledTimes(1);
    });

    it('skips invisible targets when caster cannot see', async () => {
      getRuntimeValue.mockImplementation((_entity, key) => {
        if (key !== 'activeConditions') return {};
        return _entity === targetName ? ['invisible'] : [];
      });

      const result = await handle(
        makeAction({}, { holdMonsterTargets: [targetName, orcName] }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.payload.description).toBe('1 creature(s) paralyzed: Orc. 1 creature(s) saved: Goblin (invisible).');
      expect(setRuntimeValue).not.toHaveBeenCalledWith(targetName, 'activeConditions', expect.anything(), campaignName);
      expect(createSaveListener).toHaveBeenCalledTimes(1);
    });

    it.each(['Truesight', 'Blindsight'])('allows an invisible target when caster has %s', async (sense) => {
      getCombatContext.mockResolvedValue({
        ...baseCombatContext,
        creatures: [
          { name: targetName, type: 'monster', currentHp: 5, maxHp: 7 },
          { name: orcName, type: 'monster', currentHp: 15, maxHp: 22 },
          { name: casterName, gridX: 5, gridY: 10, senses: [{ name: sense, value: '60 ft.' }] },
        ],
      });
      resolveTarget.mockResolvedValue({ target: { name: targetName } });
      getRuntimeValue.mockImplementation((_entity, key) =>
        key === 'activeConditions' ? ['invisible'] : {},
      );

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toBe('1 creature(s) paralyzed: Goblin. 0 creature(s) saved: .');
      expect(createSaveListener).toHaveBeenCalledTimes(1);
    });
  });

  describe('error resilience', () => {
    it('log rejection does not break the automation', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      addEntry.mockRejectedValueOnce(new Error('log down'));

      const result = await handle(
        makeAction({}, { holdMonsterTargets: [targetName] }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.payload.description).toContain('1 creature(s) paralyzed');
      await vi.waitFor(() => {
        expect(errorSpy).toHaveBeenCalledWith('[holdMonster] Error:', expect.any(Error));
      });
    });
  });

  // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
  // immunity gate (2024 PHB p.28). The existing isImmuneToParalysis gate is the
  // BESTIARY/cs-row channel (player cs rows are minimal — no immunities key), so a
  // 2024 PC's DECLARED Paralyzed immunity is NOT covered there; this roster-based
  // 2024 gate is ADDITIVE (placed after the existing gate). Hold carries NO
  // per-spell immunity clause in either edition → STANDS ALONE. PER-TARGET.
  describe('Ruling 5.7 — 2024 general condition-immunity gate', () => {
    const playerCtx = {
      creatures: [
        { name: 'Goblin', type: 'player' },
        { name: casterName, gridX: 5, gridY: 10, senses: [] },
      ],
      players: [{ name: casterName, gridX: 5, gridY: 10 }],
      placedItems: [],
    };

    beforeEach(() => {
      isConditionImmune2024.mockResolvedValue(false);
    });

    it('a 2024 Paralyzed-immune target AUTOMATICALLY SUCCEEDS — no save prompt, save_result success + null-roll ledger, ZERO paralyzed writes, counts as saved', async () => {
      isConditionImmune2024.mockResolvedValue(true);
      getCombatContext.mockResolvedValue(playerCtx);

      const result = await handle(makeAction({}, { holdMonsterTargets: ['Goblin'] }), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin', type: 'player' }, [{ name: 'Goblin' }], 'paralyzed');
      // No save prompt is armed for an immune target.
      expect(createSaveListener).not.toHaveBeenCalled();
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
        rollType: 'save-hold-monster',
        targetName: 'Goblin',
        success: true,
        description: 'Goblin automatically succeeds on the save against Hold Monster (immune to the Paralyzed condition).',
      }));
      // ZERO paralyzed condition write, NO expiration.
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('1 creature(s) saved');
    });

    it('FALSIFIER: a NON-immune target takes the normal save (5.7 oracle false → prompt armed, paralyzed on fail)', async () => {
      isConditionImmune2024.mockResolvedValue(false);
      getCombatContext.mockResolvedValue(playerCtx);

      await handle(makeAction({}, { holdMonsterTargets: ['Goblin'] }), makePlayerStats(), campaignName, null, []);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin', type: 'player' }, [], 'paralyzed');
      expect(createSaveListener).toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['paralyzed'], campaignName);
    });
  });
});
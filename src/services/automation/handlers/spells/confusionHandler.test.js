// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * confusion TRIO seam map — two modules, three lanes (full map header:
 * confusionHandler.saveResults.test.js #1889):
 *  - THIS LANE (#1890, main) — confusionHandler.js handle() ORCHESTRATION:
 *        no-creatures early-return popup (+ no-side-effect guard),
 *        concentration registration (DC resolution branches, storage.set +
 *        combat-summary-updated dispatch), storeSpellLastAttack wiring incl.
 *        the paid-slot-level derivation, target selection (metaCtx /
 *        caster-exclusion fallback / name-resolution skip), createSaveListener
 *        prompt options (exact object: WIS, dcSuccess 'none'; 4.3: NO
 *        condition param — the save is not charm-keyed; dead heightenTarget
 *        byte inert, B7-A #30/S268), ability_use log CONTENT (exact
 *        own-composition entry incl. promptId), action-name flow-through,
 *        popup summary strings (full own-composition pins: all-fail /
 *        all-save / mixed), and the Ruling 5.7 per-target 2024
 *        condition-immunity gate (auto-success face + falsifier).
 *  - #1889 saveResults — SAME module, save-outcome helpers
 *        (recordConfusionSaveSuccess/applyConfusionFailure): save_result/
 *        addTargetResult shapes, ?? 0 fallback, condition append order,
 *        expiration tuple, campaign-te writes. NOT re-pinned here.
 *  - #1891 confusionTurnStartHandler.test.js — DIFFERENT module (turn-start
 *        1d10 table, end-of-turn save prompt, effect removal).
 *
 * 2026-12-25 trim: no-creatures null/empty legs consolidated; the weak
 *        concentration-registration pin (DC indistinguishable from
 *        buildSaveDc) folded into the distinguishing spellAbilities pin with
 *        the storage/dispatch assertions; upcast/base paid-level pins
 *        consolidated into one parameterized test; empty-metaCtx.targets
 *        duplicate of the caster-exclusion fallback removed; the 4.3
 *        no-condition negative-face test removed (the exact-options
 *        toHaveBeenCalledWith already fails on any extra key).
 *
 * Turn-based only: no timers in this file; concentration is a latch, the 1d10
 * behavior roll belongs to the turn-start seam (#1891).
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

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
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

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle (isConditionImmune2024) mocked wholesale: this lane owns the handler's
// CONSULTATION of the per-target gate, not the oracle's faces (charmImmunity.test.js
// owns those). importActual-spread keeps every other export real (the #990 /
// DURABLE-INFRA discipline); the false default keeps every pre-existing pin
// byte-identical.
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './confusionHandler.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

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

// Key-router default: handle()'s failure path incidentally reads
// getRuntimeValue(target, 'activeConditions') and ('campaign', 'targetEffects').
// Route by runtime key so reads never return undefined mid-loop; read-precision
// resilience pins belong to #1889.
function mockRuntime(reads = {}) {
  getRuntimeValue.mockImplementation((_owner, key) => {
    if (key === 'activeConditions') return reads.activeConditions ?? [];
    if (key === 'targetEffects') return reads.targetEffects ?? [];
    return undefined;
  });
}

// ── Tests ──────────────────────────────────────────────────────

describe('confusionHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRuntime();
  });

  describe('when no combat context exists', () => {
    // Both legs of the guard (`!cs?.creatures || length === 0`) in one cast
    // pair: null context and an empty creature list.
    it('returns a no-creatures popup for null context and for an empty creature list, with no downstream side effects', async () => {
      const ps = makePlayerStats();
      const action = makeAction();

      getCombatContext.mockResolvedValue(null);
      const nullResult = await handle(action, ps, campaignName, null);
      expect(nullResult.type).toBe('popup');
      expect(nullResult.payload.type).toBe('automation_info');
      expect(nullResult.payload.description).toBe('No creatures in combat. Confusion has no effect.');

      getCombatContext.mockResolvedValue({ creatures: [] });
      const emptyResult = await handle(action, ps, campaignName, null);
      expect(emptyResult.payload.description).toBe('No creatures in combat. Confusion has no effect.');

      // Early-return seam: nothing downstream may fire on either face.
      expect(addConcentration).not.toHaveBeenCalled();
      expect(storeSpellLastAttack).not.toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
    });
  });

  describe('concentration registration', () => {
    it('registers concentration with the spellAbilities.saveDc, stores combatSummary, and dispatches combat-summary-updated', async () => {
      // spellAbilities 15 vs buildSaveDc 13 — the concentration DC must come
      // from spellAbilities, not the buildSaveDc result.
      const ps = makePlayerStats({ spellAbilities: { saveDc: 15 } });
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(successSaveListener());
      const cs = { creatures: [{ name: casterName }] };
      getCombatSummary.mockReturnValue(cs);

      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      await handle(action, ps, campaignName, null);

      expect(addConcentration).toHaveBeenCalledWith(
        expect.objectContaining({ creatures: [{ name: casterName }] }),
        casterName,
        'Confusion',
        15,
      );
      expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
      expect(dispatchSpy).toHaveBeenCalledWith(new CustomEvent('combat-summary-updated'));
      dispatchSpy.mockRestore();
    });

    it('refuses to stamp a fabricated concentration DC when spellAbilities.saveDc is missing — loud, ZERO stamp (Class A, gated item 2)', async () => {
      const ps = makePlayerStats({ spellAbilities: null });
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(successSaveListener());
      getCombatSummary.mockReturnValue({ creatures: [{ name: casterName }] });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        await handle(action, ps, campaignName, null);

        // The retired `|| 8 + (proficiency || 2)` tail (in the deleted
        // resolveConfusionConcentrationDc) FABRICATED 8 + 4 = 12 on a row
        // without a cached saveDc — the builder caches saveDc for EVERY
        // spellcaster, so absence is corrupt-only → loud refusal, ZERO stamp.
        expect(addConcentration).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    it('skips concentration when combat summary is null', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(successSaveListener());
      getCombatSummary.mockReturnValue(null);

      await handle(action, ps, campaignName, null);

      expect(addConcentration).not.toHaveBeenCalled();
    });
  });

  describe('spell last attack tracking', () => {
    it('stores last attack info with correct parameters', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(15);
      createSaveListener.mockReturnValue(successSaveListener());

      await handle(action, ps, campaignName, null);

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName,
        spellName: 'Confusion',
        saveType: 'WIS',
        saveDc: 15,
        attackScope: 'aoe',
      });
    });

    // fixpass#1260 (S225 staged plan batch 2 — Confusion): the CLA-312 face.
    // action.spell carries the producer's upcastLevel IFF the cast is an upcast;
    // `upcastLevel ?? level` IS the paid level. BOTH legs in one parameterized
    // cast: a `spell.level` read would stamp 4 on the upcast row; an unthreaded
    // cfg stamps nothing on either.
    it.each([
      [{ name: 'Confusion', level: 4, upcastLevel: 5 }, 5], // upcast → paid slot
      [{ name: 'Confusion', level: 4 }, 4], // base cast → base level
    ])('stamps overchannelSpellLevel %i from the spell face %j', async (spell, expected) => {
      const ps = makePlayerStats();
      const action = { ...makeAction(), spell };
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(15);
      createSaveListener.mockReturnValue(successSaveListener());

      await handle(action, ps, campaignName, null);

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName,
        expect.objectContaining({ spellName: 'Confusion', overchannelSpellLevel: expected }));
    });
  });

  describe('target selection', () => {
    it('uses metaCtx.targets when provided', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([
        { name: 'Goblin' },
        { name: 'Orc' },
        { name: 'Giant Spider' },
      ]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(successSaveListener());

      action.metaCtx = { targets: ['Goblin', 'Orc'] };

      await handle(action, ps, campaignName, null);

      expect(createSaveListener).toHaveBeenCalledTimes(2);
      const targetNames = createSaveListener.mock.calls.map(c => c[1].targetName);
      expect(targetNames).toEqual(['Goblin', 'Orc']);
    });

    it('falls back to all non-caster creatures when metaCtx has no targets', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([
        { name: 'Goblin' },
        { name: casterName },
        { name: 'Orc' },
      ]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(successSaveListener());

      await handle(action, ps, campaignName, null);

      expect(createSaveListener).toHaveBeenCalledTimes(2);
      const targetNames = createSaveListener.mock.calls.map(c => c[1].targetName);
      expect(targetNames).toEqual(['Goblin', 'Orc']);
    });

    it('skips targets not found in combat context', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(successSaveListener());

      action.metaCtx = { targets: ['Goblin', 'NonExistent'] };

      await handle(action, ps, campaignName, null);

      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Goblin',
      }));
    });

    it('handles all creatures being the caster (no enemies)', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: casterName }]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(successSaveListener());

      const result = await handle(action, ps, campaignName, null);

      expect(createSaveListener).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('No creatures affected by Confusion. 0 creature(s) saved.');
    });
  });

  describe('save prompt options', () => {
    // Exact full options object — WIS type, DC from buildSaveDc, dcSuccess
    // 'none'. An exact toHaveBeenCalledWith FAILS on any extra key, so this
    // also pins the 4.3 re-model negatives: NO condition/saveConditions key
    // (charm-keyed lanes must not fire on a confusion save) and NO
    // disadvantage key (B7-A #30/S268 dead read gone).
    it('passes the exact prompt options to createSaveListener', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(15);
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'WIS',
        saveDc: 15,
        dcSuccess: 'none',
      });
    });

    it('dead heightenTarget byte never reaches the prompts — identical configs on both rows (B7-A #30/S268)', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }, { name: 'Orc' }]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(successSaveListener());

      action.metaCtx = { targets: ['Goblin', 'Orc'], heightenTarget: 'Goblin' };

      await handle(action, ps, campaignName, null);

      // The lane's producers stamp metaCtx { targets[, metamagicHeighten] } —
      // no heightenTarget — so the deleted read is gone and even a
      // fixture-stamped dead byte leaves BOTH rows on the identical exact
      // config (no disadvantage key).
      const calls = createSaveListener.mock.calls.map(c => ({
        targetName: c[1].targetName,
        saveType: c[1].saveType,
        saveDc: c[1].saveDc,
        dcSuccess: c[1].dcSuccess,
      }));
      expect(calls).toEqual([
        { targetName: 'Goblin', saveType: 'WIS', saveDc: 13, dcSuccess: 'none' },
        { targetName: 'Orc', saveType: 'WIS', saveDc: 13, dcSuccess: 'none' },
      ]);
      for (const call of createSaveListener.mock.calls) {
        expect(call[1]).not.toHaveProperty('disadvantage');
      }
    });
  });

  describe('ability_use log entry', () => {
    it('posts an ability_use entry for each target', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([
        { name: 'Goblin' },
        { name: 'Orc' },
      ]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      // Coupled with #1889's per-target counts: fail path logs
      // ability_use + condition per target (no save_result addEntry on failure).
      expect(addEntry).toHaveBeenCalledTimes(4);
      const abilityEntries = addEntry.mock.calls.filter(
        call => call[1].type === 'ability_use',
      );
      expect(abilityEntries.length).toBe(2);
    });

    it('logs an ability_use entry with exact own-composition fields', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(15);
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(action, ps, campaignName, null);

      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Confusion',
        description: 'TestCaster casts Confusion! Goblin must make a WIS save (DC 15) or become Confused (Incapacitated and Speed 0; the GM adjudicates its behavior each turn).',
        promptId: 'confusion-prompt',
      });
    });

    it('flows the custom action name through ability_use and popup', async () => {
      const ps = makePlayerStats();
      const action = { name: "Tasha's Confusion", automation: { type: 'confusion', saveType: 'WIS', saveDc: 13 } };
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(10);
      createSaveListener.mockReturnValue(failSaveListener());

      const result = await handle(action, ps, campaignName, null);

      const abilityEntry = addEntry.mock.calls.find(c => c[1].type === 'ability_use')[1];
      expect(abilityEntry.abilityName).toBe("Tasha's Confusion");
      expect(abilityEntry.characterName).toBe(casterName);
      expect(result.payload.name).toBe("Tasha's Confusion");
    });
  });

  describe('summary popup', () => {
    it('summarises an all-fail cast with the exact own-composition description', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([
        { name: 'Goblin' },
        { name: 'Orc' },
      ]));
      buildSaveDc.mockReturnValue(10);
      createSaveListener.mockReturnValue(failSaveListener());

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Confusion');
      // Full string: affected count + joined per-target results + saved count
      // + behavior tail.
      expect(result.payload.description).toBe(
        "Confusion affects 2 creature(s). Goblin is Confused. Orc is Confused. 0 creature(s) saved. Affected creatures are Incapacitated with Speed 0; the GM adjudicates their behavior each turn."
      );
    });

    it('summarises mixed results with exact counts in the full description', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([
        { name: 'Goblin' },
        { name: 'Orc' },
        { name: 'Giant Spider' },
      ]));
      buildSaveDc.mockReturnValue(10);

      let callCount = 0;
      createSaveListener.mockImplementation(() => {
        callCount++;
        // First two succeed, third fails
        return {
          promptId: 'confusion-prompt',
          promise: Promise.resolve({ success: callCount <= 2 }),
        };
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.payload.description).toBe(
        "Confusion affects 1 creature(s). Giant Spider is Confused. 2 creature(s) saved. Affected creatures are Incapacitated with Speed 0; the GM adjudicates their behavior each turn."
      );
    });

    it('reports no creatures affected when all save', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      getCombatContext.mockResolvedValue(makeCombatContext([
        { name: 'Goblin' },
        { name: 'Orc' },
      ]));
      buildSaveDc.mockReturnValue(20);
      createSaveListener.mockReturnValue(successSaveListener());

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No creatures affected by Confusion. 2 creature(s) saved.');
    });
  });

  describe('edge cases', () => {
    it('handles missing automation property by defaulting to empty object', async () => {
      const ps = makePlayerStats();
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }]));
      buildSaveDc.mockReturnValue(10);
      createSaveListener.mockReturnValue(failSaveListener());

      const result = await handle({ name: 'Confusion' }, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(buildSaveDc).toHaveBeenCalledWith({}, ps);
    });
  });

  // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
  // immunity gate (2024 PHB p.28). Confusion's RAW mechanical core (owner ruling
  // 4.3) is Incapacitated + Speed 0; Speed 0 is an app-custom marker, so the gate
  // keys on the PHB condition the effect imposes — Incapacitated. Confusion
  // carries NO per-spell immunity clause in either edition → this 2024 gate
  // STANDS ALONE. PER-TARGET.
  describe('Ruling 5.7 — 2024 general condition-immunity gate', () => {
    beforeEach(() => {
      isConditionImmune2024.mockResolvedValue(false);
    });

    it('a 2024 Incapacitated-immune target AUTOMATICALLY SUCCEEDS — no save prompt, save_result success + null-roll ledger, ZERO condition writes', async () => {
      isConditionImmune2024.mockResolvedValue(true);
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }, { name: casterName }]));
      buildSaveDc.mockReturnValue(13);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [{ name: 'Goblin' }], 'incapacitated');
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
        rollType: 'save-confusion',
        targetName: 'Goblin',
        success: true,
        description: 'Goblin automatically succeeds on the save against Confusion (immune to the Incapacitated condition).',
      }));
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('1 creature(s) saved');
    });

    it('FALSIFIER: a NON-immune target takes the normal save (oracle false → prompt armed, incapacitated+speed_zero on fail)', async () => {
      getCombatContext.mockResolvedValue(makeCombatContext([{ name: 'Goblin' }, { name: casterName }]));
      buildSaveDc.mockReturnValue(13);
      createSaveListener.mockReturnValue(failSaveListener());

      await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'incapacitated');
      expect(createSaveListener).toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['incapacitated', 'speed_zero'], campaignName);
    });
  });
});
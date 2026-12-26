// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * faerieFire TRIO lane #1907 — handle() orchestration (faerieFireHandler.js).
 * Canonical TRIO SEAM MAP (this header is the trio's map; siblings back-to-back):
 *  - #1907 THIS FILE — handle orchestration: combat-context validation popup
 *        (null context / missing .creatures / empty creatures), target selection
 *        (default-all-except-caster in board order, metaCtx.targets filter, caster
 *        dropped from an explicit selection, no-survivor popup), exact-key
 *        createSaveListener option pins incl. the dead heightenTarget byte inert
 *        (B7-A #30/S268), immunity-gate per-target skip + plural-count evidence
 *        ('DEX'/'dex'/'Dexterity' normalization table — the trio has no helpers
 *        lane, so the variants pin here), and the mixed-outcome loop dispatch
 *        (failed leg lands the campaign targetEffects write, saved leg lands none).
 *  - #1908 faerieFireHandler.save-handling.test.js — save-outcome INTERNALS:
 *        outlineTarget writes (te shape, activeBuffs, backstop expiration,
 *        Invisible-condition removal), recordFaerieFireSaveSuccess, log envelopes,
 *        registerSpellConcentration wiring (its mocked lane).
 *  - #1909 faerieFireHandler.summary.test.js — faerieFireSummary full-string
 *        templates, runtime-store fallbacks, addEntry .catch() sites,
 *        concentration-DC proficiency fallback, and the hasDexImmunity NEGATIVE
 *        leg (non-DEX immunities array) — the trio's only negative gate row.
 *
 * Caller liveness (verified at source 2026-12-18): dispatched via automation/index.js
 * HANDLER_MAP (`faerie_fire: handleFaerieFire`); meta from
 * rules/features/faerieFireService.js. Live consumers of the emitted te:
 * conditionEffects.js, clearExpirationEffects.js ('remove_faerie_fire'),
 * concentrationService.js (clearFaerieFire), ConditionEffectBadges.jsx.
 *
 * Re-maintained 2026-12-25 (13→8 blocks, consolidations only — no leg lost):
 *  - the three combat-context validation tests → one it.each over the three input
 *    classes (each row now ALSO asserts the popup envelope + no-prompt guard the
 *    old rows 2-3 skipped — strictly stronger);
 *  - 'all creatures are the caster' + 'empty after filtering' (same
 *    targets.length===0 guard, different selection inputs) → one it.each;
 *  - 'metaCtx.targets filter' + 'exclude caster from selected targets' (selection
 *    filter + caster-drop on the same guard) → one it.each;
 *  - the two immunity-gate tests → one combat carrying all three immunity-name
 *    variants ('DEX'/'dex'/'Dexterity', count 3) — variant normalization and
 *    plural-count evidence in a single row.
 * The #1909 'all targets are the caster' duplicate this header once flagged was
 * already dropped there (2026-12-18), so the selection lane here is unique.
 *
 * Lane patterns: mockGetRuntimeValue router over positional then-chains;
 * makeSaveListener returns a fresh pre-resolved listener; makeAction MERGES
 * automation overrides. spellNoticePopup + areaSpellUtils run live deliberately —
 * concentration content is NOT pinned here (#1908's mocked lane). The
 * useRuntimeState mock carries deleteRuntimeKey because targetEffectsBucket.js
 * (LIVE here) imports it for the drain-to-evict branch (same surface as #1908);
 * no test here empties the bucket. No timers: handle awaits its own promise chain.
 *
 * Turn-based: 'concentration' / 'Concentration, up to 1 minute' are latch strings
 * cleared at concentration/initiative/rest seams via addExpiration — never a
 * wall-clock; no timers in this file.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './faerieFireHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageRollback from '../../common/damageRollback.js';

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

// deleteRuntimeKey included because targetEffectsBucket.js (LIVE here) imports it
// for the drain-to-evict empty-bucket branch — no test here empties the bucket,
// but the mock surface must match the module's imports (same as #1908).
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Faerie Fire',
    automation: { type: 'faerie_fire', saveType: 'DEX', saveDc: 15, ...automation },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster' },
    { name: 'Orc', type: 'monster' },
    { name: 'TestCaster', gridX: 5, gridY: 10 },
  ],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

const onlyCasterCombat = {
  creatures: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

function makeSaveListener(promiseResult) {
  return { promptId: 'faerie-prompt', promise: Promise.resolve(promiseResult) };
}

function mockGetRuntimeValue(dispatch) {
  runtimeState.getRuntimeValue.mockImplementation((playerName, key, _cName) => dispatch(playerName, key, _cName));
}

function mockEmptyStores() {
  mockGetRuntimeValue((playerName, key) => {
    if (key === 'targetEffects') return [];
    if (key === 'activeBuffs') return [];
    if (key === 'activeConditions') return [];
    return null;
  });
}

describe('faerieFireHandler.handle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('combat context validation', () => {
    it.each([
      ['a null context', null],
      ['a context with an empty creatures array', { creatures: [] }],
      ['a context missing the creatures property', {}],
    ])('should return the no-creatures popup for %s', async (_label, context) => {
      damageUtils.getCombatContext.mockResolvedValue(context);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No creatures in combat');
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    });
  });

  describe('target selection', () => {
    it('should skip the caster itself and prompt each remaining target in order', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(14);
      mockEmptyStores();
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: true }));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(
        1, campaignName, expect.objectContaining({ targetName: 'Goblin' }));
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(
        2, campaignName, expect.objectContaining({ targetName: 'Orc' }));
    });

    it.each([
      { label: 'only the caster is in combat', combat: onlyCasterCombat, metaCtx: null },
      { label: 'the explicit selection is empty', combat: baseCombatContext, metaCtx: { targets: [] } },
    ])('should return the no-creatures-selected popup when $label', async ({ combat, metaCtx }) => {
      damageUtils.getCombatContext.mockResolvedValue(combat);
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: true }));
      const action = metaCtx ? { ...makeAction(), metaCtx } : makeAction();

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No creatures selected');
    });

    it.each([
      { label: 'names a single target', targets: ['Goblin'] },
      { label: 'names the caster plus a target', targets: ['TestCaster', 'Goblin'] },
    ])('should prompt only the selected non-caster target when the selection $label', async ({ targets }) => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: true }));

      await handle({ ...makeAction(), metaCtx: { targets } }, makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ targetName: 'Goblin' }),
      );
    });
  });

  describe('immunity gate (per-target, before prompt)', () => {
    it('should skip every DEX-immunity variant and report the plural immune count', async () => {
      // 'DEX'/'dex'/'Dexterity' all normalize to a skip (hasDexImmunity lowercases);
      // the non-immune Goblin is still prompted, and the summary carries the count.
      const combatWithImmune = {
        ...baseCombatContext,
        creatures: [
          { name: 'Goblin', type: 'monster' },
          { name: 'IronGolem', type: 'monster', weaknessesAndResistivities: { immunities: ['DEX'] } },
          { name: 'SteelGolem', type: 'monster', weaknessesAndResistivities: { immunities: ['dex'] } },
          { name: 'MithrilGolem', type: 'monster', weaknessesAndResistivities: { immunities: ['Dexterity'] } },
          { name: 'TestCaster', gridX: 5, gridY: 10 },
        ],
      };
      damageUtils.getCombatContext.mockResolvedValue(combatWithImmune);
      savePrompt.buildSaveDc.mockReturnValue(14);
      mockEmptyStores();
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ targetName: 'Goblin' }),
      );
      expect(result.payload.description).toContain('3 creature(s) immune');
    });
  });

  describe('save prompt wiring', () => {
    it('should build exact DEX save-prompt options per target and never read a stamped heightenTarget (B7-A #30 dead-byte guard)', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(14);
      mockEmptyStores();
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));

      const action = { ...makeAction(), metaCtx: { heightenTarget: 'Goblin' } };
      await handle(action, makePlayerStats(), campaignName, null);

      // B7-A #30 (S268 family sweep): the metaCtx.heightenTarget disadvantage read
      // was DELETED as dead — the lane's producer forwards a cast-flow metaCtx that
      // never carries heightenTarget — so BOTH prompts carry the identical exact
      // config with NO disadvantage key, even when a fixture stamps the dead byte.
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(
        1,
        campaignName,
        { targetName: 'Goblin', saveType: 'DEX', saveDc: 14, dcSuccess: 'none' },
      );
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(
        2,
        campaignName,
        { targetName: 'Orc', saveType: 'DEX', saveDc: 14, dcSuccess: 'none' },
      );
    });
  });

  describe('loop branch dispatch (reaches-applier smoke)', () => {
    it('should dispatch failed leg to outline and success leg to none on mixed outcomes', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(14);
      mockEmptyStores();

      let callCount = 0;
      savePrompt.createSaveListener.mockImplementation(() => {
        callCount++;
        return makeSaveListener({ success: callCount > 1 });
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Branch dispatch: Goblin (1st) fails → outlineTarget ran (the ONLY campaign
      // targetEffects writer in handle's path); Orc (2nd) saved → no write for it.
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
      const teWrites = runtimeState.setRuntimeValue.mock.calls.filter(
        ([scope, key]) => scope === 'campaign' && key === 'targetEffects'
      );
      expect(teWrites).toHaveLength(1);
      expect(teWrites[0][2]).toEqual([
        expect.objectContaining({ target: 'Goblin', effect: 'faerie_fire' }),
      ]);
      expect(result.payload.description).toContain('Faerie Fire affects 1 creature(s)');
      expect(result.payload.description).toContain('1 creature(s) saved');
    });
  });

  describe('spell attack tracking', () => {
    it('should call storeSpellLastAttack with correct params', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: true }));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName: 'TestCaster',
        spellName: 'Faerie Fire',
        saveType: 'DEX',
        saveDc: 15,
        attackScope: 'aoe',
      });
    });
  });
});
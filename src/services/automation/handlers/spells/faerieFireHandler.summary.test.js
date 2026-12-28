// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
/**
 * faerieFire TRIO lane #1909 — faerieFireSummary template + runtime-store fallbacks
 * (faerieFireHandler.js). Canonical TRIO SEAM MAP lives in faerieFireHandler.handle.test.js
 * header (#1907).
 *  - #1909 THIS FILE — owns the faerieFireSummary FULL-STRING template pins (all four
 *        branch combinations: affected±immuneNote, all-saved±immuneNote — the
 *        'immunity and advantage notes in summary' full-string pin is load-bearing:
 *        #1908 pins only the outlineTarget LOG note, never the popup summary), the
 *        runtime-store fallback legs in outlineTarget (absent AND non-array stored
 *        values for targetEffects / activeBuffs / activeConditions), the per-site
 *        addEntry .catch() exercises (isolated rejection so each console.error hit
 *        proves its own catch block — one row per log site, all six), the
 *        concentration-DC proficiency fallback threaded through faerie fire's handle
 *        (areaSpellUtils.js registerSpellConcentration: spellAbilities.saveDc missing
 *        → 8 + (proficiency||2); the proficiency-0 row is the falsy-zero leg that
 *        discriminates || from ?? — the AMF/hypnotic-pattern siblings pin
 *        undefined/4, never 0), and the hasDexImmunity NEGATIVE leg (non-DEX
 *        immunities array — the trio's only negative gate row, per #1907's seam map).
 *  - #1907 faerieFireHandler.handle.test.js — handle orchestration (selection, prompt
 *        options, immunity-gate COUNTS incl. 'dex'/'Dexterity' variants,
 *        mixed-dispatch smoke, spellNoticePopup envelope).
 *  - #1908 faerieFireHandler.save-handling.test.js — outlineTarget/recordFaerieFireSaveSuccess
 *        internals incl. te/buff row SHAPE and log envelopes (normal-path legs only;
 *        the fallback legs pinned here are its complement, per its seam map).
 *
 * Caller liveness (re-verified at source 2026-12-25 by the sibling re-maintenance):
 * dispatched via automation/index.js HANDLER_MAP (`faerie_fire: handleFaerieFire`);
 * meta from rules/features/faerieFireService.js; live te consumers: conditionEffects.js,
 * clearExpirationEffects.js ('remove_faerie_fire'), concentrationService.js
 * (clearFaerieFire), ConditionEffectBadges.jsx.
 *
 * Re-maintained 2026-12-27 (20→16 tests, consolidations only — no leg lost):
 *  - the three runtime-store fallback it.each groups (one corrupted key each, 6 tests)
 *    → ONE it.each that corrupts ALL THREE keys per run and asserts all three legs
 *    (2 tests). STRENGTHENED en route: the te/buffs legs now pin the EXACT rebuilt
 *    bucket ([one row]) instead of arrayContaining — a spread-junk refactor
 *    ([...'not-an-array']) would slip past arrayContaining but fails the exact pin;
 *    the non-array rows keep their crash teeth (a removed Array.isArray guard makes
 *    handle() reject on .findIndex/.filter against a string).
 *  - the two concentration-DC tests → one it.each (proficiency 3 → 11; falsy 0 → 10).
 *  - stale handler line-number cites stripped from describe/label strings (the source
 *    drifted twice since 2026-12-18; the cites were already wrong at last stamp).
 *  - useRuntimeState mock now carries deleteRuntimeKey — targetEffectsBucket.js
 *    (LIVE here) imports it for the drain-to-evict branch (#1907's mock sets the same
 *    precedent); no test here empties the bucket.
 *
 * Lane patterns: exact full-string toEqual pins on the summary's own composition (empty
 * immuneNote produces a visible double/trailing space — pinned, not normalized); it.each
 * tables over fallback values; mockGetRuntimeValue router; makeSaveListener returns a
 * fresh pre-resolved promise — handle awaits its own chain, no setTimeout / vi.waitFor.
 * spellNoticePopup + areaSpellUtils run live; concentration content is asserted through
 * the mocked combatData/concentrationService/storage lanes.
 *
 * Turn-based: 'concentration' / 'Concentration, up to 1 minute' are latch strings cleared
 * at concentration/initiative/rest seams via addExpiration — never a wall-clock; no
 * timers in this file.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './faerieFireHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';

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

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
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

const soloCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster' },
    { name: 'TestCaster', gridX: 5, gridY: 10 },
  ],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

const dexImmuneCombatContext = {
  creatures: [
    { name: 'IronGolem', type: 'monster', weaknessesAndResistivities: { immunities: ['DEX'] } },
    { name: 'TestCaster', gridX: 5, gridY: 10 },
  ],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

function mockGetRuntimeValue(dispatch) {
  runtimeState.getRuntimeValue.mockImplementation((playerName, key, _cName) => dispatch(playerName, key, _cName));
}

function makeSaveListener(promiseResult, promptId) {
  return { promptId: promptId || 'faerie-prompt', promise: Promise.resolve(promiseResult) };
}

function setupFailedSaveMock() {
  damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
  savePrompt.buildSaveDc.mockReturnValue(15);
  mockGetRuntimeValue((playerName, key) => {
    if (key === 'targetEffects') return [];
    if (key === 'activeBuffs') return [];
    if (key === 'activeConditions') return [];
    return null;
  });
  savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));
}

// Runs handle() over `combat` with every non-immune target saving `success`,
// returning the popup result so faerieFireSummary's exact composition can be pinned.
async function runSummary({ combat = baseCombatContext, success = false } = {}) {
  damageUtils.getCombatContext.mockResolvedValue(combat);
  savePrompt.buildSaveDc.mockReturnValue(15);
  mockGetRuntimeValue((playerName, key) => {
    if (key === 'targetEffects') return [];
    if (key === 'activeBuffs') return [];
    if (key === 'activeConditions') return [];
    return null;
  });
  savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success }));
  return handle(makeAction(), makePlayerStats(), campaignName, null);
}

describe('faerieFireHandler.summary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('faerieFireSummary full-string templates', () => {
    it('should pin the full affected-branch summary with immunity and advantage notes', async () => {
      const result = await runSummary();

      // Full-string own-composition pin (the note pin shed by #1908): affected count,
      // results.join(' ') list, saved count, OMITTED immune note (note the double space
      // before 'Affected' — empty immuneNote is part of the template), advantage tail.
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Faerie Fire');
      expect(result.payload.description).toBe(
        'Faerie Fire affects 2 creature(s). Goblin is outlined. Orc is outlined. ' +
        '0 creature(s) saved.  Affected creatures shed Dim Light in a 10-foot radius, ' +
        'are immune to the Invisible condition, and attack rolls against them have Advantage.'
      );
    });

    it('should include immune count in summary when some are immune', async () => {
      // IronGolem immune (no prompt), Goblin fails: results join keeps the immune
      // entry ahead of the outlined entry; immune note embedded before the advantage tail.
      const result = await runSummary({
        combat: {
          ...baseCombatContext,
          creatures: [
            { name: 'IronGolem', type: 'monster', weaknessesAndResistivities: { immunities: ['DEX'] } },
            { name: 'Goblin', type: 'monster' },
            { name: 'TestCaster', gridX: 5, gridY: 10 },
          ],
        },
      });

      expect(result.payload.description).toBe(
        'Faerie Fire affects 1 creature(s). IronGolem is immune. Goblin is outlined. ' +
        '0 creature(s) saved. 1 creature(s) immune. Affected creatures shed Dim Light ' +
        'in a 10-foot radius, are immune to the Invisible condition, and attack rolls ' +
        'against them have Advantage.'
      );
    });

    it('should generate summary when no creatures affected (all saved)', async () => {
      const result = await runSummary({ success: true });

      // Second branch; trailing space from the empty immune note is template-faithful.
      expect(result.payload.description).toBe(
        'No creatures affected by Faerie Fire. 2 creature(s) saved. '
      );
    });

    it('should append the immune note to the all-saved branch when targets are immune', async () => {
      const result = await runSummary({
        combat: {
          ...baseCombatContext,
          creatures: [
            { name: 'IronGolem', type: 'monster', weaknessesAndResistivities: { immunities: ['DEX'] } },
            { name: 'Goblin', type: 'monster' },
            { name: 'TestCaster', gridX: 5, gridY: 10 },
          ],
        },
        success: true,
      });

      expect(result.payload.description).toBe(
        'No creatures affected by Faerie Fire. 1 creature(s) saved. 1 creature(s) immune.'
      );
    });
  });

  describe('runtime-store fallbacks in outlineTarget (absent / non-array stored values)', () => {
    // One run corrupts ALL THREE stored keys, so each row exercises every guard site
    // (te rebuild, buffs rebuild, conditions no-write). Row-shape pins stay #1908's
    // lane; pinned here is the FALLBACK behavior: exactly the fresh rows, no junk.
    it.each([
      ['null', null],
      ['a non-array string', 'not-an-array'],
    ])('should rebuild the targetEffects and activeBuffs writes from %s and skip the conditions write', async (_label, value) => {
      setupFailedSaveMock();
      mockGetRuntimeValue((playerName, key) => {
        if (key === 'targetEffects') return value;
        if (key === 'activeBuffs') return value;
        if (key === 'activeConditions') return value;
        return null;
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Exact single-row buckets: a spread-junk refactor ([...'not-an-array']) keeps
      // arrayContaining green but fails here; a removed Array.isArray guard crashes
      // handle() on .findIndex/.filter against a string, failing the await.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [expect.objectContaining({ target: 'Goblin', effect: 'faerie_fire' })],
        campaignName,
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin',
        'activeBuffs',
        [expect.objectContaining({ name: 'Faerie Fire' })],
        campaignName,
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        'Goblin',
        'activeConditions',
        expect.any(Array),
        campaignName,
      );
    });
  });

  describe('concentration DC refusal on a corrupt row (areaSpellUtils registerSpellConcentration — Class A, gated item 2)', () => {
    // The retired `|| 8 + (proficiency || 2)` tail FABRICATED 11 (prof 3) / 10
    // (falsy prof 0 → `|| 2`) on a row with no cached saveDc. The builder
    // caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only → loud refusal, ZERO stamp.
    it.each([
      ['proficiency 3 (the tail fabricated 11)', { proficiency: 3 }],
      ['falsy proficiency 0 (the tail fabricated 10 via `|| 2`)', { proficiency: 0 }],
    ])('refuses to stamp a fabricated concentration DC — %s', async (_label, stats) => {
      const summary = { creatures: [{ name: 'TestCaster' }, { name: 'Goblin' }] };
      combatData.getCombatSummary.mockReturnValue(summary);
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: true }));
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const playerStats = makePlayerStats({ spellAbilities: undefined, ...stats });
        await handle(makeAction(), playerStats, campaignName, null);

        expect(concentrationService.addConcentration).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('addEntry .catch() error handling per log site', () => {
    // Each row rejects ONLY its own addEntry call, so exactly one console.error hit
    // proves that specific catch block is wired — one row per addEntry .catch site in
    // faerieFireHandler.js (immune log, cast log, save-failure, condition-applied,
    // invisible-removal, save-success).
    const catchSites = [
      {
        label: 'immune-creature ability_use log',
        combat: dexImmuneCombatContext,
        success: false,
        conditions: [],
        reject: e => e.type === 'ability_use',
      },
      {
        label: 'cast ability_use prompt log',
        combat: soloCombatContext,
        success: false,
        conditions: [],
        reject: e => e.type === 'ability_use' && !!e.promptId,
      },
      {
        label: 'save_result success log',
        combat: soloCombatContext,
        success: true,
        conditions: [],
        reject: e => e.type === 'save_result' && e.success === true,
      },
      {
        label: 'Invisible removal condition log',
        combat: soloCombatContext,
        success: false,
        conditions: ['invisible'],
        reject: e => e.type === 'condition' && e.action === 'removed',
      },
      {
        label: 'condition applied log',
        combat: soloCombatContext,
        success: false,
        conditions: [],
        reject: e => e.type === 'condition' && e.action === 'applied',
      },
      {
        label: 'save_result failure log',
        combat: soloCombatContext,
        success: false,
        conditions: [],
        reject: e => e.type === 'save_result' && e.success === false,
      },
    ];

    it.each(catchSites)('should exercise the catch of the $label', async ({ combat, success, conditions, reject }) => {
      damageUtils.getCombatContext.mockResolvedValue(combat);
      savePrompt.buildSaveDc.mockReturnValue(15);
      mockGetRuntimeValue((playerName, key) => {
        if (key === 'targetEffects') return [];
        if (key === 'activeBuffs') return [];
        if (key === 'activeConditions') return conditions;
        return null;
      });
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success }));
      addEntry.mockImplementation((cn, entry) =>
        reject(entry) ? Promise.reject(new Error('log error')) : Promise.resolve()
      );

      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(consoleSpy).toHaveBeenCalledTimes(1);
      expect(consoleSpy).toHaveBeenCalledWith('[faerieFire] Error:', expect.any(Error));
      consoleSpy.mockRestore();
    });
  });

  describe('input fallbacks and immunity-gate negative leg', () => {
    it('should fall back to an empty automation object and build the DC from player stats', async () => {
      damageUtils.getCombatContext.mockResolvedValue(soloCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(10);
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: true }));

      const playerStats = makePlayerStats({ proficiency: 0, abilities: [] });
      const result = await handle({ name: 'Faerie Fire', automation: null }, playerStats, campaignName, null);

      expect(result.type).toBe('popup');
      expect(savePrompt.buildSaveDc).toHaveBeenCalledWith({}, playerStats);
    });

    it('should process creature with non-DEX immunities array normally', async () => {
      // Trio's ONLY negative leg of hasDexImmunity: siblings pin positive DEX/'dex'/
      // 'Dexterity' or no-immunity creatures — none pin a non-empty non-DEX array.
      const combatWithOtherImmunities = {
        ...baseCombatContext,
        creatures: [
          { name: 'Goblin', type: 'monster', weaknessesAndResistivities: { immunities: ['fire'] } },
          { name: 'TestCaster', gridX: 5, gridY: 10 },
        ],
      };
      damageUtils.getCombatContext.mockResolvedValue(combatWithOtherImmunities);
      savePrompt.buildSaveDc.mockReturnValue(14);
      mockGetRuntimeValue((playerName, key) => {
        if (key === 'targetEffects') return [];
        if (key === 'activeBuffs') return [];
        if (key === 'activeConditions') return [];
        return null;
      });
      savePrompt.createSaveListener.mockReturnValue(makeSaveListener({ success: false }));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ targetName: 'Goblin' }),
      );
      expect(result.payload.description).toContain('Goblin is outlined.');
    });
  });
});
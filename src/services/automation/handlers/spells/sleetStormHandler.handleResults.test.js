// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// ── sleetStormHandler.handleResults seam (shared subject: sleetStormHandler.js) ──
// Lane: handle()'s outcome reporting — storeSpellLastAttack (canonical
//   positive pin for the quartet; siblings pin only its negative case),
//   per-target ability_use entries (listener promptId forwarding), the
//   handle()-body SUCCESS block (addTargetResult + save_result success —
//   canonical home #1962, handed off from #1961), addEntry rejection
//   resilience, summary-popup prose (full-string own-composition pins),
//   mixed multi-target tallies, and the S297 ruleset-conditional outcome
//   prose (owner ruling 2026-12-23).
// Siblings (quartet split): .handle.test.js (#1961 — cast-time application
//   internals: applySleetStormProneTarget census, tracking write, duration
//   parsing, concentration registration), .test.js (#1963 — early returns,
//   target selection, save-prompt shape, isProneImmune), .areaSave.test.js
//   (processSleetStormAreaSave — the IDENTICAL save_result/addTargetResult
//   success strings there are pinned against that foreign lane, never
//   absorbed here), .cast-immunity.test.js (cast-time immunity gate).
// Ruleset idiom: fixtures carry NO rules byte, so every pin here pins the
//   ABSENT-rules ⇒ 5e-default (rulesFactory.js:27 idiom) with the 2014
//   book-true PRONE-ONLY faces (the SRD's DEX failure = "it falls prone";
//   the turn-start CON leg owns the loss). The 2024 fold faces have their
//   own test below.
// PROSE FLAG (pinned as-is, contract preservation): the summary hardcodes
//   'Sleet Storm' (sleetStormHandler.js:263-265) even when action.name
//   differs — the popup name field forwards action.name.
// Full-string pin basis: resolveSelectedSpellTargets (areaSpellUtils.js)
//   PRESERVES cs.creatures order, so an unselected cast targets
//   [Goblin, Orc, TestWizard] — including the caster itself (RAW quirk,
//   pinned honestly, not sanitized).
// Turn-based: zero timers — every captured save promise resolves immediately.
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
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../combat/automation/automationImmunities.js', () => ({
  playerIsImmuneToCondition: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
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

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn().mockResolvedValue({}),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './sleetStormHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'test-map';
const casterName = 'TestWizard';

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    spellAbilities: { saveDc: 15 },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Sleet Storm',
    automation: {
      type: 'sleet_storm',
      saveType: 'DEX',
      saveDc: 15,
      ...automation,
    },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
    { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
    { name: casterName, type: 'player', gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

function failSaveListener() {
  return {
    promptId: 'sleet-prompt',
    promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
  };
}

function successSaveListener() {
  return {
    promptId: 'sleet-prompt',
    promise: Promise.resolve({ success: true, roll: 14, total: 14 }),
  };
}

function setupCast(listener = failSaveListener()) {
  damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
  savePrompt.buildSaveDc.mockReturnValue(15);
  combatData.getCombatSummary.mockReturnValue({});
  savePrompt.createSaveListener.mockReturnValue(listener);
}

function castOn(targets, automation = {}, stats = makePlayerStats()) {
  return handle(
    { ...makeAction(automation), metaCtx: { targets } },
    stats,
    campaignName,
    mapName,
  );
}

function abilityEntries() {
  return logService.addEntry.mock.calls.filter((c) => c[1].type === 'ability_use');
}

function saveResultEntries() {
  return logService.addEntry.mock.calls.filter((c) => c[1].type === 'save_result');
}

// ── Tests: handle — storeSpellLastAttack, log entries, summary ─

describe('sleetStormHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations — reset the floating-promise mocks
    // explicitly so an unconsumed Once-queue can never leak into the next test.
    logService.addEntry.mockReset().mockResolvedValue({});
    damageRollback.addTargetResult.mockReset().mockResolvedValue({});
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
  });

  describe('storeSpellLastAttack', () => {
    it('calls storeSpellLastAttack with correct parameters', async () => {
      setupCast(successSaveListener());

      await castOn(['Goblin']);

      expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName,
        spellName: 'Sleet Storm',
        saveType: 'DEX',
        saveDc: 15,
        attackScope: 'aoe',
      });
    });
  });

  describe('ability_use log entries', () => {
    it('posts one entry per target with the listener promptId forwarded', async () => {
      // Distinctive promptId (≠ the helper's) — the full-shape pin below
      // proves the entry forwards the LISTENER's value, not a hardcoded one.
      setupCast({
        promptId: 'sleet-fwd-check',
        promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
      });

      // No metaCtx → resolveSelectedSpellTargets hits ALL creatures in
      // context order, caster included (header quirk note).
      await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      const entries = abilityEntries();
      expect(entries.length).toBe(3);
      // S297: absent rules ⇒ the 5e default — the 2014 face states Prone only.
      expect(entries.map((c) => c[1].description)).toEqual([
        'TestWizard casts Sleet Storm! Goblin must make a DEX save (DC 15) or become Prone.',
        'TestWizard casts Sleet Storm! Orc must make a DEX save (DC 15) or become Prone.',
        'TestWizard casts Sleet Storm! TestWizard must make a DEX save (DC 15) or become Prone.',
      ]);
      // Exact full entry shape (abilityName = action.name).
      expect(entries[0][1]).toEqual({
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Sleet Storm',
        description: 'TestWizard casts Sleet Storm! Goblin must make a DEX save (DC 15) or become Prone.',
        promptId: 'sleet-fwd-check',
      });
    });
  });

  describe('summary popup — own-composition full strings', () => {
    it('reports affected creature count when some fail', async () => {
      setupCast(failSaveListener());

      const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sleet Storm',
          // S297: absent rules ⇒ 5e default — the 2014 face states Prone only.
          description: 'Sleet Storm affects 3 creature(s). Goblin is Prone. Orc is Prone. TestWizard is Prone. 0 creature(s) saved. Affected creatures are Prone.',
        },
      });
    });

    it('reports mixed results: tally, roll-free normalization, per-target rows in order', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      combatData.getCombatSummary.mockReturnValue({});
      // Per-target queue by call order: Goblin saves (roll-free), Orc +
      // caster fail.
      let callCount = 0;
      savePrompt.createSaveListener.mockImplementation(() => {
        callCount++;
        return {
          promptId: 'sleet-prompt',
          promise: Promise.resolve({ success: callCount === 1 }),
        };
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

      expect(result.payload.description).toBe(
        'Sleet Storm affects 2 creature(s). Orc is Prone. TestWizard is Prone. 1 creature(s) saved. Affected creatures are Prone.',
      );
      // One addTargetResult per target; the roll-free success normalizes
      // via ?? 0 (sleetStormHandler.js:241-242).
      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(3);
      expect(damageRollback.addTargetResult).toHaveBeenNthCalledWith(1, campaignName, {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: 0,
        total: 0,
        conditions: [],
        appliedDamage: 0,
      });
      // One save_result row per target, in target order.
      expect(saveResultEntries().map((c) => c[1].success)).toEqual([true, false, false]);
    });

    it('all-save: no-affect summary; name field forwards action.name while the prose keeps its hardcoded "Sleet Storm"', async () => {
      setupCast(successSaveListener());

      const result = await handle(
        { name: 'Custom Sleet Storm', automation: makeAction().automation },
        makePlayerStats(),
        campaignName,
        mapName,
      );

      // name field is action.name (forwarded); the summary PROSE keeps its
      // hardcoded 'Sleet Storm' (:263-265 — prose flag in header, contract pin).
      expect(result.payload.name).toBe('Custom Sleet Storm');
      expect(result.payload.description).toBe(
        'No creatures affected by Sleet Storm. 3 creature(s) saved.',
      );
    });

    // S297: the 2024 fold's faces — the 2024 text ("must succeed on a
    // Dexterity saving throw or have the Prone condition and lose
    // Concentration") states the loss on BOTH the prompt and the summary;
    // the cast-lane break block rides the same discriminant (pinned in
    // .handle.test.js).
    it('2024 ruleset: the prompt + summary faces state the folded book outcome', async () => {
      setupCast(failSaveListener());

      const result = await castOn(['Goblin'], {}, makePlayerStats({ rules: '2024' }));

      expect(abilityEntries()[0][1].description).toBe(
        'TestWizard casts Sleet Storm! Goblin must make a DEX save (DC 15) or become Prone and lose Concentration.',
      );
      expect(result.payload.description).toBe(
        'Sleet Storm affects 1 creature(s). Goblin is Prone and loses Concentration. 0 creature(s) saved. Affected creatures are Prone and lose Concentration.',
      );
    });
  });

  describe('success-path reporting (canonical home #1962, handed off from #1961)', () => {
    it('calls addTargetResult with success', async () => {
      setupCast(successSaveListener());

      await castOn(['Goblin']);

      // handle()-body success block; the area-save lane's identical shape is
      // pinned in .areaSave against processSleetStormAreaSave — never merged
      // here. Roll/total pass through verbatim (the ?? 0 normalization is
      // pinned by the mixed-results test above).
      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: 14,
        total: 14,
        conditions: [],
        appliedDamage: 0,
      });
    });

    it('posts save_result entry with success=true', async () => {
      setupCast(successSaveListener());

      await castOn(['Goblin']);

      const entries = saveResultEntries();
      expect(entries.length).toBe(1);
      expect(entries[0][1]).toEqual({
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-sleet-storm',
        targetName: 'Goblin',
        saveDc: 15,
        saveType: 'DEX',
        success: true,
        description: 'Goblin succeeded on DEX save against Sleet Storm.',
      });
    });

    it('handles addEntry rejection in successful save path', async () => {
      setupCast(successSaveListener());
      // Once-queue by call site: #1 ability_use resolves, #2 the
      // save_result success entry rejects.
      logService.addEntry
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(new Error('save_result log error'));
      const consoleError = vi.spyOn(console, 'error').mockReturnValue();

      const result = await castOn(['Goblin']);

      expect(result.type).toBe('popup');
      expect(consoleError).toHaveBeenCalledTimes(1);
      // handle()-body tag — distinct from the areaSave lane's
      // '[sleetStormAreaSave] Error:' fallback.
      expect(consoleError).toHaveBeenCalledWith('[sleetStorm] Error:', expect.any(Error));
      // The awaited addTargetResult completed before/independent of the
      // rejected log — reporting continues, popup still returned.
      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(1);
      consoleError.mockRestore();
    });
  });
});
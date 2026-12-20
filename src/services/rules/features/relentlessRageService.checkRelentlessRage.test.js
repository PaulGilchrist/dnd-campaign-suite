// @maintained-by-ai 2026-12-12
//
// CHECK lane: pins ONLY the pre-prompt gate of checkRelentlessRage() — the
// zero-HP interceptor registered in applyDamage.js ZERO_HP_INTERCEPTORS. The
// predicate finds the feature's automation row, gates on an exact "Rage"
// activeBuffs entry, derives saveDc from the relentlessRageUses latch (canon
// +5/use per the disk text), requests the save prompt via createSaveListener,
// logs the trigger, and returns the {intercepted}/{awaitingSave} bytes —
// WITHOUT writing any state.
//
// LATCH PAIR: this predicate is the READER of 'relentlessRageUses' (key via
// the shared getRuntimeUsesKey helper); the WRITER (increment after save
// resolution, consume-even-on-fail) is pinned by the saveResults lane
// (relentlessRageService.saveResults.test.js 'increments uses after save').
// Refuse-vs-consume: a refused check performs zero writes — pinned here.
// Rest-seam reset of the uses latch is owned by the rest lanes (disk-canon
// recharge 'short_or_long_rest'; no clock here).
//
// DISK CANON: the ladder rows drive a fixture tied to the REAL classes.json
// automation (both rulesets) so it cannot drift from disk. The #1399
// per-ruleset healExpression divergence (5e drop-to-1 ↔ 2024
// 2×Barbarian-level) is pinned here as description-text↔expression pairing
// plus the non-heal-key identity tripwire; the VALUES are driven end-to-end
// by the helpers lane (relentlessRageService.helpers.test.js '#1399 disk
// law, both rulesets') — not re-pinned here.
//
// LANE BOUNDARIES: save-result resolution, death-save slot machine,
// heal-expression evaluation, addEntry-rejection resilience, and
// save-dismissed hygiene belong to the sibling saveResults / deathSaves /
// helpers / errors / save-dismissed lanes; the interception RETURN contract
// at the dispatcher belongs to applyDamage.relentlessRage.test.js.
//
// The strict argument-keyed store fake below THROWS on any key the predicate
// must never read (retired keys such as 'ragePoints' die here).

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { guid: vi.fn(() => 'test-guid-123') },
}));

// ── Imports ────────────────────────────────────────────────────

import { checkRelentlessRage } from './relentlessRageService.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../ui/logService.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import classes2024 from '../../../../public/data/2024/classes.json';
import classes5e from '../../../../public/data/classes.json';

const campaignName = 'test-campaign';
const CREATURE = { name: 'TestBarbarian', currentHp: 0 };

// Ladder fixture; its saveType/saveDc/dcScaling are tied to the real disk
// rows by the disk-canon test at the bottom of this file.
const CANON_AUTOMATION = {
  type: 'reaction_save_heal',
  saveType: 'CON',
  saveDc: 10,
  dcScaling: 5,
  healExpression: '2 * barbarian_level',
};

function makePlayerComputed(automation = CANON_AUTOMATION) {
  // allFeatures is the ONLY shape the check lane reads; level/class belong
  // to save-result heal evaluation (helpers/saveResults lanes).
  return { name: 'TestBarbarian', allFeatures: [{ name: 'Relentless Rage', automation }] };
}

// Strict argument-keyed store fake: throws on any key the predicate must
// never read (retired keys such as 'ragePoints' die here).
function seedRuntime({ activeBuffs, uses }) {
  runtimeState.getRuntimeValue.mockImplementation((characterKey, key) => {
    if (key === 'activeBuffs') return activeBuffs;
    if (key === 'relentlessRageUses') return uses;
    throw new Error(`unexpected getRuntimeValue("${characterKey}", "${key}")`);
  });
}

function reseed(automation, { activeBuffs = [{ name: 'Rage' }], uses = 0 } = {}) {
  runtimeState.getRuntimeValue.mockReset();
  runtimeState.setRuntimeValue.mockReset();
  logService.addEntry.mockReset();
  createSaveListener.mockReset();
  createSaveListener.mockReturnValue({ promptId: 'prompt-123' });
  logService.addEntry.mockResolvedValue({});
  seedRuntime({ activeBuffs, uses });
  return makePlayerComputed(automation ?? CANON_AUTOMATION);
}

function expectRefused(result) {
  expect(result).toEqual({ intercepted: false });
  expect(createSaveListener).not.toHaveBeenCalled();
  expect(logService.addEntry).not.toHaveBeenCalled();
  expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
}

// ── Tests ──────────────────────────────────────────────────────

describe('relentlessRageService.checkRelentlessRage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    createSaveListener.mockReturnValue({ promptId: 'prompt-123' });
    logService.addEntry.mockResolvedValue({});
  });

  it('refuses malformed feature input with {intercepted:false}, zero runtime reads and zero side effects', () => {
    // One row per distinct guard face: optional-chain/nullish, non-array,
    // empty list, nameless feature, matched name without automation, and
    // null-entry deref + near-miss names (kills contains-style matching).
    const computedRows = [
      undefined,
      { allFeatures: 'invalid' },
      { allFeatures: [] },
      { allFeatures: [{}] },
      { allFeatures: [{ name: 'Relentless Rage' }] },
      { allFeatures: [{ name: 'Rage' }, null, { name: 'Relentless Fury' }] },
    ];
    for (const computed of computedRows) {
      reseed(CANON_AUTOMATION);
      const result = checkRelentlessRage(CREATURE, computed, campaignName);
      expectRefused(result);
      // The feature gate fails BEFORE any store interaction.
      expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
    }
  });

  it('refuses when Rage is not exactly active — empty/missing/substring/case bait never prompt, log, or write', () => {
    for (const activeBuffs of [[], null, [{ name: 'Endless Rage' }], [{ name: 'rage' }]]) {
      reseed(CANON_AUTOMATION, { activeBuffs });
      expectRefused(checkRelentlessRage(CREATURE, makePlayerComputed(), campaignName));
    }
  });

  it('intercepts canonical drop-to-0: awaitingSave bytes, reader-only latch, full prompt + trigger-log contract', () => {
    reseed(CANON_AUTOMATION);
    const result = checkRelentlessRage(CREATURE, makePlayerComputed(), campaignName);

    expect(result).toEqual({ intercepted: true, awaitingSave: true });
    // Reader-only contract: the predicate never writes — the uses increment
    // is the saveResults lane's writer pin.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'TestBarbarian',
      saveType: 'CON',
      saveDc: 10,
    });
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestBarbarian',
      abilityName: 'Relentless Rage',
      description: 'Relentless Rage triggered — TestBarbarian must make CON save (DC 10)',
      source: 'Relentless Rage',
      promptId: 'prompt-123',
    });
  });

  it('escalates saveDc by canon +5 per prior use (null latch reads 0) and mirrors the DC in the log line', () => {
    // Disk text: "Each time you use this feature after the first, the DC
    // increases by 5." uses null -> 0 via `?? 0` (rest-reset latch state;
    // the real store returns null for a missing key).
    for (const [uses, expectedDc] of [[0, 10], [1, 15], [2, 20], [3, 25], [null, 10]]) {
      reseed(CANON_AUTOMATION, { uses });
      const result = checkRelentlessRage(CREATURE, makePlayerComputed(), campaignName);

      expect(result).toEqual({ intercepted: true, awaitingSave: true });
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'TestBarbarian',
        saveType: 'CON',
        saveDc: expectedDc,
      });
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestBarbarian',
        abilityName: 'Relentless Rage',
        description: `Relentless Rage triggered — TestBarbarian must make CON save (DC ${expectedDc})`,
        source: 'Relentless Rage',
        promptId: 'prompt-123',
      });
    }
  });

  it('defaults falsy automation keys via || and honors custom saveType/saveDc overrides', () => {
    const rows = [
      // Falsy-triple bait: 0/null fall through the `||` guards to the
      // defaults — NOT a 0-DC prompt; null dcScaling stays flat at uses=1.
      [{ saveType: 'CON', saveDc: 10 }, { saveType: null, saveDc: 0, dcScaling: null }, 1],
      // Custom values pass through untouched; absent dcScaling -> flat at uses=1.
      [{ saveType: 'WIS', saveDc: 12 }, { saveType: 'WIS', saveDc: 12 }, 1],
    ];
    for (const [expected, automation, uses] of rows) {
      reseed(automation, { uses });
      checkRelentlessRage(CREATURE, makePlayerComputed(automation), campaignName);
      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'TestBarbarian',
        saveType: expected.saveType,
        saveDc: expected.saveDc,
      });
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestBarbarian',
        abilityName: 'Relentless Rage',
        description: `Relentless Rage triggered — TestBarbarian must make ${expected.saveType} save (DC ${expected.saveDc})`,
        source: 'Relentless Rage',
        promptId: 'prompt-123',
      });
    }
  });

  it('disk canon: both ruleset lv11 rows declare the ladder inputs (CON, DC 10, +5/use) and differ ONLY in healExpression — #1399 text↔expression pairing', () => {
    const diskRows = [classes5e, classes2024].map(data =>
      data.find(c => c.name === 'Barbarian').class_levels[10].features
        .find(f => f.name === 'Relentless Rage')
    );
    const [row5e, row2024] = diskRows;
    const { healExpression: hp5e, ...rest5e } = row5e.automation;
    const { healExpression: hp24, ...rest24 } = row2024.automation;

    // Tripwire: every automation key EXCEPT healExpression stays identical
    // across rulesets, and the rows genuinely differ on it.
    expect(rest5e).toEqual(rest24);
    expect(hp5e).not.toBe(hp24);

    // #1399 pairing: each row's description carries ITS OWN ruleset's
    // healing law — the 5e PHB text "you drop to 1 hit point instead" and
    // the 2024 "twice your Barbarian level". A re-fabrication of either
    // row (2024 formula under 5e text was the original #1399 bug) fails
    // here at the data law; the expression VALUES are driven end-to-end
    // (committed currentHp) by the helpers lane.
    expect(row5e.description).toContain('you drop to 1 hit point instead');
    expect(row2024.description).toContain('twice your Barbarian level');

    // Ladder tie: the inputs this lane's DC math consumes are the
    // disk-declared canon — the fixture rows above cannot drift from disk.
    for (const row of diskRows) {
      const { saveType, saveDc, dcScaling } = row.automation;
      expect({ saveType, saveDc, dcScaling }).toEqual({ saveType: 'CON', saveDc: 10, dcScaling: 5 });
    }
  });

  it('golden: a missing creature throws TypeError — fail-loud by design, the interceptor chain always supplies one', () => {
    // Unguarded creature.name deref: the applyDamage interceptor chain
    // always supplies a creature, so no guard exists and none shall be
    // added silently (no-fallbacks law).
    reseed(CANON_AUTOMATION);
    expect(() => checkRelentlessRage(undefined, makePlayerComputed(), campaignName)).toThrow(TypeError);
  });

  it('corrupt latch refuses BEFORE the DC scaling — no prompt (no NaN DC), no trigger row, zero writes, one defect-naming console.error (fence R)', () => {
    // fixpass#842 NaN-GATE TIER-2 FENCE R lane 1: 'abc' under the monster
    // bucket coerces to NaN through Number('abc' ?? 0) — saveDc would be
    // baseDc + NaN × scaling = a FABRICATED NaN DC reaching the prompt, and
    // the save-result commit would write NaN+1 (wiping the escalation
    // ladder). The bare guard (the ?? 0 default leg is the provably finite
    // literal — non-finite can ONLY be a corrupt stored bucket) refuses with
    // {intercepted:false} BEFORE the DC scaling. The strict store fake still
    // answers only activeBuffs/relentlessRageUses, so a refusal that touched
    // any other key dies here.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const uses of ['abc', {}, Infinity]) {
      reseed(CANON_AUTOMATION, { uses });
      errSpy.mockClear();
      const result = checkRelentlessRage(CREATURE, makePlayerComputed(), campaignName);
      expectRefused(result); // {intercepted:false} + no prompt + no log row + zero writes
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0][0]).toContain('relentlessRageUses');
      expect(errSpy.mock.calls[0][0]).toContain('not a finite number');
      expect(errSpy.mock.calls[0].slice(1)).toEqual(['TestBarbarian', uses]);
    }
    errSpy.mockRestore();
  });

  it('absent latch (fresh store, key never written) keeps the rules-true 0 baseline — base-DC prompt flows, reader-only (fence R)', () => {
    // The ?? 0 default leg is provably finite — the bare guard must NOT
    // brick the fresh path. seedRuntime directly (reseed()'s uses default
    // would mask the absent-key face): undefined → Number(undefined ?? 0)
    // = 0 → DC 10, prompt fires, latch untouched (reader-only contract;
    // the writer pin lives in the saveResults lane).
    reseed(CANON_AUTOMATION);
    seedRuntime({ activeBuffs: [{ name: 'Rage' }], uses: undefined });
    const result = checkRelentlessRage(CREATURE, makePlayerComputed(), campaignName);

    expect(result).toEqual({ intercepted: true, awaitingSave: true });
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'TestBarbarian',
      saveType: 'CON',
      saveDc: 10, // the 0 baseline flows — NOT a NaN DC
    });
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});
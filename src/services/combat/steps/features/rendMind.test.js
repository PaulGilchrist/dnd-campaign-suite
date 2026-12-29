// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 09:19:29
/**
 * Step-lane unit: steps/features/rendMind.js (Soulknife 17 Rend Mind — the
 * Psychic Blade sneak-attack rider: failed WIS save → Stunned, once per long
 * rest). Owns the step handler internals: the rendMind passive lookup
 * (attack_rider + psychic_blade_sneak_attack_hit + saveType), the
 * '_RendMind_Used' once-per-long-rest latch (CLA-293 — re-arm via
 * LONG_REST_RESOURCES, NOT this file), the save-DC resolver (8 + DEX mod + PB,
 * the app's authored formula — book semantics out of scope), the save prompt
 * + latch + Stunned + ability_use row write order, and the exact log bytes
 * (app logging mandate).
 *
 * Family map (steps/features/): no sibling test touches rendMind. The
 * pipeline-dispatch view of the same rider lives in
 * useAttackDamageResolution.classFeatures.test.js ("Rend Mind (Soulknife
 * level 17 — no step test, seam is sole coverage)") and is NOT duplicated
 * here; that header's "no step test" claim is retired by this file.
 *
 * Class-A no-fallback conversion (DC-fabrication family — the landed shape
 * MIRRORED, not re-derived): resolveEnergyRedirectionSaveDc
 * (reactionDamageHandler.js) / resolveToppleSaveDc (useCharActionsCleave.js)
 * direct-row inspection. The retired `dex?.bonus || 0` + `proficiency || 0`
 * tails laundered a corrupt/missing DEX row or PB to a fabricated +0 (a LOWER
 * save DC). Refusal face = this lane's pass-through ({ data: prevData }) with
 * ONE loud console.error — zero writes (no prompt, no latch — the
 * once-per-long-rest latch is NEVER consumed by a data-error refusal, a
 * healthy retry may still fire), no condition, no row, NO refusal-log row
 * (refusalLog.js W13-A: developer-only data-hole guards stay console-only).
 * No popup: zero feature modules return { popup } to the featureRiders loop —
 * the console-only data-hole idiom (assassinate/tavernBrawlerPush/
 * eldritchStrikes) is the established refusal surface; the "Nothing was
 * spent." popup copy is the automation-handler lane's, not this lane's.
 *
 * Mock audit: all 5 mocked modules are live imports of the source (verified,
 * no dead mocks). Healthy pins FIRST (author-one-first): valid row → DC
 * resolves 8+DEX+PB, prompt fires with the exact tuple, latch sets, failed
 * save applies Stunned via the shared condition lane, exact ability_use row;
 * successful save, latch-set pass-through, and passive-absent pass-through
 * pinned as the pre-existing contract. Then the corrupt-row regressions.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks (all imported by rendMind.js — verified, no dead mocks) ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../conditions/conditionSaveService.js', () => ({
  addCondition: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { rendMind } from './rendMind.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { createSaveListener } from '../../../automation/common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { addCondition } from '../../conditions/conditionSaveService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

// ── Fixtures ─────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const PLAYER = 'SoulknifeSam';
const TARGET = 'Goblin 1';
const LATCH = '_RendMind_Used';
const PREV_DATA = { formula: '1d8+3', total: 7, rolls: [4] };
const CS = { creatures: [{ name: PLAYER }, { name: TARGET }] };

// Faithful to the Soulknife 17 collector row (public/data/2024/classes.json
// "psychic_blade_sneak_attack_hit"): the handler's find predicate reads
// type/trigger/saveType only.
const REND_MIND_PASSIVE = {
  type: 'attack_rider',
  trigger: 'psychic_blade_sneak_attack_hit',
  saveType: 'WIS',
  name: 'Rend Mind',
  condition: 'stunned',
  duration: '1_minute',
  repeatingSave: true,
};

const SAVE_FAIL = { success: false, total: 5, roll: 5, saveBonus: 0 };
const SAVE_SUCCESS = { success: true, total: 18, roll: 13, saveBonus: 5 };

function makeStats(overrides = {}) {
  return {
    name: PLAYER,
    proficiency: 3,
    abilities: [
      { name: 'Strength', bonus: 1 },
      { name: 'Dexterity', bonus: 3 },
      { name: 'Constitution', bonus: 2 },
      { name: 'Intelligence', bonus: 0 },
      { name: 'Wisdom', bonus: 1 },
      { name: 'Charisma', bonus: 0 },
    ],
    automation: { actions: [], passives: [REND_MIND_PASSIVE] },
    ...overrides,
  };
}

function makeCtx(playerStats = makeStats(), overrides = {}) {
  return {
    campaignName: CAMPAIGN,
    playerStats,
    attack: { name: 'Psychic Blade' },
    effectiveSneakDice: 2,
    targetName: TARGET,
    ...overrides,
  };
}

// Campaign/character-faithful store stub (tavernBrawlerPush.test.js idiom):
// any read off the correct lane returns a loud decoy so a wrong-campaign read
// fails assertions. The handler's ONLY store read is the latch.
function stubStore(map = {}) {
  getRuntimeValue.mockImplementation((character, key, campaign) => {
    if (campaign !== CAMPAIGN) return { attackName: 'DECOY-WRONG-CAMPAIGN' };
    return map[`${character}.${key}`] ?? null;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  stubStore();
  setRuntimeValue.mockResolvedValue(undefined);
  getCombatContext.mockResolvedValue(CS);
  createSaveListener.mockReturnValue({ promise: Promise.resolve(SAVE_FAIL) });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── handler: healthy faces (author-one-first pins) ───────────────

describe('rendMind.handler — healthy faces', () => {
  it('valid row → DC 8+DEX+PB, exact prompt tuple, latch set, failed WIS save applies Stunned, exact ability_use row, prevData pass-through', async () => {
    const stats = makeStats(); // DEX bonus 3, PB 3 → DC 14
    const result = await rendMind.handler(makeCtx(stats), PREV_DATA);

    expect(result).toEqual({ data: PREV_DATA });
    expect(result.data).toBe(PREV_DATA); // pass-through by identity, untouched
    // Latch read: exactly the once-per-long-rest key, campaign-threaded.
    expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER, LATCH, CAMPAIGN);
    // Prompt fires with the resolved DC — 8 + DEX 3 + PB 3 = 14.
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, { targetName: TARGET, saveType: 'WIS', saveDc: 14 });
    // Latch set (the handler's only runtime write).
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(PLAYER, LATCH, true, CAMPAIGN);
    // Failed save → Stunned via the shared condition lane, DC/ability threaded.
    expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
    expect(addCondition).toHaveBeenCalledTimes(1);
    expect(addCondition).toHaveBeenCalledWith({
      combatSummary: CS,
      creatureName: TARGET,
      conditionDef: { key: 'stunned', label: 'Stunned' },
      dc: 14,
      ability: 'WIS',
      getRuntimeValue,
      setRuntimeValue,
      campaignName: CAMPAIGN,
      playerStats: stats,
    });
    // Exact ability_use row (failure face).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: PLAYER,
      abilityName: 'Rend Mind',
      description: `Rend Mind triggered on ${TARGET} — failed WIS save (DC 14) — Stunned condition applied`,
      targetName: TARGET,
    });
  });

  it('successful WIS save → no Stunned, success-face log row, latch still set', async () => {
    createSaveListener.mockReturnValue({ promise: Promise.resolve(SAVE_SUCCESS) });
    const stats = makeStats();

    const result = await rendMind.handler(makeCtx(stats), PREV_DATA);

    expect(result).toEqual({ data: PREV_DATA });
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, { targetName: TARGET, saveType: 'WIS', saveDc: 14 });
    expect(setRuntimeValue).toHaveBeenCalledWith(PLAYER, LATCH, true, CAMPAIGN);
    expect(addCondition).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: PLAYER,
      abilityName: 'Rend Mind',
      description: `Rend Mind triggered on ${TARGET} — succeeded WIS save (DC 14)`,
      targetName: TARGET,
    });
  });

  it.each([
    ['DEX bonus 0 (rules-true — never launders to a different face)', 0, 11],
    ['DEX bonus -1 (rules-true)', -1, 10],
  ])('healthy DEX face: %s → exact DC, prompt fires', async (_label, dexBonus, expectedDc) => {
    const stats = makeStats();
    stats.abilities = stats.abilities.map(a => (a.name === 'Dexterity' ? { ...a, bonus: dexBonus } : a));

    const result = await rendMind.handler(makeCtx(stats), PREV_DATA);

    expect(result).toEqual({ data: PREV_DATA });
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, { targetName: TARGET, saveType: 'WIS', saveDc: expectedDc });
    expect(addCondition).toHaveBeenCalledTimes(1); // SAVE_FAIL baseline still applies Stunned
  });

  it('latch already set (used this long rest) → pass-through, zero prompt/latch/condition/row writes', async () => {
    stubStore({ [`${PLAYER}.${LATCH}`]: true });

    const result = await rendMind.handler(makeCtx(), PREV_DATA);

    expect(result).toEqual({ data: PREV_DATA });
    expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER, LATCH, CAMPAIGN);
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(addCondition).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('no rendMind passive → pass-through, zero reads/writes', async () => {
    const stats = makeStats();
    stats.automation = { actions: [], passives: [] };

    const result = await rendMind.handler(makeCtx(stats), PREV_DATA);

    expect(result).toEqual({ data: PREV_DATA });
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addCondition).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});

// ── handler: corrupt-row regressions (class-A no-fallback) ───────
// The retired `dex?.bonus || 0` + `proficiency || 0` tails laundered each of
// these faces to a fabricated +0 (a LOWER DC). Every face refuses BEFORE the
// first write: no prompt, no latch (the once-per-long-rest latch is NEVER
// consumed by a data-error refusal), no condition, no row, no refusal-log row
// (W13-A console-only). The healthy faces above stay byte-identical.

describe('rendMind.handler — corrupt DEX row / proficiency refusal', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['0', 0],
    ["'abc'", 'abc'],
    ['2.5', 2.5],
    ['Infinity', Infinity],
  ])('corrupt proficiency (%s) → loud refusal, ZERO writes, pass-through', async (_label, proficiency) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stats = makeStats();
    stats.proficiency = proficiency;

    const result = await rendMind.handler(makeCtx(stats), PREV_DATA);

    expect(result).toEqual({ data: PREV_DATA });
    expect(result.data).toBe(PREV_DATA);
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0][0]).toContain('[rendMind] Refusing Rend Mind');
    expect(errSpy.mock.calls[0][1]).toBe(PLAYER);
    expect(errSpy.mock.calls[0][2]).toStrictEqual({ dexterityBonus: 3, proficiency });
    expect(createSaveListener).not.toHaveBeenCalled(); // no save prompt
    expect(setRuntimeValue).not.toHaveBeenCalled(); // latch NOT consumed
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(addCondition).not.toHaveBeenCalled(); // no stunned
    expect(addEntry).not.toHaveBeenCalled(); // no row — and no refusal-log row (W13-A)
  });

  it.each([
    ['DEX row absent from abilities', (s) => { s.abilities = s.abilities.filter(a => a.name !== 'Dexterity'); }, undefined],
    ['abilities array absent', (s) => { delete s.abilities; }, undefined],
    ['DEX bonus undefined', (s) => { s.abilities = s.abilities.map(a => (a.name === 'Dexterity' ? { name: 'Dexterity', bonus: undefined } : a)); }, undefined],
    ["DEX bonus 'abc'", (s) => { s.abilities = s.abilities.map(a => (a.name === 'Dexterity' ? { name: 'Dexterity', bonus: 'abc' } : a)); }, 'abc'],
    ['DEX bonus NaN', (s) => { s.abilities = s.abilities.map(a => (a.name === 'Dexterity' ? { name: 'Dexterity', bonus: NaN } : a)); }, NaN],
  ])('corrupt DEX row: %s → loud refusal, ZERO writes, pass-through', async (_label, corruptStats, rawDexBonus) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stats = makeStats();
    corruptStats(stats);

    const result = await rendMind.handler(makeCtx(stats), PREV_DATA);

    expect(result).toEqual({ data: PREV_DATA });
    expect(result.data).toBe(PREV_DATA);
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0][0]).toContain('[rendMind] Refusing Rend Mind');
    expect(errSpy.mock.calls[0][1]).toBe(PLAYER);
    expect(errSpy.mock.calls[0][2]).toStrictEqual({ dexterityBonus: rawDexBonus, proficiency: 3 });
    expect(createSaveListener).not.toHaveBeenCalled(); // no save prompt
    expect(setRuntimeValue).not.toHaveBeenCalled(); // latch NOT consumed
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(addCondition).not.toHaveBeenCalled(); // no stunned
    expect(addEntry).not.toHaveBeenCalled(); // no row — and no refusal-log row (W13-A)
  });

  it('refusal does NOT consume the once-per-long-rest latch — a later healthy retry fires normally', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const corrupt = makeStats();
    corrupt.proficiency = 'abc';

    await rendMind.handler(makeCtx(corrupt), PREV_DATA);

    expect(setRuntimeValue).not.toHaveBeenCalled(); // the refusal consumed nothing

    // Same character, row repaired: the rider fires with the healthy DC.
    const result = await rendMind.handler(makeCtx(makeStats()), PREV_DATA);

    expect(errSpy).toHaveBeenCalledTimes(1); // only the refusal was loud
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, { targetName: TARGET, saveType: 'WIS', saveDc: 14 });
    expect(setRuntimeValue).toHaveBeenCalledWith(PLAYER, LATCH, true, CAMPAIGN);
    expect(addCondition).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ data: PREV_DATA });
  });
});
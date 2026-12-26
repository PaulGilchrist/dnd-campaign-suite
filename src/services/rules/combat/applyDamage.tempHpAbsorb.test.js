// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-30
// Temp-HP absorb disclosure at the applyDamage producer seam (2026-11-30
// temp-HP-absorb-copy backlog): absorbWithTempHp reports the eaten leg, so the
// hp_change row carries tempHpAbsorbed/tempHpBefore/tempHpAfter and the
// stamped audit `message` discloses the absorb instead of showing damage
// against untouched real HP. A FULLY absorbed hit (delta 0) now writes a row
// (previously silent on this lane); a PARTIALLY absorbed hit discloses both
// legs; a hit with NO temp HP stays byte-identical to the legacy face.
// Lane owners elsewhere: base applyDamage canon → applyDamage.test.js;
// describeHpChange copy census → logService.test.js; plain-damage combined-row
// merge → handlePlainDamage.tempHpAbsorb.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (hoisted by vitest) — same harness as applyDamage.test.js ──

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationRules.js', () => ({
  rollConcentrationSave: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'test-guid-001') } }));

vi.mock('../../automation/handlers/spells/tashasLaughterHandler.js', () => ({
  processTashasLaughterRepeatSave: vi.fn(),
  handle: vi.fn(),
}));

vi.mock('./rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 30),
}));

// ── Imports ─────────────────────────────────────────────────────

import { applyDamageToTarget } from './applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'TestCampaign';

global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));

function makeCs(creature) {
  return { round: 1, creatures: [creature] };
}

function makeCreature(name, over = {}) {
  return {
    name,
    type: 'player',
    maxHp: 45,
    currentHp: 30,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
    ...over,
  };
}

function makeCharacter(name, extra = {}) {
  return {
    name,
    computedStats: {
      resistances: [],
      immunities: [],
      class_levels: [],
      equipment: [],
      characterAdvancement: [],
      allFeatures: [],
      ...extra,
    },
  };
}

function stubStore(initial = {}) {
  const store = new Map(Object.entries(initial));
  getRuntimeValue.mockImplementation((name, key) => store.get(`${name}.${key}`));
  setRuntimeValue.mockImplementation((name, key, value) => { store.set(`${name}.${key}`, value); });
  return store;
}

function applyDamage(cs, targetName, rawDamage, damageTypes, options = {}) {
  return applyDamageToTarget(cs, targetName, rawDamage, damageTypes, {
    campaignName: CAMPAIGN,
    characters: [makeCharacter(targetName)],
    ...options,
  });
}

function logPosts() {
  return global.fetch.mock.calls
    .filter(c => String(c[0]).includes('/log'))
    .map(c => JSON.parse(c[1].body));
}

function hpLog(name) {
  return logPosts().find(b => b.type === 'hp_change' && b.targetName === name);
}

function tempHpWrites() {
  return setRuntimeValue.mock.calls.filter(c => c[1] === 'tempHp').map(c => [c[0], c[2]]);
}

describe('applyDamageToTarget — temp-HP absorb disclosure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
  });

  it('FULLY absorbed hit (THP 25, damage 8): hp_change discloses the absorb with the temp transition, real HP face suppressed', async () => {
    const warlock = makeCreature('HexWarlock', { currentHp: 103 });
    const store = stubStore({
      'HexWarlock.currentHitPoints': 103,
      'HexWarlock.hitPoints': 103,
      'HexWarlock.tempHp': 25,
    });

    const result = await applyDamage(makeCs(warlock), 'HexWarlock', 8, ['Slashing']);

    expect(result).toMatchObject({ finalDamage: 8, oldHp: 103, newHp: 103, tempHpAbsorb: { absorbed: 8, before: 25, after: 17 } });
    expect(store.get('HexWarlock.tempHp')).toBe(17);
    expect(tempHpWrites()).toEqual([['HexWarlock', 17]]);
    expect(hpLog('HexWarlock')).toEqual({
      type: 'hp_change', targetName: 'HexWarlock', delta: 0, currentHp: 103, maxHp: 103,
      isHealing: false, isUnconscious: false, isPlayer: true,
      tempHpAbsorbed: 8, tempHpBefore: 25, tempHpAfter: 17,
      // NO misleading '(103/103 HP)' face against untouched HP (AC1).
      message: 'HexWarlock takes 8 damage — all absorbed by temp HP (25→17)',
    });
  });

  it('PARTIALLY absorbed hit (THP 5, damage 8): both legs disclosed, every HP figure truthful (AC2)', async () => {
    const cleric = makeCreature('War_Cleric', { currentHp: 103 });
    const store = stubStore({
      'War_Cleric.currentHitPoints': 103,
      'War_Cleric.hitPoints': 103,
      'War_Cleric.tempHp': 5,
    });

    const result = await applyDamage(makeCs(cleric), 'War_Cleric', 8, ['Slashing']);

    expect(result).toMatchObject({ finalDamage: 8, oldHp: 103, newHp: 100, tempHpAbsorb: { absorbed: 5, before: 5, after: 0 } });
    expect(store.get('War_Cleric.tempHp')).toBe(0);
    expect(store.get('War_Cleric.currentHitPoints')).toBe(100);
    expect(hpLog('War_Cleric')).toEqual({
      type: 'hp_change', targetName: 'War_Cleric', delta: -3, currentHp: 100, maxHp: 103,
      isHealing: false, isUnconscious: false, isPlayer: true,
      tempHpAbsorbed: 5, tempHpBefore: 5, tempHpAfter: 0,
      message: 'War_Cleric takes 8 damage — 5 absorbed by temp HP (5→0), 3 HP lost (100/103 HP)',
    });
  });

  it('NO temp HP present: row and audit message byte-identical to the legacy face (AC3)', async () => {
    const fighter = makeCreature('FixtureFighter', { currentHp: 103 });
    stubStore({
      'FixtureFighter.currentHitPoints': 103,
      'FixtureFighter.hitPoints': 103,
      'FixtureFighter.tempHp': 0,
    });

    const result = await applyDamage(makeCs(fighter), 'FixtureFighter', 8, ['Slashing']);

    expect(result.tempHpAbsorb).toBeNull();
    expect(hpLog('FixtureFighter')).toEqual({
      type: 'hp_change', targetName: 'FixtureFighter', delta: -8, currentHp: 95, maxHp: 103,
      isHealing: false, isUnconscious: false, isPlayer: true,
      message: 'FixtureFighter takes 8 damage (95/103 HP)',
    });
    expect(tempHpWrites()).toEqual([]);
  });
});

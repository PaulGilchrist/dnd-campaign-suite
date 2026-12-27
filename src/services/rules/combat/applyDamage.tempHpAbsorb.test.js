// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:15:21
// LANE — temp-HP absorb disclosure at the applyDamage producer seam (2026-11-30
// temp-HP-absorb-copy backlog): absorbWithTempHp reports the eaten leg, so the
// hp_change row carries tempHpAbsorbed/tempHpBefore/tempHpAfter and the stamped
// audit `message` discloses the absorb instead of showing damage against
// untouched real HP. A FULLY absorbed hit (delta 0) writes a row (previously
// silent on this lane); a PARTIALLY absorbed hit discloses both legs; a hit
// with NO absorption (no temp HP, or zero damage) reports a null frame and
// never drains the bucket.
// 2026-12-26 trim (do not re-add): the no-absorb legacy ROW face (full toEqual
// bytes) was REDUNDANT — applyDamage.test.js 'applies player damage: … full
// hp_change log bytes' pins the identical producer path end-to-end (tempHp
// absent hits the same `> 0` gate), stronger (summary event + prompt silence
// ride along). This lane keeps the null-frame + zero-write contract only.
// Exact absorb COPY is logService.test.js's stampAuditText census — the
// message pins here prove producer→addEntry→stamp wiring, not copy.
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

  it('ZERO damage with temp HP present: null frame, no row, bucket untouched — the absorbed > 0 gate keeps "nothing eaten" silent', async () => {
    // Production shape: a 1-damage hit resisted to Math.floor(1/2) = 0 — the
    // lane's zero-damage face (rawDamage 0 is admitted: finite and >= 0).
    // A regression of the absorbed > 0 gate would frame {absorbed: 0} here and
    // write a noisy '0 absorbed by temp HP' row on every resist-to-zero hit.
    const rogue = makeCreature('ResistedRogue', { currentHp: 103 });
    const store = stubStore({
      'ResistedRogue.currentHitPoints': 103,
      'ResistedRogue.hitPoints': 103,
      'ResistedRogue.tempHp': 25,
    });

    const result = await applyDamage(makeCs(rogue), 'ResistedRogue', 0, ['Slashing']);

    expect(result.tempHpAbsorb).toBeNull();
    expect(hpLog('ResistedRogue')).toBeUndefined();
    expect(store.get('ResistedRogue.tempHp')).toBe(25);
  });

  it('NO temp HP: null absorb frame and zero tempHp writes (the legacy row face is pinned by applyDamage.test.js)', async () => {
    const fighter = makeCreature('FixtureFighter', { currentHp: 103 });
    stubStore({
      'FixtureFighter.currentHitPoints': 103,
      'FixtureFighter.hitPoints': 103,
      'FixtureFighter.tempHp': 0,
    });

    const result = await applyDamage(makeCs(fighter), 'FixtureFighter', 8, ['Slashing']);

    expect(result.tempHpAbsorb).toBeNull();
    expect(tempHpWrites()).toEqual([]);
  });
});
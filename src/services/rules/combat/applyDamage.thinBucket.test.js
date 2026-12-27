// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:37:01
// LANE — thin-bucket player damage anchor (bug-thin-bucket-player-damage-silently-lost).
// A player combatSummary row hit by a monster while its runtime bucket carries NO
// `currentHitPoints` — the max-only `{hitPoints}` shape the enter seam bakes for the
// AUTO-MOUNTED sheet character (and the ''-fingerprint shape) — used to throw at
// applyPlayerHpDamage: HIT popup + Done committed ZERO (no damage row, no hp_change,
// no HP move, one console red). The engine now anchors on the strongest surviving HP
// truth (row currentHp → bucket hitPoints → row maxHp, the resolveLiveTargetHp /
// 2feea79d2 / resolvePlayerRowHpTruth row-fallback family), the damage write seeds
// `currentHitPoints` back into the bucket, and the throw survives ONLY for the true
// data hole, where it records a visible damage_refused row first (pin in
// applyDamage.test.js). Mock stack mirrors applyDamage.test.js exactly.
import { describe, it, expect, vi, beforeEach } from 'vitest';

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

import { applyDamageToTarget } from './applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';

global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));

// The bug's exact victim: player row re-baked with REAL HP (143/143).
function makeRow(name, over = {}) {
  return {
    name,
    type: 'player',
    maxHp: 143,
    currentHp: 143,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
    ...over,
  };
}

// Runtime store stub keyed `${name}.${key}` (applyDamage.test.js idiom).
function stubStore(initial = {}) {
  const store = new Map(Object.entries(initial));
  getRuntimeValue.mockImplementation((name, key) => store.get(`${name}.${key}`));
  setRuntimeValue.mockImplementation((name, key, value) => { store.set(`${name}.${key}`, value); });
  return store;
}

function applyDamage(row, rawDamage) {
  return applyDamageToTarget({ round: 1, creatures: [row] }, row.name, rawDamage, ['Slashing'], {
    campaignName: CAMPAIGN,
    characters: [{ name: row.name, computedStats: { resistances: [], immunities: [] } }],
    attackerName: 'Goblin',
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

describe('applyPlayerHpDamage thin-bucket fallback (bug-thin-bucket-player-damage-silently-lost)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
  });

  it('thin max-only bucket: the first hit anchors on the row currentHp, commits the hp_change row and seeds the bucket; the second hit rides the seeded bucket with no fallback', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // The app-documented fresh-boot mount shape: {hitPoints} ONLY, no currentHitPoints.
      const store = stubStore({ 'AasimarTest.hitPoints': 143 });
      const row = makeRow('AasimarTest');

      const first = await applyDamage(row, 14);

      expect(first).toMatchObject({ oldHp: 143, newHp: 129, finalDamage: 14 });
      // The bucket is seeded by the normal damage write — one canonical shape.
      expect(store.get('AasimarTest.currentHitPoints')).toBe(129);
      // The Done-press trio truth: the hp_change row commits (it never did pre-fix).
      expect(hpLog('AasimarTest')).toEqual(expect.objectContaining({
        type: 'hp_change', delta: -14, currentHp: 129, maxHp: 143, isHealing: false, isPlayer: true,
      }));
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('the combatSummary row currentHp (143 HP)'));

      // The seed left the bucket canonical — the second hit must ride the normal
      // lane: bucket value wins, no fallback warn fires again.
      warnSpy.mockClear();
      const second = await applyDamage(row, 5);

      expect(second).toMatchObject({ oldHp: 129, newHp: 124 });
      expect(store.get('AasimarTest.currentHitPoints')).toBe(124);
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  // The anchor ladder: row currentHp → bucket hitPoints → row maxHp, each leg
  // proven by a source carrying NO data in the legs above it. The throw path for
  // a TRUE data hole (every leg empty) is pinned in applyDamage.test.js.
  const ladderCases = [
    {
      who: 'LadderWarlock',
      title: 'row currentHp null → the bucket hitPoints max anchors at full HP',
      store: { 'LadderWarlock.hitPoints': 103 },
      row: { currentHp: null, maxHp: 103 },
      damage: 20,
      oldHp: 103,
      newHp: 83,
      warn: 'the bucket hitPoints max (103 HP)',
    },
    {
      who: 'Fingerprint',
      title: "''-fingerprint bucket currentHitPoints is no-data → the row currentHp wins the ladder",
      store: { 'Fingerprint.hitPoints': 143, 'Fingerprint.currentHitPoints': '' },
      row: { currentHp: 100 },
      damage: 30,
      oldHp: 100,
      newHp: 70,
      warn: 'the combatSummary row currentHp (100 HP)',
    },
    {
      who: 'LastResort',
      title: 'no bucket data at all → the row maxHp anchors at full HP',
      store: {},
      row: { currentHp: null, maxHp: 89 },
      damage: 20,
      oldHp: 89,
      newHp: 69,
      warn: 'the combatSummary row maxHp (89 HP)',
    },
  ];

  it.each(ladderCases)('anchor ladder: $title', async ({ who, store: storeShape, row: rowOver, damage, oldHp, newHp, warn }) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const store = stubStore(storeShape);
      const row = makeRow(who, rowOver);

      const result = await applyDamage(row, damage);

      expect(result).toMatchObject({ oldHp, newHp });
      expect(store.get(`${who}.currentHitPoints`)).toBe(newHp);
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(warn));
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('full-bucket control leg stays byte-identical: bucket currentHitPoints wins over the row anchor', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // Row drifted stale (real-HP law: heals move the bucket, not the row).
      const store = stubStore({ 'FeyRanger.currentHitPoints': 60, 'FeyRanger.hitPoints': 89 });
      const row = makeRow('FeyRanger', { currentHp: 89, maxHp: 89 });

      const result = await applyDamage(row, 9);

      expect(result).toMatchObject({ oldHp: 60, newHp: 51 });
      expect(store.get('FeyRanger.currentHitPoints')).toBe(51);
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });
});

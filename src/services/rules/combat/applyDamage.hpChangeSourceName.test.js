// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-08
// Run BT 2026-12-08 backlog: monster-attack hp_change rows carried NO
// sourceName, so the Log line and the spoken narration dropped the attacker
// ('AasimarTest takes 14 damage.' with the sibling roll|attack/damage rows
// naming the Goblin). logDamageApplication now stamps sourceName whenever the
// damage call knows the attacker (mirrors the SP-127 targetName sweep
// f5559bf97); source-less lanes OMIT the field — never null/'' noise. Mock
// stack mirrors applyDamage.thinBucket.test.js exactly.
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

function stubStore(initial = {}) {
  const store = new Map(Object.entries(initial));
  getRuntimeValue.mockImplementation((name, key) => store.get(`${name}.${key}`));
  setRuntimeValue.mockImplementation((name, key, value) => { store.set(`${name}.${key}`, value); });
  return store;
}

function applyDamage(row, rawDamage, extra = {}) {
  return applyDamageToTarget({ round: 1, creatures: [row] }, row.name, rawDamage, ['Slashing'], {
    campaignName: CAMPAIGN,
    characters: [{ name: row.name, computedStats: { resistances: [], immunities: [] } }],
    ...extra,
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

describe('hp_change sourceName stamp (run BT 2026-12-08 backlog)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
  });

  it('a known attacker stamps sourceName alongside the existing fields', async () => {
    stubStore({ 'AasimarTest.hitPoints': 143 });
    const row = makeRow('AasimarTest');

    await applyDamage(row, 14, { attackerName: 'Goblin' });

    expect(hpLog('AasimarTest')).toEqual(expect.objectContaining({
      type: 'hp_change',
      targetName: 'AasimarTest',
      delta: -14,
      currentHp: 129,
      maxHp: 143,
      isHealing: false,
      sourceName: 'Goblin',
    }));
  });

  it('a damage call with no attacker OMITS sourceName — never null/empty noise', async () => {
    stubStore({ 'AasimarTest.hitPoints': 143 });
    const row = makeRow('AasimarTest');

    await applyDamage(row, 14);

    const entry = hpLog('AasimarTest');
    expect(entry).toBeTruthy();
    expect(entry.delta).toBe(-14);
    expect('sourceName' in entry).toBe(false);
  });

  it('attackerName null omits the field too', async () => {
    stubStore({ 'AasimarTest.hitPoints': 143 });
    const row = makeRow('AasimarTest');

    await applyDamage(row, 14, { attackerName: null });

    expect('sourceName' in hpLog('AasimarTest')).toBe(false);
  });
});

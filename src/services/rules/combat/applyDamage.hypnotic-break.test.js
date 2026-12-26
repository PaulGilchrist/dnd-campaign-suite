// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// LANE — SP-069 applyDamage CONSUMER seam only: applyDamageToTarget must route
// real damage through the REAL breakHypnoticPatternOnDamage producer BEFORE the
// generic condition reads (applyDamage.js:902-912 "single owner per fact"), and
// the break must be PER-CREATURE (an untouched hypno victim keeps its trio).
// ONE test verifies both legs in a single scene (same execution path):
//   fire leg: trio cleared, non-hypno condition preserved, and ZERO generic
//     '(Charm)'/'(Friends)' strip logs on the hypno target (break-before-read,
//     single owner); the producer fires exactly once, for the hit creature.
//   containment leg: a second hypno creature in the same scene is untouched —
//     trio intact, zero logs of its own.
// Canon consulted (#967), NEVER re-driven here:
//   producer internals — trio strip / exact log + write budget, AND the
//     near-miss fingerprint refusals (charmed+speed_zero = Otto's 2024 shape;
//     incapacitated+speed_zero = Confusion per the 4.3 re-model):
//     → hypnoticPatternService.test.js B1-B2
//   generic charm-strip reason bytes (NPC 'took damage (Charm)', PC '(Friends)')
//     → applyDamage.dominateRepeat.test.js T4
//   lane-level near-miss shape (charmed+speed_zero) preservation + the producer
//     zero-write budget through the lane (exact single-write tuple):
//     → applyDamage.charm-strip-meta.test.js "byte-inert legacy face"
//   resistance/save/evasion arithmetic → applyDamage.helpers.test.js
//   HP-UI wiring (handleCreatureHpChange → producer) → createCreatureHandlers.sp069.test.js
// Store-faithful keyed runtime stub (#1057/#1186): every get/set is
// `${name}.${key}` and set WRITES, so post-call reads are store-truth.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import { addEntry } from '../../ui/logService.js';

const { store } = vi.hoisted(() => ({ store: {} }));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[`${name}.${key}`]),
  setRuntimeValue: vi.fn((name, key, value) => { store[`${name}.${key}`] = value; }),
  getAllStoreKeys: vi.fn(() => []),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 10),
  rollExpression: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationRules.js', () => ({
  rollConcentrationSave: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'test-guid-001'), getName: vi.fn((n) => String(n).toLowerCase()) } }));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

global.fetch = vi.fn(() => new Promise(() => {}));

const CAMPAIGN = 'TestCampaign';
const HYPNO_TRIO = ['charmed', 'incapacitated', 'speed_zero'];

const rstore = (name, key) => `${name}.${key}`;
const logEntries = () => addEntry.mock.calls.map((c) => c[1]).filter(Boolean);
const brokenLogs = () => logEntries().filter((e) => e.automation === 'hypnotic_pattern_broken');
const genericCharmStrips = () => logEntries().filter(
  (e) => e.type === 'condition' && e.action === 'removed' && e.condition === 'Charmed'
    && /took damage \((Charm|Friends)\)/.test(e.reason)
);

function npc(name, hp) {
  return {
    name,
    type: 'npc',
    maxHp: hp,
    currentHp: hp,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(store).forEach((k) => delete store[k]);
});

describe('SP-069: applyDamage lane breaks Hypnotic Pattern per creature', () => {
  it('damage breaks the pattern for the hit creature only — trio stripped before the generic charm read, untouched victim preserved', async () => {
    store[rstore('Bandit 1', 'activeConditions')] = [...HYPNO_TRIO, 'prone'];
    store[rstore('Bandit Captain 1', 'activeConditions')] = [...HYPNO_TRIO];
    const cs = { round: 1, creatures: [npc('Bandit 1', 11), npc('Bandit Captain 1', 52)] };

    const result = await applyDamageToTarget(cs, 'Bandit 1', 6, ['Slashing'], { campaignName: CAMPAIGN, characters: [] });

    // Fire leg: HP applied; the producer strips the trio and the non-hypno
    // condition survives — store-truth, so the write really landed.
    expect(result.newHp).toBe(5);
    expect(store[rstore('Bandit 1', 'activeConditions')]).toEqual(['prone']);
    // Break ran BEFORE the generic reads (applyDamage.js:906 vs :908-912), so the
    // generic charm-strip is a no-op on the hypno target — single owner per fact.
    expect(genericCharmStrips()).toEqual([]);
    // The producer fired exactly once, for the hit creature.
    expect(brokenLogs()).toHaveLength(1);
    expect(brokenLogs()[0].characterName).toBe('Bandit 1');
    // Containment leg: the untouched spell victim keeps its trio and generates no logs.
    expect(store[rstore('Bandit Captain 1', 'activeConditions')]).toEqual([...HYPNO_TRIO]);
    expect(logEntries().some((e) => e.characterName === 'Bandit Captain 1')).toBe(false);
  });
});

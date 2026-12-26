// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// CLA-019/CLA-020 ticket lane: aura-immunity gate on the addCondition GM-add seam
// (conditionSaveService.js auraSuppressesCondition + optional auraImmunities channel).
// Seam contract owned here: suppressed return carries immunitySource for the GM inline
// notice; the suppress path performs ZERO store reads/writes and short-circuits before
// the stats-dependent auto-immunity lane; exactly one log dispatch reaches addEntry.
//
// Family map (behaviors owned elsewhere, not duplicated here):
// - auras/auraConditionImmunity.test.js — channel delegation, auraCoversCondition
//   membership engine (incl. its inert missing/[] branches, which make an `auraImmunities:
//   []` arm at this seam mutation-identical to the omitted-channel arm — cut), log
//   envelope builder, Aura of Courage/Devotion label table, describeAuraImmunity copy.
// - conditionSaveService.conditionManagement.test.js — generic management:
//   playerIsImmuneToCondition gate, append/dedup/spread-new, and the meta lane incl.
//   "no dc/ability → no meta write" (the former prone leg here duplicated it — cut).
// - saveProcessing.aura-of-{courage,devotion}.test.js + charmSpellUtils.aura-immunity.test.js —
//   failed-save resolution legs consuming the same channel (distinct seams).
// Range/self-filter gating is delegated wholesale upstream to computeAuraComboEffects,
// so there is no range-boundary pair at this seam. Aura has no wall-clock ticks
// (turn-based); the only Date.now() is the benign log timestamp, stripped here.
//
// Kill matrix: armed legs kill gate inversion, label-table swap, dropped/extra store
// access, missing/duplicate log dispatch, and wrong immunitySource copy; the
// omitted-channel leg kills any unconditional aura read perturbing the legacy write
// lane; the near-miss leg kills case-tolerant overreach in membership matching.
//
// old -> new: t1+t2→test1 | t3 (empty-array arm cut)→test2 | t4 (prone leg cut)→test3 |
// t8 removed earlier (dedup/spread-new owned by conditionManagement lane).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../automation/automationService.js', () => ({
  // auto-immunity lane kept inert (owned by conditionManagement lane)
  playerIsImmuneToCondition: vi.fn(() => false),
}));

const logCalls = [];
vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn((campaignName, entry) => {
    logCalls.push({ campaignName, entry });
    return Promise.resolve();
  }),
}));

import { addCondition } from './conditionSaveService.js';
import { playerIsImmuneToCondition } from '../automation/automationService.js';

const cs = { creatures: [{ name: 'ElderPaladin', type: 'player' }, { name: 'EvasiveFighter', type: 'player' }, { name: 'Thug 1', type: 'npc' }] };
const campaignName = 'test-campaign';

const STORE_KEYS = new Set(['activeConditions', 'activeConditionMeta']);

function makeRuntime(initial = {}) {
  // strict argument-keyed store: throws on unknown owner/key and on writes missing
  // the campaign pin; tolerates the 2-param getRuntimeValue quirk on 'activeConditions'.
  const owners = new Set(cs.creatures.map(c => c.name));
  const store = new Map();
  for (const composite of Object.keys(initial)) {
    const [owner, key] = composite.split(':');
    if (!owners.has(owner) || !STORE_KEYS.has(key)) throw new Error(`fixture seed outside domain: ${composite}`);
    store.set(composite, initial[composite]);
  }
  const assertKnown = (name, key, where) => {
    if (!owners.has(name)) throw new Error(`${where}: unknown creature ${name}`);
    if (!STORE_KEYS.has(key)) throw new Error(`${where}: unknown key ${key}`);
  };
  const setCalls = [];
  return {
    getRuntimeValue: vi.fn((name, key) => {
      assertKnown(name, key, 'getRuntimeValue');
      return store.get(`${name}:${key}`);
    }),
    setRuntimeValue: vi.fn((name, key, value, campaign) => {
      assertKnown(name, key, 'setRuntimeValue');
      if (typeof campaign !== 'string' || !campaign) throw new Error(`setRuntimeValue: missing campaign pin for ${name}:${key}`);
      store.set(`${name}:${key}`, value);
      setCalls.push({ name, key, value, campaignName: campaign });
    }),
    setCalls,
  };
}

// Log dispatch through this seam: exactly one addEntry call, campaign-pinned, with the
// full envelope the CLA-019 "refusal must be visible" contract requires at GM-add time.
function expectSingleAuraLog(index, entry) {
  expect(logCalls[index].campaignName).toBe(campaignName);
  const { timestamp, ...rest } = logCalls[index].entry;
  expect(typeof timestamp).toBe('number'); // benign wall-clock stamp, not a game clock
  expect(rest).toEqual(entry);
}

beforeEach(() => {
  vi.clearAllMocks(); // clears calls only — vi.fn(impl) implementations are kept
  logCalls.length = 0;
});

describe('addCondition — CLA-019/020 aura-immunity gate (GM-add seam)', () => {
  it('armed gate: aura-covered adds suppress with zero store access, byte-exact results and one log dispatch each — Aura of Courage (needs no playerStats)', () => {
    const rt = makeRuntime();
    const result = addCondition({
      combatSummary: cs,
      creatureName: 'ElderPaladin',
      conditionDef: { key: 'frightened', label: 'Frightened' },
      dc: 16,
      ability: 'WIS',
      getRuntimeValue: rt.getRuntimeValue,
      setRuntimeValue: rt.setRuntimeValue,
      campaignName,
      playerStats: { name: 'ElderPaladin' },
      auraImmunities: ['frightened'],
      auraImmunitySources: { frightened: 'ElderPaladin' },
    });

    expect(result).toEqual({ suppressed: true, immunitySource: 'Aura of Courage from ElderPaladin' });
    // gate order: suppression short-circuits before ANY store read and before the
    // stats-dependent auto-immunity lane
    expect(rt.getRuntimeValue).not.toHaveBeenCalled();
    expect(rt.setCalls).toEqual([]);
    expect(playerIsImmuneToCondition).not.toHaveBeenCalled();

    // twin leg: charmed-only channel for an ally with no playerStats — Aura of Devotion
    const rt2 = makeRuntime();
    const result2 = addCondition({
      combatSummary: cs,
      creatureName: 'EvasiveFighter',
      conditionDef: { key: 'charmed', label: 'Charmed' },
      dc: 16,
      ability: 'WIS',
      getRuntimeValue: rt2.getRuntimeValue,
      setRuntimeValue: rt2.setRuntimeValue,
      campaignName,
      playerStats: null,
      auraImmunities: ['charmed'],
      auraImmunitySources: { charmed: 'ElderPaladin' },
    });

    expect(result2).toEqual({ suppressed: true, immunitySource: 'Aura of Devotion from ElderPaladin' });
    expect(rt2.getRuntimeValue).not.toHaveBeenCalled();
    expect(rt2.setCalls).toEqual([]);
    expect(playerIsImmuneToCondition).not.toHaveBeenCalled();

    expect(logCalls).toHaveLength(2);
    expectSingleAuraLog(0, {
      type: 'automation',
      automationType: 'condition_immunity_aura',
      characterName: 'ElderPaladin',
      sourceName: 'ElderPaladin',
      abilityName: 'Aura of Courage',
      description: 'ElderPaladin is immune to Frightened (Aura of Courage from ElderPaladin) — condition not applied.',
    });
    expectSingleAuraLog(1, {
      type: 'automation',
      automationType: 'condition_immunity_aura',
      characterName: 'EvasiveFighter',
      sourceName: 'ElderPaladin',
      abilityName: 'Aura of Devotion',
      description: 'EvasiveFighter is immune to Charmed (Aura of Devotion from ElderPaladin) — condition not applied.',
    });
  });

  it('omitted channel: legacy add keeps the byte-exact write lane — append + dc/ability meta stamp, campaign-pinned, no immunity log', () => {
    const rt = makeRuntime({ 'Thug 1:activeConditions': [] });
    const result = addCondition({
      combatSummary: cs,
      creatureName: 'Thug 1',
      conditionDef: { key: 'frightened', label: 'Frightened' },
      dc: 16,
      ability: 'WIS',
      getRuntimeValue: rt.getRuntimeValue,
      setRuntimeValue: rt.setRuntimeValue,
      campaignName,
      playerStats: null,
    }); // legacy caller: aura channel args omitted entirely

    expect(result).toEqual({ suppressed: false });
    expect(rt.setCalls).toEqual([
      { name: 'Thug 1', key: 'activeConditions', value: ['frightened'], campaignName },
      { name: 'Thug 1', key: 'activeConditionMeta', value: { frightened: { dc: 16, ability: 'WIS' } }, campaignName },
    ]);
    expect(logCalls).toEqual([]);
  });

  it('falsifier: near-miss key on an aura-covered target still applies — membership is exact-match, channel never perturbs the write lane', () => {
    const rt = makeRuntime({ 'EvasiveFighter:activeConditions': [] });
    // target inside charmed-only Aura of Devotion: frightened is a near-miss and must apply
    const result = addCondition({
      combatSummary: cs,
      creatureName: 'EvasiveFighter',
      conditionDef: { key: 'frightened', label: 'Frightened' },
      dc: 16,
      ability: 'WIS',
      getRuntimeValue: rt.getRuntimeValue,
      setRuntimeValue: rt.setRuntimeValue,
      campaignName,
      playerStats: null,
      auraImmunities: ['charmed'],
      auraImmunitySources: { charmed: 'ElderPaladin' },
    });

    expect(result).toEqual({ suppressed: false });
    expect(rt.setCalls).toEqual([
      { name: 'EvasiveFighter', key: 'activeConditions', value: ['frightened'], campaignName },
      { name: 'EvasiveFighter', key: 'activeConditionMeta', value: { frightened: { dc: 16, ability: 'WIS' } }, campaignName },
    ]);
    expect(logCalls).toEqual([]); // no suppression log for uncovered legs
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Generic condition-management lane of conditionSaveService (owned here):
// removeCondition full lane (incl. activeConditionMeta strip) and addCondition
// auto-immunity gate, append/dedup replace-not-stack, the meta lane — including
// "fresh meta stamped only with dc/ability" and "no dc/ability → no meta write"
// (cited by #2238 aura-immunity, which cut its duplicate prone leg in favor of
// this one) — combatSummary/not-found guards, and the { suppressed } return contract.
//
// Family map (behaviors owned elsewhere, not duplicated here):
// - conditionSaveService.aura-immunity.test.js (#2238) — CLA-019/020 aura suppression
//   gate, armed/unarmed channel, byte-exact immunity logs. It cites THIS file for the
//   meta lane and the playerIsImmuneToCondition gate.
// - conditionSaveService.test.js — getCreatureSaveBonus / rollConditionSave engine lanes.
// - conditionSaveService.popup.test.js — buildConditionPopup envelope.
// Aura membership/fold math is delegated upstream (computeAuraComboEffects); not re-driven here.
// The real module graph loads unmocked here (live-proof: popup lane mounts it the same way),
// so no inert collaborator mocks; only the stats-dependent immunity predicate is mocked.
// No timers, no network, no wall-clock at this seam (turn-based, pure store mediation).
//
// Kill matrix: byte-exact setCalls kill append-vs-stack, dropped re-stamp, meta overwrite
// vs merge, dropped/extra meta strip, and campaign-pin loss; the gate legs kill gate
// inversion, dropped playerStats/campaignName conditions, envelope drift, and store reads
// or writes leaking past suppression; the guard leg kills a dropped not-found short-circuit
// (strict store throws loudly on any stray access for an off-roster owner) and a dropped
// console.error; case-mixed fixtures kill case-sensitive compare in both directions.
//
// old -> new: rmT1→R1 | rmT2+rmT3→R2 | rmT4+addT5(not-found/guard)→G1 |
// addT1+addT2→A1 (envelope legs folded) | addT3+addT4→A2 | addT5(meta)→A3.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../automation/automationService.js', () => ({
  playerIsImmuneToCondition: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { removeCondition, addCondition } from './conditionSaveService.js';
import { playerIsImmuneToCondition } from '../automation/automationService.js';

// ── Helpers ───────────────────────────────────────────────────────

const cs = { creatures: [{ type: 'player', name: 'Hero' }, { type: 'monster', name: 'Orc' }, { type: 'npc', name: 'Goblin' }] };

const STORE_KEYS = new Set(['activeConditions', 'activeConditionMeta']);

function makeRuntime(initial = {}) {
  // strict argument-keyed store: throws on unknown owner/key (incl. bad fixture seeds)
  // and on writes missing the campaign pin (undefined); tolerates the 2-param
  // getRuntimeValue quirk on 'activeConditions' and an explicit '' pin that the
  // source propagates on falsy-campaign legs.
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
    setRuntimeValue: vi.fn((name, key, value, campaignName) => {
      assertKnown(name, key, 'setRuntimeValue');
      if (typeof campaignName !== 'string') throw new Error(`setRuntimeValue: missing campaign pin for ${name}:${key}`);
      store.set(`${name}:${key}`, value);
      setCalls.push({ name, key, value, campaignName });
    }),
    setCalls,
  };
}

beforeEach(() => {
  vi.clearAllMocks(); // clears calls only — impls and mockReturnValue persist...
  playerIsImmuneToCondition.mockReturnValue(false); // ...so re-seed the default explicitly
});

// ── removeCondition ──────────────────────────────────────────────

describe('removeCondition', () => {
  it('strips case-insensitively from a key object or plain string and deletes only the matching meta', () => {
    const rt = makeRuntime({
      'Hero:activeConditions': ['blinded', 'Charmed'],
      'Hero:activeConditionMeta': { charmed: { dc: 15 }, poisoned: { dc: 12 } },
    });
    removeCondition({ combatSummary: cs, creatureName: 'Hero', condition: { key: 'CHARMED' }, getRuntimeValue: rt.getRuntimeValue, setRuntimeValue: rt.setRuntimeValue, campaignName: 'Campaign' });

    expect(rt.setCalls).toEqual([
      { name: 'Hero', key: 'activeConditions', value: ['blinded'], campaignName: 'Campaign' },
      { name: 'Hero', key: 'activeConditionMeta', value: { poisoned: { dc: 12 } }, campaignName: 'Campaign' },
    ]);

    // string condition shape, no stored meta for it → exactly one write, meta untouched
    const rt2 = makeRuntime({ 'Hero:activeConditions': ['frightened', 'grappled'] });
    removeCondition({ combatSummary: cs, creatureName: 'Hero', condition: 'Frightened', getRuntimeValue: rt2.getRuntimeValue, setRuntimeValue: rt2.setRuntimeValue, campaignName: 'Campaign' });

    expect(rt2.setCalls).toEqual([
      { name: 'Hero', key: 'activeConditions', value: ['grappled'], campaignName: 'Campaign' },
    ]);
  });

  it('treats null or missing stored lists as empty and writes the filtered array even when nothing matched', () => {
    const rtNull = makeRuntime({ 'Orc:activeConditions': null });
    removeCondition({ combatSummary: cs, creatureName: 'Orc', condition: { key: 'blinded' }, getRuntimeValue: rtNull.getRuntimeValue, setRuntimeValue: rtNull.setRuntimeValue, campaignName: '' });
    expect(rtNull.setCalls).toEqual([{ name: 'Orc', key: 'activeConditions', value: [], campaignName: '' }]);

    const rtMissing = makeRuntime(); // key never stored → undefined read
    removeCondition({ combatSummary: cs, creatureName: 'Orc', condition: { key: 'blinded' }, getRuntimeValue: rtMissing.getRuntimeValue, setRuntimeValue: rtMissing.setRuntimeValue, campaignName: '' });
    expect(rtMissing.setCalls).toEqual([{ name: 'Orc', key: 'activeConditions', value: [], campaignName: '' }]);

    // absent condition is a no-op on content but still a write (authored always-write)
    const rtAbsent = makeRuntime({ 'Hero:activeConditions': ['blinded'] });
    removeCondition({ combatSummary: cs, creatureName: 'Hero', condition: { key: 'charmed' }, getRuntimeValue: rtAbsent.getRuntimeValue, setRuntimeValue: rtAbsent.setRuntimeValue, campaignName: '' });
    expect(rtAbsent.setCalls).toEqual([{ name: 'Hero', key: 'activeConditions', value: ['blinded'], campaignName: '' }]);
  });
});

// ── addCondition ─────────────────────────────────────────────────

describe('addCondition', () => {
  it('guards: unknown creature short-circuits both lanes with zero store access and no log; missing combatSummary logs the exact add-only console.error', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // remove on not-found: strict store would THROW on any stray access for an
      // off-roster owner; seeded roster data proves the guard also never touches others'
      const rtRm = makeRuntime({ 'Orc:activeConditions': ['blinded'] });
      expect(removeCondition({ combatSummary: cs, creatureName: 'NonExistent', condition: { key: 'blinded' }, getRuntimeValue: rtRm.getRuntimeValue, setRuntimeValue: rtRm.setRuntimeValue, campaignName: 'Campaign' })).toBeUndefined();
      expect(rtRm.getRuntimeValue).not.toHaveBeenCalled();
      expect(rtRm.setCalls).toEqual([]);

      // add on not-found is silent and reports unsuppressed
      const rtAdd = makeRuntime();
      const resUnknown = addCondition({ combatSummary: cs, creatureName: 'NonExistent', conditionDef: { key: 'blinded', label: 'Blinded' }, dc: 10, ability: 'con', getRuntimeValue: rtAdd.getRuntimeValue, setRuntimeValue: rtAdd.setRuntimeValue, campaignName: 'Campaign', playerStats: null });
      expect(resUnknown).toEqual({ suppressed: false });
      expect(rtAdd.getRuntimeValue).not.toHaveBeenCalled();
      expect(rtAdd.setCalls).toEqual([]);
      expect(errSpy).not.toHaveBeenCalled();

      // missing combatSummary (or .creatures) is the loud add-only leg
      const resMissing = addCondition({ combatSummary: undefined, creatureName: 'Hero', conditionDef: { key: 'charmed', label: 'Charmed' }, getRuntimeValue: rtAdd.getRuntimeValue, setRuntimeValue: rtAdd.setRuntimeValue, campaignName: 'Campaign', playerStats: null });
      expect(resMissing).toEqual({ suppressed: false });
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith('[addCondition] combatSummary is null/undefined or missing creatures when adding charmed to Hero');
      expect(rtAdd.setCalls).toEqual([]);
    } finally {
      errSpy.mockRestore();
    }
  });

  it('auto-immunity gate fires only with playerStats AND truthy campaignName, in the exact envelope; a hit suppresses with zero store access', () => {
    // leg a: hit → {suppressed, immunitySource}, short-circuits before ANY store read/write
    playerIsImmuneToCondition.mockReturnValue(true);
    const rtHit = makeRuntime({ 'Hero:activeConditions': ['blinded'], 'Hero:activeConditionMeta': { blinded: { dc: 8 } } });
    const playerStats = { name: 'Hero', allFeatures: [] };
    const resHit = addCondition({ combatSummary: cs, creatureName: 'Hero', conditionDef: { key: 'charmed', label: 'Charmed' }, dc: 15, ability: 'wis', getRuntimeValue: rtHit.getRuntimeValue, setRuntimeValue: rtHit.setRuntimeValue, campaignName: 'Campaign', playerStats });
    expect(resHit).toEqual({ suppressed: true, immunitySource: 'condition immunity' });
    expect(playerIsImmuneToCondition).toHaveBeenCalledTimes(1);
    expect(rtHit.getRuntimeValue).not.toHaveBeenCalled();
    expect(rtHit.setCalls).toEqual([]);
    playerIsImmuneToCondition.mockClear().mockReturnValue(false); // re-arm miss for the skip/envelope legs

    // leg b: playerStats null (npc lane) despite truthy campaign → gate skipped,
    // falsifier for type-based gating, byte-exact writes with meta stamp
    const rtB = makeRuntime({ 'Goblin:activeConditions': ['blinded'] });
    const resB = addCondition({ combatSummary: cs, creatureName: 'Goblin', conditionDef: { key: 'frightened', label: 'Frightened' }, dc: 13, ability: 'wis', getRuntimeValue: rtB.getRuntimeValue, setRuntimeValue: rtB.setRuntimeValue, campaignName: 'Campaign', playerStats: null });
    expect(playerIsImmuneToCondition).not.toHaveBeenCalled();
    expect(resB).toEqual({ suppressed: false });
    expect(rtB.setCalls).toEqual([
      { name: 'Goblin', key: 'activeConditions', value: ['blinded', 'frightened'], campaignName: 'Campaign' },
      { name: 'Goblin', key: 'activeConditionMeta', value: { frightened: { dc: 13, ability: 'wis' } }, campaignName: 'Campaign' },
    ]);

    // leg c: campaignName '' with truthy playerStats → gate skipped, writes pin ''
    const rtC = makeRuntime({ 'Hero:activeConditions': [] });
    addCondition({ combatSummary: cs, creatureName: 'Hero', conditionDef: { key: 'charmed', label: 'Charmed' }, dc: 15, ability: 'wis', getRuntimeValue: rtC.getRuntimeValue, setRuntimeValue: rtC.setRuntimeValue, campaignName: '', playerStats: { name: 'Hero' } });
    expect(playerIsImmuneToCondition).not.toHaveBeenCalled();
    expect(rtC.setCalls).toEqual([
      { name: 'Hero', key: 'activeConditions', value: ['charmed'], campaignName: '' },
      { name: 'Hero', key: 'activeConditionMeta', value: { charmed: { dc: 15, ability: 'wis' } }, campaignName: '' },
    ]);

    // leg d: both truthy, miss → gate invoked with the exact argument envelope, add proceeds
    const rtD = makeRuntime({ 'Hero:activeConditions': [] });
    addCondition({ combatSummary: cs, creatureName: 'Hero', conditionDef: { key: 'charmed', label: 'Charmed' }, getRuntimeValue: rtD.getRuntimeValue, setRuntimeValue: rtD.setRuntimeValue, campaignName: 'Campaign', playerStats });
    expect(playerIsImmuneToCondition).toHaveBeenCalledTimes(1);
    expect(playerIsImmuneToCondition).toHaveBeenCalledWith({
      conditionKey: 'charmed',
      playerStats,
      getRuntimeValue: rtD.getRuntimeValue,
      campaignName: 'Campaign',
    });
    // no dc/ability → no meta write (leg cited by #2238)
    expect(rtD.setCalls).toEqual([
      { name: 'Hero', key: 'activeConditions', value: ['charmed'], campaignName: 'Campaign' },
    ]);
  });

  it('appends new conditions and re-stamps a case-insensitive duplicate at the tail — replaced, never stacked', () => {
    const rt1 = makeRuntime({ 'Hero:activeConditions': ['blinded'] });
    const res1 = addCondition({ combatSummary: cs, creatureName: 'Hero', conditionDef: { key: 'charmed', label: 'Charmed' }, dc: 15, ability: 'wis', getRuntimeValue: rt1.getRuntimeValue, setRuntimeValue: rt1.setRuntimeValue, campaignName: 'Campaign', playerStats: {} });
    expect(res1).toEqual({ suppressed: false });
    expect(rt1.setCalls).toEqual([
      { name: 'Hero', key: 'activeConditions', value: ['blinded', 'charmed'], campaignName: 'Campaign' },
      { name: 'Hero', key: 'activeConditionMeta', value: { charmed: { dc: 15, ability: 'wis' } }, campaignName: 'Campaign' },
    ]);

    // duplicate 'Charmed' is filtered out and re-appended lowercase
    const rt2 = makeRuntime({ 'Hero:activeConditions': ['Charmed', 'blinded'] });
    const res2 = addCondition({ combatSummary: cs, creatureName: 'Hero', conditionDef: { key: 'charmed', label: 'Charmed' }, getRuntimeValue: rt2.getRuntimeValue, setRuntimeValue: rt2.setRuntimeValue, campaignName: '', playerStats: {} });
    expect(res2).toEqual({ suppressed: false });
    expect(rt2.setCalls).toEqual([
      { name: 'Hero', key: 'activeConditions', value: ['blinded', 'charmed'], campaignName: '' },
    ]);
  });

  it('meta merge preserves sibling entries and the target\'s extra keys while refreshing dc/ability', () => {
    const rt = makeRuntime({
      'Hero:activeConditions': ['blinded'],
      'Hero:activeConditionMeta': { blinded: { dc: 8, source: 'hex' }, poisoned: { dc: 12, ability: 'con' } },
    });

    const result = addCondition({ combatSummary: cs, creatureName: 'Hero', conditionDef: { key: 'blinded', label: 'Blinded' }, dc: 15, ability: 'wis', getRuntimeValue: rt.getRuntimeValue, setRuntimeValue: rt.setRuntimeValue, campaignName: 'Campaign', playerStats: {} });

    expect(result).toEqual({ suppressed: false });
    expect(rt.setCalls).toEqual([
      { name: 'Hero', key: 'activeConditions', value: ['blinded'], campaignName: 'Campaign' },
      { name: 'Hero', key: 'activeConditionMeta', value: { blinded: { dc: 15, ability: 'wis', source: 'hex' }, poisoned: { dc: 12, ability: 'con' } }, campaignName: 'Campaign' },
    ]);
  });
});

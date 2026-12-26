// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: Thief's Reflexes (2024 Thief master's option, public/data/2024/classes.json)
// SECOND-TURN GRANT service. This file owns the ONLY real implementation coverage:
// every consumer lane (createCreatureHandlers, initiativeProcessing, Initiative,
// creature handlers) factory-mocks this module and asserts call wiring only.
//   - opportunityTrigger.test.js owns attack-trigger gating (distinct lane).
//   - extraActionHandler.test.js owns oncePerCombat extra-action EXECUTION fed by
//     the entry this service creates.
//   - initiative-init-rolled-handler.test.jsx owns second-turn REMOVAL on new
//     initiative; initiativeService.second-turn.test.js + sseHandlers.board-order
//     own consumption of the verbatim twin shape pinned here.
// Fixtures carry the verbatim runtime info emitted by automationInfoBuilder/diverse.js
// for the disk feature (resourceKey via src/services/shared/usesKey.js:
// "Thief's Reflexes" -> 'thiefsReflexesUses').
// NO GAME CLOCKS: grants/resyncs happen only at initiative-set seams; the store is
// an argument-keyed strict fake that throws on unknown owner/key/campaign.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const HOLDER = 'AasimarTest';
const OTHER_HOLDER = 'Rogue Two';
const campaignName = 'test-campaign';
// automationInfoBuilder/diverse.js emits getRuntimeUsesKey(feature.name).
const RESOURCE_KEY = 'thiefsReflexesUses';

const h = vi.hoisted(() => {
  const values = new Map();
  const logs = [];
  const guard = (fn, owner, key, campaign) => {
    if (owner !== 'AasimarTest' && owner !== 'Rogue Two') throw new Error(`${fn}: unknown owner ${owner}`);
    if (key !== 'thiefsReflexesUses') throw new Error(`${fn}: unknown resource key ${key}`);
    if (campaign !== 'test-campaign') throw new Error(`${fn}: unknown campaign ${campaign}`);
  };
  return {
    values,
    logs,
    getRuntimeValue: vi.fn(function (owner, key, campaign) {
      if (arguments.length !== 3) throw new Error(`getRuntimeValue: expected 3 args, got ${arguments.length}`);
      guard('getRuntimeValue', owner, key, campaign);
      return values.get(owner) ?? null;
    }),
    setRuntimeValue: vi.fn(function (owner, key, value, campaign) {
      if (arguments.length !== 4) throw new Error(`setRuntimeValue: expected 4 args, got ${arguments.length}`);
      guard('setRuntimeValue', owner, key, campaign);
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`setRuntimeValue: non-numeric byte ${String(value)} for ${owner}`);
      }
      values.set(owner, value);
    }),
    addEntry: vi.fn(async (campaign, entry) => {
      if (campaign !== 'test-campaign') throw new Error(`addEntry: unknown campaign ${campaign}`);
      if (entry?.type !== 'ability_use') throw new Error(`addEntry: unexpected log type ${entry?.type}`);
      logs.push(entry);
      return {};
    }),
  };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: h.getRuntimeValue,
  setRuntimeValue: h.setRuntimeValue,
}));

vi.mock('../ui/logService.js', () => ({
  addEntry: h.addEntry,
}));

import { maybeGrantThiefsReflexesSecondTurn, isSecondTurnEntry } from './thiefsReflexesService.js';
import * as useRuntimeState from '../../hooks/runtime/useRuntimeState.js';

const TWIN_NAME = `${HOLDER} (Second Turn)`;
// Verbatim runtime info for the disk feature (public/data/2024/classes.json ->
// automation { type: extra_action, uses: 1, recharge: long_rest, oncePerCombat,
// firstRoundOnly } built by diverse.js).
const THIEFS_REFLEXES_INFO = {
  type: 'extra_action',
  name: "Thief's Reflexes",
  uses: 1,
  recharge: 'long_rest',
  oncePerTurn: false,
  oncePerCombat: true,
  firstRoundOnly: true,
  resourceKey: RESOURCE_KEY,
  hasAutomation: true,
};

function makeCharacters(withFeature = true) {
  const actions = withFeature ? [THIEFS_REFLEXES_INFO] : [];
  return [{ name: HOLDER, computedStats: { automation: { actions } } }];
}

function makeSummary(round = 1) {
  return {
    round,
    creatures: [
      { name: HOLDER, type: 'player', initiative: '18', targetName: null, concentration: null },
      { name: 'NPC 1', type: 'npc', initiative: '13', targetName: null, concentration: null },
      { name: 'NPC 2', type: 'npc', initiative: '9', targetName: null, concentration: null },
    ],
  };
}

// Verbatim twin bytes as pushed by the service (shape consumers anchor on).
const twin = (initiative) => ({
  name: TWIN_NAME,
  type: 'player',
  initiative,
  targetName: null,
  concentration: null,
  secondTurn: true,
  holderName: HOLDER,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.values.clear();
  h.logs.length = 0;
});

describe("Thief's Reflexes second-turn service", () => {
  it('grants the verbatim twin at initiative − 10 in round 1, spends the use and logs ability_use', () => {
    const cs = makeSummary();
    expect(maybeGrantThiefsReflexesSecondTurn(cs, HOLDER, campaignName, makeCharacters())).toBe(true);
    // Full twin byte-shape + store latch + single log entry — every pushed byte is a
    // consumer contract (navigation walk, card keys, holderName resolution).
    expect(cs.creatures.find(c => c.name === TWIN_NAME)).toEqual(twin('8'));
    expect(cs.creatures.map(c => c.name)).toEqual([HOLDER, 'NPC 1', 'NPC 2', TWIN_NAME]);
    expect(h.values.get(HOLDER)).toBe(0);
    expect(h.logs).toEqual([{
      type: 'ability_use',
      characterName: HOLDER,
      abilityName: "Thief's Reflexes",
      description: `${HOLDER} used Thief's Reflexes: gained a second turn at initiative 8 (18 \u2212 10) in round 1.`,
      timestamp: expect.any(Number),
    }]);
  });

  // Store byte drives grant/spend; only >0 passes. A declined grant never burns
  // the resource or logs.
  it.each([
    ['unset store defaults to declared uses (1)', null, true, 0],
    ['string byte "1" coerces and spends numeric 0', '1', true, 0],
    ['2 remaining spends down to numeric 1', 2, true, 1],
    ['0 exhausted never grants', 0, false, undefined],
  ])('resource latch: %s', (_label, stored, grants, spentTo) => {
    if (stored !== null) h.values.set(HOLDER, stored);
    const cs = makeSummary();
    expect(maybeGrantThiefsReflexesSecondTurn(cs, HOLDER, campaignName, makeCharacters())).toBe(grants);
    if (grants) {
      expect(h.values.get(HOLDER)).toBe(spentTo);
    } else {
      expect(cs.creatures.some(c => c.secondTurn)).toBe(false);
      expect(h.values.get(HOLDER)).toBe(0);
      expect(h.logs).toHaveLength(0);
    }
  });

  // NaN-GATE family PART 2(5) (fixpass⚠#371 census — thiefsReflexesService.js:55
  // coercion feeds the grant gate): `NaN <= 0` is FALSE — pre-fix the gate
  // PASSED and the grant wrote NaN − 1 into the store (this lane's fake store
  // throws on non-numeric bytes — the leak would have detonated here). The
  // landed validate-first guard refuses: no grant, no spend, loud console.error,
  // corrupt face STAYS (no overwrite-repair). Finiteness, not typeof.
  it.each([
    ['a non-numeric string', 'abc'],
    ['an object', {}],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('corrupt uses bucket (%s) refuses the grant — zero writes, corrupt face stays', (_label, corrupt) => {
    h.values.set(HOLDER, corrupt);
    const cs = makeSummary();
    const guard = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(maybeGrantThiefsReflexesSecondTurn(cs, HOLDER, campaignName, makeCharacters())).toBe(false);
      expect(cs.creatures.some(c => c.secondTurn)).toBe(false);
      expect(guard).toHaveBeenCalledWith(
        '[thiefsReflexesService] Refusing second turn — stored uses bucket is not a finite number:',
        HOLDER, RESOURCE_KEY, Number(corrupt),
      );
      expect(h.values.get(HOLDER)).toBe(corrupt);
      expect(h.logs).toHaveLength(0);
    } finally {
      guard.mockRestore();
    }
  });

  // No resourceKey on the action -> the service's DEFAULT byte fallback. The
  // strict fake store above only accepts 'thiefsReflexesUses', so a clean
  // grant+spend here proves the default key equals the shared uses-key
  // derivation (the derivation itself is pinned in automationInfoBuilder/
  // diverse.test.js + shared/usesKey.test.js — not re-asserted here).
  it('finds the feature under automation.specialActions and spends the default resource key', () => {
    const characters = [{
      name: HOLDER,
      computedStats: { automation: { specialActions: [{ type: 'extra_action', name: "Thief's Reflexes", uses: 1, firstRoundOnly: true }] } },
    }];
    const cs = makeSummary();
    expect(maybeGrantThiefsReflexesSecondTurn(cs, HOLDER, campaignName, characters)).toBe(true);
    expect(cs.creatures.find(c => c.name === TWIN_NAME)).toEqual(twin('8'));
    expect(h.values.get(HOLDER)).toBe(0);
  });

  // Every rejection cause in one table: a declined grant NEVER pushes an entry
  // (a grant always pushes exactly one), never spends, never logs.
  it.each([
    ['round 2+ (first-round-only law)', () => ({ cs: makeSummary(2), characters: makeCharacters(), name: HOLDER })],
    ['extra_action without firstRoundOnly (Action Surge-style)', () => ({
      cs: makeSummary(),
      characters: [{ name: HOLDER, computedStats: { automation: { actions: [{ type: 'extra_action', name: 'Action Surge', uses: 1 }] } } }],
      name: HOLDER,
    })],
    ['feature held by another character (lookup is holder-scoped)', () => ({
      cs: makeSummary(),
      characters: [
        { name: HOLDER, computedStats: { automation: { actions: [] } } },
        { name: OTHER_HOLDER, computedStats: { automation: { actions: [THIEFS_REFLEXES_INFO] } } },
      ],
      name: HOLDER,
    })],
    ['invoked for an npc entry (GM sets a monster initiative)', () => ({ cs: makeSummary(), characters: makeCharacters(), name: 'NPC 1' })],
    ['invoked with the twin name itself (no twin-of-twin)', () => {
      const cs = makeSummary();
      cs.creatures.push(twin('8'));
      return { cs, characters: makeCharacters(), name: TWIN_NAME };
    }],
    ...[[''], [null], ['abc']].map(([initiative]) => [
      `holder initiative ${JSON.stringify(initiative)} is not a number`,
      () => {
        const cs = makeSummary();
        cs.creatures.find(c => c.name === HOLDER).initiative = initiative;
        return { cs, characters: makeCharacters(), name: HOLDER };
      },
    ]),
  ])('never grants for %s', (_label, setup) => {
    const { cs, characters, name } = setup();
    const before = cs.creatures.length;
    expect(maybeGrantThiefsReflexesSecondTurn(cs, name, campaignName, characters)).toBe(false);
    expect(cs.creatures.length).toBe(before);
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(h.logs).toHaveLength(0);
  });

  it('is idempotent, re-syncs the twin on holder moves and voids stale arrival keys', () => {
    const cs = makeSummary();
    const characters = makeCharacters();
    expect(maybeGrantThiefsReflexesSecondTurn(cs, HOLDER, campaignName, characters)).toBe(true);
    h.addEntry.mockClear();
    h.logs.length = 0;

    // Same initiative: no re-grant, no re-spend.
    expect(maybeGrantThiefsReflexesSecondTurn(cs, HOLDER, campaignName, characters)).toBe(false);
    // Stale-key seam law (ruling 2026-12-09): a resync re-write is not a rejoin
    // landing — a leftover `initiativeArrival` from an earlier anchored rejoin
    // must not silently bend a later tie.
    const twinRow = cs.creatures.find(c => c.name === TWIN_NAME);
    twinRow.initiativeArrival = 3;
    // Holder moves to 20 -> twin follows to 10, list re-sorted, still one twin,
    // arrival key voided, no spend, no log.
    cs.creatures.find(c => c.name === HOLDER).initiative = '20';
    expect(maybeGrantThiefsReflexesSecondTurn(cs, HOLDER, campaignName, characters)).toBe(false);
    expect(cs.creatures.filter(c => c.secondTurn).length).toBe(1);
    expect(twinRow).toEqual(twin('10'));
    expect(twinRow.initiativeArrival).toBeUndefined();
    expect(cs.creatures.map(c => c.name)).toEqual([HOLDER, 'NPC 1', TWIN_NAME, 'NPC 2']);
    expect(h.values.get(HOLDER)).toBe(0);
    expect(h.logs).toHaveLength(0);
  });

  it('isSecondTurnEntry flags only structural second-turn entries', () => {
    expect(isSecondTurnEntry({ secondTurn: true })).toBe(true);
    expect(isSecondTurnEntry({ name: HOLDER })).toBe(false);
    expect(isSecondTurnEntry(null)).toBe(false);
  });
});

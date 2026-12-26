// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-29
/**
 * Feature-decision lane: steps/features/slasher.js (2024 Slasher feat —
 * Enhanced Critical: slashing crit rides Disadvantage on the target's
 * attack rolls until the start of the attacker's next turn).
 * Closes the pass #2026 coverage gap ("slasher.js has no step test" — the
 * hook lane useAttackDamageResolution.feats.test.js keeps its consumer-
 * integration leg; step internals are owned here).
 *
 * Owns: the slashing damage-type byte gate (condition AND the handler's
 * own re-check — the handler is gate-complete, so it stays silent even if
 * the pipeline mounted it on a non-qualifying ctx), the crit gate both
 * faces, the conditional_advantage + critical_hit_slashing find bytes,
 * the campaign-keyed targetEffects append (existing rows survive), the
 * exact te / addExpiration / addEntry bytes, every no-write refusal leg
 * (no context, no target, target without a name, missing feat row), and
 * the log-failure .catch console.error lane (writes still stand).
 *
 * Return contract: the slasher step NEVER reforges prevData — both the
 * fire and every refusal leg return { data: prevData } by reference; the
 * effect flows exclusively through the targetEffects store.
 *
 * Disk anchor: public/data/2024/feats.json → "Slasher" (index "slasher"),
 * benefits[2] "Enhanced Critical" — the fixture passive's type/trigger
 * bytes are read live from that row (disk-anchor test below quotes the
 * rest verbatim). 5e feats.json has NO Slasher row — 2024-only feat.
 * sc.name is copied verbatim by the step into the te source, expiration
 * source, and log abilityName; the fixture name mirrors the hook lane and
 * crusher.test.js convention ('Slasher Enhanced Critical').
 *
 * Store mock is faithful to useRuntimeState.js (reads consume
 * (characterKey, propertyName) only — the campaign byte is passed by
 * callers but ignored in-process; writes record the full campaign-keyed
 * tuple for byte pinning): #1049/#1051 shape, no call-scanning fake.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ── Mocks (1:1 with slasher.js's real import set) ──────────────────

// Faithful to useRuntimeState.js: reads by (characterKey, propertyName)
// only; writes record the full campaign-keyed tuple (#1049 shape).
const runtimeStore = {};
const runtimeWrites = [];
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (characterKey, propertyName) =>
    runtimeStore[`${characterKey}:${propertyName}`] ?? null,
  setRuntimeValue: (characterKey, propertyName, value, campaignName) => {
    runtimeWrites.push([characterKey, propertyName, value, campaignName]);
    runtimeStore[`${characterKey}:${propertyName}`] = value;
  },
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────────

import { slasher } from './slasher.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';

// ── Disk anchor + helpers ──────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const PREV = { formula: '1d8+3', total: 7, rolls: [4, 3] };

// public/data/2024/feats.json → Slasher.benefits[2].automation (index "slasher").
const SLASHER_ROW = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'),
).find((f) => f.name === 'Slasher');
const SLASHER_CC_ROW = SLASHER_ROW.benefits.find(
  (b) => b.automation?.trigger === 'critical_hit_slashing',
);

// Passive shaped by the builder lane (conditional.js: name = feature name);
// the step reads type/trigger for the find and copies name verbatim.
function ccPassive(overrides = {}) {
  return {
    type: SLASHER_CC_ROW.automation.type,     // 'conditional_advantage'
    trigger: SLASHER_CC_ROW.automation.trigger, // 'critical_hit_slashing'
    name: 'Slasher Enhanced Critical',
    ...overrides,
  };
}

function makeStats(passives) {
  return { name: 'Fighter1', automation: { passives } };
}

function makeCtx(overrides = {}) {
  return {
    campaignName: CAMPAIGN,
    playerStats: makeStats([ccPassive()]),
    attack: { name: 'Longsword', damageType: 'slashing' },
    isCrit: true,
    ...overrides,
  };
}

function writtenEffects() {
  return (runtimeWrites.filter((w) => w[1] === 'targetEffects').slice(-1)[0] || [])[2] || [];
}

// Arm the target lane: context present, target resolvable.
function arm({ target = { name: 'Goblin1' } } = {}) {
  getCombatContext.mockResolvedValue({ creatures: [] });
  getTargetFromAttacker.mockReturnValue(target);
}

// ── Tests ──────────────────────────────────────────────────────────

describe('slasher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    runtimeWrites.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('step identity: name byte and condition/handler shapes', () => {
    expect(slasher.name).toBe('slasher');
    expect(typeof slasher.condition).toBe('function');
    expect(typeof slasher.handler).toBe('function');
  });

  it('disk anchor: the 2024 feats.json Slasher Enhanced Critical row still authors the bytes the step gates on', () => {
    // If this row drifts, the find bytes below are stale — this lane fails.
    expect(SLASHER_ROW.index).toBe('slasher');
    expect(SLASHER_CC_ROW.name).toBe('Enhanced Critical');
    expect(SLASHER_CC_ROW.type).toBe('passive');
    expect(SLASHER_CC_ROW.automation).toEqual({
      type: 'conditional_advantage',
      trigger: 'critical_hit_slashing',
      target: 'target_attack_rolls',
      effect: 'disadvantage',
      duration: 'until_start_of_next_turn',
      casting_time: 'passive',
    });
  });

  it('condition opens only on slashing damage with passives present', () => {
    expect(slasher.condition(makeCtx())).toBe(true);
    expect(slasher.condition(makeCtx({ attack: { damageType: 'Slashing' } }))).toBe(true); // case-folded byte
    expect(slasher.condition(makeCtx({ attack: { damageType: 'piercing' } }))).toBe(false);
    expect(slasher.condition(makeCtx({ attack: undefined }))).toBe(false);
    expect(slasher.condition(makeCtx({ playerStats: makeStats(undefined) }))).toBe(false);
    // Pinned-as-observed: an EMPTY passives array is truthy — the condition
    // opens, the handler's find then refuses. Same quirk class as crusher.
    expect(slasher.condition(makeCtx({ playerStats: makeStats([]) }))).toBe(true);
  });

  it('slashing crit fires: te append byte (existing rows survive), expiration tuple, exact log bytes, prevData untouched by reference', async () => {
    arm();
    runtimeStore['campaign:targetEffects'] = [
      { target: 'Goblin1', source: 'Hex', effect: 'hex', duration: 'until_end_of_turn' },
    ];

    const result = await slasher.handler(makeCtx(), PREV);

    expect(result).toBeInstanceOf(Object);
    expect(result.data).toBe(PREV); // the slasher step never reforges damage data
    expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
    expect(getTargetFromAttacker).toHaveBeenCalledWith({ creatures: [] }, 'Fighter1');

    expect(runtimeWrites).toHaveLength(1); // one write, campaign lane
    expect(writtenEffects()).toEqual([
      { target: 'Goblin1', source: 'Hex', effect: 'hex', duration: 'until_end_of_turn' },
      {
        target: 'Goblin1',
        source: 'Slasher Enhanced Critical',
        effect: 'slasher_enhanced_critical',
        duration: 'until_start_of_next_turn',
      },
    ]);
    const write = runtimeWrites.find((w) => w[1] === 'targetEffects');
    expect([write[0], write[1], write[3]]).toEqual(['campaign', 'targetEffects', CAMPAIGN]);

    expect(addExpiration).toHaveBeenCalledWith({
      attackerName: 'Fighter1',
      targetName: 'Goblin1',
      effects: [{ type: 'remove_target_effect', effectKey: 'slasher_enhanced_critical', source: 'Slasher Enhanced Critical' }],
      campaignName: CAMPAIGN,
      rounds: undefined,
      expireOnCreatureName: 'Fighter1',
    });
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: 'Fighter1',
      abilityName: 'Slasher Enhanced Critical',
      description: "Fighter1 scored a critical hit with slashing damage on Goblin1. Goblin1 has Disadvantage on attack rolls until the start of Fighter1's next turn.",
    });
  });

  it('empty store seeds [effect] only (the || [] byte)', async () => {
    arm();
    await slasher.handler(makeCtx(), PREV);
    expect(writtenEffects()).toEqual([
      {
        target: 'Goblin1',
        source: 'Slasher Enhanced Critical',
        effect: 'slasher_enhanced_critical',
        duration: 'until_start_of_next_turn',
      },
    ]);
  });

  it('crit gate both faces: non-crit slashing hit is fully silent (context never even read)', async () => {
    arm();
    const result = await slasher.handler(makeCtx({ isCrit: false }), PREV);

    expect(result.data).toBe(PREV);
    expect(getCombatContext).not.toHaveBeenCalled(); // gate precedes the context read
    expect(runtimeWrites).toEqual([]);
    expect(addExpiration).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('handler is gate-complete: non-slashing ctx stays silent even when invoked directly', async () => {
    arm();
    for (const attack of [
      { name: 'Warpick', damageType: 'piercing' },
      { name: 'Warhammer', damageType: 'Bludgeoning' },
      undefined,
    ]) {
      const result = await slasher.handler(makeCtx({ attack }), PREV);
      expect(result.data).toBe(PREV);
    }
    expect(runtimeWrites).toEqual([]);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('missing/off-lane passive refuses before any context read: type mismatch, trigger mismatch, empty list', async () => {
    arm();
    for (const passives of [
      undefined,
      [],
      [{ type: 'conditional_disadvantage', trigger: 'critical_hit_slashing', name: 'Near Miss' }],
      [{ type: 'conditional_advantage', trigger: 'critical_hit_bludgeoning', name: 'Crusher Enhanced Critical' }], // Crusher's lane, never this step
    ]) {
      const result = await slasher.handler(makeCtx({ playerStats: makeStats(passives) }), PREV);
      expect(result.data).toBe(PREV);
    }
    expect(getCombatContext).not.toHaveBeenCalled(); // find precedes the context read
    expect(runtimeWrites).toEqual([]);
    expect(addExpiration).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('unresolvable target legs stay unwritten: null context, null target, nameless target', async () => {
    // getCombatContext resolves falsy → `cs ? … : null` short-circuit.
    getCombatContext.mockResolvedValue(null);
    await slasher.handler(makeCtx(), PREV);
    expect(getTargetFromAttacker).not.toHaveBeenCalled();
    expect(runtimeWrites).toEqual([]);

    // Context present but no target derivable from the attacker.
    getCombatContext.mockResolvedValue({ creatures: [] });
    for (const target of [null, undefined, {}]) {
      runtimeWrites.length = 0;
      getTargetFromAttacker.mockReturnValue(target); // explicit: no destructure-default rescue
      const result = await slasher.handler(makeCtx(), PREV);
      expect(result.data).toBe(PREV);
      expect(runtimeWrites).toEqual([]);
      expect(addExpiration).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    }
  });

  it('log rejection only logs console.error: te + expiration writes stand, handler still resolves', async () => {
    arm();
    const err = new Error('log disk on fire');
    addEntry.mockRejectedValue(err);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await slasher.handler(makeCtx(), PREV);

    expect(result.data).toBe(PREV);
    expect(writtenEffects().map((e) => e.effect)).toEqual(['slasher_enhanced_critical']);
    expect(addExpiration).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('[slasher] Error logging:', err);
  });
});

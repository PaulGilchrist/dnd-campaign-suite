// @maintained-by-ai 2026-12-10
// randomEventService × route archetype bias (travel-route-choices plan §4):
// the committed route's archetype shifts the roll exactly like the
// terrain/weather mods — eventChanceBreakdown gains the routeMod leg (the
// TravelPanel Events row attributes it), shouldTriggerEvent reads the same
// total, and generateRandomEvent's type weights multiply by the archetype's
// eventWeights (the table stays the one content source — biases reshape,
// never add). No archetype = byte-identical pre-feature behavior.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  eventChanceBreakdown,
  effectiveEventChance,
  shouldTriggerEvent,
  generateRandomEvent,
} from './randomEventService.js';

const INFILTRATION = {
  id: 'infiltration', label: 'Enemy Territory',
  eventChanceBias: 0.03, eventWeights: { combat: 1.8, npc: 1.4 },
};
const WILDERNESS = {
  id: 'wilderness', label: 'Wilderness',
  eventChanceBias: 0, eventWeights: { navigation: 2 },
};

describe('eventChanceBreakdown — the routeMod leg', () => {
  it('adds the archetype bias on top of base + terrain + weather', () => {
    expect(eventChanceBreakdown('plains', null, 'normal', INFILTRATION)).toEqual({
      base: 0.12, terrainMod: 0, weatherMod: 0, routeMod: 0.03, total: expect.closeTo(0.15, 10),
    });
  });

  it('no archetype (or a malformed one) → routeMod 0, byte-identical totals', () => {
    const without = eventChanceBreakdown('swamp', null, 'normal');
    expect(without.routeMod).toBe(0);
    expect(eventChanceBreakdown('swamp', null, 'normal', null)).toEqual(without);
    expect(eventChanceBreakdown('swamp', null, 'normal', {})).toEqual(without);
    expect(eventChanceBreakdown('swamp', null, 'normal', { eventChanceBias: 'high' })).toEqual(without);
    // A real archetype with a zero bias (wilderness) also rides routeMod 0.
    expect(eventChanceBreakdown('swamp', null, 'normal', WILDERNESS)).toEqual(without);
  });

  it('a zero-frequency roll stays all-zero — the bias never resurrects a none roll', () => {
    expect(eventChanceBreakdown('plains', null, 'none', INFILTRATION)).toEqual({
      base: 0, terrainMod: 0, weatherMod: 0, routeMod: 0, total: 0,
    });
  });
});

describe('shouldTriggerEvent — the roll reads the biased total', () => {
  let randomSpy;
  beforeEach(() => { randomSpy = vi.spyOn(Math, 'random'); });
  afterEach(() => randomSpy.mockRestore());

  it('fires only with the archetype bias included (display and roll share ONE formula)', () => {
    // plains + normal = 0.12; + infiltration 0.03 = 0.15. A roll at 0.13
    // fires ONLY when the bias is in the total.
    randomSpy.mockReturnValue(0.13);
    expect(shouldTriggerEvent('plains', null, 'normal')).toBe(false);
    expect(shouldTriggerEvent('plains', null, 'normal', INFILTRATION)).toBe(true);
    const biased = effectiveEventChance('plains', null, 'normal', INFILTRATION);
    randomSpy.mockReturnValue(biased);
    expect(shouldTriggerEvent('plains', null, 'normal', INFILTRATION)).toBe(false);
  });
});

describe('generateRandomEvent — the type-weight bias', () => {
  let randomSpy;
  beforeEach(() => { randomSpy = vi.spyOn(Math, 'random'); });
  afterEach(() => randomSpy.mockRestore());

  it('no archetype → byte-identical to the pre-feature face', () => {
    randomSpy.mockReturnValue(0.31);
    const plain = generateRandomEvent('plains');
    randomSpy.mockReturnValue(0.31);
    const withNull = generateRandomEvent('plains', null);
    expect(plain).toEqual(withNull);
  });

  it('infiltration widens the combat band: a discovery roll unbiomed is combat biased', () => {
    // Plains table (order matters): combat 20, combat 10, discovery 15, …
    // Unbiomed total 100 — the combat band ends at 0.30 of the mass, so a
    // 0.31 roll opens the Abandoned Cart (discovery). Biased (combat ×1.8 →
    // 36+18, total 124) the same roll lands at 38.4 — inside the widened
    // combat band.
    randomSpy.mockReturnValue(0.31);
    expect(generateRandomEvent('plains').type).toBe('discovery');
    randomSpy.mockReturnValue(0.31);
    expect(generateRandomEvent('plains', INFILTRATION).type).toBe('combat');
  });

  it('the bias reshapes weights, never the table (unknown types stay at ×1)', () => {
    randomSpy.mockReturnValue(0);
    const biased = generateRandomEvent('plains', { eventWeights: { nonsense: 5 } });
    randomSpy.mockReturnValue(0);
    const plain = generateRandomEvent('plains');
    // An unknown-type bias changes nothing: the opener is identical.
    expect(biased.title).toBe(plain.title);
  });

  it('a malformed weights object degrades to the unbiomed table (shape-read, not a crash)', () => {
    randomSpy.mockReturnValue(0);
    const result = generateRandomEvent('plains', { eventWeights: 'combat' });
    expect(result.type).toBe('combat');
    expect(result.weight).toBe(20); // the raw table weight survives unmultiplied
  });
});
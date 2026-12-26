// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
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
      base: 0.12, terrainMod: 0, weatherMod: 0, routeMod: 0.03, modShift: 0, total: expect.closeTo(0.15, 10),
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
      base: 0, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0, total: 0,
    });
  });

  it('the eventModShift leg rides the SAME breakdown (travel-events-expansion plan §1)', () => {
    // A journey challenge's aftermath shift (+5%) attributes like every leg.
    expect(eventChanceBreakdown('plains', null, 'normal', null, 0.05)).toEqual({
      base: 0.12, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0.05, total: expect.closeTo(0.17, 10),
    });
    // A non-numeric shift is coerced to 0 (the roll fail-closes the same way).
    expect(eventChanceBreakdown('plains', null, 'normal', null, 'high').modShift).toBe(0);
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

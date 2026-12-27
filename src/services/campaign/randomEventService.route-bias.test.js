// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:32:57
// randomEventService × route archetype bias (travel-route-choices plan §4):
// this file owns the SERVICE side of the routeMod leg — the committed
// route's archetype eventChanceBias rides eventChanceBreakdown exactly like
// terrain/weather (the TravelPanel Events row attributes it) and
// shouldTriggerEvent's roll reads the SAME biased total. The modShift leg
// (travel-events-expansion plan §1) also lives here. Display-side
// attribution is pinned in TravelPanel.route-picker.test.jsx, the
// archetype eventWeights pick bias in travelEventPool.test.js, and the
// none/invalid no-roll lane in randomEventService.effective-event-chance
// .test.js — none of those are duplicated here.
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
const RAIN = { condition: 'rain', label: 'Rain', encounterMod: 10 };

describe('eventChanceBreakdown — the routeMod leg', () => {
  it('adds the archetype bias on top of the pressure base + terrain + weather', () => {
    // R6: the base leg is the pressure die (quiet 0 normal = 1-in-6). swamp
    // (+0.08) + rain (+0.10) + infiltration (+0.03): every leg lands in its
    // own field and sums into the total.
    expect(eventChanceBreakdown('swamp', RAIN, 'normal', { routeArchetype: INFILTRATION })).toEqual({
      pressure: 1 / 6, terrainMod: 0.08, weatherMod: 0.1, routeMod: 0.03, modShift: 0,
      total: expect.closeTo(1 / 6 + 0.21, 10),
    });
  });

  it('no archetype (or a non-numeric bias) → routeMod 0, byte-identical totals', () => {
    const without = eventChanceBreakdown('swamp', null, 'normal');
    expect(without.routeMod).toBe(0);
    expect(eventChanceBreakdown('swamp', null, 'normal', { routeArchetype: null })).toEqual(without);
    expect(eventChanceBreakdown('swamp', null, 'normal', { routeArchetype: { eventChanceBias: 'high' } })).toEqual(without);
  });

  it('the eventModShift leg rides the SAME breakdown (travel-events-expansion plan §1)', () => {
    // A journey challenge's aftermath shift (+5%) attributes like every leg.
    expect(eventChanceBreakdown('plains', null, 'normal', { eventModShift: 0.05 })).toEqual({
      pressure: 1 / 6, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0.05, total: expect.closeTo(1 / 6 + 0.05, 10),
    });
    // A non-numeric shift is coerced to 0 (the roll fail-closes the same way).
    expect(eventChanceBreakdown('plains', null, 'normal', { eventModShift: 'high' }).modShift).toBe(0);
  });
});

describe('shouldTriggerEvent — the roll reads the biased total', () => {
  let randomSpy;
  beforeEach(() => { randomSpy = vi.spyOn(Math, 'random'); });
  afterEach(() => randomSpy.mockRestore());

  it('fires only with the archetype bias included (display and roll share ONE formula)', () => {
    // R6: plains + normal = 1-in-6 ≈ 0.1667; + infiltration 0.03 ≈ 0.1967.
    // A roll at 0.18 fires ONLY when the bias is in the total.
    randomSpy.mockReturnValue(0.18);
    expect(shouldTriggerEvent('plains', null, 'normal')).toBe(false);
    expect(shouldTriggerEvent('plains', null, 'normal', { routeArchetype: INFILTRATION })).toBe(true);
    // The biased total itself is the strict-< boundary (shared-formula proof).
    randomSpy.mockReturnValue(effectiveEventChance('plains', null, 'normal', { routeArchetype: INFILTRATION }));
    expect(shouldTriggerEvent('plains', null, 'normal', { routeArchetype: INFILTRATION })).toBe(false);
  });
});

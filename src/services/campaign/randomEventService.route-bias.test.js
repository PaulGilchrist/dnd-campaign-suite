// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:33:19
// randomEventService × attribution legs (travel-route-choices plan §4 +
// travel-events-expansion plan §1): this file owns the SERVICE side of the
// routeMod and modShift legs — the committed route's archetype eventChanceBias
// and a journey challenge's aftermath shift each ride eventChanceBreakdown
// exactly like terrain/weather (the TravelPanel Events rows attribute them) and
// shouldTriggerEvent's roll reads the SAME biased total; absent/non-numeric
// legs coerce to their zero fields. Display-side attribution is pinned in
// TravelPanel.route-picker.test.jsx, the archetype eventWeights pick bias in
// travelEventPool.test.js, the hook wiring in useTravelManagement.travel-route
// .test.js, and the none/invalid no-roll lane in
// randomEventService.effective-event-chance.test.js — none of those are
// duplicated here.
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

describe('eventChanceBreakdown — the routeMod and modShift legs', () => {
  it.each([
    {
      name: 'the archetype bias rides on top of pressure + terrain + weather',
      terrain: 'swamp', weather: RAIN, frequencyKey: 'normal',
      mods: { routeArchetype: INFILTRATION },
      expected: {
        pressure: 1 / 6, terrainMod: 0.08, weatherMod: 0.1, routeMod: 0.03, modShift: 0,
        total: expect.closeTo(1 / 6 + 0.21, 10),
      },
    },
    {
      name: 'the journey-challenge shift attributes like every other leg',
      terrain: 'plains', weather: null, frequencyKey: 'normal',
      mods: { eventModShift: 0.05 },
      expected: {
        pressure: 1 / 6, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0.05,
        total: expect.closeTo(1 / 6 + 0.05, 10),
      },
    },
  ])('$name', ({ terrain, weather, frequencyKey, mods, expected }) => {
    // R6: the base leg is the pressure die (quiet 0 normal = 1-in-6). Every
    // attribution leg lands in its own field and sums into the total.
    expect(eventChanceBreakdown(terrain, weather, frequencyKey, mods)).toEqual(expected);
  });

  it('absent, null, or non-numeric legs coerce to zero — identical breakdowns to the no-mods baseline', () => {
    // The no-mods baseline on plains: every mod field is exactly 0, so any
    // leaked value in a variant breaks the equality.
    const without = eventChanceBreakdown('plains', null, 'normal');
    expect(without.routeMod).toBe(0);
    expect(without.modShift).toBe(0);
    expect(eventChanceBreakdown('plains', null, 'normal', { routeArchetype: null })).toEqual(without);
    expect(eventChanceBreakdown('plains', null, 'normal', { routeArchetype: { eventChanceBias: 'high' } })).toEqual(without);
    // A non-numeric shift coerces to 0 — unlike a poisoned weather mod (the
    // NaN lane in effective-event-chance.test.js), the roll does NOT
    // fail-close here; it rolls on the coerced total.
    expect(eventChanceBreakdown('plains', null, 'normal', { eventModShift: 'high' })).toEqual(without);
  });
});

describe('shouldTriggerEvent — the roll reads the biased total', () => {
  let randomSpy;
  beforeEach(() => { randomSpy = vi.spyOn(Math, 'random'); });
  afterEach(() => randomSpy.mockRestore());

  it.each([
    { name: 'archetype bias', mods: { routeArchetype: INFILTRATION } },
    { name: 'challenge shift', mods: { eventModShift: 0.05 } },
  ])('a 0.18 roll fires ONLY with the $name in the total — and refuses exactly at it', ({ mods }) => {
    // R6: plains + normal = 1-in-6 ≈ 0.1667; the leg lifts the total to
    // ≈ 0.1967 (+0.03 bias) / ≈ 0.2167 (+0.05 shift) — a 0.18 roll splits
    // them, so it fires ONLY when the leg is in the total.
    randomSpy.mockReturnValue(0.18);
    expect(shouldTriggerEvent('plains', null, 'normal')).toBe(false);
    expect(shouldTriggerEvent('plains', null, 'normal', mods)).toBe(true);
    // The biased total itself is the strict-< boundary (shared-formula proof).
    randomSpy.mockReturnValue(effectiveEventChance('plains', null, 'normal', mods));
    expect(shouldTriggerEvent('plains', null, 'normal', mods)).toBe(false);
  });
});
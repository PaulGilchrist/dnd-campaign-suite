// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:26:09
// Regression pin for bug-event-chance-label-ignores-mods: the TravelPanel
// readout and shouldTriggerEvent must share ONE formula. This file pins the
// SERVICE side of that contract: the shared breakdown legs + total, the
// quiet-hex counter wiring into the pressure leg, the none/invalid no-roll
// lane (RNG never touched), the roll-vs-total boundary agreement, the R6
// total clamp, and the NaN fail-closed roll lane. NOT here (pinned in the
// siblings): the terrain tier table NON-CIRCULARLY (randomEventService.test
// .js), the routeMod/modShift legs (randomEventService.route-bias.test.js),
// the pressure pure math (travelPressureService.test.js), and the display
// copy + attribution rounding (TravelPanel.effective-event-chance.test.jsx).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  shouldTriggerEvent,
  effectiveEventChance,
  eventChanceBreakdown,
} from './randomEventService.js';

const RAIN = { condition: 'rain', label: 'Rain', encounterMod: 10 };
const FOG = { condition: 'fog', label: 'Fog', encounterMod: -10 };

describe('effectiveEventChance (shared display/roll formula)', () => {
  let randomSpy;

  beforeEach(() => {
    randomSpy = vi.spyOn(Math, 'random');
  });

  afterEach(() => {
    randomSpy.mockRestore();
  });

  it('attributes the pressure, terrain, and weather legs into ONE total', () => {
    // R6 (hex-crawl-travel-rework): the base leg IS the pressure die — quiet 0
    // at normal = 1-in-6. The exact session that reproduced the bug: Normal +
    // plains + rain(+10) reads 1-in-6 + 10 ≈ 26.7%, not the retired table's 12%.
    expect(eventChanceBreakdown('plains', RAIN, 'normal')).toEqual({
      pressure: 1 / 6, terrainMod: 0, weatherMod: 0.1, routeMod: 0, modShift: 0,
      total: expect.closeTo(1 / 6 + 0.1, 10),
    });
    // Negative weather mods subtract (fog -10 on plains).
    expect(eventChanceBreakdown('plains', FOG, 'normal').total).toBeCloseTo(1 / 6 - 0.1, 10);
    // An unknown terrain contributes nothing — the table is a lookup, not a guess.
    expect(effectiveEventChance('jungle', null, 'normal')).toBeCloseTo(1 / 6, 10);
  });

  it('the quiet-hex counter rides the pressure leg into the shared total', () => {
    // The climb MATH is pinned in travelPressureService.test.js; what must
    // stay true HERE is the wiring: eventChanceBreakdown reads the counter
    // from mods and the climbed pressure rides the total additively.
    expect(eventChanceBreakdown('plains', null, 'normal').pressure).toBeCloseTo(1 / 6, 10);
    expect(eventChanceBreakdown('plains', null, 'normal', { pressureQuietHexes: 2 }).pressure).toBeCloseTo(3 / 6, 10);
    expect(eventChanceBreakdown('plains', RAIN, 'normal', { pressureQuietHexes: 2 }).total).toBeCloseTo(3 / 6 + 0.1, 10);
    // The die follows the frequency key (the table carries labels only).
    expect(eventChanceBreakdown('plains', null, 'sparse').pressure).toBeCloseTo(1 / 8, 10);
  });

  it('none/invalid frequency: all-zero breakdown and the roll is never attempted', () => {
    // An invalid key hits the null-die branch; a live RAIN mod must not leak
    // into an all-zero breakdown (mods never resurrect a none roll).
    expect(eventChanceBreakdown('swamp', RAIN, 'bogus')).toEqual({
      pressure: 0, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0, total: 0,
    });
    // The roll fail-closes BEFORE touching the RNG: 'none' rides no die and
    // 'bogus' is no such frequency — both refuse without consuming randomness.
    expect(shouldTriggerEvent('swamp', RAIN, 'none')).toBe(false);
    expect(shouldTriggerEvent('swamp', RAIN, 'bogus')).toBe(false);
    expect(randomSpy).not.toHaveBeenCalled();
  });

  it('the roll fires just below the shared total and refuses exactly at it', () => {
    // Roll-vs-total agreement across every live frequency with null,
    // negative, and positive weather. (The full terrain × frequency tier
    // matrix lives NON-CIRCULARLY in randomEventService.test.js — re-deriving
    // every threshold from this same formula here would only re-prove
    // additivity, not the shared-formula contract.)
    const cases = [
      ['plains', null, 'sparse'],
      ['plains', FOG, 'sparse'],
      ['plains', RAIN, 'normal'],
      ['plains', FOG, 'normal'],
      ['swamp', RAIN, 'frequent'],
      ['swamp', { encounterMod: 30 }, 'frequent'],
    ];
    for (const [terrain, weather, key] of cases) {
      const total = effectiveEventChance(terrain, weather, key);
      // Just under the threshold fires; the threshold itself refuses (strict
      // <). The boundary mocks use the EXACT float the shared formula
      // computes, so a hand-written decimal can't mask drift.
      randomSpy.mockReturnValue(total - 0.0001);
      expect(shouldTriggerEvent(terrain, weather, key), `${terrain}/${key}`).toBe(true);
      randomSpy.mockReturnValue(total);
      expect(shouldTriggerEvent(terrain, weather, key), `${terrain}/${key}`).toBe(false);
    }
  });

  it('the total clamps to certainty (owner ruling R6) — past-1 sums still fire', () => {
    // Quiet 5 at normal = 6/6 certain; swamp +8 and rain +10 would sum to
    // 1.18 — the clamp holds the total at 1 (the climb never exceeds certainty).
    expect(eventChanceBreakdown('swamp', RAIN, 'normal', { pressureQuietHexes: 5 }).total).toBe(1);
    // A clamped certainty fires on every real roll (Math.random() < 1 always).
    randomSpy.mockReturnValue(0.999999);
    expect(shouldTriggerEvent('swamp', RAIN, 'normal', { pressureQuietHexes: 5 })).toBe(true);
  });

  it('keeps the NaN fail-closed lane — a poisoned total never fires the roll', () => {
    // A non-numeric encounterMod poisons the total (NaN); the display falls
    // back to the base label (pinned in the TravelPanel test) and the roll
    // must refuse rather than fire on a NaN comparison.
    expect(Number.isFinite(effectiveEventChance('plains', { encounterMod: 'abc' }, 'sparse'))).toBe(false);
    randomSpy.mockReturnValue(0);
    expect(shouldTriggerEvent('plains', { encounterMod: 'abc' }, 'sparse')).toBe(false);
  });
});
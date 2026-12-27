// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Regression pin for bug-event-chance-label-ignores-mods: the TravelPanel
// readout and shouldTriggerEvent must share ONE formula. This file pins the
// SERVICE side of that contract: the shared eventChanceBreakdown legs, the
// none/invalid no-roll lane, the roll-vs-total agreement matrix (fires just
// below, refuses at/above — incl. negative totals), and the NaN fail-closed
// lane. The frequency table values + terrain modifier tiers live in
// randomEventService.test.js, the routeMod/modShift legs in
// randomEventService.route-bias.test.js, and the display-side attribution +
// rounding in TravelPanel.effective-event-chance.test.jsx.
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
    // Terrain mods stack on the weather mod (swamp +8, rain +10).
    expect(eventChanceBreakdown('swamp', RAIN, 'normal')).toEqual({
      pressure: 1 / 6, terrainMod: 0.08, weatherMod: 0.1, routeMod: 0, modShift: 0,
      total: expect.closeTo(1 / 6 + 0.18, 10),
    });
    // Negative weather mods subtract (fog -10 on plains).
    expect(eventChanceBreakdown('plains', FOG, 'normal').total).toBeCloseTo(1 / 6 - 0.1, 10);
    // An unknown terrain contributes nothing — the table is a lookup, not a guess.
    expect(effectiveEventChance('jungle', null, 'normal')).toBeCloseTo(1 / 6, 10);
  });

  // R6: the quiet-hex climb — (quiet+1)/dieSize, one face per quiet hex at the
  // pace rate (the counter), capped at certainty on the die's last face.
  it('the pressure leg climbs one face per quiet hex and caps at certainty', () => {
    expect(eventChanceBreakdown('plains', null, 'normal', { pressureQuietHexes: 0 }).pressure).toBeCloseTo(1 / 6, 10);
    expect(eventChanceBreakdown('plains', null, 'normal', { pressureQuietHexes: 2 }).pressure).toBeCloseTo(3 / 6, 10);
    expect(eventChanceBreakdown('plains', null, 'normal', { pressureQuietHexes: 5 }).pressure).toBeCloseTo(1, 10);
    // Beyond the die the cap holds (the climb never exceeds certainty).
    expect(eventChanceBreakdown('plains', null, 'normal', { pressureQuietHexes: 40 }).pressure).toBeCloseTo(1, 10);
    // The die follows the frequency: sparse climbs slower, frequent faster.
    expect(eventChanceBreakdown('plains', null, 'sparse', { pressureQuietHexes: 1 }).pressure).toBeCloseTo(2 / 8, 10);
    expect(eventChanceBreakdown('plains', null, 'frequent', { pressureQuietHexes: 1 }).pressure).toBeCloseTo(2 / 4, 10);
    // A negative/absent counter reads the opening face, never a fabricated climb.
    expect(eventChanceBreakdown('plains', null, 'normal', { pressureQuietHexes: -3 }).pressure).toBeCloseTo(1 / 6, 10);
  });

  it('none/invalid frequency: all-zero breakdown and the roll is never attempted', () => {
    // An invalid key hits the null-die branch; a live RAIN mod must not leak
    // into an all-zero breakdown (mods never resurrect a none roll).
    expect(eventChanceBreakdown('swamp', RAIN, 'bogus')).toEqual({
      pressure: 0, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0, total: 0,
    });
    // The roll fail-closes BEFORE touching the RNG: 'none' rides no die and
    // 'bogus' is no such frequency — both refuse without consuming randomness.
    randomSpy.mockReturnValue(0);
    expect(shouldTriggerEvent('swamp', RAIN, 'none')).toBe(false);
    expect(shouldTriggerEvent('swamp', RAIN, 'bogus')).toBe(false);
    expect(randomSpy).not.toHaveBeenCalled();
  });

  it('the roll matches the displayed total across every terrain × weather × frequency tier', () => {
    const terrains = ['plains', 'forest', 'hills', 'mountains', 'swamp', 'desert', 'tundra', 'beach'];
    const weathers = [null, { encounterMod: 0 }, RAIN, FOG, { encounterMod: 30 }];
    const keys = ['sparse', 'normal', 'frequent'];
    for (const terrain of terrains) {
      for (const weather of weathers) {
        for (const key of keys) {
          const total = effectiveEventChance(terrain, weather, key);
          // Just under the threshold fires; the threshold itself refuses
          // (strict <). The boundary mocks use the EXACT float the shared
          // formula computes, so a hand-written decimal can't mask drift.
          randomSpy.mockReturnValue(Math.max(0, total - 0.0001));
          expect(shouldTriggerEvent(terrain, weather, key)).toBe(total > 0);
          randomSpy.mockReturnValue(total <= 0 ? 0 : total);
          expect(shouldTriggerEvent(terrain, weather, key)).toBe(false);
        }
      }
    }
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

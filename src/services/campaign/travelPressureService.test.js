import { describe, it, expect } from 'vitest';
import {
  PRESSURE_DIE_BY_FREQUENCY,
  pressureDieSize,
  pressureBaseChance,
  paceCounterRate,
  advancePressureCounter,
  resetPressureCounter,
} from './travelPressureService.js';

// Pure pressure-leg math (hex-crawl-travel-rework Phase 3, owner ruling R6):
// real dice only — the die comes from the frequency, the chance climbs one
// FACE per quiet hex to certainty, pace sets the climb rate.

describe('pressureDieSize', () => {
  it('pins the frequency-to-die map and refuses unknown keys with null', () => {
    expect(PRESSURE_DIE_BY_FREQUENCY).toEqual({ none: null, sparse: 8, normal: 6, frequent: 4 });
    expect(pressureDieSize('sparse')).toBe(8);
    expect(pressureDieSize('normal')).toBe(6);
    expect(pressureDieSize('frequent')).toBe(4);
    expect(pressureDieSize('none')).toBeNull();
    expect(pressureDieSize('weekly')).toBeNull();
    expect(pressureDieSize(undefined)).toBeNull();
  });
});

describe('pressureBaseChance', () => {
  it('climbs one face per quiet hex on a real die and caps at certainty', () => {
    // normal = d6: 1-in-6 opening, 2-in-6, … 6-in-6 certain.
    expect(pressureBaseChance(0, 'normal')).toBeCloseTo(1 / 6, 10);
    expect(pressureBaseChance(1, 'normal')).toBeCloseTo(2 / 6, 10);
    expect(pressureBaseChance(4, 'normal')).toBeCloseTo(5 / 6, 10);
    expect(pressureBaseChance(5, 'normal')).toBe(1);
    // Past certainty the chance HOLDS at 1 (the reset comes from an encounter).
    expect(pressureBaseChance(9, 'normal')).toBe(1);
    // sparse = d8 opens at 1-in-8; frequent = d4 at 1-in-4.
    expect(pressureBaseChance(0, 'sparse')).toBeCloseTo(1 / 8, 10);
    expect(pressureBaseChance(0, 'frequent')).toBeCloseTo(1 / 4, 10);
    expect(pressureBaseChance(3, 'frequent')).toBe(1);
  });

  it('refuses a null die with 0 and coerces junk counters honestly', () => {
    expect(pressureBaseChance(3, 'none')).toBe(0);
    expect(pressureBaseChance(3, 'unknown')).toBe(0);
    expect(pressureBaseChance(-4, 'normal')).toBeCloseTo(1 / 6, 10);
    expect(pressureBaseChance(NaN, 'normal')).toBeCloseTo(1 / 6, 10);
    expect(pressureBaseChance(2.7, 'normal')).toBeCloseTo(3 / 6, 10); // floors to 2
  });
});

describe('paceCounterRate', () => {
  it('fast burns two faces per hex, normal one, slow none, unknown none', () => {
    expect(paceCounterRate('fast')).toBe(2);
    expect(paceCounterRate('normal')).toBe(1);
    expect(paceCounterRate('slow')).toBe(0);
    expect(paceCounterRate('teleport')).toBe(0);
  });
});

describe('advancePressureCounter', () => {
  it('climbs at the pace rate and ceilings at the certainty face', () => {
    expect(advancePressureCounter(0, 'normal', 'normal')).toBe(1);
    expect(advancePressureCounter(1, 'fast', 'normal')).toBe(3);
    expect(advancePressureCounter(4, 'normal', 'normal')).toBe(5); // ceiling = die - 1
    expect(advancePressureCounter(5, 'normal', 'normal')).toBe(5); // holds at certainty
    expect(advancePressureCounter(0, 'slow', 'normal')).toBe(0);   // slow holds the face
    expect(advancePressureCounter(3, 'fast', 'frequent')).toBe(3); // frequent ceiling = die - 1 = 3
  });

  it('a null die (frequency none) never climbs', () => {
    expect(advancePressureCounter(2, 'fast', 'none')).toBe(0);
  });
});

describe('resetPressureCounter', () => {
  it('answers the opening face (encounter or camp reset)', () => {
    expect(resetPressureCounter()).toBe(0);
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 13:00:04
import { describe, it, expect } from 'vitest';
import {
  pressureDieSize,
  pressureBaseChance,
  pressureFaceCount,
  paceCounterRate,
  advancePressureCounter,
} from './travelPressureService.js';

// Pure pressure-leg math (hex-crawl-travel-rework Phase 3, owner ruling R6):
// real dice only — the die comes from the frequency, the chance climbs one
// FACE per quiet hex to certainty, pace sets the climb rate. The counter's
// INTEGRATION seams (climb per quiet step, camp/encounter reset) are pinned
// against the REAL module in useTravelManagement.test.js — this file owns the
// pure math only, so resetPressureCounter is deliberately not re-pinned here.

describe('pressureDieSize', () => {
  it('maps each frequency to its real die and refuses unknown keys with null', () => {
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

describe('pressureFaceCount', () => {
  // The display twin (bug-travel-events-row-pressure-leg-never-rises): the
  // Events row's climbing base label reads this integer so the shown face and
  // the rolled leg can never name different faces.
  it('names the integer face the rolled leg rides and caps at the die', () => {
    expect(pressureFaceCount(0, 'normal')).toBe(1);
    expect(pressureFaceCount(1, 'normal')).toBe(2);
    expect(pressureFaceCount(4, 'normal')).toBe(5);
    expect(pressureFaceCount(5, 'normal')).toBe(6); // certainty face
    expect(pressureFaceCount(9, 'normal')).toBe(6); // holds at the die's last face
    expect(pressureFaceCount(0, 'sparse')).toBe(1);
    expect(pressureFaceCount(0, 'frequent')).toBe(1);
    expect(pressureFaceCount(3, 'frequent')).toBe(4); // d4 certain
  });

  it('is the exact numerator of pressureBaseChance and coerces junk like it', () => {
    for (const key of ['sparse', 'normal', 'frequent']) {
      for (const counter of [0, 1, 2, 3, 5, 9, -4, NaN, 2.7, undefined]) {
        const chance = pressureBaseChance(counter, key);
        if (chance > 0) {
          expect(pressureFaceCount(counter, key), `${counter}/${key}`)
            .toBeCloseTo(chance * pressureDieSize(key), 10);
        }
      }
    }
    expect(pressureFaceCount(3, 'none')).toBe(0);
    expect(pressureFaceCount(3, 'unknown')).toBe(0);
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
  it('climbs at the pace rate, ceilings at the certainty face, and refuses a null die', () => {
    expect(advancePressureCounter(0, 'normal', 'normal')).toBe(1);
    expect(advancePressureCounter(1, 'fast', 'normal')).toBe(3);
    expect(advancePressureCounter(4, 'normal', 'normal')).toBe(5); // ceiling = die - 1
    expect(advancePressureCounter(5, 'normal', 'normal')).toBe(5); // holds at certainty
    expect(advancePressureCounter(0, 'slow', 'normal')).toBe(0);   // slow holds the face
    expect(advancePressureCounter(3, 'fast', 'frequent')).toBe(3); // frequent ceiling = die - 1 = 3
    expect(advancePressureCounter(2, 'fast', 'none')).toBe(0);     // a null die never climbs
    expect(advancePressureCounter(-3, 'fast', 'normal')).toBe(2);  // a junk counter floors to 0 first
  });
});
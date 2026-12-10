// @maintained-by-ai 2026-10-17
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EVENT_FREQUENCIES, shouldTriggerEvent } from './randomEventService.js';

describe('randomEventService', () => {
  let randomSpy;

  beforeEach(() => {
    randomSpy = vi.spyOn(Math, 'random');
  });

  afterEach(() => {
    randomSpy.mockRestore();
  });

  describe('EVENT_FREQUENCIES', () => {
    it('should define four frequency levels with correct labels and chance values', () => {
      expect(EVENT_FREQUENCIES).toStrictEqual({
        none: { label: 'None', chance: 0 },
        sparse: { label: 'Sparse', chance: 0.05 },
        normal: { label: 'Normal', chance: 0.12 },
        frequent: { label: 'Frequent', chance: 0.25 },
      });
    });
  });

  describe('shouldTriggerEvent', () => {
    it('should return false when frequency is none', () => {
      expect(shouldTriggerEvent('plains', 'weather', 'none')).toBe(false);
      expect(randomSpy).not.toHaveBeenCalled();
    });

    it('should return false when frequency is invalid or undefined', () => {
      expect(shouldTriggerEvent('plains', 'weather', undefined)).toBe(false);
      expect(shouldTriggerEvent('plains', 'weather', 'invalid')).toBe(false);
      expect(randomSpy).not.toHaveBeenCalled();
    });

    it('should return false when total chance after modifiers is negative', () => {
      // sparse 0.05 + plains 0 + weather -0.20 = -0.15
      randomSpy.mockReturnValue(0.5);
      expect(shouldTriggerEvent('plains', { encounterMod: -20 }, 'sparse')).toBe(false);
      expect(randomSpy).toHaveBeenCalledTimes(1);
    });

    it('should return true when total chance reaches 100%', () => {
      // frequent 0.25 + swamp 0.08 + weather 0.67 ≈ 1.0
      randomSpy.mockReturnValue(0.001);
      expect(shouldTriggerEvent('swamp', { encounterMod: 67 }, 'frequent')).toBe(true);
      expect(randomSpy).toHaveBeenCalledTimes(1);
    });

    it('should apply terrain modifiers', () => {
      randomSpy.mockReturnValue(0.09);
      // Only passes with forest's +0.05: sparse alone (0.05) would fail this roll
      expect(shouldTriggerEvent('forest', 'weather', 'sparse')).toBe(true);
      expect(randomSpy).toHaveBeenCalledTimes(1);
    });

    it('should apply weather encounter modifier', () => {
      randomSpy.mockReturnValue(0.14);
      // Only passes with weather +0.10: sparse + plains (0.05) would fail this roll
      expect(shouldTriggerEvent('plains', { encounterMod: 10 }, 'sparse')).toBe(true);
      expect(randomSpy).toHaveBeenCalledTimes(1);
    });

    it('should apply combined terrain and weather modifiers', () => {
      randomSpy.mockReturnValue(0.19);
      // Only passes with full sum 0.05 + 0.05 + 0.10 = 0.20
      expect(shouldTriggerEvent('forest', { encounterMod: 10 }, 'sparse')).toBe(true);
      expect(randomSpy).toHaveBeenCalledTimes(1);
    });

    it('should handle null or empty weather objects', () => {
      randomSpy.mockReturnValue(0.04);
      expect(shouldTriggerEvent('plains', null, 'sparse')).toBe(true);
      expect(shouldTriggerEvent('plains', {}, 'sparse')).toBe(true);
    });

    it('should fail closed when encounterMod is non-numeric (NaN poisons the comparison)', () => {
      randomSpy.mockReturnValue(0.04);
      // 'abc' is truthy so it survives `|| 0`, then 'abc'/100 = NaN and
      // `Math.random() < NaN` is false — a numeric 0 modifier must stay true
      expect(shouldTriggerEvent('plains', { encounterMod: 'abc' }, 'sparse')).toBe(false);
      expect(shouldTriggerEvent('plains', { encounterMod: 0 }, 'sparse')).toBe(true);
    });

    it('should apply each terrain modifier tier distinctly at normal frequency', () => {
      // Roll 0.125 discriminates the modifier tiers: plains/beach (0.12) fail,
      // hills (0.14), desert/tundra (0.15), forest/mountains (0.17), swamp (0.20) pass
      randomSpy.mockReturnValue(0.125);
      expect(shouldTriggerEvent('plains', 'weather', 'normal')).toBe(false);
      expect(shouldTriggerEvent('beach', 'weather', 'normal')).toBe(false);
      expect(shouldTriggerEvent('hills', 'weather', 'normal')).toBe(true);
      expect(shouldTriggerEvent('desert', 'weather', 'normal')).toBe(true);
      expect(shouldTriggerEvent('tundra', 'weather', 'normal')).toBe(true);
      expect(shouldTriggerEvent('forest', 'weather', 'normal')).toBe(true);
      expect(shouldTriggerEvent('mountains', 'weather', 'normal')).toBe(true);
      expect(shouldTriggerEvent('swamp', 'weather', 'normal')).toBe(true);
    });

    it('should handle boundary random values correctly', () => {
      randomSpy.mockReturnValue(0.05);
      expect(shouldTriggerEvent('plains', 'weather', 'sparse')).toBe(false);

      randomSpy.mockReturnValue(0.049);
      expect(shouldTriggerEvent('plains', 'weather', 'sparse')).toBe(true);
    });
  });
});

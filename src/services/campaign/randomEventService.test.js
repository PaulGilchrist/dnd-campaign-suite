// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Value pins for randomEventService that the sibling files do NOT cover:
// the frequency TABLE values (nothing else pins the designed chances — the
// TravelPanel tests mock this module) and the per-terrain modifier tiers at
// one discriminating roll. The shared breakdown math, the roll-vs-display
// agreement matrix (terrain × weather × frequency, incl. negative totals and
// the strict < boundary), the none/invalid no-roll lane, and the NaN
// fail-closed lane live in randomEventService.effective-event-chance.test.js;
// the routeMod/modShift legs live in randomEventService.route-bias.test.js.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { EVENT_FREQUENCIES, shouldTriggerEvent } from './randomEventService.js';

describe('EVENT_FREQUENCIES', () => {
  it('defines four frequency levels with correct labels and chance values', () => {
    expect(EVENT_FREQUENCIES).toStrictEqual({
      none: { label: 'None', chance: 0 },
      sparse: { label: 'Sparse', chance: 0.05 },
      normal: { label: 'Normal', chance: 0.12 },
      frequent: { label: 'Frequent', chance: 0.25 },
    });
  });
});

describe('shouldTriggerEvent — terrain modifier tiers', () => {
  let randomSpy;
  afterEach(() => randomSpy.mockRestore());

  it('applies each terrain modifier tier distinctly at normal frequency', () => {
    // One roll at 0.125 discriminates every tier: plains/beach (base 0.12)
    // fail; hills (0.14), desert/tundra (0.15), forest/mountains (0.17),
    // swamp (0.20) pass — pinning all eight terrain modifier values.
    randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.125);
    expect(shouldTriggerEvent('plains', 'weather', 'normal')).toBe(false);
    expect(shouldTriggerEvent('beach', 'weather', 'normal')).toBe(false);
    expect(shouldTriggerEvent('hills', 'weather', 'normal')).toBe(true);
    expect(shouldTriggerEvent('desert', 'weather', 'normal')).toBe(true);
    expect(shouldTriggerEvent('tundra', 'weather', 'normal')).toBe(true);
    expect(shouldTriggerEvent('forest', 'weather', 'normal')).toBe(true);
    expect(shouldTriggerEvent('mountains', 'weather', 'normal')).toBe(true);
    expect(shouldTriggerEvent('swamp', 'weather', 'normal')).toBe(true);
  });
});

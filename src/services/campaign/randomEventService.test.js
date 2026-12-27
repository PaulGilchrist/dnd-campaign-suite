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
  it('defines four frequency levels with labels only (R6: the die rides the pressure leg)', () => {
    // The old `chance` bytes are GONE with the retired table-chance model
    // (owner ruling R6): the frequency picks the DIE, the quiet-hex counter
    // climbs it — the table carries labels and nothing else.
    expect(EVENT_FREQUENCIES).toStrictEqual({
      none: { label: 'None' },
      sparse: { label: 'Sparse' },
      normal: { label: 'Normal' },
      frequent: { label: 'Frequent' },
    });
  });
});

describe('shouldTriggerEvent — terrain modifier tiers', () => {
  let randomSpy;
  afterEach(() => randomSpy.mockRestore());

  // R6 base leg: quiet 0 at normal = 1-in-6 ≈ 0.1667. Four rolls split the
  // five modifier tiers (0 / +0.02 / +0.03 / +0.05 / +0.08) at every boundary
  // — each roll pins one tier edge against the EXACT shared formula.
  const TERRAIN_TIER_CUTS = [
    [0.18, ['plains', 'beach']],
    [0.19, ['plains', 'beach', 'hills']],
    [0.21, ['plains', 'beach', 'hills', 'desert', 'tundra']],
    [0.23, ['plains', 'beach', 'hills', 'desert', 'tundra', 'forest', 'mountains']],
  ];

  it.each(TERRAIN_TIER_CUTS)('a roll of %s fails exactly %j at normal frequency', (roll, failing) => {
    randomSpy = vi.spyOn(Math, 'random').mockReturnValue(roll);
    for (const terrain of ['plains', 'beach', 'hills', 'desert', 'tundra', 'forest', 'mountains', 'swamp']) {
      expect(shouldTriggerEvent(terrain, 'weather', 'normal'), terrain).toBe(!failing.includes(terrain));
    }
  });
});

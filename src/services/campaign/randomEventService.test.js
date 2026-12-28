// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 14:49:30
// This file's one unique coverage: the per-terrain modifier tier table, pinned
// NON-CIRCULARLY through the roll lane. The siblings cannot do this job:
// randomEventService.effective-event-chance.test.js's roll-vs-total matrix
// re-derives every threshold from the SAME formula (circular — a wrong designed
// mod value would pass it), and the TravelPanel tests pin display copy, not the
// table. The EVENT_FREQUENCIES label pin that used to live here was removed as
// redundant: TravelPanel.effective-event-chance.test.jsx's chip-tooltip test
// pins all four labels in order through the real UI (TravelPanel.jsx builds the
// chip title from f.label), and travelPressureService.test.js pins the
// frequency→die mapping the labels' copy rides.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { shouldTriggerEvent } from './randomEventService.js';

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

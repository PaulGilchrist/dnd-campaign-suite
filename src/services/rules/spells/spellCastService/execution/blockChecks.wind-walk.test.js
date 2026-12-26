// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// WW2 W3 lane: the reverting-minute SPELLCAST block — the ONLY wind-walk-specific
// path in checkBlockedBySpellcastingBuff (blockChecks.js:60-74). Every sibling
// blockChecks.* test seals isWindWalkReverting → false, so this leg is pinned
// nowhere else. fix#496 (2026-12-17): the refusal `why` clause is direction-aware
// (the gate predicate is direction-blind by design — phase==='reverting' in BOTH
// directions); BOTH directions' refusal bytes are pinned below via it.each.
// The predicate's own phase discrimination lives at its canonical home
// (windWalkService.test.js 'W3 predicates').
//
// PRUNED 2026-12-10 — facts NOT re-pinned here, owned elsewhere with stricter bytes:
//  • gaseous-minute cast block — rides the blocksSpellcasting leg, pinned by
//    blockChecks.test.js B2 (Rage → stance_refused) + blockChecks.beast-spells.test.js
//    (shape_shift); the wind_walk_refused family by windWalkService.test.js +
//    attackBlockers.wind-walk.test.js.
//  • 'reverted' phase casts freely — same gate path as blockChecks.test.js B1
//    (predicate false → no blocking buff → null, silent).
// NO-CLOCK: the block is instantaneous — no timers (#mandatory).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import * as runtimeState from '../../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../ui/logService.js';
import { checkBlockedBySpellcastingBuff } from './blockChecks.js';

const CAMPAIGN = 'test-campaign';
const PC = { name: 'Bard Bo' };
const SPELL = { name: 'Fireball', components: ['V', 'S'], level: 3 };

// REAL (not mocked): windWalkService + refusalLog — this lane's whole point is the
// blockChecks wiring over the live predicate/refusal machinery; only the runtime
// store and the log sink are sealed.
describe('WW2 W3 checkBlockedBySpellcastingBuff — reverting-minute leg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // fix#496 regression: the gate fires for phase==='reverting' in BOTH
  // directions, and the refusal `why` must name the ACTUAL direction instead of
  // hardcoding the to_cloud wording. Popup bytes are direction-blind (identical
  // in both directions); only the refusal-log `why` clause differs — the table
  // below encodes the expected direction→phrase mapping independently.
  it.each([
    ['to_cloud', 'back to cloud form'],
    ['to_normal', 'to normal form'],
  ])('reverting-to-%s minute (no cast possible): refusalLog row + popup name the actual direction', async (direction, phrase) => {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => (
      key === 'windWalkForm'
        ? { phase: 'reverting', direction, source: 'Druid Alice', restriction: 'dash_or_revert' }
        : null
    ));

    const result = await checkBlockedBySpellcastingBuff(SPELL, PC, CAMPAIGN);

    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Wind Walk',
          description: 'Fireball cannot be cast — Bard Bo is mid-Wind Walk transformation (incapacitated/Stunned through the 1-minute change).',
        },
      },
    });
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);
    const { timestamp, ...rest } = entry;
    expect(typeof timestamp).toBe('number');
    expect(rest).toStrictEqual({
      type: 'automation',
      automationType: 'wind_walk_refused',
      reason: 'wind_walk_transformation_in_progress',
      characterName: 'Bard Bo',
      abilityName: 'Wind Walk',
      description: `Wind Walk refused: Bard Bo is mid-1-minute Wind Walk transformation ${phrase}. Nothing spent.`,
    });
  });
});
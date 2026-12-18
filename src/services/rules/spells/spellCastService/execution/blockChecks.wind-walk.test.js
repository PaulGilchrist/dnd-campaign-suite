// @maintained-by-ai 2026-12-10
// WW2 W3 lane (owner dispatch 2026-11-30): the reverting-minute SPELLCAST block —
// the ONLY wind-walk-specific code path in blockChecks.js (:60-74). Every sibling
// seals isWindWalkReverting → false (blockChecks.test.js:151-158 explicitly
// delegates the reverting refusal bytes HERE), so this leg is pinned nowhere else.
// fix#496 (2026-12-17): the refusal `why` clause is direction-aware (the gate
// predicate is direction-blind by design — phase==='reverting' in BOTH
// directions). BOTH directions' refusal bytes are pinned HERE: to_cloud below +
// the to_normal regression (the to_cloud bytes are unchanged by the fix — the
// hardcoded text was already the correct to_cloud wording).
// The predicate's own phase discrimination lives at its canonical home
// (windWalkService.test.js 'W3 predicates').
//
// PRUNED 2026-12-10 (improve-and-trim pass) — facts this file used to re-pin,
// owned elsewhere with stricter bytes:
//  • gaseous-minute cast block — rides the ESTABLISHED blocksSpellcasting leg
//    (zero new machinery; the file header said so): leg consumption + refusalType
//    derivation + exact popup/log bytes are pinned by blockChecks.test.js B2
//    (Rage → stance_refused, strict) and blockChecks.beast-spells.test.js
//    (shape_shift); the production buff row (blocksSpellcasting:true) is strict-
//    pinned at BOTH write sites (windWalkHandler.test.js cast stamp,
//    windWalkService.test.js to_cloud re-grant); the wind_walk_refused family is
//    pinned by windWalkService.test.js press refusals + attackBlockers.wind-walk.
//  • 'reverted' phase casts freely — same gate path as blockChecks.test.js B1
//    (predicate false → no blocking buff → null, silent); the phase leg
//    (reverted ⇒ not reverting) is pinned at windWalkService.test.js 'W3
//    predicates'.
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

// REAL (not mocked): windWalkService + refusalLog — this lane's whole point is
// the blockChecks wiring over the live predicate/refusal machinery; only the
// runtime store and the log sink are sealed.
describe('WW2 W3 checkBlockedBySpellcastingBuff — reverting-minute leg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  it('reverting-to-cloud minute (no buff standing): refusalLog row + popup, cast refused', async () => {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => (
      key === 'windWalkForm'
        ? { phase: 'reverting', direction: 'to_cloud', source: 'Druid Alice', restriction: 'dash_or_revert' }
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
    expect(campaign).toBe('test-campaign');
    const { timestamp, ...rest } = entry;
    expect(typeof timestamp).toBe('number');
    expect(rest).toStrictEqual({
      type: 'automation',
      automationType: 'wind_walk_refused',
      reason: 'wind_walk_transformation_in_progress',
      characterName: 'Bard Bo',
      abilityName: 'Wind Walk',
      description: 'Wind Walk refused: Bard Bo is mid-1-minute Wind Walk transformation back to cloud form. Nothing spent.',
    });
  });

  // fix#496 regression: the gate fires for phase==='reverting' in BOTH
  // directions, so a to_normal revert (cloud buff still standing) must NOT log
  // the to_cloud wording. Same refusal family/popup bytes — only the `why`
  // clause's direction phrase differs.
  it('reverting-to-normal minute (cloud buff still standing): refusalLog why names the to_normal direction', async () => {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => (
      key === 'windWalkForm'
        ? { phase: 'reverting', direction: 'to_normal', source: 'Druid Alice', restriction: 'dash_or_revert' }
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
    expect(campaign).toBe('test-campaign');
    const { timestamp, ...rest } = entry;
    expect(typeof timestamp).toBe('number');
    expect(rest).toStrictEqual({
      type: 'automation',
      automationType: 'wind_walk_refused',
      reason: 'wind_walk_transformation_in_progress',
      characterName: 'Bard Bo',
      abilityName: 'Wind Walk',
      description: 'Wind Walk refused: Bard Bo is mid-1-minute Wind Walk transformation to normal form. Nothing spent.',
    });
  });
});

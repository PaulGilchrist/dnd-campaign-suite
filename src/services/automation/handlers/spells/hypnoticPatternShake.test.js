// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
/**
 * hypnoticPatternShake.test.js — HYPNO CONFIG lane (#1926; pair map in
 * hypnoticPatternHandler.test.js). hypnoticPatternShake.js is a thin config
 * wrapper over the shared wakeOnDamageShake factory, so factory behavior is
 * pinned ONCE in the sleepShake siblings and deliberately NOT re-tested here:
 * - sleepShakeHandler.test.js — popup branches + map-wired range seam
 * - sleepShakeHandler.target-selection.test.js — player/monster filter rules,
 *   modal payload contract, range/featureName parsing, caster exclusion, and
 *   the string-condition quirk pin (monster branch reads cond.key)
 * This file pins:
 * 1. The hypno config literals — modalName 'hypnoticPatternShake',
 *    defaultFeatureName 'Shake Out Stupor' (nameless action), and
 *    awakenConditions ['charmed', 'incapacitated'] ('charmed' matches NOTHING
 *    in the sleep config, so this lane is the only place a charmed wake-target
 *    can be proven end-to-end).
 * 2. The awake branch's range gate (triage head #19, fixed 2026-12-18): the
 *    awake branch now applies the SAME isWithinRange gate as eligibleTargets,
 *    honoring this spell's OWN modal copy ("The target must be within
 *    {rangeFeet} feet", HypnoticPatternShakeModal.jsx:99) — out-of-range
 *    sleepers no longer surface. (The former honest-quirk pin — "hypno targets
 *    bypass the range filter entirely" — is FLIPPED here, where the copy
 *    conflict lived; the sleep siblings never exercise awake-targets-with-a-map.)
 * 3. Mixed-range discrimination: an OUT-OF-RANGE sleeper is dropped while an
 *    in-range one surfaces, and the gated (non-empty) awake list still wins
 *    the factory's preference over the eligible fallback.
 *
 * handle(): LIVE — char-sheet row → executeHandler → HANDLER_MAP
 * ('hypnotic_pattern_shake') → HypnoticPatternShakeModal. The factory's
 * handleConfirm was never registered for this spell (dead-deleted 2026-11-29);
 * only handle() is exported, so the pure-selection guard below holds.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

import { handle } from './hypnoticPatternShake.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { resolveMapPositions } from '../../common/targetResolver.js';

const campaignName = 'TestCampaign';
const mapName = 'test-map';

describe('hypnoticPatternShake — hypno config wiring', () => {
  it('wakes charmed/incapacitated monsters but not frightened ones, and pins hypno modalName + default feature name', async () => {
    // Nameless action: featureName must fall through to the CONFIG default
    // literal, not the caller. One charmed + one incapacitated monster prove
    // both awakenConditions entries ('charmed' is hypno-only); the frightened
    // monster proves the filter is not a blanket match.
    getCombatContext.mockResolvedValue({ creatures: [
      { name: 'Goblin', type: 'monster', conditions: [{ key: 'charmed' }] },
      { name: 'Orc', type: 'monster', conditions: [{ key: 'incapacitated' }] },
      { name: 'Zombie', type: 'monster', conditions: [{ key: 'frightened' }] },
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ]});

    const result = await handle(
      { automation: { type: 'hypnotic_pattern_shake', range: '5 ft' } },
      { name: 'TestCaster' },
      campaignName,
      null,
    );

    expect(result).toEqual({
      type: 'modal',
      modalName: 'hypnoticPatternShake',
      payload: {
        attackerName: 'TestCaster',
        campaignName,
        targets: ['Goblin', 'Orc'],
        rangeFeet: 5,
        featureName: 'Shake Out Stupor',
        automation: { type: 'hypnotic_pattern_shake', range: '5 ft' },
      },
    });
    // pure selection: the handle-only export performs no writes or logs
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('out-of-range hypno targets do NOT surface — the awake branch honors the modal range promise (flipped quirk pin, triage head #19)', async () => {
    getCombatContext.mockResolvedValue({ creatures: [
      { name: 'Goblin', type: 'monster', conditions: [{ key: 'charmed' }] },
      { name: 'Orc', type: 'monster', conditions: [{ key: 'incapacitated' }] },
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ]});
    // NOTHING is in range: the awake branch (wakeOnDamageShake.js) now applies
    // the SAME isWithinRange gate as eligibleTargets, so both hypno creatures
    // drop out and the modal never mounts — the handler finally honors its own
    // copy (HypnoticPatternShakeModal.jsx:99 "must be within {rangeFeet} feet")
    // instead of surfacing them against it. Mutant-discriminating: removing the
    // awake-branch gate re-surfaces ['Goblin', 'Orc'] and this pin goes RED.
    isWithinRange.mockResolvedValue(false);
    resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });

    const result = await handle(
      { automation: { type: 'hypnotic_pattern_shake', range: '5 ft' } },
      { name: 'TestCaster' },
      campaignName,
      mapName,
    );

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Shake Out Stupor',
        description: 'No eligible targets within range.',
        automation: { type: 'hypnotic_pattern_shake', range: '5 ft' },
      },
    });
  });

  it('regression: an OUT-OF-RANGE sleeper does not surface while an in-range one does — and the gated awake list still wins the preference over the eligible fallback', async () => {
    getCombatContext.mockResolvedValue({ creatures: [
      { name: 'Goblin', type: 'monster', conditions: [{ key: 'charmed' }] },
      { name: 'Orc', type: 'monster', conditions: [{ key: 'incapacitated' }] },
      { name: 'Zombie', type: 'monster', conditions: [{ key: 'frightened' }] },
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ]});
    // Goblin + Zombie in range, Orc out of range.
    isWithinRange.mockImplementation(async (_src, tgt) => tgt !== 'Orc');
    resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });

    const result = await handle(
      { automation: { type: 'hypnotic_pattern_shake', range: '5 ft' } },
      { name: 'TestCaster' },
      campaignName,
      mapName,
    );

    // Only Goblin: Orc is gated out despite matching awakenConditions, and
    // Zombie never surfaces because the NON-EMPTY gated awake list wins the
    // preference over the eligible fallback (which would be [Goblin, Zombie]).
    // Mutant-discriminating: removing the gate re-admits Orc (['Goblin','Orc']);
    // flipping the preference re-admits Zombie (['Goblin','Zombie']).
    expect(result.type).toBe('modal');
    expect(result.payload.targets).toEqual(['Goblin']);
  });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:57:04
/**
 * hypnoticPatternShake.test.js — HYPNO CONFIG lane (#1926; pair map in
 * hypnoticPatternHandler.test.js, which delegates the whole shake lane here
 * and does not re-test it). hypnoticPatternShake.js is a thin config wrapper
 * over the shared wakeOnDamageShake factory, so factory behavior is pinned
 * ONCE in the sleepShake siblings and deliberately NOT re-tested here:
 * - sleepShakeHandler.test.js — popup branches + map-wired range seam
 *   (eligible-list side only)
 * - sleepShakeHandler.target-selection.test.js — player/monster filter rules,
 *   modal payload contract, range/featureName parsing, caster exclusion, and
 *   the string-condition quirk pin (monster branch reads cond.key)
 * This file pins what ONLY the hypno config can prove:
 * 1. The hypno config literals — modalName 'hypnoticPatternShake',
 *    defaultFeatureName 'Shake Out Stupor' (nameless action), and
 *    awakenConditions ['charmed', 'incapacitated'] ('charmed' matches NOTHING
 *    in the sleep config, so this lane is the only place a charmed wake-target
 *    can be proven end-to-end; the frightened monster proves the filter is not
 *    a blanket match).
 * 2. The awake branch's range gate (triage head #19, fixed 2026-12-18 — the
 *    former honest-quirk pin "hypno targets bypass the range filter entirely"
 *    is FLIPPED here, where the copy conflict lived): the awake branch applies
 *    the SAME isWithinRange gate as eligibleTargets, honoring this spell's OWN
 *    modal copy ("The target must be within {rangeFeet} feet",
 *    HypnoticPatternShakeModal.jsx:99). Both endpoints, in one test: ALL
 *    sleepers out of range → the honest 'No eligible targets within range.'
 *    popup (the modal never mounts against the copy); MIXED range → the
 *    out-of-range sleeper drops while the in-range one surfaces, and the gated
 *    (non-empty) awake list still wins the factory's preference over the
 *    eligible fallback. The sleep siblings never exercise awake-targets-with-a-map
 *    (their map-wired fixtures carry no awakenConditions), so this gate is
 *    pinned here and nowhere else.
 *
 * handle(): LIVE — char-sheet row → executeHandler → HANDLER_MAP
 * ('hypnotic_pattern_shake') → HypnoticPatternShakeModal. The factory's
 * handleConfirm was never registered for this spell (dead-deleted 2026-11-29);
 * only handle() is exported, so the pure-selection guard below holds.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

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
const playerStats = { name: 'TestCaster' };

// Nameless action: featureName must fall through to the CONFIG default literal.
const makeAction = () => ({ automation: { type: 'hypnotic_pattern_shake', range: '5 ft' } });

// Goblin + Orc cover BOTH awakenConditions ('charmed' is hypno-only); Zombie
// (frightened) proves the filter is not a blanket match; TestCaster is the
// caster and must never surface.
const makeCtx = () => ({ creatures: [
  { name: 'Goblin', type: 'monster', conditions: [{ key: 'charmed' }] },
  { name: 'Orc', type: 'monster', conditions: [{ key: 'incapacitated' }] },
  { name: 'Zombie', type: 'monster', conditions: [{ key: 'frightened' }] },
  { name: 'TestCaster', gridX: 5, gridY: 10 },
]});

describe('hypnoticPatternShake — hypno config wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('wakes charmed/incapacitated monsters but not frightened ones, and pins hypno modalName + default feature name', async () => {
    // Null-map call: the range gate stays shut (positions null), so this test
    // pins the config literals and the full modal payload contract cleanly.
    getCombatContext.mockResolvedValue(makeCtx());

    const result = await handle(makeAction(), playerStats, campaignName, null);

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

  it('awake-branch range gate (#19): all sleepers out of range → the honest no-targets popup; mixed range → the out-of-range sleeper drops, the in-range one surfaces, and the gated awake list wins the eligible fallback', async () => {
    getCombatContext.mockResolvedValue(makeCtx());
    resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });

    // Phase 1 — NOTHING is in range: both hypno creatures drop out of the
    // awake branch (wakeOnDamageShake.js applies the SAME isWithinRange gate
    // as eligibleTargets), so the modal never mounts against the modal's own
    // copy ("must be within {rangeFeet} feet", HypnoticPatternShakeModal.jsx:99)
    // and the handler refuses honestly. Mutant-discriminating: removing the
    // awake-branch gate re-surfaces ['Goblin', 'Orc'] and this pin goes RED.
    isWithinRange.mockResolvedValue(false);
    const allOut = await handle(makeAction(), playerStats, campaignName, mapName);
    expect(allOut).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Shake Out Stupor',
        description: 'No eligible targets within range.',
        automation: { type: 'hypnotic_pattern_shake', range: '5 ft' },
      },
    });

    // Phase 2 — Goblin + Zombie in range, Orc out. Only Goblin: Orc is gated
    // out despite matching awakenConditions, and Zombie never surfaces because
    // the NON-EMPTY gated awake list wins the preference over the eligible
    // fallback (which would be [Goblin, Zombie]). Mutant-discriminating:
    // removing the gate re-admits Orc (['Goblin','Orc']); flipping the
    // preference re-admits Zombie (['Goblin','Zombie']).
    isWithinRange.mockImplementation(async (_src, tgt) => tgt !== 'Orc');
    const mixed = await handle(makeAction(), playerStats, campaignName, mapName);
    expect(mixed.type).toBe('modal');
    expect(mixed.payload.targets).toEqual(['Goblin']);
  });
});
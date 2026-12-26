// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * sleepShakeHandler.test.js — lane: popup branches + the map-wired range seam of
 * sleepShakeHandler.handle(action, playerStats, campaignName, mapName) — a thin
 * config wrapper over the shared wakeOnDamageShake factory.
 *
 * Seam ownership (family #1957–#1959):
 * - THIS FILE: no-combat-context popup, no-eligible-targets popup, and the map-wired
 *   isWithinRange seam (resolveMapPositions exact args + per-creature range calls at
 *   the parsed range). The handler only uses resolved positions as a truthy gate —
 *   the actual position lookup lives inside the real isWithinRange (foreign), so
 *   fixtures pin the wiring, not mapData contents.
 * - sleepShakeHandler.target-selection.test.js (#1958): filter rules, full modal
 *   payload contract, range/featureName parsing (null-map calls).
 * - sleepShakeHandler.confirm.test.js (#1957): handleConfirm (auto-success mechanics,
 *   log gates). Not imported here.
 *
 * handle() is PURE selection: no writes, no logs on this path (guarded below).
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
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

import { handle } from './sleepShakeHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { resolveMapPositions } from '../../common/targetResolver.js';

const campaignName = 'TestCampaign';
const mapName = 'test-map';

const playerStats = { name: 'TestCaster' };
const caster = { name: 'TestCaster', gridX: 5, gridY: 10 };

const makeAction = () => ({
  name: 'Shake Awake',
  automation: { type: 'sleep_shake', range: '5 ft' },
});

const cast = (map = null) => handle(makeAction(), playerStats, campaignName, map);

const ctxOf = (creatures) => ({
  creatures,
  players: [caster],
  placedItems: [],
});

describe('sleepShakeHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('popup branches', () => {
    it('returns the exact no-combat-context popup and touches no map, range, runtime, or log surface', async () => {
      getCombatContext.mockResolvedValue(null);

      const result = await cast();

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Shake Awake',
          description: 'No combat context found.',
          automation: { type: 'sleep_shake', range: '5 ft' },
        },
      });
      // pure-selection guard: the popup early-return performs no side effects
      expect(resolveMapPositions).not.toHaveBeenCalled();
      expect(isWithinRange).not.toHaveBeenCalled();
      expect(getRuntimeValue).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('returns the no-eligible-targets popup for empty or caster-only boards; null map keeps the range gate closed', async () => {
      // empty board
      getCombatContext.mockResolvedValue(ctxOf([]));
      const empty = await cast();
      expect(empty.type).toBe('popup');
      expect(empty.payload.description).toBe('No eligible targets within range.');

      // caster-only board: the caster is skipped, leaving nothing to shake
      getCombatContext.mockResolvedValue(ctxOf([caster]));
      const onlyCaster = await cast();
      expect(onlyCaster.type).toBe('popup');
      expect(onlyCaster.payload.description).toBe('No eligible targets within range.');

      // null mapName → positions null → the range gate stays shut; nothing read or written
      expect(resolveMapPositions).not.toHaveBeenCalled();
      expect(isWithinRange).not.toHaveBeenCalled();
      expect(getRuntimeValue).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('map-wired range seam (owned here)', () => {
    it('resolves map positions once with exact args, range-checks every non-caster at parsed feet, and drops out-of-range targets', async () => {
      getCombatContext.mockResolvedValue(ctxOf([
        { name: 'Goblin', type: 'monster' },
        { name: 'Orc', type: 'monster' },
        caster,
      ]));
      isWithinRange.mockImplementation(async (_src, tgt) => tgt === 'Goblin');
      resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });

      const result = await cast(mapName);

      expect(resolveMapPositions).toHaveBeenCalledTimes(1);
      expect(resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, 'TestCaster');
      // every non-caster creature is range-checked at the parsed 5 ft; the caster never is
      expect(isWithinRange.mock.calls.map(c => c.slice(0, 3))).toEqual([
        ['TestCaster', 'Goblin', 5],
        ['TestCaster', 'Orc', 5],
      ]);
      expect(result.type).toBe('modal');
      expect(result.payload.targets).toEqual(['Goblin']);
      // pure selection: no writes or logs on this path
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });
});
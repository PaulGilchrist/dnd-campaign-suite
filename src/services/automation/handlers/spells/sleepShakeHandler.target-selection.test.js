// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * sleepShakeHandler.target-selection.test.js — #1958 (family #1957–#1959, seam map in sleepHandler.test.js header)
 *
 * Own lane: sleepShakeHandler.js handle(action, playerStats, campaignName, _mapName)
 * — the TARGET-SELECTION filter rules (which creatures land in payload.targets), the
 * full-shape modal payload contract, and range parsing. Every call passes mapName null:
 * the map-wired isWithinRange branch is #1959's (sleepShakeHandler.test.js); handleConfirm
 * is #1957's (sleepShakeHandler.confirm.test.js) and is not imported here.
 *
 * FILTER RULES (wakeOnDamageShake.js factory, sleep config): two DISJOINT condition
 * sources feed one lowercase match on the config's awakenConditions
 * ('incapacitated'/'unconscious'):
 * - player creatures: server-first getRuntimeValue(name, 'activeConditions', campaignName),
 *   PLAIN STRINGS, with || [] + Array.isArray guards;
 * - monster/other creatures: combatSummary conditions[].key OBJECTS (no runtime read).
 * Sleep targets win when non-empty; otherwise payload falls back to the FULL eligible list
 * (every non-caster in context, asleep or not — shaking is an action spent, never a save;
 * auto-success mechanics are #1957's lane).
 *
 * HONEST QUIRK (pinned, do not "fix" silently): plain-string monster conditions NEVER match
 * — the monster branch reads cond.key, so String(undefined).toLowerCase() is 'undefined'
 * and an asleep-looking monster with conditions:['incapacitated'] falls through to the
 * fallback list.
 *
 * LANE LIVENESS (owner ruling 2026-11-29, Q5-C): LIVE — CharActions.jsx 'Shake Awake'
 * row → executeHandler('sleep_shake') → this selection contract → modalName 'sleepShake'
 * mounts SleepShakeModal (confirm leg = #1957).
 *
 * handle() is PURE selection: no writes, no logs on this path (guarded in the payload test).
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
import { resolveMapPositions } from '../../common/targetResolver.js';

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    ...overrides,
  };
}

function makeAction(automation = {}, name = 'Shake Awake') {
  return {
    name,
    automation: {
      type: 'sleep_shake',
      range: '5 ft',
      ...automation,
    },
  };
}

const caster = { name: 'TestCaster', gridX: 5, gridY: 10 };

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
    { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
    caster,
  ],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

// one player creature (runtime-store branch) + one awake monster + caster
function ctxWithAlly() {
  return {
    creatures: [
      { name: 'AllyPlayer', type: 'player' },
      { name: 'Orc', type: 'monster' },
      caster,
    ],
    players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }, { name: 'AllyPlayer', gridX: 6, gridY: 10 }],
    placedItems: [],
  };
}

const cast = (action = makeAction(), playerStats = makePlayerStats()) =>
  handle(action, playerStats, campaignName, null);

describe('sleepShakeHandler - target selection filter rules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('player creatures — runtime store source (plain strings)', () => {
    it('selects player creatures whose runtime activeConditions include incapacitated or unconscious; sleep targets win over awake creatures', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'AllyIncap', type: 'player' },
          { name: 'AllyUncon', type: 'player' },
          { name: 'Orc', type: 'monster' },
          caster,
        ],
        players: [
          { name: 'TestCaster', gridX: 5, gridY: 10 },
          { name: 'AllyIncap', gridX: 6, gridY: 10 },
          { name: 'AllyUncon', gridX: 7, gridY: 10 },
        ],
        placedItems: [],
      });
      resolveMapPositions.mockResolvedValue(null);
      getRuntimeValue.mockImplementation((name) =>
        name === 'AllyIncap' ? ['incapacitated', 'poisoned'] : ['unconscious']);

      const result = await cast();

      // both config conditions match in the player branch; the awake monster (Orc) and
      // the caster are excluded while sleep targets exist
      expect(result.payload.targets).toEqual(['AllyIncap', 'AllyUncon']);
      // server-first key pin: exactly the player creatures are read, under the exact runtime key
      expect(getRuntimeValue).toHaveBeenCalledTimes(2);
      expect(getRuntimeValue).toHaveBeenCalledWith('AllyIncap', 'activeConditions', campaignName);
      expect(getRuntimeValue).toHaveBeenCalledWith('AllyUncon', 'activeConditions', campaignName);
    });

    it('fallback: with no sleep targets anywhere the FULL eligible list is returned (awake players included); null conditions do not throw', async () => {
      getCombatContext.mockResolvedValue(ctxWithAlly());
      resolveMapPositions.mockResolvedValue(null);

      // filter miss (awake player + awake monster) → sleepTargets empty → FULL eligible list
      getRuntimeValue.mockReturnValue(['frightened', 'poisoned']);
      expect((await cast()).payload.targets).toEqual(['AllyPlayer', 'Orc']);

      // || [] + Array.isArray guards: null conditions must not throw; AllyPlayer still eligible
      getRuntimeValue.mockReturnValue(null);
      expect((await cast()).payload.targets).toEqual(['AllyPlayer', 'Orc']);
    });
  });

  describe('monster creatures — combatSummary conditions[].key source (no runtime read)', () => {
    it('matches conditions[].key case-insensitively; monsters never read the runtime store', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Goblin', type: 'monster', conditions: [{ key: 'incapacitated' }] },
          { name: 'Orc', type: 'monster', conditions: [{ key: 'Unconscious' }] },
          { name: 'Zombie', type: 'monster', conditions: [{ key: 'frightened' }] },
          caster,
        ],
        players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
        placedItems: [],
      });
      resolveMapPositions.mockResolvedValue(null);

      const result = await cast();

      expect(result.payload.targets).toEqual(['Goblin', 'Orc']);
      expect(getRuntimeValue).not.toHaveBeenCalled(); // monsters never touch the runtime store
    });

    it('quirk: plain-string monster conditions NEVER match (code expects cond.key) — full fallback', async () => {
      // cond.key is undefined → String(undefined).toLowerCase() === 'undefined' → no match;
      // BOTH monsters drop out of sleepTargets and reappear only via the eligible fallback.
      // Pinned as-is; do not "fix" silently.
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Goblin', type: 'monster', conditions: ['incapacitated'] },
          { name: 'Orc', type: 'monster', conditions: ['frightened'] },
          caster,
        ],
        players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
        placedItems: [],
      });
      resolveMapPositions.mockResolvedValue(null);

      const result = await cast();

      expect(result.payload.targets).toEqual(['Goblin', 'Orc']);
    });
  });

  describe('modal payload contract (full shape)', () => {
    it('returns the exact full modal result: type, modalName, and complete payload shape', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      resolveMapPositions.mockResolvedValue(null);

      const result = await cast();

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('sleepShake');
      expect(result.payload).toEqual({
        attackerName: 'TestCaster',
        campaignName,
        targets: ['Goblin', 'Orc'],
        rangeFeet: 5,
        featureName: 'Shake Awake',
        automation: { type: 'sleep_shake', range: '5 ft' },
      });
      // pure-selection guard: writes and logs belong to #1957's handleConfirm lane
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('featureName is action.name passthrough with "Shake Awake" default', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      resolveMapPositions.mockResolvedValue(null);

      const custom = await cast(makeAction({}, 'Custom Shake'));
      expect(custom.payload.featureName).toBe('Custom Shake');

      const nameless = makeAction();
      delete nameless.name;
      const fallback = await cast(nameless);
      expect(fallback.payload.featureName).toBe('Shake Awake');
    });

    it('rangeFeet parses the automation range string, merges keep other keys, missing range defaults to 5', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      resolveMapPositions.mockResolvedValue(null);

      // '10 ft' → 10, and payload.automation is the MERGED object passed through verbatim
      const parsed = await cast(makeAction({ range: '10 ft' }));
      expect(parsed.payload.rangeFeet).toBe(10);
      expect(parsed.payload.automation).toEqual({ type: 'sleep_shake', range: '10 ft' });

      // absent range → ternary default 5
      const noRange = makeAction();
      delete noRange.automation.range;
      const defaulted = await cast(noRange);
      expect(defaulted.payload.rangeFeet).toBe(5);
    });
  });
});
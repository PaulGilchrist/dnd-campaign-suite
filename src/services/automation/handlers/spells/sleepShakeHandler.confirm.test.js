// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
/**
 * sleepShakeHandler.confirm.test.js — #1957 confirm lane:
 * handleConfirm(action, playerStats, campaignName, _mapName, targetName)
 * (5-param; every call below passes 5 args).
 *
 * Seam ownership: sleepShakeHandler.test.js + sleepShakeHandler.target-selection.test.js
 * own handle() (press/range/target selection); SleepShakeModal.test.jsx owns the modal
 * wiring and the real-lane end-to-end strip (monster path only). The PLAYER path, the
 * log-gate asymmetry, and the confirm edge contracts (null target, unresolvable target)
 * are owned HERE and nowhere else.
 *
 * MECHANISM (RAW): shaking a sleeper awake is an action with AUTO-SUCCESS — no save,
 * no dice, no RNG (wakeOnDamageShake.js imports none). It strips the
 * incapacitated/unconscious entries from the target's runtime 'activeConditions'
 * (PLAIN STRINGS via server-first getRuntimeValue — foreign from handle()'s monster
 * branch, which reads combatSummary conditions[].key objects) and logs each removal
 * plus one ability_use row.
 *
 * PINNED QUIRKS (documented do-not-fix in wakeOnDamageShake.js:11-16):
 * - Player-path log asymmetry: shakeOutPlayer logs a condition-removed entry for EVERY
 *   removal condition absent from the filtered result — even ones never present
 *   (phantom 'Incapacitated'). The monster path logs only conditions actually present.
 *   Pinned here as a contrast table; do not "fix" silently.
 *
 * NAMING CONTRACT (#484 sibling flip 2026-12-18 — NOT a quirk): handleConfirm honors
 * its action arg — the ability_use row's abilityName + the closing popup's name
 * interpolate `action.name || defaultFeatureName` (the SAME idiom handle() uses), so a
 * custom action.name is never discarded: log-vs-action coherence — a variant feature
 * never logs a name the action never claimed. The former "ignores its action arg" pin
 * encoded a pre-factory extraction artifact (the original hardcoded 'Shake Asleep'
 * literal, G12a-unified to 'Shake Awake'); its do-not-fix cite (wakeOnDamageShake.js
 * :11-16) covered ONLY the log asymmetry above.
 *
 * No timers in this lane: addEntry calls are fire-and-forget with .catch; assertions
 * use exact-key pins and call-shape guards only.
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

import { handleConfirm } from './sleepShakeHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';
const mapName = 'test-map';

const makeAction = () => ({
  name: 'Shake Awake',
  automation: { type: 'sleep_shake', range: '5 ft' },
});

const makePlayerStats = () => ({ name: 'TestCaster' });

function makeCtx(targetName, targetType) {
  return {
    creatures: [
      { name: targetName, type: targetType },
      { name: 'TestCaster', gridX: 5, gridY: 10 },
    ],
    players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
    placedItems: [],
  };
}

const shake = (targetName) =>
  handleConfirm(makeAction(), makePlayerStats(), campaignName, mapName, targetName);

const loggedConditions = () =>
  addEntry.mock.calls.filter((call) => call[1]?.type === 'condition').map((call) => call[1].condition);

describe('sleepShakeHandler - handleConfirm (auto-success shake-awake, no save)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('player target: strips both sleep conditions from the runtime store, logs each removal with exact shape + ability_use, returns the popup contract', async () => {
    getCombatContext.mockResolvedValue(makeCtx('AllyPlayer', 'player'));
    getRuntimeValue.mockReturnValue(['incapacitated', 'unconscious', 'poisoned']);

    const result = await shake('AllyPlayer');

    expect(getCombatContext).toHaveBeenCalledTimes(1);
    expect(getRuntimeValue).toHaveBeenCalledWith('AllyPlayer', 'activeConditions', campaignName);
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('AllyPlayer', 'activeConditions', ['poisoned'], campaignName);
    const removalLog = addEntry.mock.calls.find((call) => call[1]?.type === 'condition')?.[1];
    expect(removalLog).toMatchObject({
      type: 'condition',
      action: 'removed',
      characterName: 'AllyPlayer',
      reason: 'Shake Awake (Sleep spell)',
    });
    expect(loggedConditions().sort()).toEqual(['Incapacitated', 'Unconscious']);
    expect(addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Shake Awake',
        targetName: 'AllyPlayer',
        description: 'TestCaster used an action to shake AllyPlayer out of its magical slumber.',
      }),
    );
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Shake Awake',
        description: 'AllyPlayer is no longer affected by Sleep.',
      },
    });
  });

  it.each([
    {
      case: 'player, case-insensitive strip + phantom-log asymmetry (pinned)',
      targetType: 'player',
      conditions: ['Unconscious', 'Poisoned'],
      write: ['Poisoned'],
      logged: ['Incapacitated', 'Unconscious'],
    },
    {
      case: 'monster, both sleep conditions present',
      targetType: 'monster',
      conditions: ['incapacitated', 'unconscious', 'poisoned'],
      write: ['poisoned'],
      logged: ['Incapacitated', 'Unconscious'],
    },
    {
      case: 'monster, only-present gate: never phantom-logs a condition that was absent',
      targetType: 'monster',
      conditions: ['unconscious', 'poisoned'],
      write: ['poisoned'],
      logged: ['Unconscious'],
    },
  ])('strips sleep conditions and gates removal logs — $case', async ({ targetType, conditions, write, logged }) => {
    getCombatContext.mockResolvedValue(makeCtx('Target', targetType));
    getRuntimeValue.mockReturnValue(conditions);

    await shake('Target');

    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Target', 'activeConditions', write, campaignName);
    expect(loggedConditions().sort()).toEqual([...logged].sort());
  });

  it.each([
    { case: 'player, unrelated conditions only', targetType: 'player', conditions: ['frightened', 'poisoned'] },
    { case: 'player, empty array', targetType: 'player', conditions: [] },
    { case: 'player, null conditions', targetType: 'player', conditions: null },
    { case: 'monster, unrelated conditions only', targetType: 'monster', conditions: ['frightened', 'poisoned'] },
    { case: 'monster, empty array', targetType: 'monster', conditions: [] },
  ])('no sleep conditions ($case): zero writes, zero condition logs, popup still returned', async ({ targetType, conditions }) => {
    getCombatContext.mockResolvedValue(makeCtx('Target', targetType));
    getRuntimeValue.mockReturnValue(conditions);

    const result = await shake('Target');

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(loggedConditions()).toHaveLength(0);
    expect(result.type).toBe('popup');
  });

  it.each([
    { case: 'a custom action.name is carried into the log + popup (#484 coherence)', name: 'Custom Wake Name' },
    { case: 'an absent action.name falls back to the factory default', name: undefined },
  ])('names the confirm outputs from the action: $case', async ({ name }) => {
    getCombatContext.mockResolvedValue(makeCtx('AllyPlayer', 'player'));
    getRuntimeValue.mockReturnValue(['unconscious']);

    const result = await handleConfirm(
      { name, automation: { type: 'sleep_shake' } },
      makePlayerStats(),
      campaignName,
      mapName,
      'AllyPlayer',
    );

    const expected = name || 'Shake Awake';
    expect(addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        abilityName: expected,
        description: 'TestCaster used an action to shake AllyPlayer out of its magical slumber.',
      }),
    );
    expect(result.payload.name).toBe(expected);
  });

  it('null or empty targetName: returns null before any combat-context fetch or write', async () => {
    expect(await handleConfirm(makeAction(), makePlayerStats(), campaignName, mapName, null)).toBeNull();
    expect(await handleConfirm(makeAction(), makePlayerStats(), campaignName, mapName, '')).toBeNull();

    expect(getCombatContext).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('unresolvable target (absent from creatures / null ctx / ctx without creatures): no writes, still logs ability_use + success popup', async () => {
    for (const ctx of [makeCtx('Goblin', 'monster'), null, {}]) {
      vi.clearAllMocks();
      getCombatContext.mockResolvedValue(ctx);

      const result = await shake('Ghost');

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(loggedConditions()).toHaveLength(0);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Shake Awake',
          description: 'Ghost is no longer affected by Sleep.',
        },
      });
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'TestCaster',
          abilityName: 'Shake Awake',
          targetName: 'Ghost',
        }),
      );
    }
  });
});
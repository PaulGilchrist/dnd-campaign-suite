// LANE WW2 (owner dispatch 2026-11-30) — Wind Walk staged-revert machine +
// descent service pins (windWalkService.js). Coverage: press lane (gaseous →
// reverting: raw {10,'combat'} clock entry bytes on the TARGET store, te
// stamp, condition apply, refusal arms via refusalLog for no-form /
// already-reverting), the converging completion legs (both directions, plus
// the anchor-gone cleanup that strands no condition), the W4 descent window
// (maturity-only trigger vs early-sweep silence, parse-hole LOUD, safe
// landing), the W3 predicates, and the revert-clock drain matrix through the
// REAL entryDrainsAtSweepSeam ('combat' drains at newCombat + both rests —
// byte-truth, the W-RULE-2 partner leg). The cast-lane pins (anchor stamp,
// SF3 re-cast cancel, W1/W3 bytes) live in windWalkHandler.test.js; the
// composite real-rest dispatch lives in windWalkService.rest-convergence.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 5),
  getCombatSummary: vi.fn(() => null),
}));

import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { entryDrainsAtSweepSeam } from '../../../rules/effects/expirationQueue.js';
import {
  pressWindWalkRevert,
  completeWindWalkRevert,
  endWindWalkCloud,
  finishWindWalkDescent,
  isWindWalkGaseousBlocked,
  isWindWalkReverting,
  readWindWalkForm,
  WIND_WALK_FORM_KEY,
} from './windWalkService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'Druid Alice';
const TARGET = 'Bard Bo';

// The cast-stamped anchor exactly as windWalkHandler writes it from the 5e
// disk row (conditionWhileReverting 'incapacitated'; the 2024 twin pins below
// swap the byte to 'stunned').
function makeState(overrides = {}) {
  return {
    phase: 'gaseous',
    direction: null,
    target: TARGET,
    source: CASTER,
    duration: '8 hours',
    flySpeed: 300,
    hover: false,
    resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
    condition: 'incapacitated',
    revertRounds: 10,
    restriction: 'dash_or_revert',
    descent: '60ft_per_round_10_rounds',
    ...overrides,
  };
}

/** Functional in-memory store: getRuntimeValue/setRuntimeValue/setRuntimeObject
 *  behave like the runtime buckets so multi-leg write sequences compose. */
function useFunctionalStore(initial = {}) {
  const stores = { ...initial };
  runtimeState.getRuntimeValue.mockImplementation((name, key) => {
    const v = stores[`${name}.${key}`];
    return v === undefined ? null : v;
  });
  runtimeState.setRuntimeValue.mockImplementation((name, key, value) => {
    stores[`${name}.${key}`] = value;
  });
  runtimeState.setRuntimeObject.mockImplementation((name, updates) => {
    for (const [key, value] of Object.entries(updates)) stores[`${name}.${key}`] = value;
  });
  // Drain-to-evict: DELETE reads back as absence, like the real store.
  runtimeState.deleteRuntimeKey.mockImplementation((name, key) => {
    delete stores[`${name}.${key}`];
  });
  return stores;
}

const written = (name, key) => {
  for (let i = runtimeState.setRuntimeObject.mock.calls.length - 1; i >= 0; i--) {
    const [wName, updates] = runtimeState.setRuntimeObject.mock.calls[i];
    if (wName === name && key in updates) return updates[key];
  }
  for (let i = runtimeState.setRuntimeValue.mock.calls.length - 1; i >= 0; i--) {
    const [wName, wKey, value] = runtimeState.setRuntimeValue.mock.calls[i];
    if (wName === name && wKey === key) return value;
  }
  return undefined;
};

describe('windWalkService (lane WW2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps mockReturnValue overrides — pin the default seam
    // round every time so press-lane entry bytes stay deterministic.
    getCurrentCombatRound.mockReturnValue(5);
  });

  describe('press lane (W2 revert affordance)', () => {
    it('press while gaseous: reverting anchor + condition + revert te + raw {10,combat} clock bytes + log row', () => {
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState(),
        'campaign.targetEffects': [],
        [`${TARGET}.activeConditions`]: [],
      });

      pressWindWalkRevert({ name: TARGET }, CAMPAIGN);

      const anchor = written(TARGET, WIND_WALK_FORM_KEY);
      expect(anchor.phase).toBe('reverting');
      expect(anchor.direction).toBe('to_normal');
      expect(written(TARGET, 'activeConditions')).toEqual(['incapacitated']);
      const clock = written(TARGET, 'pendingExpirations');
      expect(clock).toHaveLength(1);
      expect(clock[0]).toStrictEqual({
        target: TARGET,
        effects: [{ type: 'wind_walk_revert_end', source: CASTER, condition: 'incapacitated' }],
        appliedRound: 5,
        expiryRounds: 10,
        expireOnCreatureName: null,
        until: 'combat',
      });
      const te = written('campaign', 'targetEffects');
      expect(te).toStrictEqual([
        { target: TARGET, source: CASTER, effect: 'wind_walk_revert', direction: 'to_normal', duration: '1_minute' },
      ]);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'ability_use',
        characterName: TARGET,
        abilityName: 'Wind Walk',
        description: expect.stringContaining('begins to revert to its normal form (Wind Walk — a 10-round transformation'),
      }));
    });

    it('2024 byte: the same press arms the identical clock shape with the stunned condition leg', () => {
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ condition: 'stunned', hover: true }),
        'campaign.targetEffects': [],
      });

      pressWindWalkRevert({ name: TARGET }, CAMPAIGN);

      expect(written(TARGET, 'activeConditions')).toEqual(['stunned']);
      expect(written(TARGET, 'pendingExpirations')[0].effects).toStrictEqual([
        { type: 'wind_walk_revert_end', source: CASTER, condition: 'stunned' },
      ]);
    });

    it("press while 'reverted' begins the trip BACK (prose: 'Until the spell ends, a creature can revert to cloud form' — not a new casting)", () => {
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ phase: 'reverted' }),
        'campaign.targetEffects': [],
      });

      pressWindWalkRevert({ name: TARGET }, CAMPAIGN);

      expect(written(TARGET, WIND_WALK_FORM_KEY).direction).toBe('to_cloud');
      expect(written('campaign', 'targetEffects')[0].direction).toBe('to_cloud');
    });

    it('no-anchor press refuses through the refusalLog family (wind_walk_refused / no_wind_walk_form, zero writes)', () => {
      useFunctionalStore({});

      const result = pressWindWalkRevert({ name: TARGET }, CAMPAIGN);

      expect(result.type).toBe('popup');
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'automation',
        automationType: 'wind_walk_refused',
        reason: 'no_wind_walk_form',
        description: expect.stringContaining('Nothing spent.'),
      }));
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeObject).not.toHaveBeenCalled();
    });

    it('press DURING a transformation refuses (the prose minute is incapacitated/Stunned — no mid-flight cancel leg exists)', () => {
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ phase: 'reverting', direction: 'to_normal' }),
        'campaign.targetEffects': [],
      });

      pressWindWalkRevert({ name: TARGET }, CAMPAIGN);

      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        automationType: 'wind_walk_refused',
        reason: 'revert_already_in_progress',
      }));
      expect(runtimeState.setRuntimeObject).not.toHaveBeenCalled();
    });

    it('disk-hole anchor (no condition byte, rulesets disagree): press still runs the minute, LOUD, with NO condition leg fabricated', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ condition: null }),
        'campaign.targetEffects': [],
      });

      pressWindWalkRevert({ name: TARGET }, CAMPAIGN);

      expect(spy).toHaveBeenCalledWith(expect.stringContaining('never guessed'));
      expect(written(TARGET, 'activeConditions')).toBeUndefined();
      expect(written(TARGET, 'pendingExpirations')[0].effects[0].condition).toBeNull();
      spy.mockRestore();
    });

    it("drain matrix (real entryDrainsAtSweepSeam): the armed 'combat' revert clock drains at newCombat, short rest AND long rest", () => {
      const entry = { until: 'combat', expiryRounds: 10 };
      expect(entryDrainsAtSweepSeam(entry, 'newCombat')).toBe(true);
      expect(entryDrainsAtSweepSeam(entry, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(entry, 'longRest')).toBe(true);
    });
  });

  describe('completion legs (the converging full-cleanup handlers)', () => {
    it('to_normal maturity: condition + revert cloud rows ALL come down; anchor stays at reverted (spell clock lives on)', () => {
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ phase: 'reverting', direction: 'to_normal' }),
        [`${TARGET}.activeBuffs`]: [
          { name: 'Wind Walk', effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover: false, resistanceTypes: [], blocksSpellcasting: true, sourceCharacter: CASTER },
          { name: 'Other', effect: 'other' },
        ],
        [`${TARGET}.activeConditions`]: ['incapacitated'],
        [`${TARGET}.activeConditionMeta`]: { incapacitated: { dc: 13 } },
        'campaign.targetEffects': [
          { target: TARGET, source: CASTER, effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover: false },
          { target: TARGET, source: CASTER, effect: 'wind_walk_revert', direction: 'to_normal', duration: '1_minute' },
          { target: 'Other Guy', source: 'X', effect: 'hex' },
        ],
      });

      completeWindWalkRevert({ type: 'wind_walk_revert_end', source: CASTER, condition: 'incapacitated' }, TARGET, TARGET, CAMPAIGN);

      const anchor = written(TARGET, WIND_WALK_FORM_KEY);
      expect(anchor.phase).toBe('reverted');
      expect(anchor.direction).toBeNull();
      expect(written(TARGET, 'activeConditions')).toEqual([]);
      expect(written(TARGET, 'activeConditionMeta')).toEqual({});
      expect(written(TARGET, 'activeBuffs')).toStrictEqual([{ name: 'Other', effect: 'other' }]);
      expect(written('campaign', 'targetEffects')).toStrictEqual([
        { target: 'Other Guy', source: 'X', effect: 'hex' },
      ]);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        description: expect.stringContaining('completes the 1-minute reversion to normal form'),
      }));
    });

    it('to_cloud maturity: the cloud buff/te mirrors are RE-GRANTED from the anchor bytes and the phase returns to gaseous', () => {
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ phase: 'reverting', direction: 'to_cloud' }),
        [`${TARGET}.activeBuffs`]: [],
        [`${TARGET}.activeConditions`]: ['incapacitated'],
        'campaign.targetEffects': [
          { target: TARGET, source: CASTER, effect: 'wind_walk_revert', direction: 'to_cloud', duration: '1_minute' },
        ],
      });

      completeWindWalkRevert({ type: 'wind_walk_revert_end', source: CASTER, condition: 'incapacitated' }, TARGET, TARGET, CAMPAIGN);

      expect(written(TARGET, WIND_WALK_FORM_KEY).phase).toBe('gaseous');
      expect(written(TARGET, 'activeConditions')).toEqual([]);
      const buff = written(TARGET, 'activeBuffs');
      expect(buff[0]).toStrictEqual({
        name: 'Wind Walk',
        effect: 'wind_walk',
        duration: '8 hours',
        flySpeed: 300,
        hover: false,
        resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
        blocksSpellcasting: true,
        sourceCharacter: CASTER,
      });
      const te = written('campaign', 'targetEffects');
      expect(te).toStrictEqual([
        { target: TARGET, source: CASTER, effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover: false },
      ]);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        description: expect.stringContaining('completes the transformation back to gaseous cloud form'),
      }));
    });

    it('anchor gone (spell ended mid-revert): the drain still strips condition + revert te and re-grants NOTHING', () => {
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: null,
        [`${TARGET}.activeBuffs`]: [],
        [`${TARGET}.activeConditions`]: ['incapacitated'],
        'campaign.targetEffects': [
          { target: TARGET, source: CASTER, effect: 'wind_walk_revert', direction: 'to_cloud', duration: '1_minute' },
        ],
      });

      completeWindWalkRevert({ type: 'wind_walk_revert_end', source: CASTER, condition: 'incapacitated' }, TARGET, TARGET, CAMPAIGN);

      expect(written(TARGET, 'activeConditions')).toEqual([]);
      // The revert te was the last row — drain-to-evict DELETEs the bucket.
      expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
      expect(written(TARGET, 'activeBuffs')).toBeUndefined();
      expect(written(TARGET, WIND_WALK_FORM_KEY)).toBeUndefined();
    });

    it('revert-press then toggle-off convergence: a second drain of the same leg is an idempotent silent no-op', () => {
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: null,
        [`${TARGET}.activeConditions`]: [],
        'campaign.targetEffects': [],
      });

      completeWindWalkRevert({ type: 'wind_walk_revert_end', source: CASTER, condition: 'incapacitated' }, TARGET, TARGET, CAMPAIGN);

      expect(addEntry).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeObject).not.toHaveBeenCalled();
    });
  });

  describe('W4 descent lane', () => {
    // clockMatured mirrors processExpirationList: currentRound >= appliedRound
    // + expiryRounds. The 8-hour authored count matures at round 4800; the
    // early-sweep control sits at round 305 of 5105.
    const maturedClock = { appliedRound: 0, expiryRounds: 4800 };
    const earlySweepClock = { appliedRound: 305, expiryRounds: 4800, until: 'rest' };

    it('cloud clock MATURITY while gaseous: anchor cleared + te wind_walk_descent + raw {10,combat} descent clock + prose-true log', () => {
      getCurrentCombatRound.mockReturnValue(4800);
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState(),
        'campaign.targetEffects': [],
      });

      endWindWalkCloud({ type: 'wind_walk_cloud_end' }, TARGET, CASTER, CAMPAIGN, maturedClock);

      expect(written(TARGET, WIND_WALK_FORM_KEY)).toBeNull();
      const te = written('campaign', 'targetEffects');
      expect(te).toStrictEqual([
        { target: TARGET, source: CASTER, effect: 'wind_walk_descent', rounds: 10, rate: '60_ft_per_round' },
      ]);
      expect(written(TARGET, 'pendingExpirations')[0]).toStrictEqual({
        target: TARGET,
        effects: [{ type: 'wind_walk_descent_end', source: CASTER }],
        appliedRound: 4800,
        expiryRounds: 10,
        expireOnCreatureName: null,
        until: 'combat',
      });
      const descentRow = addEntry.mock.calls.find(([, entry]) =>
        String(entry.description).includes('is in cloud form and flying'));
      expect(descentRow[1].description).toBe(
        `${TARGET} is in cloud form and flying as Wind Walk ends — the creature descends 60 feet per round for 10 rounds (1 minute) until it lands, which it does safely.`);
      // PLAYER-VISIBLE COPY LAW (improve 2026-11-30): engine-implementation
      // parentheticals are banned from the append-only log — the descent row
      // must never carry the removed "60-ft altitude math is GM-enforced (no
      // altitude state in this engine)" clause or its jargon tokens.
      expect(descentRow[1].description).not.toMatch(/engine/i);
      expect(descentRow[1].description).not.toMatch(/GM-enforced/i);
      expect(descentRow[1].description).not.toMatch(/altitude/i);
    });

    it('EARLY rest-sweep drain (count not matured): anchor cleared, NO descent — W-RULE-2 rests end everything cleanly', () => {
      getCurrentCombatRound.mockReturnValue(4000);
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState(),
        'campaign.targetEffects': [],
      });

      endWindWalkCloud({ type: 'wind_walk_cloud_end' }, TARGET, CASTER, CAMPAIGN, earlySweepClock);

      expect(written(TARGET, WIND_WALK_FORM_KEY)).toBeNull();
      expect(runtimeState.setRuntimeObject).not.toHaveBeenCalled();
      expect(written('campaign', 'targetEffects')).toBeUndefined();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('maturity while NOT gaseous (reverted/reverting): anchor cleared silently, no descent (prose: "in cloud form and flying when the effect ends")', () => {
      getCurrentCombatRound.mockReturnValue(4800);
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ phase: 'reverted' }),
        'campaign.targetEffects': [],
      });

      endWindWalkCloud({ type: 'wind_walk_cloud_end' }, TARGET, CASTER, CAMPAIGN, maturedClock);

      expect(written(TARGET, WIND_WALK_FORM_KEY)).toBeNull();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('descent parse hole is LOUD and arms no window (landing GM-narrated)', () => {
      getCurrentCombatRound.mockReturnValue(4800);
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      useFunctionalStore({
        [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ descent: 'soonish' }),
        'campaign.targetEffects': [],
      });

      endWindWalkCloud({ type: 'wind_walk_cloud_end' }, TARGET, CASTER, CAMPAIGN, maturedClock);

      expect(spy).toHaveBeenCalledWith(expect.stringContaining('no numeric round count'));
      expect(runtimeState.setRuntimeObject).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it('descent maturity lands safely: badge down + one landing row; a re-drain with no badge standing is silent', () => {
      useFunctionalStore({
        'campaign.targetEffects': [{ target: TARGET, source: CASTER, effect: 'wind_walk_descent', rounds: 10, rate: '60_ft_per_round' }],
      });

      finishWindWalkDescent({ type: 'wind_walk_descent_end', source: CASTER }, TARGET, TARGET, CAMPAIGN);

      // Last descent row drained → drain-to-evict DELETEs the bucket.
      expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        description: expect.stringContaining('lands safely (no falling damage)'),
      }));

      vi.clearAllMocks();
      finishWindWalkDescent({ type: 'wind_walk_descent_end', source: CASTER }, TARGET, TARGET, CAMPAIGN);
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('W3 predicates', () => {
    it('gaseous + dash_or_revert blocks the attack press; reverted/reverting/other-restriction do not', () => {
      useFunctionalStore({ [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState() });
      expect(isWindWalkGaseousBlocked(TARGET, 'Anyone', CAMPAIGN)).toBe(true);
      expect(isWindWalkGaseousBlocked('Nobody', 'Anyone', CAMPAIGN)).toBe(false);

      useFunctionalStore({ [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ phase: 'reverted' }) });
      expect(isWindWalkGaseousBlocked(TARGET, 'Anyone', CAMPAIGN)).toBe(false);

      useFunctionalStore({ [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ restriction: 'future_shape' }) });
      expect(isWindWalkGaseousBlocked(TARGET, 'Anyone', CAMPAIGN)).toBe(false);
    });

    it('isWindWalkReverting is true only mid-transformation (either direction)', () => {
      useFunctionalStore({ [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ phase: 'reverting', direction: 'to_cloud' }) });
      expect(isWindWalkReverting(TARGET, CAMPAIGN)).toBe(true);
      useFunctionalStore({ [`${TARGET}.${WIND_WALK_FORM_KEY}`]: makeState({ phase: 'reverted' }) });
      expect(isWindWalkReverting(TARGET, CAMPAIGN)).toBe(false);
      expect(isWindWalkReverting(undefined, CAMPAIGN)).toBe(false);
    });

    it('readWindWalkForm rejects corrupt shapes (no phantom state)', () => {
      useFunctionalStore({ [`${TARGET}.${WIND_WALK_FORM_KEY}`]: { nope: true } });
      expect(readWindWalkForm(TARGET, CAMPAIGN)).toBeNull();
    });
  });
});

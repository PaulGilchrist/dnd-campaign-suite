// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// LANE WW2 (owner ruling W-RULE-2, dispatch 2026-11-30): "a short/long rest
// ends EVERYTHING cleanly." This file drives the REAL short-rest clock
// dispatch pair applyShortRest runs (restRules-shortRest.js: sweepRestClocks
// then clearAllExpirationEffects(name, campaign, 'shortRest')) against the
// COMPOSITE Wind Walk state — cloud clock {4800,'rest'} on the CASTER store +
// revert clock {10,'combat'} on the TARGET store + cloud buff/te + revert te +
// the disk-authored revert condition. BOTH mid-revert directions must converge
// on the SAME zero state: no stranded anchor, buff, condition (+meta), te row
// or clock entry; the descent window NEVER arms at an early rest drain
// (maturity-only per prose "in cloud form and flying when the effect ends");
// a reverting-to-cloud is never re-granted a form whose spell just rest-ended;
// and per-creature seam law keeps another target's clock on the caster's store
// armed. The clearExpirationEffects/expirations graph loads REAL (only its
// heavy siblings are mocked — the clearAllExpirationEffects_rest_cleanup.test
// .js house set); windWalkService is deliberately NOT mocked: converging on
// the SAME full-cleanup handlers is the whole claim under test.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../ui/utils.js', () => ({
  default: { getName: vi.fn((val) => String(val)) },
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { set: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 250),
  getActiveCreatureName: vi.fn(() => null),
  getCombatSummary: vi.fn(() => null),
  loadCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../combat/summons/summonedCreatureService.js', () => ({
  removeSummonedCreatures: vi.fn(),
}));

vi.mock('./polymorphService.js', () => ({ revertPolymorph: vi.fn() }));
vi.mock('./animalShapesService.js', () => ({ revertAnimalShapes: vi.fn() }));
vi.mock('./truePolymorphService.js', () => ({ revertTruePolymorph: vi.fn() }));
vi.mock('./shapechangeService.js', () => ({ revertShapechange: vi.fn() }));
// NOTE: windWalkService stays REAL — this file proves the drain legs
// converge on its handlers.

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
  restoreSuppressedConditions: vi.fn(),
}));

import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import { clearAllExpirationEffects } from '../../../rules/effects/expirations.js';
import { sweepRestClocks } from '../../../rules/effects/zoneDurationClock.js';
import { WIND_WALK_FORM_KEY } from './windWalkService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'Druid Alice';
const TARGET = 'Bard Bo';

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
  runtimeState.getAllStoreKeys.mockImplementation(() => Object.keys(stores).map(k => k.split('.')[0]));
  return stores;
}

function compositeState(direction) {
  return {
    [`${TARGET}.${WIND_WALK_FORM_KEY}`]: {
      phase: 'reverting',
      direction,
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
    },
    [`${TARGET}.activeBuffs`]: [{ name: 'Wind Walk', effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover: false, resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'], blocksSpellcasting: true, sourceCharacter: CASTER }],
    [`${TARGET}.activeConditions`]: ['incapacitated'],
    [`${TARGET}.activeConditionMeta`]: { incapacitated: { dc: 13 } },
    // Revert clock rides the TARGET's own store (press lane); the cloud
    // clock rides the CASTER's store (cast lane) — the rest lane must drain
    // BOTH through the real seam pair regardless of store ownership.
    [`${TARGET}.pendingExpirations`]: [
      { target: TARGET, effects: [{ type: 'wind_walk_revert_end', source: CASTER, condition: 'incapacitated' }], appliedRound: 245, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' },
    ],
    [`${CASTER}.pendingExpirations`]: [
      { target: TARGET, effects: [{ type: 'wind_walk_cloud_end' }, { type: 'remove_active_buff', buffName: 'Wind Walk' }, { type: 'remove_target_effect', effectKey: 'wind_walk', source: CASTER, target: TARGET }], appliedRound: 50, expiryRounds: 4800, expireOnCreatureName: null, until: 'rest' },
      { target: 'Rogue Roz', effects: [{ type: 'remove_active_buff', buffName: 'Wind Walk' }], appliedRound: 50, expiryRounds: 4800, expireOnCreatureName: null, until: 'rest' },
    ],
    'campaign.targetEffects': [
      { target: TARGET, source: CASTER, effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover: false },
      { target: TARGET, source: CASTER, effect: 'wind_walk_revert', direction, duration: '1_minute' },
      { target: 'Other Guy', source: 'Shady Sam', effect: 'hex' },
    ],
  };
}

async function dispatchShortRestClockSeams() {
  // Byte-parity with applyShortRest's real clock legs (restRules-shortRest.js:
  // sweepRestClocks, then clearAllExpirationEffects(name, campaign,
  // 'shortRest')): the resting creature's own-store sweep, then the class-
  // aware from-me/to-me drain.
  await sweepRestClocks(CAMPAIGN, 'short', TARGET);
  clearAllExpirationEffects(TARGET, CAMPAIGN, 'shortRest');
}

describe('Wind Walk short-rest convergence (WW2 W-RULE-2, real drain dispatch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['to_normal', 'to_cloud'])(
    'short rest mid-revert (%s): both legs converge on ONE clean zero state — no stranded anchor, condition (+meta), buff, te or clock; descent never arms; foreign rows and another target\'s clock stay armed',
    async (direction) => {
      const stores = useFunctionalStore(compositeState(direction));

      await dispatchShortRestClockSeams();

      // Machine anchor gone — for to_cloud this also means the mid-dispatch
      // re-grant is swept: a reverting-to-cloud is NEVER re-granted a form
      // whose spell just rest-ended.
      expect(stores[`${TARGET}.${WIND_WALK_FORM_KEY}`]).toBeNull();
      // The revert minute's condition AND its meta ride down together.
      expect(stores[`${TARGET}.activeConditions`] || []).not.toContain('incapacitated');
      expect(stores[`${TARGET}.activeConditionMeta`] || {}).not.toHaveProperty('incapacitated');
      // Cloud buff + every wind_walk te mirror (cloud / revert / descent) come
      // down; the foreign row is untouched.
      expect((stores[`${TARGET}.activeBuffs`] || []).some(b => b.effect === 'wind_walk')).toBe(false);
      const te = stores['campaign.targetEffects'] || [];
      expect(te.some(r => String(r.effect).startsWith('wind_walk'))).toBe(false);
      expect(te.some(r => r.effect === 'hex')).toBe(true);
      // Both clock legs drained and NO wind_walk leg re-armed on the resting
      // creature — the early rest drain never arms the descent window.
      const targetClocks = stores[`${TARGET}.pendingExpirations`] || [];
      expect(targetClocks.some(e => e.effects.some(ef => String(ef.type).startsWith('wind_walk')))).toBe(false);
      const casterClocks = stores[`${CASTER}.pendingExpirations`] || [];
      expect(casterClocks.some(e => e.target === TARGET)).toBe(false);
      // The OTHER clouded target's clock (Rogue Roz) is byte-untouched — a
      // rest ends the RESTING creature's clocks only (per-creature seam law).
      expect(casterClocks.some(e => e.target === 'Rogue Roz')).toBe(true);
    });
});
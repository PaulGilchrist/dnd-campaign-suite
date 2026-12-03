// @maintained-by-ai 2026-10-15
// BUG CLA-096 locks: activation registers the canonical owner-law clock
// (Lane 1 ×10 flip 2026-11-29: owner duration law, AGENTS.md restated
// 2026-11-29 — '10_minutes' is ≥1 minute ⇒ FINITE minutes×10 rounds:100 at
// 1 round = 6 seconds, carrying the until:'combat' sweep marker drained at
// new initiative/short/long rest; the 2026-10 rounds: Infinity sentinel is
// RETIRED) + LR use
// flag + logs; re-click while used-and-active RETRACTS (no refusal); used-and-
// inactive refuses (with log); the verified no-flag buff-active refusal stays
// byte-identical (Celestial Revelation lane).
// Canonical owner (basic-effects lane defers): the requiredLevel BLOCK branch
// refusal copy + side-effect-free gate, and the long-rest-recharge popup copy
// (basic-effects pins only the inclusive level===requiredLevel allow leg).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/buffToggle.js', () => ({
  toggleBuff: vi.fn(),
  isBuffActive: vi.fn(),
}));

vi.mock('../class-warlock/tempTeleportHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../class-cleric-paladin/vowOfEnmityHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../class-cleric-paladin/sacredWeaponHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => {
  const evaluateAutoExpression = vi.fn();
  return {
    evaluateAutoExpression,
    resolveNumericExpression: (...args) => evaluateAutoExpression(...args),
  };
});

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/shared/abilityLookup.js', () => ({
  getAbilityModifier: vi.fn(),
}));

vi.mock('../class-druid/wildShapeCreatureBuilder.js', () => ({
  cleanupWildShape: vi.fn(),
}));

vi.mock('./tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../../rules/features/draconicFlightService.js', () => ({
  endDraconicFlightBuff: vi.fn(() => true),
  isDraconicFlightBuff: vi.fn(b => b?.effect === 'fly_speed_equals_walk_speed' && b?.name === 'Draconic Flight'),
}));

import { handle } from './buffHandler.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as draconicFlightService from '../../../rules/features/draconicFlightService.js';

const campaignName = 'test-campaign';

const FLY_BUFF = { name: 'Draconic Flight', effect: 'fly_speed_equals_walk_speed', duration: '10_minutes' };

function makePlayerStats(overrides = {}) {
  return { name: 'DragonbornTest', level: 5, proficiency: 3, ...overrides };
}

function makeDraconicFlightAction(automation = {}) {
  return {
    name: 'Draconic Flight',
    automation: {
      type: 'temp_buff',
      effect: 'fly_speed_equals_walk_speed',
      duration: '10_minutes',
      recharge: 'long_rest',
      requiredLevel: 5,
      casting_time: '1 bonus action',
      ...automation,
    },
  };
}

function stubRuntime({ buffs = [], flag = null } = {}) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'activeBuffs') return buffs;
    if (key === 'draconicFlightUsed') return flag;
    return null;
  });
}

describe('CLA-096 buffHandler — Draconic Flight (fly_speed_equals_walk_speed + long_rest)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false, buffs: [FLY_BUFF] });
    buffToggle.isBuffActive.mockReturnValue(false);
  });

  it('activation stamps the LR use flag, registers ONE owner-law finite+marker clock, and logs ability_use', async () => {
    stubRuntime({ buffs: [], flag: null });

    const result = await handle(makeDraconicFlightAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('Draconic Flight activated on yourself (10_minutes)');
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('DragonbornTest', 'draconicFlightUsed', true, campaignName);
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    // Lane 1 ×10 flip 2026-11-29 (owner duration law): the disk '10_minutes'
    // duration is ≥1 minute ⇒ FINITE minutes×10 — 10×10 = 100 rounds at
    // 1 round = 6 seconds — carrying until:'combat' (expirationQueue.js:9-26,
    // swept at a new initiative roll / short rest / long rest even before the
    // count matures). STRONGEST-FORM raw finite comparison (no Infinity mock).
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'DragonbornTest',
      targetName: 'DragonbornTest',
      effects: [{ type: 'fly_speed_equals_walk_speed' }],
      campaignName,
      rounds: 100,
      until: 'combat',
    });
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'DragonbornTest',
      abilityName: 'Draconic Flight',
      description: expect.stringContaining('spectral wings sprout'),
    }));
  });

  it('stamps the finite hours×600 clock + marker for hour durations too (JSON duration is truth)', async () => {
    stubRuntime({ buffs: [], flag: null });

    await handle(makeDraconicFlightAction({ duration: '2_hours' }), makePlayerStats(), campaignName, null);

    // STRONGEST-FORM exact finite (2 hours × 600 rounds/hour = 1200 at
    // 1 round = 6 seconds) + the ladder class until:'rest' (lane C: ≥1h
    // <24h drains at a short OR long rest only, never an initiative roll).
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'DragonbornTest',
      targetName: 'DragonbornTest',
      effects: [{ type: 'fly_speed_equals_walk_speed' }],
      campaignName,
      rounds: 1200,
      until: 'rest',
    });
  });

  it('pure sub-minute N_rounds durations keep arming FINITE clocks unchanged (policy-legal passthrough)', async () => {
    stubRuntime({ buffs: [], flag: null });

    await handle(makeDraconicFlightAction({ duration: '3_rounds' }), makePlayerStats(), campaignName, null);

    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'DragonbornTest',
      targetName: 'DragonbornTest',
      effects: [{ type: 'fly_speed_equals_walk_speed' }],
      campaignName,
      rounds: 3,
      until: null,
    });
  });

  it('an unparseable duration arms rounds:undefined (designed-immortal, never a fabricated countdown)', async () => {
    stubRuntime({ buffs: [], flag: null });

    await handle(makeDraconicFlightAction({ duration: 'until the moon sets' }), makePlayerStats(), campaignName, null);

    // expiry null ⇒ `expiry?.rounds`/`expiry?.until` are UNDEFINED bytes
    // (expirationQueue.js:23 designs immortality from missing rounds; the
    // until key rides only when truthy — byte-parity with the fix#20 twins).
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'DragonbornTest',
      targetName: 'DragonbornTest',
      effects: [{ type: 'fly_speed_equals_walk_speed' }],
      campaignName,
      rounds: undefined,
      until: undefined,
    });
  });

  it('re-click while buff active retracts (no refusal, no new clock, no second toggle-on)', async () => {
    stubRuntime({ buffs: [FLY_BUFF], flag: true });
    buffToggle.isBuffActive.mockReturnValue(true);

    const result = await handle(makeDraconicFlightAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('Draconic Flight toggled OFF');
    expect(draconicFlightService.endDraconicFlightBuff).toHaveBeenCalledWith('DragonbornTest', campaignName, 'retracted');
    expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    const refusal = logService.addEntry.mock.calls.find(c => String(c[1]?.automationType).endsWith('_refused'));
    expect(refusal).toBeUndefined();
  });

  it('used flag outliving the buff (expired/retracted) refuses activation AND logs the refusal', async () => {
    stubRuntime({ buffs: [], flag: true });

    const result = await handle(makeDraconicFlightAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('Draconic Flight has been used and cannot be used again until a Long Rest.');
    expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'draconic_flight_refused',
      automationDetail: 'long_rest',
      characterName: 'DragonbornTest',
    }));
  });

  it('keeps the verified no-flag buff-active refusal byte-identical (direct temp_buff dispatch defensive face — the Celestial Revelation lane stopped dispatching here, bug fix 2026-12-03)', async () => {
    stubRuntime({ buffs: [{ name: 'Heavenly Wings', effect: 'fly_speed_equals_walk_speed' }], flag: null });
    buffToggle.isBuffActive.mockImplementation((n, buffName) => buffName === 'Heavenly Wings');

    const action = { name: 'Heavenly Wings', automation: { type: 'temp_buff', effect: 'fly_speed_equals_walk_speed', duration: '1_minute', recharge: 'long_rest', casting_time: '1 bonus action' } };
    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('Heavenly Wings has been used and cannot be used again until a Long Rest.');
    expect(draconicFlightService.endDraconicFlightBuff).not.toHaveBeenCalled();
    expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
  });

  it('requiredLevel gate stays in front: no flag stamp, no clock, no activation log', async () => {
    stubRuntime({ buffs: [], flag: null });

    const result = await handle(makeDraconicFlightAction(), makePlayerStats({ level: 1 }), campaignName, null);

    expect(result.payload.description).toBe('Draconic Flight requires character level 5. You are level 1.');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });
});

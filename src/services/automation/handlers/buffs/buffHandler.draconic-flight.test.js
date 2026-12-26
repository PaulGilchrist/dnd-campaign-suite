// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-096 flight-lane contract at the buffHandler.handle seam — the
// fly_speed_equals_walk_speed + recharge:'long_rest' temp_buff shape (disk:
// Dragonborn "Draconic Flight" 10_minutes, Aasimar "Heavenly Wings" 1_minute):
//   • activation stamps the once-per-LR use flag, registers ONE owner-law
//     FINITE clock (1 round = 6 s, AGENTS.md restated 2026-11-29: minutes×10 /
//     hours×600 + the until sweep marker; the 2026-10 rounds:Infinity sentinel
//     is RETIRED) and logs ability_use;
//   • the duration→clock mapping delegates to the canonical
//     clauseDurationRounds/clauseDurationClock parsers — left REAL here so the
//     lane seam is integration-tested (zoneDurationClock.test.js owns the
//     parser truth table);
//   • re-click while used-and-active RETRACTS through endDraconicFlightBuff
//     (dispatch pinned here as parameterized rows — BOTH disk rows, Dragonborn
//     + Aasimar "Heavenly Wings" (head #20 regression); the matcher truth +
//     written bytes/log text live in draconicFlightService.test.js); the
//     service's false return is HONORED
//     (a no-op strip never rides the "toggled OFF" popup — the generic
//     toggle lane takes over with a loud error); used-and-inactive refuses +
//     logs the refusal;
//   • the requiredLevel BLOCK leg refuses with no game-state writes but leaves
//     one W13=A refusal row (canonical owner; buffHandler.basic-effects.test.js
//     pins only the inclusive level===requiredLevel allow leg).
// Latch re-arm (SR zero-write / LR null) is owned by
// restRules-constants.cla096-draconic-flight.test.js; expiry logging by
// clearExpirationEffects.draconic-flight-expiry.test.js.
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

// buffHandler imports endDraconicFlightBuff ONLY — 1:1 mock surface, no dead
// mocks (the real service's matcher/log bytes are owned by its own test file).
vi.mock('../../../rules/features/draconicFlightService.js', () => ({
  endDraconicFlightBuff: vi.fn(() => true),
}));

import { handle } from './buffHandler.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as draconicFlightService from '../../../rules/features/draconicFlightService.js';

const campaignName = 'test-campaign';

const FLY_BUFF = { name: 'Draconic Flight', effect: 'fly_speed_equals_walk_speed', duration: '10_minutes' };

// Head #20 regression fixture: the Aasimar disk row — the SAME fly effect +
// long_rest recharge under a DIFFERENT name (2024/races.json "Heavenly
// Wings" automation[0]: temp_buff, 1_minute, no requiredLevel on the row).
const HEAVENLY_WINGS_BUFF = { name: 'Heavenly Wings', effect: 'fly_speed_equals_walk_speed', duration: '1_minute' };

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

// The Aasimar row shape (head #20): same lane, different name, no level gate
// on the row itself (the level-3 gate lives on the Celestial Revelation parent).
function makeHeavenlyWingsAction() {
  return {
    name: 'Heavenly Wings',
    automation: {
      type: 'temp_buff',
      effect: 'fly_speed_equals_walk_speed',
      duration: '1_minute',
      recharge: 'long_rest',
      casting_time: '1 bonus action',
    },
  };
}

function stubRuntime({ buffs = [], flag = null } = {}) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'activeBuffs') return buffs;
    // Any once-per-LR flight latch ('draconicFlightUsed' /
    // 'heavenlyWingsUsed' — longRestBuffUsedKey derives one per action name).
    if (String(key).endsWith('Used')) return flag;
    return null;
  });
}

describe('CLA-096 buffHandler — Draconic Flight (fly_speed_equals_walk_speed + long_rest)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-seed the strip success default (clearAllMocks keeps mockReturnValue —
    // the false-return test below must not leak into later tests).
    draconicFlightService.endDraconicFlightBuff.mockReturnValue(true);
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false, buffs: [FLY_BUFF] });
    buffToggle.isBuffActive.mockReturnValue(false);
  });

  it('activation stamps the LR use flag, registers ONE owner-law finite+marker clock, and logs ability_use', async () => {
    stubRuntime({ buffs: [], flag: null });

    const result = await handle(makeDraconicFlightAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('Draconic Flight activated on yourself (10_minutes)');
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('DragonbornTest', 'draconicFlightUsed', true, campaignName);
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    // Disk '10_minutes' is >=1 minute => FINITE minutes*10 — 10*10 = 100
    // rounds at 1 round = 6 seconds — carrying until:'combat' (swept at a new
    // initiative roll / short rest / long rest even before the count matures).
    // STRONGEST-FORM raw finite comparison (no Infinity mock).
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

  // The lane delegates duration parsing to the canonical parsers (real, never
  // mocked here): underscore enums normalize, sub-minute finite values pass
  // through with NO marker, and unparseable/missing text arms NO clock at all
  // (the no-arm leg is pinned below).
  it.each([
    ['hour durations ride the ladder (2 hours * 600 rounds, until:rest)', '2_hours', { rounds: 1200, until: 'rest' }],
    ['sub-minute N_rounds values stay finite passthrough', '3_rounds', { rounds: 3, until: null }],
  ])('duration law: %s', async (_label, duration, expectedClock) => {
    stubRuntime({ buffs: [], flag: null });

    await handle(makeDraconicFlightAction({ duration }), makePlayerStats(), campaignName, null);

    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'DragonbornTest',
      targetName: 'DragonbornTest',
      effects: [{ type: 'fly_speed_equals_walk_speed' }],
      campaignName,
      ...expectedClock,
    });
  });

  // Designed-immortal dead-hold ruling (backlog :367 / fixpass#30): the
  // former rounds:undefined pin wrote addExpiration's DEAD never-maturing
  // Infinity hold (no creature anchor, no sweep marker — store pollution).
  // A designed-immortal buff arms NO clock; the buff application itself
  // still lands (precedent: monsterSummon.js armDurationClockIfEnforced).
  it('unparseable/missing duration arms NO clock (designed-immortal — buff still lands, no dead Infinity hold)', async () => {
    stubRuntime({ buffs: [], flag: null });

    const unparseable = await handle(makeDraconicFlightAction({ duration: 'until the moon sets' }), makePlayerStats(), campaignName, null);
    const missing = await handle(makeDraconicFlightAction({ duration: undefined }), makePlayerStats(), campaignName, null);

    // STRONGEST no-arm form: ZERO expiry entries across both faces — the
    // dead hold is never written for an unparseable/missing duration.
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    // The buff application itself still lands on BOTH faces: the once-per-LR
    // use flag is stamped, the activation is logged, and the popups return.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('DragonbornTest', 'draconicFlightUsed', true, campaignName);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'DragonbornTest',
      abilityName: 'Draconic Flight',
      description: expect.stringContaining('spectral wings sprout'),
    }));
    expect(unparseable.payload.description).toBe('Draconic Flight activated on yourself (until the moon sets)');
    expect(missing.payload.description).toBe('Draconic Flight activated on yourself');
  });

  // BOTH disk flight rows ride ONE seam path — the gate/strip family identity
  // is the fly EFFECT, any name (head #20 regression). The parameterized rows
  // pin the dispatch for both; the name-independent matcher truth + written
  // bytes live in draconicFlightService.test.js (real service, real disk rows).
  it.each([
    ['Dragonborn Draconic Flight row', makeDraconicFlightAction(), 'DragonbornTest', FLY_BUFF],
    ['Aasimar Heavenly Wings row (head #20: same lane, other name)', makeHeavenlyWingsAction(), 'AasimarTest', HEAVENLY_WINGS_BUFF],
  ])('re-click while the %s buff stands retracts through endDraconicFlightBuff (no refusal, no new clock, no second toggle-on)', async (_label, action, playerName, buff) => {
    stubRuntime({ buffs: [buff], flag: true });
    buffToggle.isBuffActive.mockReturnValue(true);

    const result = await handle(action, makePlayerStats({ name: playerName }), campaignName, null);

    expect(result.payload.description).toBe(`${action.name} toggled OFF`);
    expect(draconicFlightService.endDraconicFlightBuff).toHaveBeenCalledWith(playerName, campaignName, 'retracted');
    expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    // The retract leg logs NOTHING at this seam — the end log is owned by
    // endDraconicFlightBuff itself (pinned in draconicFlightService.test.js).
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('honors the service false return — a no-op strip never rides the "toggled OFF" popup (head #20)', async () => {
    stubRuntime({ buffs: [FLY_BUFF], flag: true });
    buffToggle.isBuffActive.mockReturnValue(true);
    draconicFlightService.endDraconicFlightBuff.mockReturnValue(false);
    buffToggle.toggleBuff.mockReturnValue({ wasActive: true, buffs: [] });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await handle(makeDraconicFlightAction(), makePlayerStats(), campaignName, null);

    // The retract lane fell through: the generic name-match toggle took the
    // OFF leg over (the buff still ends — the popup stays honest) and the
    // strip failure is LOUD, never a silent no-op.
    expect(draconicFlightService.endDraconicFlightBuff).toHaveBeenCalledTimes(1);
    expect(buffToggle.toggleBuff).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('falling through to the generic toggle'));
    expect(result.payload.description).toBe('Draconic Flight toggled OFF');
    // No use restamp/refund and no new clock on the fallback leg.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();

    errSpy.mockRestore();
  });

  it('used flag outliving the buff (expired/retracted) refuses with ZERO game-state writes AND logs the refusal', async () => {
    stubRuntime({ buffs: [], flag: true });

    const result = await handle(makeDraconicFlightAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('Draconic Flight has been used and cannot be used again until a Long Rest.');
    expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'draconic_flight_refused',
      automationDetail: 'long_rest',
      characterName: 'DragonbornTest',
    }));
  });

  it('requiredLevel gate stays in front: no flag stamp, no clock, logs the refusal', async () => {
    stubRuntime({ buffs: [], flag: null });

    const result = await handle(makeDraconicFlightAction(), makePlayerStats({ level: 1 }), campaignName, null);

    expect(result.payload.description).toBe('Draconic Flight requires character level 5. You are level 1.');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    // W13=A (unlogged-refusal fix 2026-12-15): the requiredLevel block leg now
    // leaves exactly one campaign-log refusal row (popup unchanged); it stays
    // free of game-state writes (no flag stamp, no clock, no activation).
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'draconic_flight_refused',
      reason: 'insufficient_level',
      characterName: 'DragonbornTest',
      abilityName: 'Draconic Flight',
      description: 'Draconic Flight refused: requires character level 5 (you are level 1). Nothing spent.',
    }));
  });
});
// @maintained-by-ai 2026-12-10
// Generic buff lane contract for buffHandler.handle: willing-target resolution,
// toggle popup copy, temp-HP side effects, and the invisible/see_invisibility/
// haste branches. Fully mocked and deterministic.
// Wild Shape lives in buffHandler.wild-shape.test.js; long-rest flight in
// buffHandler.draconic-flight.test.js; use-gating in
// buffHandler.psychic-veil.test.js; the dedicated Haste spell lane in
// hasteHandler.test.js.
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

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => {
  const evaluateAutoExpression = vi.fn()
  return {
    evaluateAutoExpression,
    resolveNumericExpression: (...args) => evaluateAutoExpression(...args),
  }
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

vi.mock('./tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

import { handle } from './buffHandler.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../encounters/combatData.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as tempHpService from './tempHpService.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    level: 5,
    proficiency: 3,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Test Buff',
    automation: {
      type: 'buff',
      ...automation,
    },
  };
}

describe('buffHandler.handle - advanced effects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
  });

  describe('Target resolution', () => {
    it.each([
      ['resolves the ally name from the combat summary', { enemies: [] }, { name: 'AllyTarget' }, 'AllyTarget'],
      ['falls back to self when no combat summary exists', null, null, 'TestHero'],
      ['falls back to self when no willing target resolves', { enemies: [] }, null, 'TestHero'],
    ])('willing_creature target: %s', async (_label, summary, resolvedTarget, expectedTarget) => {
      const ps = makePlayerStats();
      const action = makeAction({ target: 'willing_creature' });
      combatData.getCombatSummary.mockReturnValue(summary);
      damageUtils.getTargetFromAttacker.mockReturnValue(resolvedTarget);

      await handle(action, ps, campaignName, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
        ps.name,
        action.name,
        action.automation,
        campaignName,
        expectedTarget
      );
    });
  });

  describe('Buff toggling', () => {
    // BATCH-D (lane G12d, G12c-2=A): lawful flip of the fabricated
    // `(10 min)` display — a durationless row renders NO duration segment
    // (the 6 features' ABSENT-display idiom in the temp.js builder arm).
    it.each([
      ['no duration declared', {}, 'Test Buff activated on yourself'],
      ['duration declared', { duration: '1 hour' }, 'Test Buff activated on yourself (1 hour)'],
    ])('activation copy with %s', async (_label, automation, expectedDescription) => {
      const ps = makePlayerStats();
      const action = makeAction(automation);

      const result = await handle(action, ps, campaignName, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
        ps.name,
        action.name,
        action.automation,
        campaignName,
        ps.name
      );
      expect(result.payload.description).toBe(expectedDescription);
    });

    it('returns toggled OFF description when wasActive is true', async () => {
      const ps = makePlayerStats();
      const action = makeAction();
      buffToggle.toggleBuff.mockReturnValue({ wasActive: true });

      const result = await handle(action, ps, campaignName, null);

      expect(result.payload.description).toBe('Test Buff toggled OFF');
    });
  });

  describe('Temp HP on buff activation', () => {
    it('grants the evaluated amount when activating with a tempHpExpression', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ tempHpExpression: '2d4+3' });
      automationService.evaluateAutoExpression.mockReturnValue(7);

      await handle(action, ps, campaignName, null);

      expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('2d4+3', ps);
      expect(tempHpService.setTempHp).toHaveBeenCalledWith(ps.name, 7, campaignName);
      // Ruling 4.5 conversion (2026-12-21): the side-effect grant rides the
      // dedicated temp_hp row class (W-LOGFAMILY digest #7) — full-shape pin.
      // (Census: no disk row routes here today — every tempHpExpression row
      // takes a dedicated lane; this fixture is the synthetic-face pin.)
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'temp_hp',
        targetName: 'TestHero',
        amount: 7,
        sourceName: 'Test Buff',
        description: 'TestHero gains 7 temporary hit points from Test Buff.',
        timestamp: expect.any(Number),
      });
    });

    it.each([
      ['the buff was already active', true, { tempHpExpression: '2d4+3' }, 7],
      ['no tempHpExpression is declared', false, {}, undefined],
      ['the expression evaluates to zero', false, { tempHpExpression: '1d2' }, 0],
      ['the expression evaluates to a non-number', false, { tempHpExpression: '1d2' }, null],
    ])('does not call setTempHp when %s', async (_label, wasActive, automation, evalValue) => {
      const ps = makePlayerStats();
      const action = makeAction(automation);
      buffToggle.toggleBuff.mockReturnValue({ wasActive });
      automationService.evaluateAutoExpression.mockReturnValue(evalValue);

      await handle(action, ps, campaignName, null);

      expect(tempHpService.setTempHp).not.toHaveBeenCalled();
      // Negative face: no grant → NO temp_hp row (honest absence).
      expect(logService.addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({ type: 'temp_hp' }));
    });
  });

  describe('Invisible effect', () => {
    it('adds invisible to activeConditions and sets the tracking key when activating', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'invisible' });
      runtimeState.getRuntimeValue.mockReturnValue([]);

      await handle(action, ps, campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'activeConditions',
        ['invisible'],
        campaignName
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        `_activeInvisibility_${ps.name}`,
        ps.name,
        campaignName
      );
    });

    it('removes invisible from activeConditions and clears the tracking key when deactivating', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'invisible' });
      buffToggle.toggleBuff.mockReturnValue({ wasActive: true });
      runtimeState.getRuntimeValue.mockReturnValue(['bleeding', 'invisible', 'poisoned']);

      await handle(action, ps, campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'activeConditions',
        ['bleeding', 'poisoned'],
        campaignName
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        `_activeInvisibility_${ps.name}`,
        null,
        campaignName
      );
    });

    it('leaves activeConditions untouched when deactivating without invisible, still clearing the tracking key', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'invisible' });
      buffToggle.toggleBuff.mockReturnValue({ wasActive: true });
      runtimeState.getRuntimeValue.mockReturnValue(['bleeding', 'poisoned']);

      await handle(action, ps, campaignName, null);

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        ps.name,
        'activeConditions',
        expect.anything(),
        campaignName
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        `_activeInvisibility_${ps.name}`,
        null,
        campaignName
      );
    });
  });

  // ── S314 — the Hide reveal marker release (the S311 grant-side shape,
  // mirrored from invisibilityShared.js resolveGrantBuffs) ──
  // A creature that Hid FIRST carries the reveal marker; an invisibility
  // temp_buff landing on it LATER (Psychic Veil, Channel Divinity: Cloak of
  // Shadows — the disk rows routing effect:'invisible' through this lane)
  // must retire the marker so hiddenRevealService leg 2 can never fire on the
  // grant's condition (a damage-taken Hide terminator must not cut the
  // grant's duration short — neither feature's own text carries one). The
  // grant buff row is stamped by toggleBuff ABOVE this lane; the release is
  // its own coherent read-modify-write ahead of the condition stamp.
  describe('S314 Hide reveal marker release (Invisible effect)', () => {
    const HIDE_MARKER = { name: 'Hide', effect: 'advantage_on_stealth' };

    function stubBuffStore({ buffs, conditions = [] }) {
      runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'activeBuffs') return buffs;
        if (key === 'activeConditions') return conditions;
        return undefined;
      });
    }

    it('releases the Hide marker in one write and logs the honest release row', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'invisible' });
      // Post-toggleBuff state: the grant buff row is already stamped; the
      // Hide marker predates the grant.
      stubBuffStore({
        buffs: [HIDE_MARKER, { name: 'Test Buff', effect: 'invisible' }],
      });

      await handle(action, ps, campaignName, null);

      // ONE activeBuffs write: the marker is filtered out, the grant row survives.
      const buffCalls = runtimeState.setRuntimeValue.mock.calls.filter(
        call => call[1] === 'activeBuffs' && call[0] === ps.name
      );
      expect(buffCalls).toHaveLength(1);
      expect(buffCalls[0][2]).toEqual([{ name: 'Test Buff', effect: 'invisible' }]);
      expect(buffCalls[0][2].some(b => b.name === 'Hide')).toBe(false);

      // The grant still lands whole: condition stamped + latch armed.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'activeConditions',
        ['invisible'],
        campaignName
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        `_activeInvisibility_${ps.name}`,
        ps.name,
        campaignName
      );

      // The release row — named on the TARGET, carrying the feature's name.
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: ps.name,
        abilityName: 'Test Buff',
        description: expect.stringContaining('Hide reveal marker was released'),
      }));
    });

    it('inert control: no marker → no activeBuffs write and no release row', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'invisible' });
      stubBuffStore({ buffs: [{ name: 'Test Buff', effect: 'invisible' }] });

      await handle(action, ps, campaignName, null);

      const buffCalls = runtimeState.setRuntimeValue.mock.calls.filter(
        call => call[1] === 'activeBuffs'
      );
      expect(buffCalls).toHaveLength(0);
      // The grant lands as before; the inert release fabricates no row.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'activeConditions',
        ['invisible'],
        campaignName
      );
      expect(logService.addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({
        description: expect.stringContaining('Hide reveal marker was released'),
      }));
    });

    it('marker identity is exact: a differently-named advantage_on_stealth row is NOT the marker (no release)', async () => {
      // hiddenRevealService.js:42 keys on BOTH name AND effect — a
      // Trickster's-Blessing-style row must never be released by this grant.
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'invisible' });
      stubBuffStore({
        buffs: [{ name: 'Blessing of the Trickster', effect: 'advantage_on_stealth' }],
      });

      await handle(action, ps, campaignName, null);

      const buffCalls = runtimeState.setRuntimeValue.mock.calls.filter(
        call => call[1] === 'activeBuffs'
      );
      expect(buffCalls).toHaveLength(0);
      expect(logService.addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({
        description: expect.stringContaining('Hide reveal marker was released'),
      }));
    });
  });

  describe('See Invisibility effect', () => {
    it.each([
      ['activation', false, 'See Invisibility activated'],
      ['deactivation', true, 'deactivated See Invisibility'],
    ])('logs an ability_use entry on %s', async (_label, wasActive, phrase) => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'see_invisibility' });
      buffToggle.toggleBuff.mockReturnValue({ wasActive });

      await handle(action, ps, campaignName, null);

      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: ps.name,
          abilityName: 'Test Buff',
          description: expect.stringContaining(phrase),
        })
      );
    });
  });

  describe('Haste effect', () => {
    // G2 D1=B: the generic lane emits through the shared buffBackstopClock —
    // the disk row's authored duration text drives the clock shape
    // ('Concentration, up to 1 minute' ⇒ {rounds: 10, until: 'combat'});
    // concentration stays the primary ender, the clock is the backstop.
    it('arms ONE name-scoped remove_active_buff backstop clock when activating', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'haste', duration: 'Concentration, up to 1 minute' });

      await handle(action, ps, campaignName, null);

      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: ps.name,
        targetName: ps.name,
        effects: [expect.objectContaining({ type: 'remove_active_buff', buffName: 'Test Buff' })],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });

    it('removes speed_zero from activeConditions when deactivating, without re-arming a clock', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'haste' });
      buffToggle.toggleBuff.mockReturnValue({ wasActive: true });
      runtimeState.getRuntimeValue.mockReturnValue(['speed_zero', 'blinded']);

      await handle(action, ps, campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'activeConditions',
        ['blinded'],
        campaignName
      );
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('does not modify activeConditions when speed_zero is not present on deactivation', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'haste' });
      buffToggle.toggleBuff.mockReturnValue({ wasActive: true });
      runtimeState.getRuntimeValue.mockReturnValue(['blinded']);

      await handle(action, ps, campaignName, null);

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        ps.name,
        'activeConditions',
        expect.anything(),
        campaignName
      );
    });
  });
});
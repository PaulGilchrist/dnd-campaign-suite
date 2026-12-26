// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Basic-effect lanes of buffHandler.handle: the bonus_action_dash delegate
// (Adrenaline Rush: uses economy + optional temp-HP bonus), effect→handler
// delegation at the handle() seam (teleport / vow_of_enmity), the FT-105
// dash_action speed_boost grant, and the generic requiredLevel / long_rest
// gates. Fully mocked and deterministic; the W13=A refusal-row shape family
// is owned by refusalLog.test.js (this file pins only each lane's own
// reason/why copy). Generic toggle popup copy is pinned
// in buffHandler.advanced-effects.test.js; the generic tracked-uses lane
// (Psychic Veil) in buffHandler.psychic-veil.test.js; the level-gate refusal
// copy for the flight lane is pinned in buffHandler.draconic-flight.test.js;
// the sacred_weapon delegation is pinned through the REAL handler in
// sacredWeaponRowActivation.test.js; picker modals
// (advantage_on_stealth / sunlight_aura / telepathic_speech) in
// buffHandler.modal-delegation.test.js.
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

vi.mock('../class-druid/wildShapeCreatureBuilder.js', () => ({
  cleanupWildShape: vi.fn(),
}));

vi.mock('./tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

import { handle } from './buffHandler.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as logService from '../../../ui/logService.js';
import * as tempTeleportHandler from '../class-warlock/tempTeleportHandler.js';
import * as vowOfEnmityHandler from '../class-cleric-paladin/vowOfEnmityHandler.js';
import * as tempHpService from './tempHpService.js';
import * as expirations from '../../../rules/effects/expirations.js';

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

describe('buffHandler.handle - basic effects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
  });

  describe('bonus_action_dash effect', () => {
    it('grants dash uses and decrements from the stored count', async () => {
      const ps = makePlayerStats({ proficiency: 3 });
      const action = makeAction({ effect: 'bonus_action_dash', uses: 'proficiency_bonus' });
      runtimeState.getRuntimeValue.mockReturnValue(4);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('Dash action as a Bonus Action');
      expect(result.payload.description).toContain('3 uses remaining');
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'adrenalineRushUses',
        3,
        campaignName,
      );
      // No bonusEffect declared — dash alone, no temp HP.
      expect(tempHpService.setTempHp).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          characterName: ps.name,
          abilityName: 'Test Buff',
          description: expect.stringContaining('Dash as a Bonus Action'),
        }),
      );
    });

    it('blocks when stored uses are exhausted', async () => {
      const ps = makePlayerStats({ proficiency: 3 });
      const action = makeAction({ effect: 'bonus_action_dash', uses: 'proficiency_bonus' });
      runtimeState.getRuntimeValue.mockReturnValue(0);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('no uses remaining');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      // W13=A: the economy-exhausted refusal leaves exactly ONE fleet
      // refusal row (logFeatureRefusal) alongside the unchanged popup —
      // zero spend, zero writes, log only. The row's shape family is owned
      // by refusalLog.test.js; this pins the lane's own reason token and
      // its Short-or-Long-Rest recharge copy (the adrenaline why-text
      // differs from the generic Long-Rest refusal).
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'test_buff_refused',
        reason: 'no_uses_remaining',
        characterName: ps.name,
        abilityName: 'Test Buff',
        description: expect.stringContaining('Short or Long Rest'),
      }));
    });

    // resolveAdrenalineUsesMax branches, all with no stored value. Each row
    // spends ONE use, so the written remainder is the max minus 1.
    it.each([
      ['explicit number', { uses: 2 }, 1],
      ['usesMax override for unrecognizable uses', { uses: 'half', usesMax: 3 }, 2],
      ['default 1 when uses unrecognizable and usesMax absent', { uses: 'half' }, 0],
      ['proficiency_bonus', { uses: 'proficiency_bonus' }, 2],
    ])('spends one use, resolving the max from %s', async (_label, automation, expectedWritten) => {
      const ps = makePlayerStats({ proficiency: 3 });
      const action = makeAction({ effect: 'bonus_action_dash', ...automation });
      runtimeState.getRuntimeValue.mockReturnValue(null);

      const result = await handle(action, ps, campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'adrenalineRushUses',
        expectedWritten,
        campaignName,
      );
      expect(result.payload.description).toContain(`${expectedWritten} use${expectedWritten !== 1 ? 's' : ''} remaining`);
    });

    it('grants temp HP when bonusEffect is temp_hp and expression is positive', async () => {
      const ps = makePlayerStats({ proficiency: 3 });
      const action = makeAction({ effect: 'bonus_action_dash', uses: 1, bonusEffect: 'temp_hp', bonusExpression: '2d6+2' });
      runtimeState.getRuntimeValue.mockReturnValue(1);
      automationService.evaluateAutoExpression.mockReturnValue(9);

      const result = await handle(action, ps, campaignName, null);

      expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('2d6+2', ps);
      expect(tempHpService.setTempHp).toHaveBeenCalledWith(ps.name, 9, campaignName);
      expect(result.payload.description).toContain('Gained 9 temporary hit points');
      expect(result.payload.description).toContain('0 uses remaining');
      // Ruling 4.5 conversion (2026-12-21): the dash grant rides the dedicated
      // temp_hp row class (W-LOGFAMILY digest #7) as a sibling of the
      // ability_use row — full-shape pin (no timestamp: the adjacent
      // ability_use row carries none either; the server stamps canonically).
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'temp_hp',
        targetName: 'TestHero',
        amount: 9,
        sourceName: 'Test Buff',
        description: 'TestHero gains 9 temporary hit points from Test Buff (Dash as a Bonus Action).',
      }));
    });

    it('skips temp HP when the expression evaluates to zero — the dash use is still consumed', async () => {
      const ps = makePlayerStats({ proficiency: 3 });
      const action = makeAction({ effect: 'bonus_action_dash', uses: 1, bonusEffect: 'temp_hp', bonusExpression: '1d1' });
      runtimeState.getRuntimeValue.mockReturnValue(1);
      automationService.evaluateAutoExpression.mockReturnValue(0);

      const result = await handle(action, ps, campaignName, null);

      expect(tempHpService.setTempHp).not.toHaveBeenCalled();
      expect(result.payload.description).not.toContain('temporary hit points');
      // Negative face: zero grant → NO temp_hp row (honest absence).
      expect(logService.addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({ type: 'temp_hp' }));
      // The dash use is still consumed even when the bonus grants nothing.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'adrenalineRushUses',
        0,
        campaignName,
      );
    });
  });

  describe('delegation', () => {
    // The handle() seam routes these effect fingerprints to dedicated
    // handlers before the generic temp_buff path. vow_of_enmity short-circuits
    // in EFFECT_DELEGATES; teleport_on_rage rides the TELEPORT_EFFECTS set in
    // checkBuffGates — one observable contract, both pinned here. fixpass#1061
    // (ledger #34(i) deferred lane): the teleport leg threads the 5th
    // `characters` arg (executeHandler's roster) through to the teleport
    // handler — undefined on this no-roster pin; the roster-threaded face is
    // pinned below. The EFFECT_DELEGATES leg keeps its 4-arg contract.
    it.each([
      ['teleport_on_rage', tempTeleportHandler, (a, p) => [a, p, campaignName, null, undefined]],
      ['vow_of_enmity', vowOfEnmityHandler, (a, p) => [a, p, campaignName, null]],
    ])('routes $effect to its dedicated handler, result passed through', async (effect, delegateModule, buildExpectedArgs) => {
      const ps = makePlayerStats();
      const action = makeAction({ effect });
      delegateModule.handle.mockReturnValue({ type: 'popup', payload: {} });

      const result = await handle(action, ps, campaignName, null);

      expect(delegateModule.handle).toHaveBeenCalledWith(...buildExpectedArgs(action, ps));
      expect(result).toEqual({ type: 'popup', payload: {} });
    });

    it('threads the 5th characters arg through to the teleport handler (fixpass#1061)', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'teleport_on_rage' });
      const roster = [{ name: 'Goblin', rules: '2024', immunities: ['blinded'] }];
      tempTeleportHandler.handle.mockReturnValue({ type: 'popup', payload: {} });

      await handle(action, ps, campaignName, null, roster);

      expect(tempTeleportHandler.handle).toHaveBeenCalledWith(action, ps, campaignName, null, roster);
    });
  });

  describe('Dash action trigger', () => {
    it('stamps ONE speed_boost buff, arms the name-scoped expiry anchor, and logs the grant', async () => {
      const ps = makePlayerStats();
      const action = {
        name: 'Swift Step',
        automation: {
          type: 'buff',
          trigger: 'dash_action',
          effect: 'speed_bonus',
          bonus: '10 ft',
          duration: '1 round',
        },
      };
      runtimeState.getRuntimeValue.mockReturnValue(null);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Swift Step: +10 ft Speed for this Dash action.');
      // FT-105: the ONLY write is the CLA-067-shaped stamp —
      // effect:'speed_boost' + speedBonus (the shape charSummaryCalc's
      // buffSpeedBonus fold displays) with the authored duration passed
      // through, appended to the (empty) cleaned store.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        ps.name,
        'activeBuffs',
        [{ name: 'Swift Step', effect: 'speed_boost', speedBonus: 10, duration: '1 round' }],
        campaignName,
      );
      // FT-105: ONE name-scoped remove_active_buff anchor — fires at the
      // character's next turn-start (same-round expiry never fires, §38).
      // No finite `rounds` is pinned: the anchor (expireOnCreatureName) is
      // the expiry mechanism; addExpiration's rounds default is irrelevant.
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: ps.name,
        targetName: ps.name,
        effects: [{ type: 'remove_active_buff', buffName: 'Swift Step' }],
        campaignName,
        expireOnCreatureName: ps.name,
      });
      // FT-105: the grant is logged with the +10 ft event details.
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: ps.name,
          abilityName: 'Swift Step',
          description: expect.stringContaining('+10 ft Speed'),
        }),
      );
    });

    // Generic-lane fall-through: the exact 'activated on yourself (10 min)'
    // copy is pinned in buffHandler.advanced-effects.test.js — these only
    // prove the dash shortcut does NOT capture these shapes.
    it.each([
      ['zero bonus', { effect: 'speed_bonus', bonus: '0 ft' }],
      ['non-speed effect', { effect: 'some_other_effect', bonus: '20 ft' }],
    ])('falls through to the normal buff flow with %s', async (_label, automation) => {
      const ps = makePlayerStats();
      const action = {
        name: 'Dash Fallthrough',
        automation: { type: 'buff', trigger: 'dash_action', ...automation },
      };

      const result = await handle(action, ps, campaignName, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalled();
      expect(result.payload.description).toContain('activated on yourself');
    });

    it('replaces any existing stamp with ONE upgraded speed_boost entry', async () => {
      const ps = makePlayerStats();
      const action = {
        name: 'Swift Step',
        automation: {
          type: 'buff',
          trigger: 'dash_action',
          effect: 'speed_bonus',
          bonus: '10 ft',
        },
      };
      const legacyBuff = { name: 'Swift Step', tempBuff: true, speedBonus: 10, duration: 'same_action' };
      const stampedBuff = { name: 'Swift Step', effect: 'speed_boost', speedBonus: 10, duration: 'same_action' };
      runtimeState.getRuntimeValue.mockReturnValue([legacyBuff, stampedBuff, { name: 'Other Buff' }]);

      const result = await handle(action, ps, campaignName, null);

      // FT-105 (§216 pin inversion): re-click replaces the stale stamp with
      // ONE upgraded speed_boost entry — never a second duplicate.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      const [, , written] = runtimeState.setRuntimeValue.mock.calls[0];
      expect(written.filter(b => b.name === 'Swift Step')).toHaveLength(1);
      expect(written).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'Swift Step', effect: 'speed_boost', speedBonus: 10 }),
        { name: 'Other Buff' },
      ]));
      expect(written.some(b => b.tempBuff)).toBe(false);
      expect(result.payload.description).toBe('Swift Step: +10 ft Speed for this Dash action.');
    });
  });

  describe('Required level guard', () => {
    // The level < requiredLevel refusal branch (same checkBuffGates lines)
    // is pinned by buffHandler.draconic-flight.test.js — this pins the
    // inclusive boundary: level === requiredLevel activates.
    it('allows activation at exactly requiredLevel', async () => {
      const ps = makePlayerStats({ level: 5 });
      const action = makeAction({ requiredLevel: 5 });

      const result = await handle(action, ps, campaignName, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalled();
      expect(result.payload.description).toContain('activated on yourself');
    });
  });

  describe('Long rest recharge guard', () => {
    it('blocks when recharge is long_rest and the buff is already active', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ recharge: 'long_rest' });
      runtimeState.getRuntimeValue.mockReturnValue([{ name: 'Test Buff' }]);

      const result = await handle(action, ps, campaignName, null);

      expect(result.payload.description).toContain('cannot be used again until a Long Rest');
      expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
      // Every-automation-logs: the refusal leaves exactly ONE campaign log
      // row (automationDetail 'long_rest'), zero buff writes.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationDetail: 'long_rest',
        characterName: ps.name,
        abilityName: 'Test Buff',
      }));
    });

    it('does not apply the long_rest guard when a uses field is present', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ recharge: 'long_rest', uses: 3 });

      const result = await handle(action, ps, campaignName, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalled();
      expect(result.payload.description).toContain('activated on yourself');
    });
  });
});

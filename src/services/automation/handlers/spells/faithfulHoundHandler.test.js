// LANE GZ (GX4=C owner ruling 2026-11-30) — Faithful Hound handler pins.
// 5e-only disk row (2024 has none — census): duration '8 hours',
// concentration FALSE, attack_type melee, damage {Piercing, {'4':'4d8'}},
// written bite bonus "spellcasting ability modifier + proficiency bonus",
// bite once "At the start of each of your turns" within 5 feet.
// Pins: cast recipe (force-record + raw-arg {4800,'rest'} clock + drain
// matrix + summons log), MA-1215 data-hole refusal, and the row resolver's
// refusal family + bite latch + attack payload (Spiritual Weapon twin).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
  KEY: 'pendingExpirations',
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 5),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle, resolveFaithfulHoundBite } from './faithfulHoundHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as logPoster from '../../../ui/logService.js';

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestCharacter';

const HOUND_SPELL = {
  name: 'Faithful Hound',
  range: '30 feet',
  duration: '8 hours',
  concentration: false,
  level: 4,
  attack_type: 'melee',
  damage: { damage_type: 'Piercing', damage_at_slot_level: { '4': '4d8' } },
};

function runtimeByStore(stores) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => stores[`${name}.${key}`]);
}

const playerStats = { name: PLAYER_NAME, spellAbilities: { modifier: 5, toHit: 8 }, proficiency: 3 };

const makeAction = () => ({ name: 'Faithful Hound', spell: HOUND_SPELL });

describe('faithfulHoundHandler (lane GZ)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rangeCheck.isWithinRange.mockResolvedValue(true);
  });

  describe('cast recipe', () => {
    it('stamps the force-record with the written bite numbers, arms {4800,"rest"}, logs the summons', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });

      const result = await handle(makeAction(), playerStats, CAMPAIGN_NAME, null);

      const buffWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(buffWrite[2][0]).toMatchObject({
        name: 'Faithful Hound',
        effect: 'faithful_hound',
        duration: '8_hours',
        damageFormula: '4d8',
        damageType: 'Piercing',
        attackBonus: 8, // modifier 5 + proficiency 3 (written bonus)
        biteRangeFt: 5,
        alarmRangeFt: 30,
        markerName: `Faithful Hound (${PLAYER_NAME})`,
        activatedRound: 5,
        biteRound: null,
      });

      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: PLAYER_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Faithful Hound' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 4800,
        until: 'rest',
      });
      const row = { target: PLAYER_NAME, effects: [{ type: 'remove_active_buff', buffName: 'Faithful Hound' }], appliedRound: 5, expiryRounds: 4800, expireOnCreatureName: null, until: 'rest' };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      expect(processExpirationList([row], 4804, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody')).toEqual({ processed: [row], expiredCount: 0, changed: false });
      expect(processExpirationList([row], 4805, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody')).toEqual({ processed: [], expiredCount: 1, changed: true });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'summons',
        summonSource: 'spell',
        summonedCreatures: [`Faithful Hound (${PLAYER_NAME})`],
      }));
      expect(result.payload.description).toContain('4d8 piercing');
    });

    it('MA-1215 data hole: missing damage ladder refuses with zero writes', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Faithful Hound', spell: { ...HOUND_SPELL, damage: undefined } };

      const result = await handle(action, playerStats, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('Nothing spent.');
      errSpy.mockRestore();
    });
  });

  describe('resolveFaithfulHoundBite — row resolver (Spiritual Weapon refusal family twin)', () => {
    const houndBuff = {
      name: 'Faithful Hound',
      effect: 'faithful_hound',
      duration: '8_hours',
      damageFormula: '4d8',
      damageType: 'Piercing',
      attackBonus: 8,
      biteRangeFt: 5,
      markerName: `Faithful Hound (${PLAYER_NAME})`,
      activatedRound: 4,
      biteRound: null,
    };

    it('refuses with no active hound (logged)', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });

      const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

      expect(res.refused).toBe(true);
      expect(res.message).toContain('no active Faithful Hound');
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'faithful_hound_refused',
      }));
    });

    it('latch: the hound already bit this round → refusal, no second latch write', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [{ ...houndBuff, biteRound: 5 }] });

      const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

      expect(res.refused).toBe(true);
      expect(res.message).toContain('already bitten this round');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('no armed target → refusal', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [houndBuff] });
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME }] });

      const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

      expect(res.refused).toBe(true);
      expect(res.message).toContain('no target armed');
    });

    it('dead target → refusal', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [houndBuff] });
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME }, { name: 'Goblin', currentHp: 0, targetName: undefined }] });
      runtimeState.getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'lastAttack') return { targetName: 'Goblin' };
        if (name === PLAYER_NAME && key === 'activeBuffs') return [houndBuff];
        return undefined;
      });

      const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

      expect(res.refused).toBe(true);
      expect(res.message).toContain('is dead');
    });

    it('out of 5-ft range of the hound marker → refusal', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [houndBuff] });
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }, { name: 'Goblin', currentHp: 9 }] });
      rangeCheck.isWithinRange.mockResolvedValue(false);

      const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

      expect(res.refused).toBe(true);
      expect(res.message).toContain('not within 5 feet');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('success: latches the round, logs the bite, and builds the real-attack payload (+8, 4d8 Piercing)', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [houndBuff] });
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }, { name: 'Goblin', currentHp: 9 }] });

      const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

      expect(res.refused).toBeUndefined();
      expect(res.targetName).toBe('Goblin');
      expect(res.attack).toMatchObject({
        name: 'Faithful Hound: Bite',
        hitBonus: 8,
        autoDamageFormula: '4d8',
        damageType: 'Piercing',
        isRanged: false,
        range: '5_ft',
        actionType: 'Start of Turn',
      });
      const latchWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(latchWrite[2][0].biteRound).toBe(5);
      // The live store ref is NEVER mutated (#1420) — the returned attack
      // came from a clone.
      expect(houndBuff.biteRound).toBeNull();
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'ability_use',
        abilityName: 'Faithful Hound: Bite',
        targetName: 'Goblin',
      }));
    });
  });
});

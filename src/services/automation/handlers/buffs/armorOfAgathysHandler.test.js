// LANE GZ (GX4=C owner ruling 2026-11-30) — Armor of Agathys handler pins.
// 2024-only disk row (5e has no Agathys row — census): '1 hour',
// concentration FALSE, Range Self, temp HP = Cold rider = damage_at_slot_level.
// Pins: cast recipe (temp HP via canonical setTempHp, exact buff stamp,
// raw-arg {600,'rest'} clock, drain matrix, log), the MA-1215 data-hole
// refusal, and the applyDamage seam legs — melee-hit Cold rider, ranged
// rejection, hit-identity guard, and the "ends early if you have no
// Temporary Hit Points" early ender.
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

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle, armorOfAgathysOnDamageApplied } from './armorOfAgathysHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';
import * as logPoster from '../../../ui/logService.js';

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestCharacter';

const DISK_DAMAGE = { damage_type: 'Cold', damage_at_slot_level: { '1': '5', '2': '10', '3': '15', '4': '20', '5': '25', '6': '30', '7': '35', '8': '40', '9': '45' } };

const makeAction = (level = 1) => ({
  name: 'Armor of Agathys',
  spell: { name: 'Armor of Agathys', range: 'Self', duration: '1 hour', concentration: false, level, damage: DISK_DAMAGE },
});

function runtimeByStore(stores) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => stores[`${name}.${key}`]);
}

function buffWriteCalls() {
  return runtimeState.setRuntimeValue.mock.calls.filter(call => call[1] === 'activeBuffs');
}

function tempHpWriteCalls() {
  return runtimeState.setRuntimeValue.mock.calls.filter(call => call[1] === 'tempHp');
}

describe('armorOfAgathysHandler (lane GZ)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('cast recipe', () => {
    it('sets temp HP from the disk ladder, stamps the exact buff, arms the {600,"rest"} clock, and logs', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.tempHp`]: 0,
        [`${PLAYER_NAME}.activeBuffs`]: [],
      });

      const result = await handle(makeAction(1), { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      // Canonical temp-HP setter: larger replaces (fresh pool = 5).
      expect(tempHpWriteCalls()).toEqual([[PLAYER_NAME, 'tempHp', 5, CAMPAIGN_NAME]]);

      expect(buffWriteCalls()).toEqual([[
        PLAYER_NAME,
        'activeBuffs',
        [{
          name: 'Armor of Agathys',
          effect: 'armor_of_agathys',
          coldDamage: 5,
          duration: '1_hour',
          slotLevel: 1,
          sourceCharacter: PLAYER_NAME,
        }],
        CAMPAIGN_NAME,
      ]]);

      // Raw-arg clock: disk '1 hour' ⇒ FINITE 600 rounds + DERIVED 'rest'.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: PLAYER_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Armor of Agathys' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 600,
        until: 'rest',
      });

      const row = { target: PLAYER_NAME, effects: [{ type: 'remove_active_buff', buffName: 'Armor of Agathys' }], appliedRound: 4, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      expect(processExpirationList([row], 603, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody')).toEqual({ processed: [row], expiredCount: 0, changed: false });
      expect(processExpirationList([row], 604, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody')).toEqual({ processed: [], expiredCount: 1, changed: true });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'ability_use',
        characterName: PLAYER_NAME,
        abilityName: 'Armor of Agathys',
      }));
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('5 temporary hit points');
      expect(result.payload.description).toContain('5 Cold damage');
    });

    it('upcast lv3 resolves both temp HP and Cold from the disk ladder (15/15)', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.tempHp`]: 0,
        [`${PLAYER_NAME}.activeBuffs`]: [],
      });

      await handle(makeAction(3), { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(tempHpWriteCalls()).toEqual([[PLAYER_NAME, 'tempHp', 15, CAMPAIGN_NAME]]);
      expect(buffWriteCalls()[0][2][0].coldDamage).toBe(15);
      expect(buffWriteCalls()[0][2][0].slotLevel).toBe(3);
    });

    it('larger-replaces temp HP law: existing 12 pool survives a fresh 5 cast', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.tempHp`]: 12,
        [`${PLAYER_NAME}.activeBuffs`]: [],
      });

      const result = await handle(makeAction(1), { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(tempHpWriteCalls()).toEqual([[PLAYER_NAME, 'tempHp', 12, CAMPAIGN_NAME]]);
      expect(result.payload.description).toContain('12 temporary hit points');
    });

    it('MA-1215 data hole: missing damage ladder refuses LOUD with a refusal row and ZERO state writes', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Armor of Agathys', spell: { name: 'Armor of Agathys', range: 'Self', duration: '1 hour', level: 1 } };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(tempHpWriteCalls()).toEqual([]);
      expect(buffWriteCalls()).toEqual([]);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'armor_of_agathys_refused',
        reason: 'damage_ladder_unresolvable',
      }));
      expect(result.payload.description).toContain('Nothing spent.');
      errSpy.mockRestore();
    });
  });

  describe('armorOfAgathysOnDamageApplied — applyDamage seam legs', () => {
    const holderBuff = [{ name: 'Armor of Agathys', effect: 'armor_of_agathys', coldDamage: 5, duration: '1_hour', slotLevel: 1, sourceCharacter: PLAYER_NAME }];
    const creature = { name: PLAYER_NAME, type: 'player' };
    const attackerCreature = { name: 'Goblin', type: 'monster' };
    const meleeHit = { attackerName: 'Goblin', targetName: PLAYER_NAME, hit: true, weaponType: 'melee' };

    function seamArgs(overrides = {}) {
      return {
        creature,
        attackerName: 'Goblin',
        existingAttack: meleeHit,
        combatSummary: { creatures: [creature, attackerCreature] },
        characters: [],
        applyDamage: vi.fn().mockResolvedValue({ finalDamage: 5, oldHp: 10, newHp: 5 }),
        campaignName: CAMPAIGN_NAME,
        ...overrides,
      };
    }

    it('melee hit against the holder deals the flat Cold rider to the attacker and logs', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: holderBuff,
        [`${PLAYER_NAME}.tempHp`]: 3,
      });
      const args = seamArgs();

      await armorOfAgathysOnDamageApplied(args);

      expect(args.applyDamage).toHaveBeenCalledWith(
        args.combatSummary,
        'Goblin',
        5,
        ['Cold'],
        expect.objectContaining({ attackerName: PLAYER_NAME, trigger: 'armor_of_agathys' })
      );
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'armor_of_agathys_cold_rider',
        targetName: 'Goblin',
      }));
      // Pool still standing (3) — the spell must NOT end.
      expect(buffWriteCalls()).toEqual([]);
    });

    it('RANGED hits never trigger the rider (written text: melee attack roll)', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: holderBuff,
        [`${PLAYER_NAME}.tempHp`]: 3,
      });
      const args = seamArgs({ existingAttack: { ...meleeHit, weaponType: 'ranged' } });

      await armorOfAgathysOnDamageApplied(args);

      expect(args.applyDamage).not.toHaveBeenCalled();
    });

    it('misses and foreign attack identities never trigger the rider', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: holderBuff,
        [`${PLAYER_NAME}.tempHp`]: 3,
      });

      await armorOfAgathysOnDamageApplied(seamArgs({ existingAttack: { ...meleeHit, hit: false } }));
      await armorOfAgathysOnDamageApplied(seamArgs({ existingAttack: { ...meleeHit, targetName: 'SomeoneElse' } }));
      await armorOfAgathysOnDamageApplied(seamArgs({ existingAttack: null }));

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('early ender: temp HP drained to 0 removes the buff and logs the written clause', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: [...holderBuff, { name: 'Other', effect: 'other' }],
        [`${PLAYER_NAME}.tempHp`]: 0,
      });
      const args = seamArgs();

      await armorOfAgathysOnDamageApplied(args);

      // Rider fired first (the hit that destroys the last temp HP still
      // triggers — the spell ends only AFTER the hit resolves), then ender.
      expect(args.applyDamage).toHaveBeenCalled();
      expect(buffWriteCalls()).toEqual([[
        PLAYER_NAME,
        'activeBuffs',
        [{ name: 'Other', effect: 'other' }],
        CAMPAIGN_NAME,
      ]]);
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'armor_of_agathys_ended',
      }));
    });

    it('non-holders are a zero-write no-op (seam runs on every damage application)', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [], [`${PLAYER_NAME}.tempHp`]: 0 });
      const args = seamArgs();

      await armorOfAgathysOnDamageApplied(args);

      expect(args.applyDamage).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
    });

    it('LATE-ender leg: any damage source (even a foreign/no-attack application) that empties the pool ends the spell', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: holderBuff,
        [`${PLAYER_NAME}.tempHp`]: 0,
      });
      const args = seamArgs({ attackerName: null, existingAttack: null, applyDamage: vi.fn() });

      await armorOfAgathysOnDamageApplied(args);

      expect(args.applyDamage).not.toHaveBeenCalled();
      expect(buffWriteCalls()).toEqual([[PLAYER_NAME, 'activeBuffs', [], CAMPAIGN_NAME]]);
    });
  });
});

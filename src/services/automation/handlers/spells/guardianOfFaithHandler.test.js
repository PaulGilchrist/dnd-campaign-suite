// LANE GZ (GX4=C owner ruling 2026-11-30) — Guardian of Faith handler pins.
// Disk rows QUOTED (both rulesets): duration '8 hours', concentration FALSE,
// damage 20 Radiant flat ladder, dc {DEX, half}, written 60-damage vanish
// clause — the GX brief's "Until Dispelled / class 5" guess is REJECTED by
// the bytes: the lane is the 'rest' ladder rung, not a class-5 hold.
// Pins: cast recipe (force-record buff + raw-arg {4800,'rest'} clock +
// drain matrix + summons log), the MA-1215 data-hole refusal, and the
// turn-start tick (save prompt registration, fail/success damage, pool
// accounting, vanish-at-0, ally/self/dead/out-of-range skips).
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

vi.mock('../../../encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn(),
  getCurrentCombatRound: vi.fn(() => 3),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
  computeDamageAfterSave: (raw, saveSuccess, dcSuccess) => {
    if (!saveSuccess) return raw;
    if (dcSuccess === 'half') return Math.floor(raw / 2);
    return 0;
  },
}));

vi.mock('../../common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
  buildSaveDc: vi.fn(() => 13),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => []),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle, applyGuardianOfFaithTurnStart } from './guardianOfFaithHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';
import * as combatData from '../../../encounters/combatData.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as allySel from '../../../../hooks/useAllySelection.js';
import * as logPoster from '../../../ui/logService.js';

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestCharacter';

const GUARDIAN_BUFF = (overrides = {}) => ({
  name: 'Guardian of Faith',
  effect: 'guardian_of_faith',
  duration: '8_hours',
  slotLevel: 4,
  damage: 20,
  damageType: 'Radiant',
  saveType: 'DEX',
  dcSuccess: 'half',
  saveDc: 15,
  radiusFt: 10,
  poolMax: 60,
  poolRemaining: 60,
  markerName: `Guardian of Faith (${PLAYER_NAME})`,
  activatedRound: 1,
  sourceCharacter: PLAYER_NAME,
  ...overrides,
});

function runtimeByStore(stores) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => stores[`${name}.${key}`]);
}

function flushMicrotasks() {
  return vi.waitFor(() => {
    expect(logPoster.addEntry).toHaveBeenCalled();
  }, { timeout: 2000 });
}

describe('guardianOfFaithHandler (lane GZ)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allySel.getAllyList.mockReturnValue([]);
    rangeCheck.isWithinRange.mockResolvedValue(true);
  });

  describe('cast recipe', () => {
    it('stamps the force-record with the disk-authored numbers, arms {4800,"rest"}, logs the summons', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });
      const action = {
        name: 'Guardian of Faith',
        spell: {
          name: 'Guardian of Faith', range: '30 feet', duration: '8 hours', concentration: false, level: 4,
          damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } },
          dc: { dc_type: 'DEX', dc_success: 'half' },
        },
      };

      const result = await handle(action, { name: PLAYER_NAME, spellAbilities: { saveDc: 15 }, proficiency: 3 }, CAMPAIGN_NAME, null);

      const buffWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(buffWrite[0]).toBe(PLAYER_NAME);
      expect(buffWrite[2][0]).toMatchObject({
        name: 'Guardian of Faith',
        effect: 'guardian_of_faith',
        duration: '8_hours',
        damage: 20,
        damageType: 'Radiant',
        saveType: 'DEX',
        dcSuccess: 'half',
        saveDc: 15,
        radiusFt: 10,
        poolMax: 60,
        poolRemaining: 60,
      });

      // Ladder law: authored '8 hours' ⇒ 8×600 = 4800 FINITE rounds,
      // ≥1h <24h rung ⇒ until 'rest' (initiative roll never drains it).
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: PLAYER_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Guardian of Faith' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 4800,
        until: 'rest',
      });
      const row = { target: PLAYER_NAME, effects: [{ type: 'remove_active_buff', buffName: 'Guardian of Faith' }], appliedRound: 3, expiryRounds: 4800, expireOnCreatureName: null, until: 'rest' };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      expect(processExpirationList([row], 4802, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody')).toEqual({ processed: [row], expiredCount: 0, changed: false });
      expect(processExpirationList([row], 4803, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody')).toEqual({ processed: [], expiredCount: 1, changed: true });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({ type: 'summons', summonSource: 'spell' }));
      expect(result.payload.description).toContain('DC 15');
      expect(result.payload.description).toContain('60-damage budget');
    });

    it('MA-1215 data hole: unresolvable damage ladder refuses with zero writes', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Guardian of Faith', spell: { name: 'Guardian of Faith', duration: '8 hours', level: 4 } };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('Nothing spent.');
      errSpy.mockRestore();
    });
  });

  describe('turn-start tick', () => {
    it('no holder → zero work (no combat-summary load, no prompt)', async () => {
      runtimeByStore({});

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);

      expect(combatData.loadCombatSummary).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    });

    it('victim starting its turn in range owes the DEX save; a failed save pays full damage and decrements the pool', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF()] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });
      savePrompt.createSaveListener.mockReturnValue({ promptId: 'p1', promise: Promise.resolve({ promptId: 'p1', success: false }) });
      applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: 20 });

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      await flushMicrotasks();

      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        targetName: 'Goblin 1',
        attackerName: PLAYER_NAME,
        saveType: 'DEX',
        saveDc: 15,
      }));
      await vi.waitFor(() => {
        expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
          expect.anything(), 'Goblin 1', 20, ['Radiant'],
          expect.objectContaining({ attackerName: PLAYER_NAME })
        );
      });
      const poolWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(poolWrite[2][0].poolRemaining).toBe(40);
    });

    it('a successful save pays HALF (dc_success half) and decrements the pool by the halved damage', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF()] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });
      savePrompt.createSaveListener.mockReturnValue({ promptId: 'p2', promise: Promise.resolve({ promptId: 'p2', success: true }) });
      applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: 10 });

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      await flushMicrotasks();

      await vi.waitFor(() => {
        expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
          expect.anything(), 'Goblin 1', 10, ['Radiant'], expect.anything()
        );
      });
      const poolWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(poolWrite[2][0].poolRemaining).toBe(50);
    });

    it('the written clause: dealing the last of the 60-damage pool removes the guardian and logs the vanish', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF({ poolRemaining: 10 })] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });
      savePrompt.createSaveListener.mockReturnValue({ promptId: 'p3', promise: Promise.resolve({ promptId: 'p3', success: false }) });
      applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: 20 });

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      await flushMicrotasks();

      await vi.waitFor(() => {
        expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
          automationType: 'guardian_of_faith_vanishes',
        }));
      });
      const removeWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(removeWrite[2]).toEqual([]);
    });

    it('skips: the holder itself, ally-listed creatures, dead victims, and out-of-range victims', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF()] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, type: 'player', currentHp: 20 }, { name: 'Goblin 1', type: 'monster', currentHp: 0 }] });

      await applyGuardianOfFaithTurnStart(PLAYER_NAME, CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();

      allySel.getAllyList.mockReturnValue(['Goblin 1']);
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 20 }] });
      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      allySel.getAllyList.mockReturnValue([]);

      // dead victim
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, type: 'player', currentHp: 20 }, { name: 'Goblin 1', type: 'monster', currentHp: 0 }] });
      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();

      // out of range
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 20 }] });
      rangeCheck.isWithinRange.mockResolvedValue(false);
      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    });

    it('a DISMISSED prompt deals nothing and leaves the pool untouched', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF()] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });
      savePrompt.createSaveListener.mockReturnValue({ promptId: 'p4', promise: Promise.resolve({ dismissed: true, promptId: 'p4' }) });

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      await flushMicrotasks();
      await Promise.resolve();

      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });
});

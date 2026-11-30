// LANE GZ (GX4=C owner ruling 2026-11-30) — True Seeing handler pins.
// Hour-scale truesight lane: disk rows quote '1 hour', concentration FALSE
// (both rulesets). Pins: picker popup shape, exact activeBuffs stamp, the
// {600,'rest'} ladder clock DERIVED from the disk duration text, the drain
// matrix legs, the re-cast refresh + stale-expiry drop, and the MA-1215
// no-fabrication leg for unparseable duration.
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

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(() => 5),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle, applyTrueSeeing } from './trueSeeingHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logPoster from '../../../ui/logService.js';

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestCharacter';

const makeAction = () => ({
  name: 'True Seeing',
  spell: { name: 'True Seeing', range: 'Touch', duration: '1 hour', concentration: false, level: 6 },
});

function runtimeByStore(stores) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => stores[`${name}.${key}`]);
}

function buffWriteCalls() {
  return runtimeState.setRuntimeValue.mock.calls.filter(call => call[1] === 'activeBuffs');
}

describe('trueSeeingHandler (lane GZ)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handle — picker lane (longstrider twin)', () => {
    it('returns the true_seeing_target_selection popup for a combat context', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Ally1' }, { name: PLAYER_NAME }] });

      const result = await handle(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'true_seeing_target_selection',
          name: 'True Seeing',
          creatureTargets: ['Ally1', PLAYER_NAME],
          range: 'Touch',
          rangeFt: 5,
          duration: '1 hour',
          attackerPos: null,
        },
      });
    });

    it('refuses with automation_info when no combat context exists', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No combat context found');
    });
  });

  describe('applyTrueSeeing — cast recipe', () => {
    it('stamps the exact truesight buff, arms the raw-arg {600,"rest"} clock, and logs the cast', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });

      const result = await applyTrueSeeing(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null, ['Ally1']);

      expect(buffWriteCalls()).toEqual([[
        'Ally1',
        'activeBuffs',
        [{
          name: 'True Seeing',
          effect: 'true_seeing',
          seeInvisibleRange: 120,
          duration: '1_hour',
          sourceCharacter: PLAYER_NAME,
        }],
        CAMPAIGN_NAME,
      ]]);

      // Owner duration law: authored '1 hour' ⇒ FINITE 600 rounds (1 round =
      // 6 s) + DERIVED sweep class 'rest' via clauseDurationClock.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: 'Ally1',
        effects: [{ type: 'remove_active_buff', buffName: 'True Seeing' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 600,
        until: 'rest',
      });

      // Drain matrix (lane G1 same-class canon as longstrider): survives a
      // new-initiative-roll seam, drains at BOTH rests, matures at
      // appliedRound + 600.
      const row = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'True Seeing' }], appliedRound: 7, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      expect(processExpirationList([row], 606, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody')).toEqual({ processed: [row], expiredCount: 0, changed: false });
      expect(processExpirationList([row], 607, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody')).toEqual({ processed: [], expiredCount: 1, changed: true });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'ability_use',
        characterName: PLAYER_NAME,
        abilityName: 'True Seeing',
      }));
      expect(logPoster.addEntry.mock.calls[0][1].description).toContain('1 hour');
      expect(logPoster.addEntry.mock.calls[0][1].description).toContain('120 feet');

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'True Seeing',
          description: 'Ally1 gains truesight out to 120 feet for 1 hour.',
        },
      });
    });

    it('refreshes a standing True Seeing by name (no stacking) and drops the stale queued clock first', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: [{ name: 'True Seeing', effect: 'true_seeing', seeInvisibleRange: 120, duration: '1_hour', sourceCharacter: PLAYER_NAME }],
        [`${PLAYER_NAME}.pendingExpirations`]: [
          { target: PLAYER_NAME, effects: [{ type: 'remove_active_buff', buffName: 'True Seeing' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
          { target: PLAYER_NAME, effects: [{ type: 'remove_active_buff', buffName: 'Longstrider' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
        ],
      });

      await applyTrueSeeing(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null, [PLAYER_NAME]);

      const writes = buffWriteCalls();
      expect(writes).toHaveLength(1);
      expect(writes[0][2]).toHaveLength(1);
      // Stale-clock drop wrote the kept-foreign-entry list back to the store.
      const expiryWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'pendingExpirations');
      expect(expiryWrite[2]).toHaveLength(1);
      expect(expiryWrite[2][0].effects[0].buffName).toBe('Longstrider');
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    });

    it('MA-1215: unparseable duration text arms NO clock (LOUD) but still stamps the buff', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = { name: 'True Seeing', spell: { name: 'True Seeing', range: 'Touch', duration: 'until the next blue moon' } };
      const result = await applyTrueSeeing(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null, ['Ally1']);

      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalled();
      expect(buffWriteCalls()[0][2][0].effect).toBe('true_seeing');
      expect(result.payload.type).toBe('automation_info');
      errSpy.mockRestore();
    });

    it('returns null with zero writes when no targets arrive (chooser decline shape)', async () => {
      const result = await applyTrueSeeing(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null, []);
      expect(result).toBeNull();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
    });
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE GZ (GX4=C owner ruling 2026-11-30) — Armor of Agathys handler pins.
// 2024-only disk row (5e has no Agathys row — census): '1 hour',
// concentration FALSE, Range Self, temp HP = Cold rider = damage_at_slot_level.
// Pins: cast recipe (temp HP via canonical setTempHp, exact buff stamp,
// raw-arg {600,'rest'} clock, log), upcast scaling, the MA-1215 data-hole
// refusal, the unparseable-duration grant-without-clock leg, and the
// applyDamage seam legs — melee-hit Cold rider, the
// non-qualifying-attack gate matrix (miss / ranged / foreign identity /
// no attack), and the "ends early if you have no Temporary Hit Points"
// early ender (raw-order leg + unconditional no-hit leg).
// Owned elsewhere, NOT re-pinned here: replace-if-larger temp-HP law
// (tempHpBuffHandler.bolsteringTreats.test.js, REAL setTempHp) and
// 'rest'-class queue drain semantics (expirationQueue.test.js).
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

      // Raw-arg clock: disk '1 hour' ⇒ FINITE 600 rounds + DERIVED 'rest'
      // (the {600,'rest'} row's drain semantics are owned by
      // expirationQueue.test.js — the handler's contract is these args).
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: PLAYER_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Armor of Agathys' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 600,
        until: 'rest',
      });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'ability_use',
        characterName: PLAYER_NAME,
        abilityName: 'Armor of Agathys',
      }));
      // Ruling 4.5 conversion (2026-12-21 — composite split): the grant rides
      // the dedicated temp_hp row class (W-LOGFAMILY digest #7) as a SIBLING
      // of the ability_use cast row — no context lost. Full-shape pin.
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'temp_hp',
        targetName: PLAYER_NAME,
        amount: 5,
        sourceName: 'Armor of Agathys',
        description: 'TestCharacter gains 5 temporary hit points from Armor of Agathys (slot level 1).',
        timestamp: expect.any(Number),
      });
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

    it('recast refreshes in place: one buff row (not a duplicate), stale queued expiry dropped, temp HP pool passes through the setter', async () => {
      const staleAgathys = { name: 'Armor of Agathys', effect: 'armor_of_agathys', coldDamage: 5, duration: '1_hour', slotLevel: 1, sourceCharacter: PLAYER_NAME };
      const other = { name: 'Other', effect: 'other' };
      runtimeByStore({
        [`${PLAYER_NAME}.tempHp`]: 12,
        [`${PLAYER_NAME}.activeBuffs`]: [staleAgathys, other],
        [`${PLAYER_NAME}.pendingExpirations`]: [{ effects: [{ type: 'remove_active_buff', buffName: 'Armor of Agathys' }], appliedRound: 1, expiryRounds: 600 }],
      });

      await handle(makeAction(3), { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      // Replace-in-place: the stale lv1 row becomes the lv3 row at the same
      // position; 'Other' survives. No duplicate Agathys row.
      expect(buffWriteCalls()).toEqual([[
        PLAYER_NAME,
        'activeBuffs',
        [{ name: 'Armor of Agathys', effect: 'armor_of_agathys', coldDamage: 15, duration: '1_hour', slotLevel: 3, sourceCharacter: PLAYER_NAME }, other],
        CAMPAIGN_NAME,
      ]]);
      // The old queued clock for this buff is dropped before the new one arms.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(PLAYER_NAME, 'pendingExpirations', [], CAMPAIGN_NAME);
      // setTempHp standing value passes through (12 existing < 15 new ⇒ 15).
      expect(tempHpWriteCalls()).toEqual([[PLAYER_NAME, 'tempHp', 15, CAMPAIGN_NAME]]);
      // Exactly one fresh clock armed.
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
      expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 600, until: 'rest' }));
    });

    it('MA-1215 data hole: missing damage ladder refuses LOUD console-only with ZERO state writes (no false post-spend row)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Armor of Agathys', spell: { name: 'Armor of Agathys', range: 'Self', duration: '1 hour', level: 1 } };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(tempHpWriteCalls()).toEqual([]);
      expect(buffWriteCalls()).toEqual([]);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // S98/#1169 post-spend doctrine: handle() runs AFTER the slot pay
      // (executeSpellCast early chain ← runCast charge:true), so the W13=A
      // refusal row's "Nothing spent." tail was a FALSE claim — the guard is
      // console-only now: the refusal path writes NOTHING to the campaign log
      // (cast log AND refusal log both absent). console.error ≠ campaign log.
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toContain(' — zero writes.');
      errSpy.mockRestore();
    });

    // Class A #1078 (the #1062 duration sibling — guardianOfFaithHandler's
    // inline duration guard twin): the retired `spell.duration || '1 hour'`
    // tail laundered a fabricated duration into the clock + log copy for
    // corrupt rows. The 2024 disk row authors '1 hour', so a row without one
    // refuses LOUD console-only with ZERO state writes.
    it('Class A #1078: missing duration refuses LOUD console-only with ZERO state writes (no false post-spend row)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Armor of Agathys', spell: { name: 'Armor of Agathys', range: 'Self', level: 1, damage: DISK_DAMAGE } };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalledWith(
        '[armorOfAgathysHandler] Spell row carries no duration — no temp HP, no buff, no clock (never fabricate):',
        action.spell,
      );
      expect(tempHpWriteCalls()).toEqual([]);
      expect(buffWriteCalls()).toEqual([]);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // S98/#1169 post-spend doctrine: the slot is paid BEFORE this guard runs,
      // so the W13=A refusal row ("Nothing spent.") was a FALSE claim — flipped
      // to not-called (the guard writes nothing on the refusal path) and the
      // popup copy now carries NO spend claim.
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toBe("Armor of Agathys refused: the spell row's duration could not be resolved — zero writes.");
      errSpy.mockRestore();
    });

    // Present-but-unparseable duration: the grant is HONORED (temp HP + buff
    // still land) but NO ladder clock is armed — loud console, and the
    // rest sweeps / early temp-HP ender remain the enders (handler :139-141).
    it('unparseable duration still grants temp HP but arms NO clock (loud console, rest sweeps remain)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Armor of Agathys', spell: { name: 'Armor of Agathys', range: 'Self', duration: 'whenever the GM says so', level: 1, damage: DISK_DAMAGE } };
      runtimeByStore({
        [`${PLAYER_NAME}.tempHp`]: 0,
        [`${PLAYER_NAME}.activeBuffs`]: [],
      });

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalledWith(
        expect.stringContaining('Unparseable authored duration "whenever the GM says so"'),
      );
      expect(tempHpWriteCalls()).toEqual([[PLAYER_NAME, 'tempHp', 5, CAMPAIGN_NAME]]);
      expect(buffWriteCalls()).toHaveLength(1);
      expect(buffWriteCalls()[0][2][0].coldDamage).toBe(5);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('5 temporary hit points');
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

    // The rider gate (written text "hits you with a melee attack roll" +
    // the CLA-297 attack-identity law): every non-qualifying application
    // must be a full no-op — no rider damage, no state writes, no log row.
    const nonQualifyingAttacks = [
      ['a miss', { ...meleeHit, hit: false }],
      ['a ranged hit', { ...meleeHit, weaponType: 'ranged' }],
      ['a foreign target identity', { ...meleeHit, targetName: 'SomeoneElse' }],
      ['no attack identity at all', null],
    ];
    for (const [label, existingAttack] of nonQualifyingAttacks) {
      it(`${label} never triggers the rider`, async () => {
        runtimeByStore({
          [`${PLAYER_NAME}.activeBuffs`]: holderBuff,
          [`${PLAYER_NAME}.tempHp`]: 3,
        });
        const args = seamArgs({ existingAttack });

        await armorOfAgathysOnDamageApplied(args);

        expect(args.applyDamage).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logPoster.addEntry).not.toHaveBeenCalled();
      });
    }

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

    it('early ender is unconditional: a no-hit application (no attacker, no attack identity) with an empty pool still ends the spell', async () => {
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

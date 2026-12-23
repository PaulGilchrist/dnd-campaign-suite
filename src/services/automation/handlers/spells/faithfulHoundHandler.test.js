// @maintained-by-ai 2026-12-10
// LANE GZ (GX4=C owner ruling 2026-11-30) — Faithful Hound handler pins.
// 5e-only disk row (2024 has none — census): duration '8 hours',
// concentration FALSE, attack_type melee, damage {Piercing, {'4':'4d8'}},
// written bite bonus "spellcasting ability modifier + proficiency bonus",
// bite once "At the start of each of your turns" within 5 feet.
// Pins: cast recipe (force-record + raw-arg {4800,'rest'} clock + summons
// log + recast refresh/expiry-drop), MA-1215 data-hole refusal, and the
// row resolver's refusal family + round latch + attack payload (Spiritual
// Weapon twin). Generic drain-matrix mechanics are pinned in
// src/services/rules/effects/expirationQueue.test.js — not re-pinned here.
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
    it('stamps the force-record with the written bite numbers, arms the {4800,"rest"} clock, logs the summons', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });

      const result = await handle(makeAction(), playerStats, CAMPAIGN_NAME, null);

      const buffWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(buffWrite[2][0]).toMatchObject({
        name: 'Faithful Hound',
        effect: 'faithful_hound',
        duration: '8_hours',
        // Class A #1182: the validated slotLevel (handle()'s parseFiniteFace
        // guard) — the healthy face the retired `spell.level || 4` fabrication
        // used to shadow (the guardian twin pins its slotLevel the same way).
        slotLevel: 4,
        damageFormula: '4d8',
        damageType: 'Piercing',
        attackBonus: 8, // modifier 5 + proficiency 3 (written bonus)
        biteRangeFt: 5,
        alarmRangeFt: 30,
        markerName: `Faithful Hound (${PLAYER_NAME})`,
        activatedRound: 5,
        biteRound: null,
      });

      // Handler-owned clock shape: 8 hours ⇒ finite 4800 rounds, sweep class
      // 'rest'. The queue's drain/maturity mechanics for that shape are
      // expirationQueue.test.js's job — only the raw args are pinned here.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: PLAYER_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Faithful Hound' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 4800,
        until: 'rest',
      });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'summons',
        summonSource: 'spell',
        summonedCreatures: [`Faithful Hound (${PLAYER_NAME})`],
      }));
      expect(result.payload.description).toContain('4d8 piercing');
    });

    it('re-cast refreshes the single standing hound and drops its queued expiry (clock restarts)', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: [
          { name: 'Faithful Hound', effect: 'faithful_hound', biteRound: 2, activatedRound: 1 },
          { name: 'Bless', effect: 'bless' },
        ],
        [`${PLAYER_NAME}.pendingExpirations`]: [
          { effects: [{ type: 'remove_active_buff', buffName: 'Faithful Hound' }] },
          { effects: [{ type: 'remove_active_buff', buffName: 'Bless' }] },
        ],
      });

      await handle(makeAction(), playerStats, CAMPAIGN_NAME, null);

      // Refresh, not append: still one hound, latch reset, other buffs intact.
      const buffWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(buffWrite[2]).toHaveLength(2);
      expect(buffWrite[2][0]).toMatchObject({
        name: 'Faithful Hound',
        biteRound: null,
        activatedRound: 5,
        attackBonus: 8,
      });
      expect(buffWrite[2][1]).toMatchObject({ name: 'Bless' });

      // The stale hound expiry is dropped so the fresh clock is the only one.
      const expWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'pendingExpirations');
      expect(expWrite[2]).toEqual([{ effects: [{ type: 'remove_active_buff', buffName: 'Bless' }] }]);
    });

    it('MA-1215 data hole: missing damage ladder refuses console-only with zero state writes (no false post-spend row)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Faithful Hound', spell: { ...HOUND_SPELL, damage: undefined } };

      const result = await handle(action, playerStats, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // S98/#1169 post-spend doctrine: handle() runs AFTER the slot pay on
      // every production route (executeSpellCast early chain ← runCast
      // charge:true), so the W13=A refusal row's "Nothing spent." tail was a
      // FALSE claim — the guard is console-only now: the refusal path writes
      // NOTHING to the campaign log (the armorOfAgathys MA-1215 sibling
      // idiom). console.error ≠ campaign log.
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toContain(' — zero writes.');
      errSpy.mockRestore();
    });

    // No-fallback law (charter Class A — fixpass#1055, the #1052 follow-on #3
    // sibling face): the PARTIAL-corrupt shape the retired
    // `spell.damage?.damage_type || 'Piercing'` face laundered — the 4d8
    // ladder resolves, the damage_type face is gone. Same refusal family as
    // MA-1215 above (the ladder guard fires first for a wholly absent damage
    // object; this guard catches the type-only hole), ZERO state writes.
    it('Class A #1055: ladder present but damage_type missing refuses console-only with zero state writes (never fabricated Piercing)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Faithful Hound', spell: { ...HOUND_SPELL, damage: { damage_at_slot_level: { '4': '4d8' } } } };

      const result = await handle(action, playerStats, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // S98/#1169 post-spend doctrine — flipped to not-called (the slot is paid
      // BEFORE this guard runs, so the "Nothing spent." row was a false claim;
      // the guard writes nothing on the refusal path).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toContain(' — zero writes.');
      errSpy.mockRestore();
    });

    // No-fallback law (charter Class A — fixpass#1060, the #1055 cast-face
    // duration sibling): the retired `spell.duration || '8 hours'` face
    // laundered a fabricated duration into the {4800,'rest'} expiration clock
    // and the summons log copy for a corrupt/missing-duration spell row (the
    // disk row authors '8 hours' — 5e-only census). Same refusal family as
    // MA-1215 + #1055 above, ZERO state writes.
    it('Class A #1060: missing duration refuses console-only with zero state writes (never fabricated 8 hours)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Faithful Hound', spell: { ...HOUND_SPELL, duration: undefined } };

      const result = await handle(action, playerStats, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // S98/#1169 post-spend doctrine — flipped to not-called (the slot is paid
      // BEFORE this guard runs, so the "Nothing spent." row was a false claim;
      // the guard writes nothing on the refusal path).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toContain(' — zero writes.');
      errSpy.mockRestore();
    });

    // No-fallback law (charter Class A — fixpass#1182, the #1076-fu1
    // slot-level family — the identical twin guardianOfFaithHandler's retired
    // face): the `spell.level || 4` tails (resolveHoundDamageFormula's
    // ladder-rung pick, buildHoundBuffRow's stored slotLevel the summons log
    // quotes, the ladder refusal's console.error) laundered a fabricated slot
    // level 4 for a corrupt/missing-level spell row (the 5e disk row authors
    // level 4 — census above). Same refusal family as MA-1215 above, ZERO
    // state writes.
    it.each([
      ['missing', { name: 'Faithful Hound', duration: '8 hours', damage: { damage_type: 'Piercing', damage_at_slot_level: { '4': '4d8' } } }],
      ['null', { ...HOUND_SPELL, level: null }],
      ['non-numeric', { ...HOUND_SPELL, level: 'four' }],
    ])('Class A #1182: a spell row with a %s level refuses console-only with zero state writes (never fabricated slot level 4)', async (_label, corruptSpell) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Faithful Hound', spell: corruptSpell };

      const result = await handle(action, playerStats, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // S98/#1169 post-spend doctrine — the slot is paid BEFORE this guard
      // runs, so the guard writes NOTHING to the campaign log.
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toContain(' — zero writes.');
      errSpy.mockRestore();
    });
  });

  describe('resolveFaithfulHoundBite — row resolver (Spiritual Weapon twin)', () => {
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

    // Class A #1057 (the #1055 cast-face sibling — the BITE-lane read faces):
    // a corrupt stored force record (bite-critical fields missing) refuses
    // LOUDLY before the latch write + bite log — the retired
    // `|| '4d8'` / `|| 'Piercing'` / `|| 0` / `|| HOUND_BITE_RANGE_FT` tails
    // never fabricate the written numbers. houndRefusal is the bite lane's
    // own pinned refusal idiom (refusal row + popup message), so the corrupt
    // guard DOES carry its refusal row (the file's pinned idiom).
    it('Class A #1057: corrupt force record refuses the bite — refusal row, no latch write, no bite log', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [{ name: 'Faithful Hound', effect: 'faithful_hound', biteRound: null }] });
        damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }] });

        const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

        expect(res.refused).toBe(true);
        expect(res.message).toContain('corrupt');
        expect(errSpy).toHaveBeenCalledWith(
          '[faithfulHoundHandler] Refusing bite — stored force record is corrupt (bite fields missing/corrupt; the fabricated-default tails are retired):',
          expect.objectContaining({ name: 'Faithful Hound', effect: 'faithful_hound' }),
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // houndRefusal — exactly one faithful_hound_refused row, no bite log.
        expect(logPoster.addEntry).toHaveBeenCalledTimes(1);
        expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
          automationType: 'faithful_hound_refused',
          characterName: PLAYER_NAME,
        }));
      } finally {
        errSpy.mockRestore();
      }
    });

    it('Class A #1057: partial-corrupt record (attackBonus missing — the `|| 0` face) refuses too', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const partialCorrupt = { ...houndBuff };
        delete partialCorrupt.attackBonus;
        runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [partialCorrupt] });
        damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }] });

        const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

        expect(res.refused).toBe(true);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    const targetGateCases = [
      {
        label: 'no target armed on the initiative card',
        expectMessage: 'no target armed',
        setup: () => {
          runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [houndBuff] });
          damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME }] });
        },
      },
      {
        label: 'armed target is dead (campaign lastAttack fallback)',
        expectMessage: 'is dead',
        setup: () => {
          damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME }, { name: 'Goblin', currentHp: 0 }] });
          runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'lastAttack') return { targetName: 'Goblin' };
            if (name === PLAYER_NAME && key === 'activeBuffs') return [houndBuff];
            return undefined;
          });
        },
      },
      {
        label: "armed target out of the hound's 5-ft bite range",
        expectMessage: 'not within 5 feet',
        setup: () => {
          runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [houndBuff] });
          damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }, { name: 'Goblin', currentHp: 9 }] });
          rangeCheck.isWithinRange.mockResolvedValue(false);
        },
      },
    ];

    it.each(targetGateCases)('refuses: $label — no latch write', async ({ setup, expectMessage }) => {
      setup();

      const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

      expect(res.refused).toBe(true);
      expect(res.message).toContain(expectMessage);
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    // Class C #1081 (the #1076 guardian HP-gate family extension — the
    // NaN-GATE W2(c) sibling, HP truth §2: PC = runtime currentHitPoints,
    // monster = combat-summary currentHp): the retired `?? 1` alive-gate tail
    // fabricated an ALIVE verdict for a target row with no currentHp face —
    // the bite proceeded on the fabrication (latch + bite log + attack). Now
    // validate-first: unresolved ⇒ loud console.error + the bite lane's
    // pinned refusal channel (houndRefusal — the #1057 idiom), ZERO state
    // writes (no latch).
    it('Class C #1081: an armed target with NO currentHp face refuses the bite LOUDLY — refusal row, no latch write, never a fabricated alive verdict', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [houndBuff] });
        damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }, { name: 'Goblin' }] });

        const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

        expect(res.refused).toBe(true);
        expect(res.message).toContain('could not be resolved');
        expect(errSpy).toHaveBeenCalledWith(
          '[faithfulHoundHandler] Refusing bite — target HP face unresolved (HP truth §2: PC = runtime currentHitPoints, monster = combat-summary currentHp; never fabricate an alive verdict):',
          'Goblin', { name: 'Goblin' },
        );
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // houndRefusal — exactly one faithful_hound_refused row, no bite log.
        expect(logPoster.addEntry).toHaveBeenCalledTimes(1);
        expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
          automationType: 'faithful_hound_refused',
          characterName: PLAYER_NAME,
        }));
      } finally {
        errSpy.mockRestore();
      }
    });

    // No-fallback law (charter Class C — fixpass#1182, the #1076-fu1 guardian
    // markerName family extension): the retired `force.markerName ||
    // HOUND_BUFF_NAME` tail fabricated the range-gate marker input for a
    // corrupt stored record — isValidHoundForce proves the bite fields but NOT
    // markerName, and a fabricated markerName misidentifies the target token
    // in isWithinRange's comparison. The validate-first guard in
    // resolveHoundBiteTarget refuses LOUDLY BEFORE the range read with ZERO
    // state writes (the bite lane's pinned corrupt-record idiom — the #1057
    // sibling: refusal row + popup, no latch, no bite log).
    it.each([
      ['missing', corrupt => { delete corrupt.markerName; }],
      ['empty-string (the falsy-laundering case)', corrupt => { corrupt.markerName = ''; }],
    ])('Class C #1182: a stored record with a %s markerName refuses the bite LOUDLY — refusal row, no range read, no latch write (never fabricated)', async (_label, corruptField) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const corrupt = { ...houndBuff };
        corruptField(corrupt);
        runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [corrupt] });
        damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }, { name: 'Goblin', currentHp: 9 }] });

        const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

        expect(res.refused).toBe(true);
        expect(res.message).toContain('corrupt');
        expect(errSpy).toHaveBeenCalledWith(
          '[faithfulHoundHandler] Refusing bite — stored force record is corrupt (markerName missing/corrupt; the fabricated-default tail is retired):',
          expect.objectContaining({ name: 'Faithful Hound', effect: 'faithful_hound' }),
        );
        // The fabricated face never reaches the range gate.
        expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // houndRefusal — exactly one faithful_hound_refused row, no bite log.
        expect(logPoster.addEntry).toHaveBeenCalledTimes(1);
        expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
          automationType: 'faithful_hound_refused',
          characterName: PLAYER_NAME,
        }));
      } finally {
        errSpy.mockRestore();
      }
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

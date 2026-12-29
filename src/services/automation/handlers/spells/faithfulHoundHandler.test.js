// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 09:10:46
// LANE GZ (GX4=C owner ruling 2026-11-30) — Faithful Hound handler pins.
// 5e-only disk row (2024 has none — census): duration '8 hours',
// concentration FALSE, attack_type melee, damage {Piercing, {'4':'4d8'}},
// written bite bonus "spellcasting ability modifier + proficiency bonus",
// bite once "At the start of each of your turns" within 5 feet.
// Division of labor (NOT re-pinned here): the '8 hours' ⇒ {4800,'rest'}
// ladder math lives in zoneDurationClock.test.js; the queue's drain/maturity
// mechanics in expirationQueue.test.js; the handleFaithfulHound dispatch
// wiring in triggerSpellsGz.test.js / execution.laneGz.test.js (both mock
// this handler). THIS file owns the handler's two lanes: the cast recipe
// (force-record + clock + summons log + re-cast refresh + the corrupt-row
// refusal family) and the row resolver's refusal family + round latch +
// attack payload (Spiritual Weapon twin).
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

  describe('cast recipe (handle)', () => {
    it('stamps the force-record with the written bite numbers, arms the {4800,"rest"} clock, logs the summons', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });

      const result = await handle(makeAction(), playerStats, CAMPAIGN_NAME, null);

      const buffWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(buffWrite[2]).toHaveLength(1); // exactly one standing hound
      expect(buffWrite[2][0]).toMatchObject({
        name: 'Faithful Hound',
        effect: 'faithful_hound',
        duration: '8_hours',
        // Class A #1182: the validated slotLevel (handle()'s parseFiniteFace
        // guard) — the retired `spell.level || 4` fabrication never reaches
        // the stored row the summons log quotes.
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

      // Handler-owned clock shape: the REAL clauseDurationClock turns the
      // disk '8 hours' into finite 4800 rounds + sweep class 'rest' (the
      // parser's own math is zoneDurationClock.test.js's job — only the raw
      // args the handler passes are pinned here).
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

    it('re-cast refreshes the single standing hound, drops its queued expiry and re-arms the clock', async () => {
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

      // The stale hound expiry is dropped so the fresh clock is the only one —
      // and exactly one fresh clock is armed (the re-cast restarts it).
      const expWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'pendingExpirations');
      expect(expWrite[2]).toEqual([{ effects: [{ type: 'remove_active_buff', buffName: 'Bless' }] }]);
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    });

    // No-fallback law refusal family (charter Class A — MA-1215, #1055,
    // #1060, #1182): every validate-first guard on the cast face — slot
    // level, damage ladder, damage_type, duration — refuses a corrupt/
    // missing spell row with console.error + an honest "zero writes." popup
    // and ZERO state writes (no buff row, no clock, no summons log). The
    // retired fallback tails (`spell.level || 4`, `damage_type ||
    // 'Piercing'`, `duration || '8 hours'`) fabricated the written numbers
    // for exactly these rows; the disk row (5e-only census) authors all of
    // them, so a row missing any face is corrupt. S98/#1169 post-spend
    // doctrine: handle() runs AFTER the slot pay on every production route,
    // so the refusal writes NOTHING to the campaign log — console.error ≠
    // campaign log.
    it.each([
      ['missing damage ladder', { ...HOUND_SPELL, damage: undefined }],
      ['ladder present but damage_type missing', { ...HOUND_SPELL, damage: { damage_at_slot_level: { '4': '4d8' } } }],
      ['missing duration', { ...HOUND_SPELL, duration: undefined }],
      ['missing level', { name: 'Faithful Hound', duration: '8 hours', damage: { damage_type: 'Piercing', damage_at_slot_level: { '4': '4d8' } } }],
      ['null level', { ...HOUND_SPELL, level: null }],
      ['non-numeric level', { ...HOUND_SPELL, level: 'four' }],
    ])('corrupt cast row (%s): console-only refusal — zero writes, no clock, no log', async (_label, corruptSpell) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle({ name: 'Faithful Hound', spell: corruptSpell }, playerStats, CAMPAIGN_NAME, null);

        expect(errSpy).toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logPoster.addEntry).not.toHaveBeenCalled();
        expect(result.payload.description).toContain(' — zero writes.');
      } finally {
        errSpy.mockRestore();
      }
    });

    // Class A — no-fallback law (B5-13, the PB-tail family): the retired
    // `spellAbilities?.modifier || 0` + `proficiency || 0` tails LAUNDERED a
    // corrupt/missing SHEET into a fabricated bite attack bonus stored in the
    // force record — the bite lane's isValidHoundForce proves FINITENESS only,
    // so a fabricated finite total (missing PB → modifier-only bonus) passed
    // the stored-record gate and resolved through buildHoundAttack's
    // toHit/hitBonus. The cast face is now validate-first
    // (resolveHoundAttackBonus → null → handle() refuses): loud console.error
    // + honest refusal (post-spend doctrine — no spend claim) + ZERO writes
    // (no buff row, no clock, no summons log), NO refusal-log row (W13-A/
    // PP143). Mutant-discriminating — revert the handler to `|| 0` and these
    // censuses go RED.
    it.each([
      ['missing proficiency', { proficiency: undefined }],
      ['non-numeric proficiency', { proficiency: 'abc' }],
      ['zero proficiency', { proficiency: 0 }],
      ['fractional proficiency', { proficiency: 3.5 }],
      ['missing spellcasting modifier', { spellAbilities: undefined }],
      ['non-numeric spellcasting modifier', { spellAbilities: { modifier: 'abc' } }],
    ])('corrupt caster sheet (%s): console-only refusal — zero writes, no fabricated bite bonus', async (_label, statsOverrides) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction(), { ...playerStats, ...statsOverrides }, CAMPAIGN_NAME, null);

        expect(errSpy).toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logPoster.addEntry).not.toHaveBeenCalled();
        expect(result.payload.description).toContain(' — zero writes.');
      } finally {
        errSpy.mockRestore();
      }
    });

    // Negative modifiers are LEGAL (the areSaveDcInputsValid census law) — a
    // DEX/spellcasting bonus of -1 must NOT be refused: the cast stores the
    // written bonus (-1 + prof 3 = 2). Mutant-discriminating against a `> 0`
    // modifier guard.
    it('a legal negative spellcasting modifier still casts — the written bonus is stored', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });

      const result = await handle(makeAction(), { ...playerStats, spellAbilities: { modifier: -1 } }, CAMPAIGN_NAME, null);

      const buffWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(buffWrite[2][0]).toMatchObject({ name: 'Faithful Hound', attackBonus: 2 }); // -1 + prof 3
      expect(result.payload.description).toContain('4d8 piercing');
    });

    it('unparseable authored duration: the hound still casts but NO clock is armed (loud log — never a fabricated 4800)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });

        const result = await handle({ name: 'Faithful Hound', spell: { ...HOUND_SPELL, duration: 'soon-ish' } }, playerStats, CAMPAIGN_NAME, null);

        expect(errSpy).toHaveBeenCalled();
        // The cast is NOT refused (the duration text is present, just
        // unparseable) — buff + summons log land; only the clock is honestly
        // omitted (rest sweeps / GM manual removal remain the enders).
        const buffWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
        expect(buffWrite[2][0]).toMatchObject({ name: 'Faithful Hound', effect: 'faithful_hound' });
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(logPoster.addEntry).toHaveBeenCalledTimes(1); // summons row only
        expect(result.payload.description).toContain('4d8 piercing');
      } finally {
        errSpy.mockRestore();
      }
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
      expect(logPoster.addEntry).toHaveBeenCalledTimes(1); // refusal row only
    });

    // Class A #1057: validate-first on the stored force record — the bite
    // rolls through these exact fields (buildHoundAttack → rollAttack), so a
    // corrupt record refuses LOUDLY before the latch write + bite log (zero
    // writes; houndRefusal's refusal row is the bite lane's pinned idiom).
    // The retired `|| '4d8'` / `|| 'Piercing'` / `|| 0` / `||
    // HOUND_BITE_RANGE_FT` tails never fabricate the written numbers.
    it.each([
      ['all bite fields missing', { name: 'Faithful Hound', effect: 'faithful_hound', biteRound: null }],
      ['attackBonus missing (the retired `|| 0` face)', { ...houndBuff, attackBonus: undefined }],
    ])('corrupt force record (%s): refusal row, no latch write, no bite log', async (_label, corruptRecord) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [corruptRecord] });
        damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }] });

        const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

        expect(res.refused).toBe(true);
        expect(res.message).toContain('corrupt');
        expect(errSpy).toHaveBeenCalled();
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

    // Class C #1081 (the #1076 guardian HP-gate family extension — HP truth
    // §2: PC = runtime currentHitPoints, monster = combat-summary currentHp):
    // the retired `?? 1` alive-gate tail fabricated an ALIVE verdict for a
    // target row with no currentHp face — the bite proceeded on the
    // fabrication. Now validate-first: unresolved ⇒ loud console.error + the
    // bite lane's pinned refusal channel, ZERO state writes (no latch).
    it('Class C #1081: an armed target with NO currentHp face refuses the bite LOUDLY — refusal row, no latch write, never a fabricated alive verdict', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [houndBuff] });
        damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }, { name: 'Goblin' }] });

        const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

        expect(res.refused).toBe(true);
        expect(res.message).toContain('could not be resolved');
        expect(errSpy).toHaveBeenCalled();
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

    // HP truth §2 player leg: the alive gate reads a player-type target's HP
    // from the RUNTIME store (currentHitPoints), never the combat-summary
    // row — an explicit runtime 0 is an honest dead verdict (both the
    // fabricated `?? 1` alive and an unresolved-HP refusal are excluded).
    it('player-type target: the alive gate reads runtime currentHitPoints (an honest 0 refuses as dead)', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: [houndBuff],
        'Ally.currentHitPoints': 0,
      });
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Ally' }, { name: 'Ally', type: 'player' }] });

      const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

      expect(res.refused).toBe(true);
      expect(res.message).toContain('is dead');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    // Class C #1182 (the #1076-fu1 guardian markerName family extension):
    // the retired `force.markerName || HOUND_BUFF_NAME` tail fabricated the
    // range-gate marker input for a corrupt stored record — isValidHoundForce
    // proves the bite fields but NOT markerName, and a fabricated markerName
    // misidentifies the target token in isWithinRange's comparison. The
    // validate-first guard refuses LOUDLY BEFORE the range read with ZERO
    // state writes (the #1057 bite-lane idiom).
    it('Class C #1182: a stored record with an empty markerName refuses the bite LOUDLY — refusal row, no range read, no latch write (never fabricated)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [{ ...houndBuff, markerName: '' }] });
        damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, targetName: 'Goblin' }, { name: 'Goblin', currentHp: 9 }] });

        const res = await resolveFaithfulHoundBite(playerStats, CAMPAIGN_NAME);

        expect(res.refused).toBe(true);
        expect(res.message).toContain('corrupt');
        expect(errSpy).toHaveBeenCalled();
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
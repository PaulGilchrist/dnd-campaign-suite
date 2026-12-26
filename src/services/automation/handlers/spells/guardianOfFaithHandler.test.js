// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE GZ (GX4=C owner ruling 2026-11-30) — Guardian of Faith handler pins.
// Disk rows QUOTED (both rulesets): duration '8 hours', concentration FALSE,
// damage 20 Radiant flat ladder, dc {DEX, half}, written 60-damage vanish
// clause — the 'rest' ladder rung (finite 4800 rounds), NOT a class-5 hold.
// This lane pins the HANDLER contract only: cast recipe (force-record buff +
// {4800,'rest'} arm + summons log), the validate-first refusal family
// (console-only, zero state writes), and the turn-start tick (save prompt,
// fail/success damage through the REAL computeDamageAfterSave, pool
// accounting, vanish-at-0, skips, dismissal). Queue semantics of the armed
// row are owned by
// src/services/rules/effects/concentrationBackstopDrainMatrix.test.js.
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

// Keep-real SPY computeDamageAfterSave: the real half/full/none arithmetic
// executes live (its semantics are owned verbatim by applyDamage.helpers.test.js
// — a re-implementation mock here would duplicate that business logic); damage
// APPLICATION stays mocked (lane boundary).
vi.mock('../../../rules/combat/applyDamage.js', async (importActual) => {
  const actual = await importActual();
  return {
    applyDamageToTarget: vi.fn(),
    computeDamageAfterSave: vi.fn(actual.computeDamageAfterSave),
  };
});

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
import * as combatData from '../../../encounters/combatData.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as allySel from '../../../../hooks/useAllySelection.js';
import * as logPoster from '../../../ui/logService.js';

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestCharacter';

const DISK_SPELL = {
  name: 'Guardian of Faith', range: '30 feet', duration: '8 hours', concentration: false, level: 4,
  damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } },
  dc: { dc_type: 'DEX', dc_success: 'half' },
};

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
    it('stamps the force-record with the disk-authored numbers, arms the {4800,"rest"} clock, logs the summons', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });
      const action = { name: 'Guardian of Faith', spell: DISK_SPELL };

      const result = await handle(action, { name: PLAYER_NAME, spellAbilities: { saveDc: 15 }, proficiency: 3 }, CAMPAIGN_NAME, null);

      const buffWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(buffWrite).toBeDefined();
      expect(buffWrite[0]).toBe(PLAYER_NAME);
      expect(buffWrite[2][0]).toMatchObject({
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
      });

      // Ladder law: authored '8 hours' ⇒ 8×600 = 4800 FINITE rounds,
      // ≥1h <24h rung ⇒ until 'rest' (an initiative roll never drains it).
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: PLAYER_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Guardian of Faith' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 4800,
        until: 'rest',
      });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({ type: 'summons', summonSource: 'spell' }));
      // Copy honesty (the #1074 family's copy sibling): the summons copy and
      // the cast popup state the ROW-SOURCED faces (the disk rows author
      // dc_type 'DEX' / damage_type 'Radiant' / dc_success 'half'), never
      // author-remembered hardcodes.
      const summonsRow = logPoster.addEntry.mock.calls.map(([, row]) => row).find(r => r.type === 'summons');
      expect(summonsRow.description).toContain('makes a DEX saving throw (DC 15), taking 20 Radiant damage on a failed save, or half as much on a successful one.');
      expect(result.payload.description).toContain('DC 15 DEX save, 20 Radiant, 60-damage budget');
    });

    // No-fallback law (charter Class A — the validate-first refusal family:
    // MA-1215 unresolvable ladder, #1062 missing duration, #1074 missing
    // damage_type/dc_success faces, #1076-fu1 missing spell level). Every
    // corrupt-face guard on the cast lane shares ONE contract: loud
    // console.error + honest refusal popup + ZERO state writes. The slot is
    // paid BEFORE handle() on every production route (S98/#1169 post-spend
    // doctrine), so the refusal popup carries NO spend claim and the refusal
    // path writes nothing to the campaign log (console-only).
    it.each([
      ['an unresolvable damage ladder', { name: 'Guardian of Faith', duration: '8 hours', level: 4 }],
      ['a missing duration', { name: 'Guardian of Faith', level: 4, damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } } }],
      ['a missing damage_type', { name: 'Guardian of Faith', level: 4, duration: '8 hours', damage: { damage_at_slot_level: { '4': '20' } } }],
      ['a missing dc_success', { name: 'Guardian of Faith', level: 4, duration: '8 hours', damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } }, dc: { dc_type: 'DEX' } }],
      ['a missing spell level', { name: 'Guardian of Faith', duration: '8 hours', damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } }, dc: { dc_type: 'DEX', dc_success: 'half' } }],
    ])('Class A: a spell row with %s refuses console-only with zero state writes (never fabricates a face)', async (_label, corruptSpell) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Guardian of Faith', spell: corruptSpell };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('refused');
      expect(result.payload.description).toContain('zero writes.');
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

    it.each([
      { save: 'FAILS', success: false, dealt: 20, poolAfter: 40 },
      { save: 'SUCCEEDS', success: true, dealt: 10, poolAfter: 50 },
    ])('a victim that $save its DEX save pays $dealt Radiant (dc_success half) and decrements the pool to $poolAfter', async ({ success, dealt, poolAfter }) => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF()] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });
      const promptId = `p-${String(success)}`;
      savePrompt.createSaveListener.mockReturnValue({ promptId, promise: Promise.resolve({ promptId, success }) });
      applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: dealt });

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
          expect.anything(), 'Goblin 1', dealt, ['Radiant'],
          expect.objectContaining({ attackerName: PLAYER_NAME })
        );
      });
      // Copy honesty: the save-prompt and save-result rows state the stored
      // record's ROW-SOURCED faces (saveType 'DEX' / damageType 'Radiant' /
      // dc_success 'half'), never author-remembered hardcodes.
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'guardian_of_faith_save_prompt',
        description: "Goblin 1 starts its turn within 10 feet of TestCharacter's Guardian of Faith — DEX saving throw (DC 15) for 20 Radiant (half on a success); 60-damage pool has 60 left.",
      }));
      await vi.waitFor(() => {
        expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
          automationType: 'guardian_of_faith_save_result',
          description: `Goblin 1 ${success ? 'succeeded' : 'failed'} its DEX save (DC 15) against ${PLAYER_NAME}'s Guardian of Faith — ${dealt} Radiant damage; ${poolAfter} of 60 damage remaining before the guardian vanishes.`,
        }));
      });
      const poolWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(poolWrite).toBeDefined();
      expect(poolWrite[2][0].poolRemaining).toBe(poolAfter);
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
          // Copy honesty: the vanish row states the record's row-sourced damage type.
          description: "TestCharacter's Guardian of Faith deals 20 Radiant to Goblin 1 and vanishes — it has dealt a total of 60 damage.",
        }));
      });
      const removeWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(removeWrite).toBeDefined();
      expect(removeWrite[2]).toEqual([]);
    });

    // The save-success no-damage face (dc_success 'none' — the REAL
    // computeDamageAfterSave zeroes success damage for 'none' rows, MA-0218):
    // the prompt row states the row-sourced 'none' success face (the engine's
    // actual outcome, never the author-remembered "(half on a success)"), the
    // result row states the no-damage outcome, and the pool stays untouched.
    it('a no-damage save-success (dc_success none) applies nothing and leaves the pool untouched', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF({ dcSuccess: 'none' })] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });
      savePrompt.createSaveListener.mockReturnValue({ promptId: 'p5', promise: Promise.resolve({ promptId: 'p5', success: true }) });

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      await flushMicrotasks();

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'guardian_of_faith_save_prompt',
        description: "Goblin 1 starts its turn within 10 feet of TestCharacter's Guardian of Faith — DEX saving throw (DC 15) for 20 Radiant (no damage on a success); 60-damage pool has 60 left.",
      }));
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'guardian_of_faith_save_result',
        description: "Goblin 1 succeeded its DEX save (DC 15) against TestCharacter's Guardian of Faith — no damage.",
      }));
      // no damage was dealt — the pool is untouched, no damage application
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      const poolWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(poolWrite).toBeUndefined();
    });

    // No-fallback law (charter Class A — the READ-side refusal family: #1074
    // damageType/saveType/dcSuccess twins + #1076-fu1 markerName/radiusFt
    // range-gate inputs, the falsy-0 laundering case included). The cast lane
    // always writes every face validated, so a stored record with any gap is
    // corrupt: the validate-first guards refuse the tick LOUDLY with ZERO
    // writes — console-only per refusalLog.js:7-8 (a data-hole guard is never
    // a campaign-log row). The retired `|| 'Radiant'` / `|| GUARDIAN_DC_SUCCESS`
    // / `|| GUARDIAN_RADIUS_FT` tails fabricated the written faces for
    // exactly these rows.
    it.each([
      ['damageType', guardian => { delete guardian.damageType; }],
      ['saveType', guardian => { delete guardian.saveType; }],
      ['dcSuccess', guardian => { delete guardian.dcSuccess; }],
      ['markerName', guardian => { delete guardian.markerName; }],
      ['radiusFt', guardian => { delete guardian.radiusFt; }],
      ['radiusFt zero (the falsy-laundering case)', guardian => { guardian.radiusFt = 0; }],
    ])('Class A: a stored record with corrupt %s skips the tick loudly with zero writes (never fabricated)', async (_label, corruptField) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const corrupt = GUARDIAN_BUFF();
      corruptField(corrupt);
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [corrupt] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);

      expect(errSpy).toHaveBeenCalled();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    // No-fallback law (charter Class A — #1076-fu1 NaN-GATE W2(c), HP truth
    // §2: PC = runtime currentHitPoints, monster = combat-summary currentHp):
    // an unresolved HP face refuses the tick LOUDLY with ZERO writes — never
    // fabricate an alive verdict (the retired `?? 1` tails did). The guardian
    // stays armed; a GM-repaired face ticks again next turn. An EXPLICIT 0 is
    // an honest dead-skip (pinned in the skips test below).
    it.each([
      ['PC victim with no currentHitPoints key', { name: 'VictimPC', type: 'player' }],
      ['monster victim with a non-numeric currentHp', { name: 'Goblin 1', type: 'monster', currentHp: 'lots' }],
    ])('Class A: $label refuses the tick loudly with zero writes (never fabricated alive)', async (_label, victimRow) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF()] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [victimRow] });

      await applyGuardianOfFaithTurnStart(victimRow.name, CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);

      expect(errSpy).toHaveBeenCalled();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('skips: the holder itself, ally-listed creatures, dead victims, and out-of-range victims', async () => {
      // The player victim's HP face is seeded — this skip must ride the
      // self-trigger check below, NOT the unresolved-HP refusal (which has
      // its own pin above).
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF()], [`${PLAYER_NAME}.currentHitPoints`]: 20 });

      // holder itself — no self-trigger
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: PLAYER_NAME, type: 'player' }] });
      await applyGuardianOfFaithTurnStart(PLAYER_NAME, CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();

      // ally-listed creature — stance convention
      allySel.getAllyList.mockReturnValue(['Goblin 1']);
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 20 }] });
      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      allySel.getAllyList.mockReturnValue([]);

      // dead victim
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 0 }] });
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
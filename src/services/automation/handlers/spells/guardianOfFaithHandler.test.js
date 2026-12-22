// @maintained-by-ai 2026-12-10
// LANE GZ (GX4=C owner ruling 2026-11-30) — Guardian of Faith handler pins.
// Disk rows QUOTED (both rulesets): duration '8 hours', concentration FALSE,
// damage 20 Radiant flat ladder, dc {DEX, half}, written 60-damage vanish
// clause — the 'rest' ladder rung (finite 4800 rounds), NOT a class-5 hold.
// This lane pins the HANDLER contract only: cast recipe (force-record buff +
// {4800,'rest'} arm + summons log), the MA-1215 data-hole refusal, and the
// turn-start tick (save prompt, fail/success damage through the REAL
// computeDamageAfterSave, pool accounting, vanish-at-0, skips, dismissal).
// Queue semantics of the armed row are owned by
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
      expect(result.payload.description).toContain('DC 15');
      expect(result.payload.description).toContain('60-damage budget');
      // Copy honesty (the #1074 family's copy sibling): the summons copy and
      // the cast popup state the ROW-SOURCED faces (the disk rows author
      // dc_type 'DEX' / damage_type 'Radiant'), never author-remembered
      // hardcodes like "Dexterity"/"Radiant".
      const summonsRow = logPoster.addEntry.mock.calls.map(([, row]) => row).find(r => r.type === 'summons');
      expect(summonsRow.description).toContain('makes a DEX saving throw (DC 15), taking 20 Radiant damage on a failed save');
      expect(result.payload.description).toContain('DC 15 DEX save, 20 Radiant, 60-damage budget');
    });

    // The summons copy's success clause is ROW-SOURCED too (Class D copy
    // honesty — fixpass#1095, the same engine-arm twin of the save-prompt
    // face pinned in the turn-start describe): a row whose dc_success is
    // not 'half' gets the success outcome computeDamageAfterSave actually
    // computes (MA-0218 'none' zeroes on success), never the hardcoded
    // "half as much". The disk rows source 'half' — the byte-identical
    // uniform face above — so this is a future-proofing pin.
    it('the summons copy states the row-sourced dc_success success face (none)', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });
      const action = {
        name: 'Guardian of Faith',
        spell: {
          name: 'Guardian of Faith', range: '30 feet', duration: '8 hours', concentration: false, level: 4,
          damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } },
          dc: { dc_type: 'DEX', dc_success: 'none' },
        },
      };

      await handle(action, { name: PLAYER_NAME, spellAbilities: { saveDc: 15 }, proficiency: 3 }, CAMPAIGN_NAME, null);

      const summonsRow = logPoster.addEntry.mock.calls.map(([, row]) => row).find(r => r.type === 'summons');
      expect(summonsRow.description).toContain('taking 20 Radiant damage on a failed save, or no damage on a successful one.');
    });

    it('MA-1215 data hole: unresolvable damage ladder refuses with a refusal row and zero state writes', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Guardian of Faith', spell: { name: 'Guardian of Faith', duration: '8 hours', level: 4 } };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // W13=A flip (unlogged-refusal residue part (ii), session-6 handoff):
      // the zero-log pin becomes exactly-one-call + full row census — the
      // armorOfAgathys MA-1215 idiom for the identical unresolvable-ladder
      // class (token + why byte-exact). console.error ≠ campaign log.
      expect(logPoster.addEntry).toHaveBeenCalledTimes(1);
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'automation',
        automationType: 'guardian_of_faith_refused',
        reason: 'damage_ladder_unresolvable',
        characterName: PLAYER_NAME,
        abilityName: 'Guardian of Faith',
        description: "Guardian of Faith refused: the spell row's damage ladder could not be resolved for the cast slot level Nothing spent.",
        timestamp: expect.any(Number),
      });
      expect(result.payload.description).toContain('Nothing spent.');
      errSpy.mockRestore();
    });

    // No-fallback law (charter Class A — fixpass#1062, the #1060 faithfulHound
    // cast-face duration sibling): the retired `spell.duration || '8 hours'` face
    // laundered a fabricated duration into the {4800,'rest'} expiration clock and
    // the summons log copy for a corrupt/missing-duration spell row (the disk
    // rows author '8 hours' — BOTH rulesets, quoted above). Same refusal family
    // as MA-1215 above, ZERO state writes.
    it('Class A #1062: missing duration refuses with a refusal row and zero state writes (never fabricated 8 hours)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Guardian of Faith', spell: { name: 'Guardian of Faith', level: 4, damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } } } };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Exactly-one-call + full row census, the MA-1215 sibling idiom.
      expect(logPoster.addEntry).toHaveBeenCalledTimes(1);
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'automation',
        automationType: 'guardian_of_faith_refused',
        reason: 'duration_missing',
        characterName: PLAYER_NAME,
        abilityName: 'Guardian of Faith',
        description: "Guardian of Faith refused: the spell row's duration could not be resolved Nothing spent.",
        timestamp: expect.any(Number),
      });
      expect(result.payload.description).toContain('Nothing spent.');
      errSpy.mockRestore();
    });

    // No-fallback law (charter Class A — fixpass#1074, the #1062 duration
    // sibling — the WRITE-side buff faces): the retired
    // `spell.damage?.damage_type || 'Radiant'` / `spell.dc?.dc_type ||
    // GUARDIAN_SAVE_TYPE` / `spell.dc?.dc_success || GUARDIAN_DC_SUCCESS`
    // faces laundered fabricated faces into the stored buff row (BOTH
    // rulesets' disk rows author 'Radiant'/'DEX'/'half' — quoted above),
    // which the turn-start lane then rolls through. Same refusal family as
    // MA-1215 above, ZERO state writes.
    it.each([
      ['damage_type', { name: 'Guardian of Faith', level: 4, duration: '8 hours', damage: { damage_at_slot_level: { '4': '20' } } }],
      ['dc_success', { name: 'Guardian of Faith', level: 4, duration: '8 hours', damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } }, dc: { dc_type: 'DEX' } }],
    ])('Class A #1074: a spell row missing %s refuses with a refusal row and zero state writes (never fabricated)', async (_field, corruptSpell) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Guardian of Faith', spell: corruptSpell };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Exactly-one-call + full row census, the MA-1215 sibling idiom.
      expect(logPoster.addEntry).toHaveBeenCalledTimes(1);
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'automation',
        automationType: 'guardian_of_faith_refused',
        reason: 'spell_faces_missing',
        characterName: PLAYER_NAME,
        abilityName: 'Guardian of Faith',
        description: "Guardian of Faith refused: the spell row's damage type and saving-throw faces could not be resolved Nothing spent.",
        timestamp: expect.any(Number),
      });
      expect(result.payload.description).toContain('Nothing spent.');
      errSpy.mockRestore();
    });

    // No-fallback law (charter Class A — fixpass#1076-fu1, the #1067 spell.level
    // sibling — the orphaned slot-level face): the retired `spell.level || 4`
    // tails laundered a fabricated slot level 4 into the damage-ladder rung pick
    // AND the stored buff row's slotLevel (the summons log copy quotes it) for a
    // corrupt/missing-level spell row (BOTH rulesets' disk rows author level 4 —
    // quoted above). Same refusal family as MA-1215 above, ZERO state writes.
    it.each([
      ['missing', { name: 'Guardian of Faith', duration: '8 hours', damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } }, dc: { dc_type: 'DEX', dc_success: 'half' } }],
      ['null', { name: 'Guardian of Faith', level: null, duration: '8 hours', damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } }, dc: { dc_type: 'DEX', dc_success: 'half' } }],
      ['non-numeric', { name: 'Guardian of Faith', level: 'four', duration: '8 hours', damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } }, dc: { dc_type: 'DEX', dc_success: 'half' } }],
    ])('Class A #1076-fu1: a spell row with a %s level refuses with a refusal row and zero state writes (never fabricated slot level 4)', async (_label, corruptSpell) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Guardian of Faith', spell: corruptSpell };

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(errSpy).toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Exactly-one-call + full row census, the MA-1215 sibling idiom.
      expect(logPoster.addEntry).toHaveBeenCalledTimes(1);
      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'automation',
        automationType: 'guardian_of_faith_refused',
        reason: 'slot_level_missing',
        characterName: PLAYER_NAME,
        abilityName: 'Guardian of Faith',
        description: "Guardian of Faith refused: the spell row's level could not be resolved Nothing spent.",
        timestamp: expect.any(Number),
      });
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
      // record's ROW-SOURCED faces (saveType 'DEX' / damageType 'Radiant'),
      // never author-remembered hardcodes.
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

    // The save-success no-damage face (dc_success 'none' — computeDamageAfterSave
    // zeroes success damage for 'none' rows, MA-0218): the row states the
    // record's row-sourced save type, and the pool stays untouched.
    it('the no-damage save-success row states the row-sourced save type (dc_success none)', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF({ dcSuccess: 'none' })] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });
      savePrompt.createSaveListener.mockReturnValue({ promptId: 'p5', promise: Promise.resolve({ promptId: 'p5', success: true }) });

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      await flushMicrotasks();

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'guardian_of_faith_save_result',
        description: "Goblin 1 succeeded its DEX save (DC 15) against TestCharacter's Guardian of Faith — no damage.",
      }));
      // no damage was dealt — the pool is untouched, no damage application
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      const poolWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'activeBuffs');
      expect(poolWrite).toBeUndefined();
    });

    // The save-prompt row's success clause is ROW-SOURCED too (Class D copy
    // honesty — fixpass#1095, the #1090 interpolation shape): it states the
    // stored record's dcSuccess outcome through computeDamageAfterSave's OWN
    // bounded arms ('full' pays full per MA-0367, every other value — 'none'
    // included per MA-0218 — zeroes on success), never the author-remembered
    // "(half on a success)". The disk rows source 'half' (both rulesets —
    // the uniform face above stays byte-identical); no production row
    // sources a non-'half' value, so these divergent faces are
    // future-proofing pins. #1090's 'none' test below pins the matching
    // no-damage save-success outcome row.
    it.each([
      { dcSuccess: 'none', face: '(no damage on a success)' },
      { dcSuccess: 'full', face: '(full damage on a success)' },
    ])('the save-prompt row states the dcSuccess "$dcSuccess" success face $face (never the hardcoded half)', async ({ dcSuccess, face }) => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [GUARDIAN_BUFF({ dcSuccess })] });
      combatData.loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin 1', type: 'monster', currentHp: 30 }] });
      savePrompt.createSaveListener.mockReturnValue({ promptId: 'p-faces', promise: Promise.resolve({ promptId: 'p-faces', success: true }) });
      applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: dcSuccess === 'full' ? 20 : 0 });

      await applyGuardianOfFaithTurnStart('Goblin 1', CAMPAIGN_NAME, [{ name: PLAYER_NAME }]);
      await flushMicrotasks();

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        automationType: 'guardian_of_faith_save_prompt',
        description: `Goblin 1 starts its turn within 10 feet of ${PLAYER_NAME}'s Guardian of Faith — DEX saving throw (DC 15) for 20 Radiant ${face}; 60-damage pool has 60 left.`,
      }));
    });

    // No-fallback law (charter Class A — fixpass#1074, the READ-side twins):
    // the retired `guardian.dcSuccess || GUARDIAN_DC_SUCCESS` /
    // `guardian.damageType || 'Radiant'` / `guardian.saveType ||
    // GUARDIAN_SAVE_TYPE` faces fabricated the written faces for corrupt
    // stored records (dcSuccess flows into computeDamageAfterSave — an
    // unknown value would zero the save-success damage silently). The
    // validate-first gate (the #1057 isValidHoundForce shape) skips the tick
    // LOUDLY with ZERO writes — console-only per refusalLog.js:7-8 (a
    // data-hole guard is never a campaign-log row).
    it.each(['damageType', 'saveType', 'dcSuccess'])('Class A #1074: a stored record missing %s skips the tick loudly with zero writes (never fabricated)', async (missingField) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const corrupt = { ...GUARDIAN_BUFF() };
      delete corrupt[missingField];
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

    // No-fallback law (charter Class A — fixpass#1076-fu1, the #1074 read-side
    // sibling): the retired `guardian.markerName || GUARDIAN_BUFF_NAME` /
    // `guardian.radiusFt || GUARDIAN_RADIUS_FT` tails fabricated the range-gate
    // inputs for corrupt stored records — radiusFt gates isWithinRange's
    // distance comparison (the falsy-0 laundering case included) and a
    // fabricated markerName misidentifies the target token. The validate-first
    // guard in guardianForVictim refuses LOUDLY with ZERO writes.
    it.each([
      ['markerName', corrupt => { delete corrupt.markerName; }],
      ['radiusFt', corrupt => { delete corrupt.radiusFt; }],
      ['radiusFt zero (the falsy-laundering case)', corrupt => { corrupt.radiusFt = 0; }],
    ])('Class A #1076-fu1: a stored record with corrupt %s skips the tick loudly with zero writes (never fabricated)', async (_label, corruptField) => {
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

    // No-fallback law (charter Class A — fixpass#1076-fu1, the NaN-GATE W2(c)
    // sibling — HP truth §2: PC = runtime currentHitPoints, monster = combat-
    // summary currentHp): the retired `?? 1` tails fabricated an ALIVE verdict
    // for an unresolved HP face. The validate-first guard refuses LOUDLY with
    // ZERO writes (the guardian stays armed; an explicit 0 stays an honest
    // dead-skip — pinned in the skips test below).
    it.each([
      ['PC victim with no currentHitPoints key', { name: 'VictimPC', type: 'player' }],
      ['monster victim with no currentHp', { name: 'Goblin 1', type: 'monster' }],
      ['monster victim with a non-numeric currentHp', { name: 'Goblin 1', type: 'monster', currentHp: 'lots' }],
    ])('Class A #1076-fu1: $label refuses the tick loudly with zero writes (never fabricated alive)', async (_label, victimRow) => {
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
      // Class A #1076-fu1: the player victim's HP face is seeded — this skip
      // must ride the self-trigger check below, NOT the new unresolved-HP
      // refusal (which has its own pin in this describe).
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

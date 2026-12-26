// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// MA-1997: Smaug the Golden "Frightful Presence" — the FP save row authored
// ONLY conditions:["frightened"] + save_dc/save_type (DC 22 WIS) was
// adjudicated honestly on the live EB-NPC inline lane, but
// extractConditionsFromSaveEffect (MonsterCardHelpers, save_effect-scoped,
// ZERO description fallback — plain action.conditions is NOT a save-lane
// producer, MA-1927/§346) found nothing → applyDamagelessSaveConditions
// early-returned and Frightened NEVER landed = FAIL(a). DATA fix:
// save_effect:"…Frightened…" (canonical word §346) + the MA-1577 FP service
// shape (OBJECT success_immunity + repeat_save — booleans kill it, MA-0147);
// dc_success stays ABSENT (damageless row, half-default never pays damage,
// §63 moot). Post-fix live faces: fail grants frightened + FP tracked te +
// merged owner-law clock (10 rounds + until:'combat'); success grants the
// 24h frightful_presence_immunity te (14400 rounds + until:'longRest') and
// the gazeImmunityActive gate refuses re-fires against it.
// Ownership (per saveProcessing.frightful-presence.test.js map): this file +
// the MA-2026 Tiamat twin own the FP success face + refusal gate on disk
// rows; the dracolich player-lane fail face + repeat_save forwarding live in
// the MA-0048 file; generic extractor arms in ma1392 (word-scan →
// ['frightened']) + ma2013 (save_effect-less → []); the gate truth table in
// MonsterCardHelpers.gaze-immunity.test.js (armed-leg-only pins here).
// 2026-12-13 pass: the hand-mirrored expirationQueue ladder mock is retired
// for the real-module importActual pattern (saveProcessing.chilling-gaze-
// immunity.test.js precedent — no copy that could drift from durationLadder);
// the fingerprint's JSON key-ORDER asserts dropped (no consumer reads key
// order; the object toEqual pins already carry the MA-0147 shape); the
// success-face clock assertion upgraded to the full clock shape.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

import { extractConditionsFromSaveEffect, gazeImmunityActive } from '../../components/encounter/MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const SMAUG = monsters.find((m) => m.index === 'smaug-the-golden');
const FP = SMAUG.actions.find((a) => a.name === 'Frightful Presence');

describe('MA-1997 disk fingerprint: Smaug Frightful Presence save_effect + FP service shape authored', () => {
  it('row bytes: DC 22 WIS control-only core + canonical FP clause + MA-1577 service shape (objects, not booleans, MA-0147)', () => {
    expect(SMAUG.name).toBe('Smaug the Golden');
    expect(FP.save_dc).toBe(22);
    expect(FP.save_type).toBe('Wisdom');
    expect(FP.conditions).toEqual(['frightened']); // pre-existing byte kept (inert on the save lane, MA-1927)
    expect(FP.description).toContain('or have the Frightened condition for 1 minute');

    expect(FP.save_effect).toBe('The target becomes Frightened. The effect lasts for 1 minute. A creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. Successful creatures are immune to this effect for the next 24 hours. This effect deals no damage.');

    expect(FP.success_immunity).toEqual({ effect: 'frightful_presence_immunity', duration: '24_hours', duration_minutes: 1440 });
    expect(FP.repeat_save).toEqual({ condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 });
    expect(FP.dc_success).toBeUndefined(); // damageless row — half-default never pays damage (§63 moot)
  });

  // Extractor unit fold: `extractConditionsFromSaveEffect(FP.save_effect)` →
  // ['frightened'] is redundant — the save_effect bytes are pinned verbatim
  // above, the extraction→grant seam runs end-to-end through saveContextFromRow
  // in the live fail-face test below, and the generic word-scan + empty/absent
  // arms are stronger-owned by
  // saveProcessing.ma1392-vengeful-glare-frightened-only.test.js (FP rows →
  // ['frightened']) and saveProcessing.ma2013-sun-wukong-locking-word.test.js
  // (save_effect-less row → [], the exact pre-fix FAIL(a) input).
  // The absent-te (targetEffects:[])→null arm is owner-canon: the empty-arm
  // truth table lives in MonsterCardHelpers.gaze-immunity.test.js; per that
  // file's lane map only the armed leg for this distinct disk row is pinned
  // here (grant→refuse loop: the live success face grants exactly this te
  // shape, sourced from this row's success_immunity).
  it('gazeImmunityActive refuses FP re-fires once the success-immunity te stands (live refused press)', () => {
    const immunityTe = { target: 'Bandit 2', effect: 'frightful_presence_immunity', source: 'Smaug the Golden 1' };
    expect(gazeImmunityActive({ action: FP, target: { name: 'Bandit 2' }, monsterName: 'Smaug the Golden 1', targetEffects: [immunityTe] })).toEqual(
      expect.objectContaining({ effect: 'frightful_presence_immunity', durationMinutes: 1440 }));
  });
});

// ── Live-lane grant path: processSaveRoll NPC inline branch (useNpcPath =
// !targetIsPlayer) driven from the disk row's own bytes — the exact seam the
// fixed DC 22 chip press adjudicates on. Harness mirrors MA-0048
// saveProcessing.frightful-presence.test.js.
const runtimeStore = {};
const addEntryLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
  setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
  default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
  createSaveListener: () => ({ promise: new Promise(() => {}) }),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: (campaignName, entry) => { addEntryLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Smaug the Golden 1' }),
  getCurrentCombatRound: () => 3,
  getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 999 }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  normalizeSaveType: (t) => String(t || '').toUpperCase(),
  computeDamageAfterSave: (raw, success, dcSuccess) => (!success ? raw : dcSuccess === 'half' ? Math.floor(raw / 2) : 0),
  computeDamageAfterEvasion: (total, saveSuccess, dcSuccess, evasionActive) =>
    (evasionActive && dcSuccess === 'half') ? (saveSuccess ? 0 : Math.floor(total / 2))
      : (!saveSuccess ? total : dcSuccess === 'half' ? Math.floor(total / 2) : 0),
  applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
  isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasIgnoreResistance: () => false,
  playerIsImmuneToCondition: () => false,
}));

// The REAL ladder rides through (sweepClassForRounds / sweepClassEarlyEndCopy
// are owned verbatim by expirationQueue.test.js — no hand-mirror here that
// could drift from durationLadder.js): the until:'longRest' asserted on the
// success face must be the real classifier's verdict on the row's authored
// 1440 minutes. Only the clock WRITE is spied.
// (saveProcessing.chilling-gaze-immunity.test.js precedent.)
const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', async (importActual) => ({
  ...(await importActual()),
  addExpiration: (...args) => addExpiration(...args),
}));

import { processSaveRoll } from './saveProcessing.js';

const campaignName = 'test-campaign';
const SMAUG_NAME = 'Smaug the Golden 1';

function saveContextFromRow({ targetName, effectiveD20 }) {
  return {
    attackerName: SMAUG_NAME,
    targetName,
    actionName: FP.name,
    saveDc: FP.save_dc,
    saveType: FP.save_type,
    dcSuccess: 'half', // production transport for a DC>0 row authoring no dc_success (MonsterCardModal resolveBlockSaveDcSuccess: action.dc_success ?? 'half')
    autoDamageFormula: null, // damageless row — applyDamagelessSaveConditions lane
    saveConditions: extractConditionsFromSaveEffect(FP.save_effect),
    successImmunity: FP.success_immunity,
    repeatSave: FP.repeat_save,
    effectiveD20,
  };
}

async function rollNpcInline({ targetName, effectiveD20, bonus }) {
  return processSaveRoll({
    rollType: 'save',
    target: { name: targetName, type: 'npc' }, // EB-joined NPC → processNpcSave inline lane
    characterName: targetName,
    campaignName,
    context: saveContextFromRow({ targetName, effectiveD20 }),
    bonus,
    logEntry: vi.fn(),
    setPopupHtml: vi.fn(),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
  addEntryLogs.length = 0;
});

describe('MA-1997 live-lane: Frightened now lands on the failed save (was FAIL(a) zero-grant)', () => {
  it('failed save (raw +0, nat 6 < DC 22): frightened applied + grant log + FP tracked te + merged clock, zero damage', async () => {
    const TARGET = 'Bandit 1';
    const { saveSuccess } = await rollNpcInline({ targetName: TARGET, effectiveD20: 6, bonus: 0 });
    expect(saveSuccess).toBe(false);

    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['frightened']);
    expect(addEntryLogs.some(e => e.type === 'condition' && e.action === 'applied' && e.condition === 'Frightened' && e.sourceName === SMAUG_NAME)).toBe(true);

    const tes = runtimeStore['campaign.targetEffects'] || [];
    // Exact finite+marker envelope (2026-11-29 duration-law reversion):
    // authored minutes + until:'combat' on the te, NO rounds byte.
    expect(tes).toEqual([{
      target: TARGET, effect: 'frightful_presence', source: SMAUG_NAME, dc: 22, condition: 'frightened',
      saveType: 'Wisdom', duration: '1_minute', autoSuccessMinutes: 1, until: 'combat',
    }]);
    // ONE merged owner-law clock — FINITE 10 rounds (authored 1 minute at
    // 1 round = 6 seconds) + until:'combat'; its legs strip te + Frightened
    // then grant the 24h immunity ("or the effect ends").
    expect(addExpiration).toHaveBeenCalledTimes(1);
    expect(addExpiration.mock.calls[0][0]).toEqual({
      attackerName: SMAUG_NAME, targetName: TARGET, campaignName,
      rounds: 10, until: 'combat',
      effects: [
        { type: 'remove_target_effect', effectKey: 'frightful_presence', source: SMAUG_NAME, target: TARGET },
        { type: 'condition', condition: 'frightened' },
        { type: 'frightful_presence_immunity_grant' },
      ],
    });
    expect(addEntryLogs.some(e => e.automationType === 'frightful_presence_tracked')).toBe(true);
    // success-immunity must NOT fire on the fail face
    expect(tes.some(te => te.effect === 'frightful_presence_immunity')).toBe(false);
    expect(addEntryLogs.some(e => e.automationType === 'frightful_presence_immunity_granted')).toBe(false);
  });

  it('successful save (+21 rig, MA-211/§163 deterministic face): zero grant, frightful_presence_immunity te 24h=14400 rounds + until:longRest day-scale class, no FP track', async () => {
    const { saveSuccess } = await rollNpcInline({ targetName: 'Bandit 2', effectiveD20: 19, bonus: 21 });
    expect(saveSuccess).toBe(true);

    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(runtimeStore['Bandit 2.activeConditions']).toBeUndefined();
    const tes = runtimeStore['campaign.targetEffects'] || [];
    expect(tes).toHaveLength(1);
    expect(tes[0]).toMatchObject({
      target: 'Bandit 2', effect: 'frightful_presence_immunity', source: SMAUG_NAME,
      duration: '24_hours', rounds: 14400, until: 'longRest',
    });
    // ONE clock: the row's duration_minutes:1440 (24 h) at the law rate ⇒
    // 14400 rounds + the REAL ladder classifier's until:'longRest' verdict
    // (AGENTS.md 2026-11-29 — long rest only; never initiative/short rest).
    expect(addExpiration).toHaveBeenCalledTimes(1);
    expect(addExpiration.mock.calls[0][0]).toMatchObject({
      attackerName: SMAUG_NAME, targetName: 'Bandit 2', campaignName,
      rounds: 14400, until: 'longRest',
      effects: [{ type: 'remove_target_effect', effectKey: 'frightful_presence_immunity', source: SMAUG_NAME, target: 'Bandit 2' }],
    });
    expect(addEntryLogs.some(e => e.automationType === 'frightful_presence_immunity_granted')).toBe(true);
    expect(addEntryLogs.some(e => e.automationType === 'frightful_presence_tracked')).toBe(false);
  });
});

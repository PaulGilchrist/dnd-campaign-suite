// @maintained-by-ai 2026-11-26
// MA-2026: Tiamat "Frightful Presence" — exact MA-1997 (Smaug) twin. FP save
// row (by-name anchor) authored ONLY conditions:["frightened"] + save_dc/
// save_type: the DC 26 Wisdom save adjudicated honestly on the live EB-NPC
// inline lane (chip armed, Bandit 1 raw WIS +0 rolled, failure stamped on the
// log) but extractConditionsFromSaveEffect (Helpers) is save_effect-scoped
// with ZERO description fallback and plain action.conditions is NOT a save-lane
// producer (MA-1927/§346) → applyDamagelessSaveConditions early-returned and
// Frightened NEVER landed = FAIL(a).
// DATA fix: save_effect:"…Frightened…" (canonical word §346/§52) + the MA-1577
// adult-blue-dracolich FP service shape (OBJECT success_immunity + repeat_save
// between save_type and save_effect — booleans kill it, MA-0147), byte-mirroring
// the MA-1997 Smaug twin (save_effect clause differs: Tiamat row reads "has the
// Frightened condition"). RAW anchor (row description): repeat save at the end
// of each turn + 24h immunity stated; 1-minute duration = the frightful_presence
// ladder clock at the owner-law rate (finite 10 rounds + until:combat marker,
// same as Smaug). dc_success stays ABSENT — damageless
// row, half-default never computes damage (§63 moot, zero hp_change live-verified).
// Ownership (per saveProcessing.frightful-presence.test.js map): generic FP
// machinery — extractor, Smaug row bytes, dracolich merged-clock legs — lives in
// the twins (ma1997-smaug) and the MA-0048 file. This file pins ONLY the
// Tiamat-specific row: one disk fingerprint (DC 26 wording + Tiamat save_effect
// bytes + service shape), the higher-DC success/fail faces on the live NPC
// inline lane, and the refusal gate against the Tiamat-named te.
// Extractor unit echo folded per MA-1997 retirement rationale: the save_effect
// bytes are pinned verbatim below, the extraction→grant seam runs end-to-end
// through saveContextFromRow in the live fail-face test, and the generic
// word-scan + empty/absent arms are stronger-owned by
// saveProcessing.ma1392-vengeful-glare-frightened-only.test.js and
// saveProcessing.ma2013-sun-wukong-locking-word.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

import { extractConditionsFromSaveEffect, gazeImmunityActive } from '../../components/encounter/MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const TIAMAT = monsters.find((m) => m.index === 'tiamat');
const FP = TIAMAT.actions.find((a) => a.name === 'Frightful Presence');

describe('MA-2026 disk fingerprint: Tiamat Frightful Presence save_effect + FP service shape authored', () => {
  it('row bytes: DC 26 WIS control-only core + canonical FP clause + MA-1577 service shape (objects, not booleans, MA-0147) — Smaug twin mirror', () => {
    expect(TIAMAT.name).toBe('Tiamat');
    expect(FP.name).toBe('Frightful Presence');
    expect(FP.save_dc).toBe(26);
    expect(FP.save_type).toBe('Wisdom');
    expect(FP.conditions).toEqual(['frightened']); // pre-existing byte kept (inert on the save lane, MA-1927)
    expect(FP.description).toContain('immune to Tiamat\'s Frightful Presence for 24 hours');

    expect(FP.save_effect).toBe('The target has the Frightened condition. The effect lasts for 1 minute. A creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. Successful creatures are immune to this effect for the next 24 hours. This effect deals no damage.');

    expect(FP.success_immunity).toEqual({ effect: 'frightful_presence_immunity', duration: '24_hours', duration_minutes: 1440 });
    expect(FP.repeat_save).toEqual({ condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 });
    const keys = Object.keys(FP);
    expect(keys.indexOf('success_immunity')).toBeGreaterThan(keys.indexOf('save_type'));
    expect(keys.indexOf('repeat_save')).toBeLessThan(keys.indexOf('save_effect'));
    expect(FP.dc_success).toBeUndefined(); // damageless row — half-default never pays damage (§63 moot)
  });
});

// ── Live-lane grant path: processSaveRoll NPC inline branch (useNpcPath =
// !targetIsPlayer) driven from the disk row's own bytes — the exact seam the
// fixed DC 26 chip press adjudicates on. Harness mirrors MA-1997
// saveProcessing.ma1997-smaug-frightful-presence.test.js.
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
  loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Tiamat 1' }),
  getCurrentCombatRound: () => 1,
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

const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    // Lane C (2026-11-29): mirrors of the real pure ladder exports
    // (expirationQueue.js re-exports ./durationLadder.js) — this suite owns
    // the addExpiration bytes; the exhaustive ladder proof lives in
    // expirationQueue.test.js.
    sweepClassForRounds: (rounds) => {
        if (!Number.isFinite(rounds)) return undefined;
        if (rounds < 10) return undefined;
        if (rounds < 600) return 'combat';
        if (rounds < 14400) return 'rest';
        return 'longRest';
    },
    sweepClassEarlyEndCopy: (until) => {
        if (until === 'combat') return 'a new combat or a rest ends it earlier';
        if (until === 'rest') return 'a rest ends it earlier';
        if (until === 'longRest') return 'a long rest ends it earlier';
        return null;
    },
  addExpiration: (...args) => addExpiration(...args),
}));

import { processSaveRoll } from './saveProcessing.js';

const campaignName = 'test-campaign';
const TIAMAT_NAME = 'Tiamat 1';
const TARGET = 'Bandit 1';

function saveContextFromRow({ targetName, effectiveD20 }) {
  return {
    attackerName: TIAMAT_NAME,
    targetName,
    actionName: FP.name,
    saveDc: FP.save_dc,
    saveType: FP.save_type,
    dcSuccess: 'half', // untouched default transport (row authors no dc_success)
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

describe('MA-2026 live-lane: Frightened now lands on the failed save (was FAIL(a) zero-grant)', () => {
  it('failed save (raw +0, nat 14 < DC 26): frightened applied + grant log + FP tracked te + merged clock, zero damage', async () => {
    const { saveSuccess } = await rollNpcInline({ targetName: TARGET, effectiveD20: 14, bonus: 0 });
    expect(saveSuccess).toBe(false);

    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['frightened']);
    expect(addEntryLogs.some(e => e.type === 'condition' && e.action === 'applied' && e.condition === 'Frightened' && e.sourceName === TIAMAT_NAME)).toBe(true);

    const tes = runtimeStore['campaign.targetEffects'] || [];
    // Exact finite+marker envelope (2026-11-29 duration-law reversion):
    // authored minutes + until:'combat' on the te, NO rounds byte.
    expect(tes).toEqual([{
      target: TARGET, effect: 'frightful_presence', source: TIAMAT_NAME, dc: 26, condition: 'frightened',
      saveType: 'Wisdom', duration: '1_minute', autoSuccessMinutes: 1, until: 'combat',
    }]);
    expect(addExpiration).toHaveBeenCalledTimes(1);
    expect(addExpiration.mock.calls[0][0]).toEqual({
      attackerName: TIAMAT_NAME, targetName: TARGET, campaignName,
      rounds: 10, until: 'combat',
      effects: [
        { type: 'remove_target_effect', effectKey: 'frightful_presence', source: TIAMAT_NAME, target: TARGET },
        { type: 'condition', condition: 'frightened' },
        { type: 'frightful_presence_immunity_grant' },
      ],
    });
    expect(addEntryLogs.some(e => e.automationType === 'frightful_presence_tracked')).toBe(true);
    // success-immunity must NOT fire on the fail face
    expect(tes.some(te => te.effect === 'frightful_presence_immunity')).toBe(false);
    expect(addEntryLogs.some(e => e.automationType === 'frightful_presence_immunity_granted')).toBe(false);
  });

  it('successful save (+21 rig, MA-1997 success-face twin, nat 19+21=40 ≥ DC 26): zero grant, frightful_presence_immunity te 24h=14400 rounds + until:longRest day-scale class, no FP track', async () => {
    const { saveSuccess } = await rollNpcInline({ targetName: 'Bandit 2', effectiveD20: 19, bonus: 21 });
    expect(saveSuccess).toBe(true);

    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(runtimeStore['Bandit 2.activeConditions']).toBeUndefined();
    const tes = runtimeStore['campaign.targetEffects'] || [];
    expect(tes).toEqual([expect.objectContaining({
      target: 'Bandit 2', effect: 'frightful_presence_immunity', source: TIAMAT_NAME, duration: '24_hours', rounds: 14400, until: 'longRest',
    })]);
    expect(addExpiration).toHaveBeenCalledTimes(1);
    expect(addExpiration.mock.calls[0][0].rounds).toBe(14400);
    // Disk row success_immunity authors duration_minutes:1440 (24 h) ⇒ the
    // save-granted-immunity ladder class is until:'longRest' (AGENTS.md
    // 2026-11-29 — long rest only; never initiative/short rest).
    expect(addExpiration.mock.calls[0][0].until).toBe('longRest');
    expect(addEntryLogs.some(e => e.automationType === 'frightful_presence_immunity_granted')).toBe(true);
    expect(addEntryLogs.some(e => e.automationType === 'frightful_presence_tracked')).toBe(false);
  });

  it('refused-on-immune gate (MA-0030 lane): re-fire vs Tiamat-named immunity te refuses', () => {
    const immunityTe = { target: TARGET, effect: 'frightful_presence_immunity', source: TIAMAT_NAME };
    // chip press short-circuits via this gate before processSaveRoll on the live lane
    expect(gazeImmunityActive({ action: FP, target: { name: TARGET }, monsterName: TIAMAT_NAME, targetEffects: [immunityTe] })).toEqual(
      expect.objectContaining({ effect: 'frightful_presence_immunity', durationMinutes: 1440 }));
    // absent-te fires arm folded (pass #509 rec, fix#277 echo-class): the old
    // targetEffects:[]→null re-pin is pure parser-input echo of the owner empty-arm
    // truth-table MonsterCardHelpers.gaze-immunity.test.js:48 — same parse exit
    // regardless of row. Live gate-open coverage is this lane's own success-face
    // press above (no immunity seeded, immunity te granted there).
  });
});

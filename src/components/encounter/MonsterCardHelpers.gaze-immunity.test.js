// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0030 regression: Abominable Yeti Chilling Gaze — authored success
// immunity ("Success: immune to this yeti's Chilling Gaze for 1 hour"). A
// target carrying the gaze_immunity te sourced from this monster must refuse
// the row click (popup + chilling_gaze_refused (immunity) log, zero save
// prompt). Rows without the clause are byte-inert (null).
//
// Lane canon — this file OWNS the success-immunity parse / gate / refusal truth
// table, so do not re-pin these elsewhere as "duplicates":
//   • Sole monsters.json lock of the Abominable Yeti success_immunity bytes +
//     the parse exit (yeti-chilling-gaze-dc-success.test.js locks plain Yeti;
//     saveProcessing.chilling-gaze-immunity.test.js mirrors the live grant seam
//     off real disk rows and defers its null arms to the parse exit here).
//   • gazeImmunityActive miss-cause truth table — FP siblings (smaug/tiamat)
//     fold their absent-te arms into the armed leg owned here; only the Smaug
//     twin pins the armed leg for its own distinct disk FP row (the Tiamat
//     mirror was retired as byte-identical — Tiamat's armed-leg gate defers
//     to the ma1997-smaug file).
//   • buildGazeImmunityRefusalLog zero-spend wording (only lane).
// gaze_immunity registry lookup is cite-skipped: targetEffectDefinitions.test.js
// shape+lookup-loops every definition. Consumer click-path echoes
// (MonsterCardModal + FP twins) live in their own files.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseSuccessImmunity, gazeImmunityActive, buildGazeImmunityRefusalLog } from './MonsterCardHelpers.js';
import monsters from '../../../public/data/monsters.json';

const YETI = 'Abominable Yeti 1';
const TARGET = 'AberrantSorcerer';

const yetiActions = monsters.find(m => m.name === 'Abominable Yeti').actions;
const gazeRow = yetiActions.find(a => a.name === 'Chilling Gaze');
const coldBreathRow = yetiActions.find(a => a.name.startsWith('Cold Breath'));

const immunityTe = { target: TARGET, effect: 'gaze_immunity', source: YETI, duration: '1_hour' };
const gate = (over = {}) => gazeImmunityActive({
  action: gazeRow, target: { name: TARGET }, monsterName: YETI, targetEffects: [immunityTe], ...over,
});

describe('MA-0030 authored success_immunity parsing', () => {
  let errSpy;
  afterEach(() => errSpy?.mockRestore()); // restore even on failure — no spy leak into later tests
  it('Abominable Yeti Chilling Gaze row (sole JSON lock) → { effect, duration, durationMinutes }; clause-less/empty rows are byte-inert null', () => {
    expect(parseSuccessImmunity(gazeRow)).toEqual({ effect: 'gaze_immunity', duration: '1_hour', durationMinutes: 60 });
    expect(parseSuccessImmunity(coldBreathRow)).toBeNull();
    expect(parseSuccessImmunity({})).toBeNull();
    expect(parseSuccessImmunity(undefined)).toBeNull();
  });

  // OWNER-LAW no-fallback guard (fix#26 idiom): the immunity duration drives
  // the enforcement clock, so a row MUST author a finite duration_minutes AND
  // a string duration label. The retired `|| 60` / `|| '1_hour'` defaults
  // fabricated an immunity + clock + display label nobody wrote; the 2026-11-29
  // disk census (all 9 monsters.json success_immunity rows author both) makes
  // these throws unreachable from live data — they exist to REFUSE a data hole
  // loudly rather than silently invent a default.
  it('no-fallback guard: a row missing a finite duration_minutes OR a string duration label throws LOUD — never a fabricated immunity/label default', () => {
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // duration_minutes must be a finite authored count (drives the rounds clock).
    for (const bad of [undefined, null, '60 minutes', NaN, {}]) {
      expect(() => parseSuccessImmunity({ success_immunity: { effect: 'x', duration_minutes: bad, duration: '1_hour' } }))
        .toThrow('authored finite duration_minutes');
    }
    // duration label must be an authored non-empty string (display only).
    for (const bad of [undefined, null, '', 60, {}]) {
      expect(() => parseSuccessImmunity({ success_immunity: { effect: 'x', duration_minutes: 60, duration: bad } }))
        .toThrow('authored string duration label');
    }
    // Every refused row logs loudly — 5+5 refusals, one console.error each.
    expect(errSpy).toHaveBeenCalledTimes(10);
  });
});

describe('MA-0030 gaze-immunity row-click gate truth table', () => {
  it('armed match (target+effect+source) returns the parsed immunity; every single-cause miss is null', () => {
    expect(gate()).toEqual({ effect: 'gaze_immunity', duration: '1_hour', durationMinutes: 60 });
    expect(gate({ targetEffects: [{ ...immunityTe, source: 'Abominable Yeti 2' }] })).toBeNull();
    expect(gate({ targetEffects: [{ ...immunityTe, target: 'Other 1' }] })).toBeNull();
    expect(gate({ targetEffects: [{ ...immunityTe, effect: 'frightful_presence_immunity' }] })).toBeNull();
    expect(gate({ target: null })).toBeNull();
    expect(gate({ targetEffects: [] })).toBeNull();
    expect(gate({ action: coldBreathRow })).toBeNull();
  });
});

describe('MA-0030 gaze-immunity refusal log', () => {
  it('chilling_gaze_refused (immunity) zero-spend wording; slug fallback when actionName is missing', () => {
    const log = buildGazeImmunityRefusalLog({ monsterName: YETI, actionName: gazeRow.name, targetName: TARGET });
    expect(log.automationType).toBe('chilling_gaze_refused (immunity)');
    expect(log.characterName).toBe(YETI);
    expect(log.abilityName).toBe('Chilling Gaze');
    expect(log.targetName).toBe(TARGET);
    expect(log.description).toBe("AberrantSorcerer is immune to Abominable Yeti 1's Chilling Gaze (save-granted immunity) — no save rolled, no damage, nothing spent.");
    expect(buildGazeImmunityRefusalLog({ monsterName: YETI, targetName: TARGET }).automationType).toBe('action_refused (immunity)');
  });
});

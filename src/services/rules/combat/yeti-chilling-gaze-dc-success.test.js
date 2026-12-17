// @maintained-by-ai 2026-12-11
// MA-1739: Yeti "Chilling Gaze" (DC 13 CON, 30 feet, 5 (2d4) Cold + Paralyzed
// on fail) RAW pays NOTHING on success — "Success: The target is immune to the
// Chilling Gaze of all yetis (but not abominable yetis) for 1 hour." dc_success
// was ABSENT → resolveBlockSaveDcSuccess defaulted 'half' (MV-20 half-default
// leak, §63 family MA-0481/MA-0622/MA-0781): live successful CON saves still
// paid floor(2d4/2)=2 Cold. DATA fix: dc_success:"none" after save_type +
// MA-0030 success_immunity block (Abominable Yeti byte-twin) riding the
// generic seams — buildAbilitySaveRollContext passthrough →
// saveProcessing.grantSuccessImmunity (te gaze_immunity, finite rounds +
// until-marker clock) → refusal gate gazeImmunityActive.
// Fold canon #1215 (last family member): ONE disk-row data-lock test + ONE
// seam test, dc_success WIRED FROM DISK (#1086 byte order verified against
// disk, not assumed: name, description, save_dc, save_type, dc_success,
// range, success_immunity, save_effect). This file is the ONLY monsters.json lock of
// plain Yeti (index 'yeti'). Lane map: MonsterCardHelpers.gaze-immunity.
// test.js owns the Abominable Yeti twin's parse exit + gate/refusal truth
// tables; saveProcessing.chilling-gaze-immunity.test.js mirrors the twin's
// live grant seam off real disk rows; generic half/none arithmetic is owned
// verbatim by applyDamage.helpers.test.js (describes 'computeDamageAfterSave'
// and 'computeDamageAfterEvasion' — cited by NAME, never by line numbers).
import { describe, it, expect } from 'vitest';
import { computeDamageAfterEvasion, computeDamageAfterSave } from './applyDamage.js';
import monsters from '../../../../public/data/monsters.json';

const yeti = () => monsters.find(m => m.index === 'yeti');
const gaze = () => yeti().actions.find(a => a.name === 'Chilling Gaze');

describe('MA-1739 Yeti Chilling Gaze: honest dc_success canon on disk', () => {
  it('disk row locks DC 13 CON 30-foot block-save with dc_success "none" after save_type (#1086 golden bytes) — RAW success prose pays ZERO, immunity only, and the MA-0030 success_immunity block is the gaze_immunity 1-hour object', () => {
    const row = gaze();
    expect(row.name).toBe('Chilling Gaze');
    expect(row.save_dc).toBe(13);
    expect(row.save_type).toBe('Constitution');
    expect(row.range).toBe('30 feet');
    // Positive prose anchors first: fail pays 5 (2d4) Cold + Paralyzed;
    // the ONLY success clause is 1-hour gaze immunity — ZERO damage.
    expect(row.description).toMatch(/Failure: 5 \(2d4\) Cold damage, and the target has the Paralyzed condition/);
    expect(row.description).toMatch(/immune to the Chilling Gaze of all yetis \(but not abominable yetis\) for 1 hour/i);
    // Negative: no half-on-success clause anywhere on the row to contradict it.
    expect(row.description).not.toMatch(/half/i);
    expect(row.save_effect).not.toMatch(/half/i);
    // MA-0030 byte-shape: dc_success authored immediately after save_type
    // (Abominable Yeti byte-twin placement). Verified convention: every
    // authored dc_success row (Yeti, Abominable Yeti, Adult Blue Dracolich)
    // complies; rows without the clause are byte-inert.
    const keys = Object.keys(row);
    expect(row.dc_success).toBe('none');
    expect(keys.indexOf('dc_success')).toBe(keys.indexOf('save_type') + 1);
    // MA-0030 success_immunity rides the same row (object, MA-0147 canon)
    // and parses into the grant seam's { effect, duration, durationMinutes }.
    expect(row.success_immunity).toEqual({
      effect: 'gaze_immunity',
      duration: '1_hour',
      duration_minutes: 60
    });
    // parseSuccessImmunity(row) round-trip re-pin dropped (pass #509 rec,
    // fix#277 echo-class): with all clause bytes explicit it re-states the
    // literal above through the parser's sole no-default exit — zero
    // production signal. Parse exits owner-pinned once at
    // MonsterCardHelpers.gaze-immunity.test.js describe 'MA-0030 authored
    // success_immunity parsing' (explicit-bytes twin row + duration/default +
    // null arms); the bytes are live-consumed at the grant seam by
    // saveProcessing.chilling-gaze-immunity.test.js, which imports real disk
    // rows (fix#1362) through processSaveRoll.
  });
});

describe('MA-1739 save seam wired from disk: full on fail, ZERO on success — never half', () => {
  it('disk dc_success wired live through the real pure resolvers: raw 5 (2d4) pays full on fail, zero on success — never half (#1187 falsifier: regress disk dc_success to "half" pays floor(5/2)=2 on success, the exact pre-fix leak stamp, failing the zero legs; evasion inactive falls through to the save resolver)', () => {
    const dcSuccess = gaze().dc_success;
    expect(computeDamageAfterSave(5, false, dcSuccess)).toBe(5);
    expect(computeDamageAfterSave(5, true, dcSuccess)).toBe(0);
    expect(computeDamageAfterEvasion(5, false, dcSuccess, false)).toBe(5);
    expect(computeDamageAfterEvasion(5, true, dcSuccess, false)).toBe(0);
    // The falsifier is embedded: if the disk row ever regresses to 'half'
    // (or the upstream `?? 'half'` undefined-default leak is re-armed), the
    // success legs pay floor(5/2)=2 — the exact Cold damage live successful
    // saves leaked pre-MA-1739 — and fail here. Generic half/none arithmetic
    // is owned verbatim by applyDamage.helpers.test.js; not re-stamped here.
  });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// MA-2026: Tiamat "Frightful Presence" — the MA-1997 (Smaug) twin's DISK
// FINGERPRINT only. The FP save row was authored with ONLY conditions:
// ["frightened"] + save_dc/save_type, and extractConditionsFromSaveEffect
// (MonsterCardHelpers, save_effect-scoped, ZERO description fallback — plain
// action.conditions is NOT a save-lane producer, MA-1927/§346) found nothing
// → Frightened NEVER landed = FAIL(a). The DATA fix pinned here: DC 26 WIS +
// save_effect:"…The target has the Frightened condition…" (Tiamat's OWN
// wording — distinct from Smaug's "becomes Frightened") + the MA-1577 FP
// service shape (OBJECT success_immunity + repeat_save — booleans kill it,
// MA-0147); dc_success stays ABSENT (damageless row, half-default never pays
// damage, §63 moot).
// Ownership (2026-12-13 trim, per the MA-0048 lane map + the same-day
// ma1997-smaug pass): the live NPC-inline fail/success faces and the
// armed-leg gate are OWNED BY saveProcessing.ma1997-smaug-frightful-presence
// .test.js — they execute the IDENTICAL code paths off this row (DC/name are
// plain numbers/strings through processNpcSave; the save_effect wording never
// reaches processSaveRoll — only the extracted array, which both rows share;
// gazeImmunityActive consumes only success_immunity, byte-identical across
// the two rows). This file keeps ONLY what is uniquely Tiamat's: the disk
// bytes (DC 26 + its own save_effect wording + service shape) and the
// extractor's verdict on THAT wording — the one-line guard that the FAIL(a)
// fix's data actually arms the save lane. Generic extractor arms live in
// ma1392 (word-scan → ['frightened']) + ma2013 (save_effect-less → []); the
// gate truth table in MonsterCardHelpers.gaze-immunity.test.js. Key-order
// asserts dropped per the ma1997 pass rationale (no consumer reads JSON key
// order; the object toEqual pins carry the MA-0147 shape).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

import { extractConditionsFromSaveEffect } from '../../components/encounter/MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const TIAMAT = monsters.find((m) => m.index === 'tiamat');
const FP = TIAMAT.actions.find((a) => a.name === 'Frightful Presence');

describe('MA-2026 disk fingerprint: Tiamat Frightful Presence save_effect + FP service shape authored', () => {
  it('row bytes: DC 26 WIS control-only core + Tiamat save_effect wording + MA-1577 service shape (objects, not booleans, MA-0147) + extractor verdict on the row wording', () => {
    expect(TIAMAT.name).toBe('Tiamat');
    expect(FP.name).toBe('Frightful Presence');
    expect(FP.save_dc).toBe(26);
    expect(FP.save_type).toBe('Wisdom');
    expect(FP.conditions).toEqual(['frightened']); // pre-existing byte kept (inert on the save lane, MA-1927)
    expect(FP.description).toContain('immune to Tiamat\'s Frightful Presence for 24 hours');

    expect(FP.save_effect).toBe('The target has the Frightened condition. The effect lasts for 1 minute. A creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. Successful creatures are immune to this effect for the next 24 hours. This effect deals no damage.');

    expect(FP.success_immunity).toEqual({ effect: 'frightful_presence_immunity', duration: '24_hours', duration_minutes: 1440 });
    expect(FP.repeat_save).toEqual({ condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 });
    expect(FP.dc_success).toBeUndefined(); // damageless row — half-default never pays damage (§63 moot)

    // The FAIL(a) seam on THIS row's own wording: the extractor must find
    // 'frightened' in the exact save_effect bytes pinned above (the live
    // fail face is owned by the ma1997-smaug twin — identical code path, so
    // this line is the only guard here that the Tiamat data arms the lane).
    expect(extractConditionsFromSaveEffect(FP.save_effect)).toEqual(['frightened']);
  });
});
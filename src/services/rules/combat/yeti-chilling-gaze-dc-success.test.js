// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1739: Yeti "Chilling Gaze" (DC 13 CON, 30 feet, fail 5 (2d4) Cold +
// Paralyzed) pays NOTHING on success RAW — "Success: The target is immune to
// the Chilling Gaze of all yetis (but not abominable yetis) for 1 hour."
// dc_success was ABSENT → resolveBlockSaveDcSuccess defaulted 'half' (MV-20
// half-default leak, §63 family MA-0481/MA-0622/MA-0781): live successful CON
// saves still paid floor(2d4/2)=2 Cold. DATA fix: dc_success:"none" after
// save_type + MA-0030 success_immunity block (Abominable Yeti byte-twin).
// ONE consolidated test: the sole monsters.json lock of plain Yeti
// (index 'yeti') — disk bytes (#1086 golden order verified against disk, not
// assumed) AND the real pure resolvers honoring the disk dc_success. Lane map:
// generic half/none arithmetic owned verbatim by applyDamage.helpers.test.js;
// parse exits + gate/refusal truth tables owned by
// MonsterCardHelpers.gaze-immunity.test.js (Abominable Yeti twin); the live
// grant seam off real disk rows owned by
// saveProcessing.chilling-gaze-immunity.test.js (which cites THIS file for the
// real-resolver arithmetic pin — kept here, consolidated into the one test).
import { describe, it, expect } from 'vitest';
import { computeDamageAfterEvasion, computeDamageAfterSave } from './applyDamage.js';
import monsters from '../../../../public/data/monsters.json';

const gaze = () => monsters.find(m => m.index === 'yeti').actions.find(a => a.name === 'Chilling Gaze');

describe('MA-1739 Yeti Chilling Gaze: honest dc_success canon on disk, honored by the real resolvers', () => {
  it('disk locks DC 13 CON 30-foot block-save with dc_success "none" after save_type + the MA-0030 success_immunity gaze_immunity 1-hour object; the real resolvers pay full 5 (2d4) on fail, ZERO on success — never half (#1086 golden bytes; falsifier: disk regressed to "half" or the ?? "half" default re-armed makes the success legs pay floor(5/2)=2, the exact pre-MA-1739 leak stamp)', () => {
    const row = gaze();
    // Disk lock (#1086 byte order, verified against disk):
    expect(row.name).toBe('Chilling Gaze');
    expect(row.save_dc).toBe(13);
    expect(row.save_type).toBe('Constitution');
    expect(row.range).toBe('30 feet');
    // Positive prose anchors: fail pays 5 (2d4) Cold + Paralyzed; the ONLY
    // success clause is 1-hour gaze immunity — ZERO damage.
    expect(row.description).toMatch(/Failure: 5 \(2d4\) Cold damage, and the target has the Paralyzed condition/);
    expect(row.description).toMatch(/immune to the Chilling Gaze of all yetis \(but not abominable yetis\) for 1 hour/i);
    // Negative: no half-on-success clause anywhere on the row to contradict the none.
    expect(row.description).not.toMatch(/half/i);
    expect(row.save_effect).not.toMatch(/half/i);
    // MA-0030 byte-shape: dc_success authored immediately after save_type
    // (Abominable Yeti byte-twin placement; same convention pinned for the
    // family rows by dc-success-half-leak-family.test.js).
    const keys = Object.keys(row);
    expect(row.dc_success).toBe('none');
    expect(keys.indexOf('dc_success')).toBe(keys.indexOf('save_type') + 1);
    // MA-0030 success_immunity rides the same row (object, MA-0147 canon).
    // Parse exits are owned once at MonsterCardHelpers.gaze-immunity.test.js
    // (explicit-bytes twin row + duration/default + null arms) — not re-pinned
    // here; the bytes are live-consumed at the grant seam by
    // saveProcessing.chilling-gaze-immunity.test.js.
    expect(row.success_immunity).toEqual({
      effect: 'gaze_immunity',
      duration: '1_hour',
      duration_minutes: 60
    });
    // The disk dc_success wired live through the REAL pure resolvers: full
    // 5 (2d4) on fail, zero on success. Evasion inactive falls through to the
    // save resolver.
    const dcSuccess = row.dc_success;
    expect(computeDamageAfterSave(5, false, dcSuccess)).toBe(5);
    expect(computeDamageAfterSave(5, true, dcSuccess)).toBe(0);
    expect(computeDamageAfterEvasion(5, false, dcSuccess, false)).toBe(5);
    expect(computeDamageAfterEvasion(5, true, dcSuccess, false)).toBe(0);
  });
});

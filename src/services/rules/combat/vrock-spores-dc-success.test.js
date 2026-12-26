// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1673/MA-1674/MA-1689: honest dc_success "none" canon for three block-save rows —
// Vrock "Spores" (DC 15 CON, 20-ft Emanation, 1d10 Poison, Poisoned fail-only),
// Vrock "Stunning Scream" (DC 15 CON, 20-ft Emanation, 3d6 Thunder + Stunned
// fail-only, 1/Day), Water Elemental "Whelm" (DC 15 STR, shapeless → single-target
// block-save lane, 4d8 + 4 Bludgeoning + Grappled/Restrained fail-only). RAW: a
// successful save pays ZERO damage and gains NO condition — none of these rows
// carries a half-on-success clause. dc_success was ABSENT → resolveBlockSaveDcSuccess
// (`action.dc_success ?? 'half'`, MonsterCardModal.jsx) armed the MV-20 half-default
// (family MA-0481/MA-0622/MA-0781): live SUCCESS legs paid half (raws 7→3, 16→8;
// Whelm d20 2 + str mod 19 = 21 ≥ DC 15 paid 23→11). DATA fix: dc_success:"none"
// authored on disk (after save_type for the vrock pair — MA-0781 placement; after
// save_effect for Whelm — MA-0610 byte placement), consumed live at the save seam.
// S79/#1138 AUTHORED damage_type_primary on disk ("Poison"/"Thunder" after
// damage_dice_primary, prose-anchored; Whelm "Bludgeoning" unchanged) — asserted
// below in strongest form.
// THIS LANE owns: the three rows' disk data lock + their disk dc_success consumed
// at the seam (full on fail, ZERO on success). Owned elsewhere (sibling-grep
// verified): generic half/none + evasion arithmetic — applyDamage.helpers.test.js;
// disk-'none' evasion-inactive legs + per-row tri-arm pattern —
// yeti-chilling-gaze-dc-success.test.js / dc-success-half-leak-family.test.js;
// Spores end-to-end (picker + processSaveRoll lanes) —
// SaveAttackAoeModal.ma1673-vrock-spores.test.jsx +
// saveProcessing.ma1673-vrock-spores.test.js; Stunning Scream uses:"1/Day" NaN-gate
// — monsterAbilityUses.vrock-stunning-scream.test.js.
import { describe, it, expect } from 'vitest';
import { computeDamageAfterSave } from './applyDamage.js';
import { extractConditionsFromSaveEffect } from '../../../components/encounter/MonsterCardHelpers.js';
import monsters from '../../../../public/data/monsters.json';

const spores = () => monsters.find(m => m.index === 'vrock').actions.find(a => a.name === 'Spores');
const scream = () => monsters.find(m => m.index === 'vrock').actions.find(a => a.name === 'Stunning Scream');
const whelm = () => monsters.find(m => m.index === 'water-elemental').actions.find(a => a.name === 'Whelm');

describe('MA-1673/1674/1689 honest dc_success "none" on disk for three block-save rows — full on fail, ZERO on success, never half', () => {
  it('disk rows lock the RAW block-save shape (dc_success "none" in documented byte order, no half clause) and the seam pays the authored zero on success (#1187 falsifier: regress or delete disk dc_success → value legs fail and the ?? "half" default pays 3/8/11 on the success faces)', () => {
    // Spores: success clause is "ending the effect on itself on a success" — ZERO damage, Poisoned fail-only.
    const s = spores();
    expect(s.name).toBe('Spores');
    expect(s.save_dc).toBe(15);
    expect(s.save_type).toBe('Constitution');
    expect(s.range).toBe('20-foot Emanation'); // MA-0590 routes the emanation range byte to the picker
    expect(s.damage_dice_primary).toBe('1d10');
    expect(s.damage_type_primary).toBe('Poison'); // S79/#1138 authored on disk (prose anchor: "takes 5 (1d10) Poison damage")
    expect(s.save_effect).toMatch(/ending the effect on itself on a success/i); // picker-facing fail-only clause
    expect(s.description).toMatch(/takes 5 \(1d10\) Poison damage/);
    expect(s.description).not.toMatch(/half/i); // save_effect ⊂ description — one negative covers both fields
    expect(s.dc_success).toBe('none');
    expect(Object.keys(s).indexOf('dc_success')).toBe(Object.keys(s).indexOf('save_type') + 1);
    expect(computeDamageAfterSave(7, true, s.dc_success)).toBe(0); // live-leak raw 7: pre-fix paid 3

    // Stunning Scream: RAW success carries NO success clause — no "Success:" byte at all.
    const c = scream();
    expect(c.name).toBe('Stunning Scream');
    expect(c.save_dc).toBe(15);
    expect(c.save_type).toBe('Constitution');
    expect(c.range).toBe('20-foot Emanation');
    expect(c.damage_dice_primary).toBe('3d6');
    expect(c.damage_type_primary).toBe('Thunder'); // S79/#1138 authored on disk (prose anchor: "Failure: 10 (3d6) Thunder damage")
    expect(c.description).toMatch(/Failure: 10 \(3d6\) Thunder damage/);
    expect(c.save_effect).toMatch(/Stunned condition until the end of the vrock's next turn/i);
    expect(c.description).not.toMatch(/Success:/i);
    expect(c.description).not.toMatch(/half/i);
    expect(c.dc_success).toBe('none');
    expect(Object.keys(c).indexOf('dc_success')).toBe(Object.keys(c).indexOf('save_type') + 1);
    expect(computeDamageAfterSave(16, true, c.dc_success)).toBe(0); // live-leak raw 16: pre-fix paid 8

    // Whelm: RAW success = zero damage, NO grapple; fail face grants Grappled + Restrained (§52).
    const w = whelm();
    expect(w.name).toBe('Whelm');
    expect(w.save_dc).toBe(15);
    expect(w.save_type).toBe('Strength');
    expect(w.damage_dice_primary).toBe('4d8 + 4');
    expect(w.damage_type_primary).toBe('Bludgeoning');
    expect(w.range).toBeUndefined(); // shapeless → single-target block-save lane
    expect(w.description).toMatch(/each creature in the elemental's space/);
    expect(w.save_effect).toMatch(/^Failure:/);
    expect(w.description).not.toMatch(/half/i);
    expect(w.description).not.toMatch(/Success:/i);
    expect(w.dc_success).toBe('none');
    expect(Object.keys(w).indexOf('dc_success')).toBe(Object.keys(w).indexOf('save_effect') + 1); // MA-0610 byte placement
    const conds = extractConditionsFromSaveEffect(w.save_effect).map(cond => String(cond).toLowerCase());
    expect(conds).toEqual(expect.arrayContaining(['grappled', 'restrained']));
    expect(computeDamageAfterSave(23, true, w.dc_success)).toBe(0); // live repro: 2+19=21 ≥ DC 15, pre-fix paid 11
  });
});
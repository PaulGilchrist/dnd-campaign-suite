// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:44:01
// fix#172 family (census test-maintain-bugs.md:1320): the five same-class
// monsters.json rows with NO dedicated per-row lane — Kraken "Swallow",
// Tarrasque "Tail", Pit Fiend "Bite", Dragon Turtle "Tail", Adult Blue
// Dracolich "Wing Attack (Costs 2 Actions)" — carried Failure:-only save
// prose + a damage pool (save-leg formula, MonsterCardHelpers saveChipPlan:
// legacy chips roll damage_dice_primary) with dc_success ABSENT, so the
// MV-20 half default (resolveBlockSaveDcSuccess, MonsterCardModal.jsx:286 ->
// computeDamageAfterSave, applyDamage.js:93) paid half on a RAW success that
// takes NOTHING. DATA fix per row: single-key dc_success:"none" authored
// immediately after save_type (MA-0030 placement — the fix#172 MA-1578
// byte-shape), consumed via computeDamageAfterSave zero-on-success. Each
// parameterized row below pins the disk fingerprint AND wires the row's OWN
// dc_success through the real computeDamageAfterSave (fail pays FULL, success
// pays ZERO, never half); the generic 'none' tri-arm arithmetic itself lives
// verbatim in applyDamage.helpers.test.js:88-104 and is not re-driven here.
// Rider-only rows (Tail x2/Bite x2: saveChipPlan formula null) get the same
// authored key so the picker never fabricates "takes half damage" copy
// (§335 one-fingerprint law); the damage-bearing legs (Kraken Swallow,
// Dracolich Wing) additionally close the real half-payment leak.
// Lanes NOT re-fingerprinted here (cite-skip): Pseudodragon Sting MA-1351,
// Thri-Kreen/Homunculus margins MA-1584/MA-1000, Drow MA-0639, Wight
// MA-1718, Godzilla Nuclear Pulse MA-1916, Satyr variants MA-1436.
// KEPT rows (triage verdicts, owner RAW-discipline — do NOT "fix"):
// Godzilla Nuclear Pulse — description byte "Success: Half damage" = lawful
// half; its dc_success ABSENCE is pinned by the MA-1920 lane
// (monsterRecharge.ma1916-godzilla-atomic-breath.test.js:90), so it is NOT
// re-pinned here. Satyr Fey Melody row-level stays variant-neutral
// (per-variant dc_success none/half authored in the payload — checked below).
import { describe, it, expect } from 'vitest';
import { computeDamageAfterSave } from './applyDamage.js';
import monsters from '../../../../public/data/monsters.json';

const row = (monster, name, section = 'actions') =>
  monsters.find(m => m.name === monster)[section].find(a => a.name === name);

const FIXED = [
  ['Kraken', 'Swallow', 25, 'Dexterity', 'Failure: 23 (3d8 + 10) Piercing damage'],
  ['Tarrasque', 'Tail', 20, 'Strength', 'Failure: knocked prone'],
  ['Pit Fiend', 'Bite', 21, 'Constitution', 'Failure: The target has the Poisoned condition'],
  ['Dragon Turtle', 'Tail', 20, 'Strength', 'Failure: be pushed up to 10 feet away from the dragon turtle and knocked prone.'],
  ['Adult Blue Dracolich', 'Wing Attack (Costs 2 Actions)', 21, 'Dexterity', 'Failure: 14 (2d6 + 7) Bludgeoning damage. The target is also knocked prone.'],
];

describe('fix#172 family: Failure:-only rows authored dc_success "none" (MA-0030 placement) — disk fingerprint + zero-on-success seam', () => {
  it.each(FIXED)('%s "%s": Failure-only prose, none after save_type, no half clause; success pays ZERO through the real helper', (monster, name, dc, saveType, saveEffect) => {
    const a = row(monster, name, monster === 'Adult Blue Dracolich' ? 'legendary_actions' : 'actions');
    expect(a.name).toBe(name);
    expect(a.save_dc).toBe(dc);
    expect(a.save_type).toBe(saveType);
    expect(a.save_effect).toContain(saveEffect);
    // Negative: no half-on-success clause on the row to contradict the none.
    expect(a.save_effect).not.toMatch(/half/i);
    expect(a.description).not.toMatch(/success\s*:/i);
    expect(a.dc_success).toBe('none');
    const keys = Object.keys(a);
    expect(keys.indexOf('dc_success')).toBe(keys.indexOf('save_type') + 1);
    // Seam wiring on the row's OWN authored key: failure pays FULL, success
    // pays ZERO — a regrown half-default paying half would fail the success
    // arm here (floor(10/2) = 5 ≠ 0).
    expect(computeDamageAfterSave(10, false, a.dc_success)).toBe(10);
    expect(computeDamageAfterSave(10, true, a.dc_success)).toBe(0);
  });
});

describe('fix#172 family KEPT rows: lawful half + variant-neutral stay unauthored', () => {
  it('Satyr Revelmaster "Fey Melody": row-level dc_success stays variant-neutral — the variants payload owns none (charming) / half (frightening)', () => {
    const a = row('Satyr Revelmaster', 'Fey Melody');
    expect(a.dc_success).toBeUndefined();
    expect(a.variants.find(v => v.key === 'charming').dc_success).toBe('none');
    expect(a.variants.find(v => v.key === 'frightening').dc_success).toBe('half');
  });

  it('census triage report row: Ancient Gold Dragon "Weakening Breath" stays unauthored (debuff-only te lane MA-0102, no damage pool key — flagged, not self-fixed)', () => {
    const a = row('Ancient Gold Dragon', 'Weakening Breath');
    expect(a.damage_dice_primary).toBeUndefined();
    expect(a.dc_success).toBeUndefined();
  });
});

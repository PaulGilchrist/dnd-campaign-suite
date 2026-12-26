// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0501: Cockatrice Petrifying Bite (DC-11) — transport + dc_success
// adjudication. The attack+save combo rides buildSaveOptions (NPC inline →
// handleNpcSaveDamage) and buildAbilitySaveRollContext (PC prompt →
// saveProcessing). ADJUDICATED: damage rides the ATTACK HIT; the CON save
// gates only the petrify rider → authored dc_success:"full" (MA-0367 mode);
// dc_success:"none" would ZERO the bite on save success
// (computeDamageAfterSave returns 0) — wrong for this row; the half-default
// MV-20 leak is fixed by the same field.
// This file's unique pins: the DC-11 disk-row lock (Lane-B 2026-11-29
// migration — the invented petrified_hours:24 is GONE → indefinite class 5),
// the parseStagedPetrifyClause branch verdicts (incl. the LOUD refusal on
// unmigrated bytes), and the armed {indefinite:true} + dc_success 'full' +
// extractor saveConditions transport through BOTH builders on the real row.
// OWNERS ELSEWHERE (cite-skipped): computeDamageAfterSave full/half/none math
// → applyDamage.save-full.test.js (MA-0367); buildSaveOptions 'half' default →
// MonsterCard.ma1971-wing-defense.test.jsx; DC0 null collapse →
// MonsterAction.ma1071-pincer-staff-dc0-gate.test.jsx; regent DC-14 row lock +
// Talons null shape → cockatrice-regent-bite.test.jsx (MA-0503); staged ladder
// adjudication → cockatricePetrifyService.test.js; picker internals →
// SaveAttackAoeModal.staged-petrify.test.jsx; cone-picker live-press seam +
// Gorgon row lock → gorgon-breath.test.jsx; null-byte transport shape +
// composite-fork predicates → secondary-save-transport.test.js.
// 2026-12-25 pass: strengthened the transport test with the real-row
// save_effect → saveConditions extraction (['petrified','restrained'] — the
// ladder words the extractor word-scan reads; no other file pins them for
// this row). Test count unchanged (3): data-lock / parser-branches /
// dual-builder transport are the minimum non-overlapping set.
import { describe, it, expect, vi } from 'vitest';
import { buildSaveOptions, parseStagedPetrifyClause, buildAbilitySaveRollContext } from './MonsterCardModal.jsx';
import monstersData from '../../../public/data/monsters.json';

const cockatrice = (monstersData.monsters || monstersData).find(m => m.name === 'Cockatrice');
const bite = cockatrice.actions[0];

describe('MA-0501 cockatrice Petrifying Bite transport', () => {
  it('authored data lock: dc_success full + staged_petrify indefinite (class 5) on actions[0]', () => {
    expect(bite.name).toBe('Petrifying Bite');
    expect(bite.attack_bonus).toBe(3);
    expect(bite.save_dc).toBe(11);
    expect(bite.save_type).toBe('Constitution');
    expect(bite.dc_success).toBe('full');
    // Lane-B disk migration (2026-11-29): the invented petrified_hours:24 is
    // GONE — textbook petrification is "until cured" (class 5).
    expect(bite.staged_petrify).toEqual({ indefinite: true });
    expect(bite.damage_dice_primary).toBe('1d4 + 1');
    expect(bite.damage_type_primary).toBe('Piercing');
  });

  it('parseStagedPetrifyClause verdicts: structured-key arm (class-5 indefinite), prose ignored, LOUD-refusal on non-canonical bytes', () => {
    // Lane-B ruling (2026-11-29, supersedes the Policy-T3 combat-verdict and
    // fix#40-B longRest pins): petrification is CLASS 5 — no marker, no clock.
    expect(parseStagedPetrifyClause(bite)).toEqual({ indefinite: true });
    // Structured-only arm (playbook §67): ladder words in save_effect prose
    // fabricate nothing.
    expect(parseStagedPetrifyClause({ name: 'Bite', save_effect: 'Second Failure: Petrified for 24 hours' })).toBeNull();
    expect(parseStagedPetrifyClause(undefined)).toBeNull();
    // No-fallbacks law: an authored-hours row is unmigrated data — refuse
    // LOUD (log + throw), never fabricate a duration or silently default to
    // class 5.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => parseStagedPetrifyClause({ name: 'Bite', staged_petrify: { petrified_hours: 24 } })).toThrow(/indefinite: true/);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('transport arms both seams on the DC-11 row: NPC buildSaveOptions + PC ctx', () => {
    const opts = buildSaveOptions(bite);
    expect(opts.stagedPetrify).toEqual({ indefinite: true });
    // Authored 'full' rides — the 'half' default must NOT mask it (dc_success
    // 'none' would zero the bite on a successful save).
    expect(opts.dcSuccess).toBe('full');
    expect(opts.saveDc).toBe(11);
    // The real row's ladder prose word-scans into the save-condition arm
    // (CONDITIONS list order: petrified before restrained) — nothing else
    // pins these bytes for the cockatrice row.
    expect(opts.saveConditions).toEqual(['petrified', 'restrained']);

    const ctx = buildAbilitySaveRollContext({
      monsterName: 'Cockatrice 1', target: { name: 'Bandit 1' }, spellName: null, action: bite,
      saveType: 'CON', dcSuccess: 'full', saveDamageFormula: '1d4 + 1', saveConditions: [],
      usesGate: null, prerequisite: null, getDamageTypesForAction: () => ['Piercing'],
    });
    // Both ctx bytes are builder-derived from the action (saveDc reads
    // action.save_dc; stagedPetrify is parsed inside the builder).
    expect(ctx.stagedPetrify).toEqual({ indefinite: true });
    expect(ctx.saveDc).toBe(11);
  });
});

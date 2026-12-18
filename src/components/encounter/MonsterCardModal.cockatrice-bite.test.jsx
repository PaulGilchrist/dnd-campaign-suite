// @maintained-by-ai 2026-12-11
// MA-0501: Cockatrice Petrifying Bite transport + dc_success adjudication —
// the attack+save combo rides buildSaveOptions to handleNpcSaveDamage (NPC
// inline) / buildAbilitySaveRollContext to saveProcessing (PC prompt).
// ADJUDICATED: damage rides the ATTACK HIT; the CON save gates only the
// petrify rider → authored dc_success:"full" (MA-0367 mode). dc_success:
// "none" would ZERO the bite on save success (computeDamageAfterSave returns
// 0) — WRONG for this row; half-default MV-20 leak fixed by the same field.
// Trimmed MA-0505: computeDamageAfterSave full/half/none math cite-skipped to
// its owner applyDamage.save-full.test.js (MA-0367); buildSaveOptions 'half'
// default owned by MonsterCard.ma1971-wing-defense.test.jsx; legacy/DC0 nulls
// owned by cockatrice-regent-bite.test.jsx (MA-0503) + ma1071 pincer DC0.
// Consolidated 2026-12-11: the two parseStagedPetrifyClause tests merged into
// one all-branch verdict test (the `{}` loud-refusal case hit the same branch
// as the petrified_hours case); the transport's ctx.dcSuccess assertion
// (a passed-through argument, not builder-derived) dropped. parseStagedPetrify
//Clause arming: the DC-14 regent row's arming assertion was trimmed out of
// cockatrice-regent-bite.test.jsx on 2026-12-11 — it owns the disk-row lock +
// Talons null shape ONLY (same branch/bytes as this file's verdicts test +
// gorgon-breath's live-press seam); the armed {indefinite:true} transport
// through BOTH builders is pinned ONLY here (secondary-save-transport owns
// the null-byte shape; gorgon-breath owns the cone-picker prop seam).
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

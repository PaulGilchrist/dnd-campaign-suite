// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:13:36
// MA-0503: Cockatrice Regent Petrifying Bite — row-unique disk lock ONLY:
// the DC-14 bite row byte-shape (attack +7, 2d8+4 Piercing, dc_success
// "full", staged_petrify indefinite class-5 per the Lane-B 2026-11-29
// migration) plus the byte-inert null shape of the Talons sibling (a real
// action WITHOUT the staged_petrify key parses null — the sibling MA-0501
// file's `undefined` case cannot catch a guard refactor that throws on
// keyless real rows, and keyless rows are the ~250-monster common case).
// Trimmed 2026-12-11: the parseStagedPetrifyClause arming assertion on the
// DC-14 row dropped — same branch/bytes as cockatrice-bite.test.jsx
// 'parseStagedPetrifyClause verdicts' (DC-11 twin, MA-0501) and
// gorgon-breath.test.jsx 'fresh press arms the cone picker' (end-to-end
// arm); the disk bytes it would read are locked below.
// OWNERS ELSEWHERE (describe-name pointers — line-number cites rot; all
// verified against current disk 2026-12-27): staged ladder →
// cockatricePetrifyService.test.js 'MA-0501 cockatricePetrifyService
// staging' (stage-1 Restrained, turn-END Petrified CLASS 5 — lane-B ruling
// 2026-11-29); buildSaveOptions/buildAbilitySaveRollContext transport →
// cockatrice-bite.test.jsx 'transport arms both seams on the DC-11 row'
// (MA-0501); computeDamageAfterSave full/half math → applyDamage.save-full.
// test.js (MA-0367); 'half' default → MonsterCard.ma1971-wing-defense.
// test.jsx ('half-default counterfactual' assertion); DC0 null collapse →
// MonsterAction.ma1071-pincer-staff-dc0-gate.test.jsx 'MA-1071
// save-transport gate' describe.
// 2026-12-27 pass: rows looked up BY NAME (was positional actions[1]/[2] —
// a monsters.json reorder would retarget this lock at the wrong row);
// tautological bite.name assert dropped (the name lookup IS the identity
// pin); Talons gets an explicit existence guard so the null-parse assertion
// can never silently degenerate into the sibling's undefined case. Test
// count unchanged (1) — the minimum non-overlapping set.
import { describe, it, expect } from 'vitest';
import { parseStagedPetrifyClause } from './MonsterCardModal.jsx';
import monstersData from '../../../public/data/monsters.json';

const regent = (monstersData.monsters || monstersData).find(m => m.name === 'Cockatrice Regent');
const bite = regent.actions.find(a => a.name === 'Petrifying Bite');
const talons = regent.actions.find(a => a.name === 'Talons');

describe('MA-0503 cockatrice-regent Petrifying Bite row lock', () => {
  it('authored data lock: dc_success full + staged_petrify indefinite (class 5) on the DC-14 bite; Talons stay parse-inert null', () => {
    expect(bite.attack_bonus).toBe(7);
    expect(bite.save_dc).toBe(14);
    expect(bite.save_type).toBe('Constitution');
    expect(bite.dc_success).toBe('full');
    // Lane-B disk migration (2026-11-29): petrified_hours:24 → indefinite.
    expect(bite.staged_petrify).toEqual({ indefinite: true });
    expect(bite.damage_dice_primary).toBe('2d8 + 4');
    expect(bite.damage_type_primary).toBe('Piercing');
    // The regent's non-save action must stay byte-inert: no staged_petrify
    // key → null, never a fabricated duration (no-fallbacks law). The
    // existence guard keeps this pinned to the REAL keyless row — without
    // it, a Talons rename would make the null verdict vacuous.
    expect(talons).toBeDefined();
    expect(parseStagedPetrifyClause(talons)).toBeNull();
  });
});
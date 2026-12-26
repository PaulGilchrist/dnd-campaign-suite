// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// MA-0503: Cockatrice Regent Petrifying Bite — row-unique disk lock ONLY:
// the actions[1] byte-shape (DC 14, attack +7, 2d8+4 Piercing,
// dc_success:"full", staged_petrify indefinite class-5 per the Lane-B
// 2026-11-29 migration) plus the byte-inert null shape of the Talons sibling
// (a real action WITHOUT the staged_petrify key parses null — the sibling's
// `undefined` case cannot catch a guard refactor that throws on keyless real
// rows, and keyless rows are the ~250-monster common case).
// Trimmed 2026-12-11: the parseStagedPetrifyClause arming assertion on the
// DC-14 row dropped — same branch/bytes as cockatrice-bite.test.jsx:45
// (DC-11 twin, MA-0501) and gorgon-breath.test.jsx 'fresh press arms the
// cone picker' (end-to-end arm);
// the disk bytes it would read are locked above. OWNERS ELSEWHERE (cited):
// staged ladder → cockatricePetrifyService.test.js (stage-1 Restrained,
// turn-END Petrified CLASS 5 — lane-B ruling 2026-11-29); buildSaveOptions/
// buildAbilitySaveRollContext transport → cockatrice-bite.test.jsx (MA-0501);
// computeDamageAfterSave full/half math → applyDamage.save-full.test.js
// (MA-0367); 'half' default → MonsterCard.ma1971-wing-defense.test.jsx:71;
// DC0 null collapse → MonsterAction.ma1071-pincer-staff-dc0-gate.test.jsx:79.
import { describe, it, expect } from 'vitest';
import { parseStagedPetrifyClause } from './MonsterCardModal.jsx';
import monstersData from '../../../public/data/monsters.json';

const regent = (monstersData.monsters || monstersData).find(m => m.name === 'Cockatrice Regent');
const bite = regent.actions[1];
const talons = regent.actions[2];

describe('MA-0503 cockatrice-regent Petrifying Bite row lock', () => {
  it('authored data lock: dc_success full + staged_petrify indefinite (class 5) on actions[1]; Talons stay parse-inert null', () => {
    expect(bite.name).toBe('Petrifying Bite');
    expect(bite.attack_bonus).toBe(7);
    expect(bite.save_dc).toBe(14);
    expect(bite.save_type).toBe('Constitution');
    expect(bite.dc_success).toBe('full');
    // Lane-B disk migration (2026-11-29): petrified_hours:24 → indefinite.
    expect(bite.staged_petrify).toEqual({ indefinite: true });
    expect(bite.damage_dice_primary).toBe('2d8 + 4');
    expect(bite.damage_type_primary).toBe('Piercing');
    // The regent's non-save action must stay byte-inert: no staged_petrify
    // key → null, never a fabricated duration (no-fallbacks law).
    expect(parseStagedPetrifyClause(talons)).toBeNull();
  });
});
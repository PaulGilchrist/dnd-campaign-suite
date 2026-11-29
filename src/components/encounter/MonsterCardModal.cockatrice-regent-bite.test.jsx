// @maintained-by-ai 2026-10-18
// MA-0503: Cockatrice Regent Petrifying Bite — row-unique lock ONLY (the fewest
// tests that still guard this disk row): actions[1] byte-shape (DC 14, attack +7,
// 2d8+4 Piercing, dc_success:"full" + staged_petrify indefinite class-5 byte)
// and
// parseStagedPetrifyClause arming generically on the DC-14 row's structured key,
// with the talons legacy-null (no key, no save_dc) cited by cockatrice-bite.test.jsx:12.
// Trimmed per #584: buildSaveOptions/buildAbilitySaveRollContext transport is generic
// — owned by cockatrice-bite.test.jsx (DC-11 twin, MA-0501); computeDamageAfterSave
// full/half math owned by applyDamage.save-full.test.js (MA-0367 :10-19); 'half'
// default owned by MonsterCard.ma1971-wing-defense.test.jsx:71; saveType 'con' map
// + clauseless dcSuccess null owned by ma1578-tarrasque-swallow:127 /
// ma1071-pincer DC0 gate:82. Staged ladder owned by cockatricePetrifyService.test.js
// (stage-1 Restrained-only, turn-END Petrified CLASS 5 — no clock, no marker,
// lane-B ruling 2026-11-29 flip of the retired combat-scoped 14400-round leg),
// :284-:331 DC-15 Gorgon twin proves row-dc is a pass-through parameter —
// DC-14 rides the same seam, no regent-specific ladder behavior).
import { describe, it, expect } from 'vitest';
import { parseStagedPetrifyClause } from './MonsterCardModal.jsx';
import monstersData from '../../../public/data/monsters.json';

const regent = (monstersData.monsters || monstersData).find(m => m.name === 'Cockatrice Regent');
const bite = regent.actions[1];
const talons = regent.actions[2];

describe('MA-0503 cockatrice-regent Petrifying Bite row lock', () => {
  it('authored data lock: dc_success full + staged_petrify indefinite (class 5) on actions[1]', () => {
    expect(bite.name).toBe('Petrifying Bite');
    expect(bite.attack_bonus).toBe(7);
    expect(bite.save_dc).toBe(14);
    expect(bite.save_type).toBe('Constitution');
    expect(bite.dc_success).toBe('full');
    // Lane-B disk migration (2026-11-29): petrified_hours:24 → indefinite.
    expect(bite.staged_petrify).toEqual({ indefinite: true });
    expect(bite.damage_dice_primary).toBe('2d8 + 4');
    expect(bite.damage_type_primary).toBe('Piercing');
  });

  it('parseStagedPetrifyClause arms the DC-14 row via the generic structured key; talons stay null', () => {
    // Lane-B ruling (2026-11-29): class-5 indefinite verdict replaces the
    // retired Policy-T3 combat-scoped verdict and the CLA-334 14400 pin.
    expect(parseStagedPetrifyClause(bite)).toEqual({ indefinite: true });
    expect(talons.name).toBe('Talons');
    expect(parseStagedPetrifyClause(talons)).toBeNull();
  });
});

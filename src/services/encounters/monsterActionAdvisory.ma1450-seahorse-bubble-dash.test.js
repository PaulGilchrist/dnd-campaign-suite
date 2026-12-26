// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1450: Seahorse "Bubble Dash" — RAW pure self-movement row formerly
// carried junk attack_bonus:0 → clickable "+0" chip adjudicating a bogus
// to-hit vs the armed target (live fingerprint 2026-09-28: roll/attack
// name:"Bubble Dash" hit:false — no d20 RAW grants). Fix is DATA-only:
// attack_bonus key REMOVED (Imp precedent, key-absent-not-null — unlike the
// nalfeshnee Teleport twin's attack_bonus:null), advisory + advisory_message
// authored → MA-1223 AdvisoryLink arms mc-dice-link-advisory chip, press =
// record-only ability_use popup + log, zero rolls. save_dc:0/save_type:""
// household noise KEPT (twin disk state mirrored exactly).
//
// Lane scope after the 2026-12-11 trim: BUBBLE DASH DISK LOCK ONLY — the one
// assertion no sibling holds. One full-row toEqual pins the RAW description
// bytes, the key-ABSENT attack_bonus (exact key set: a re-added attack_bonus
// of ANY defined value — 0 or null — fails, and JSON data can never express
// undefined; strictly stronger than a toBeUndefined laundry list), the kept
// household noise, and the honest advisory copy. Fixture selected BY NAME,
// not by action index (base canon).
// Family map (cites — not re-machined here):
// - monsterActionAdvisory.test.js = family base: detector truthiness incl.
//   real-attack-row false leg :77 + byte-inert sibling loop :176-184,
//   builder chrome + per-row copy interpolation :87-123, one-press/refire
//   record-only resolver :126-156 (canonical inertness pin #934/#1026 —
//   tickets inherit), disk-lock table :159-174 (Teleport/Ethereal Stride/
//   Battle Cry — NOT Bubble Dash; that byte-lock lives here).
// - ma1224-nalfeshnee-pursuit lane = same 2026-12-11 trim pattern (disk
//   lock only; detector/resolver rows removed against this base).
// - MonsterAction.ma1450-…-advisory-chip.test.jsx owns the RENDER face
//   (key-absent shape: exactly one advisory chip, junk siblings suppressed,
//   press routing) per #467 — no renderer restated here.
//
// 2026-12-11 maintenance + drift resolution: monsters.json prose hygiene
// (904314a00/c8e8ee73c) stripped the internal "advisory record:" marker and
// the §70 consumer-note clause from the Bubble Dash advisory_message; the
// GM-enforced register ("self-movement and opportunity-attack suppression
// are GM-enforced; GM moves the token") + "No attack roll, no saving throw,
// no dice" are kept — sensible rendering, rules meaning intact → message pin
// re-set to the current disk string (same family as the base lane's re-pin).
// Old→new map (this pass): 3 tests → 1 — full-row toEqual KEPT (drift
// re-pinned, name-selected fixture); detector + giant-seahorse Ram decoy
// REMOVED (base :77 + :176-184 pin the identical real-attack-row detector-
// false leg, and the Ram row's bytes are pinned harder by the ma0822 lane);
// resolver one-press REMOVED (row-agnostic resolver — monsterActionAdvisory.js
// reads only name/advisory_message; base one-press/refire + per-row copy
// interpolation + the render lane's press routing own the behavior; same
// removal as the ma1224 lane today).
import { describe, it, expect } from 'vitest';
import monstersData from '../../../public/data/monsters.json';

const SEAHORSE = monstersData.find((m) => m.index === 'seahorse');
const BUBBLE_DASH = SEAHORSE.actions.find((a) => a.name === 'Bubble Dash');

describe('MA-1450 disk lock: seahorse Bubble Dash is a pure advisory row', () => {
  it('full row byte-lock: RAW description + key-ABSENT attack_bonus (exact key set — any re-added mechanical field fails) + kept save_dc:0/save_type:"" household noise + honest GM-enforced advisory copy', () => {
    expect(BUBBLE_DASH).toEqual({
      name: 'Bubble Dash',
      description: 'While underwater, the seahorse moves up to its Swim Speed without provoking Opportunity Attacks.',
      save_dc: 0,
      save_type: '',
      save_effect: '',
      range: '',
      reach: '',
      recharge: '',
      advisory: 'bubble_dash',
      advisory_message: 'moves up to its Swim Speed without provoking Opportunity Attacks while underwater — self-movement and opportunity-attack suppression are GM-enforced; GM moves the token. No attack roll, no saving throw, no dice.',
    });
  });
});
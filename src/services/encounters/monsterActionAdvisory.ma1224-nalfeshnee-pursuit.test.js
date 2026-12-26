// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1224 regression lane: nalfeshnee "Pursuit" REACTION-category advisory
// seam — RAW move-end-triggered teleport reaction, prose-only, zero
// affordance, double inert: no automation.effect → GatedMonsterReaction null
// AND no move-end producer app-wide for the trigger. Fix = advisory fields
// reusing the EXACT MA-1223 monster_teleport key (detector is pure
// truthiness — isMonsterActionAdvisoryRow never string-matches) + At Will
// sentinel (usage:'At Will'+uses:999+maxUses:999, MA-0006/§6 family). ZERO
// code: reaction rows already ride the same MonsterAction row renderer.
//
// Lane scope after the 2026-12-11 trim: PURSUIT DISK LOCK ONLY — the one
// assertion no sibling holds. One full-row toEqual pins the RAW
// trigger/description bytes, the shared monster_teleport key, the honest
// copy, and the At Will sentinel; the exact key set also proves the absence
// of automation/zone/attack_bonus/save_dc and ANY other mechanical field
// (strictly stronger than a toBeUndefined laundry list — it also fails on
// added fields).
// Family map (cites — not re-machined here):
// - monsterActionAdvisory.test.js = family base: detector truthiness incl.
//   the Pursuit reactions leg :73, builder chrome :87-123, one-press/refire
//   record-only resolver :126-157 (TELEPORT + usage-carrying Battle Cry
//   legs), disk-lock table :159-174 (Teleport/Ethereal Stride/Battle Cry —
//   NOT Pursuit; that byte-lock lives here).
// - ma1285-uncanny-dodge.test.jsx = reaction-lane twins: feather_fall/parry
//   te-channel falsifiers :84-87 + resolver it.each over five reaction rows
//   with the reaction-category refire fold :133-160.
// - MonsterCardModal.ma1224-…-advisory.test.jsx = render lane: the component
//   press flow for this exact row (popup + ability_use log).
// The resolver is row-agnostic (monsterActionAdvisory.js:39-44 never reads
// usage/uses/automation), so a Pursuit-press resolver test here was the Nth
// copy of the base one-press — REMOVED, not weakened.
//
// 2026-12-11 maintenance + drift resolution: monsters.json prose hygiene
// (904314a00/c8e8ee73c) stripped internal engine vocabulary from the Pursuit
// advisory_message ("has no move-end producer app-wide", "gridless
// (CLA-320)", "pressing this chip records the reaction use"); the
// GM-enforced register + "No attack roll, no saving throw, no dice" are
// kept — sensible rendering, rules meaning intact → message pin re-set to
// the current disk string (same family as the base lane's Teleport-row
// re-pin). Old→new map (this pass): 4 tests → 1 — RAW-bytes + advisory-
// shape tests CONSOLIDATED into one full-row toEqual; detector+twins test
// REMOVED (base :73 + ma1285 :84-87 pin the identical legs); resolver
// one-press REMOVED (row-agnostic resolver; base one-press/refire + ma1285
// reaction fold + the MonsterCardModal render lane own the behavior).
import { describe, it, expect } from 'vitest';
import monstersData from '../../../public/data/monsters.json';

const PURSUIT = monstersData
  .find((m) => m.index === 'nalfeshnee')
  .reactions.find((a) => a.name === 'Pursuit');

describe('MA-1224 disk lock: nalfeshnee Pursuit reaction is a pure advisory row', () => {
  it('full row byte-lock: RAW trigger/description + shared MA-1223 monster_teleport key + honest copy + At Will sentinel; exact key set proves zero mechanical fields (double-inert origin)', () => {
    expect(PURSUIT).toEqual({
      name: 'Pursuit',
      trigger: 'Another creature the nalfeshnee can see ends its move within 120 feet of the nalfeshnee',
      description: 'The nalfeshnee uses Teleport, but its destination space must be within 10 feet of the triggering creature.',
      advisory: 'monster_teleport',
      advisory_message: 'RAW trigger — a visible creature ending its move within 120 ft. Teleport relocation is GM-enforced; the GM adjudicates trigger and lands the nalfeshnee within 10 ft of the triggering creature. No attack roll, no saving throw, no dice.',
      usage: 'At Will',
      uses: 999,
      maxUses: 999,
    });
  });
});
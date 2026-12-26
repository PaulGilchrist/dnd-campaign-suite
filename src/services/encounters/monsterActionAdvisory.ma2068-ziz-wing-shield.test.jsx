// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-2068 regression lane: Ziz "Wing Shield" REACTION-category advisory seam —
// RAW ranged-targeted AC reaction, prose-only, zero affordance (no
// automation.effect → GatedMonsterReaction null; no ranged-target event
// producer app-wide and no temporary-AC-vs-trigger consumer — §406). Fix is
// DATA-only (§398 honest floor, MA-2018 Updraft twin): advisory:"wing_shield"
// + advisory_message folding the RAW trigger and +5 AC into GM-enforced prose
// — NO automation authored (would be inert with no ranged-target producer).
// ZERO code: reaction rows ride the same MonsterAction AdvisoryLink renderer.
//
// Lane scope after the 2026-12-11 trim: WING SHIELD DISK LOCK ONLY — the one
// assertion no sibling holds. One full-row toEqual pins the RAW
// trigger/description bytes, the wing_shield key, and the honest GM-enforced
// copy; the exact key set also proves the absence of automation/zone/
// attack_bonus/save_dc/usage and ANY other mechanical field (strictly
// stronger than the old RAW-byte-block + toBeUndefined laundry list — it also
// fails on ADDED fields, and drops the brittle monsters.json indentation
// coupling). Fixture selected BY NAME, not by reaction index (base canon).
// Family map (cites — not re-machined here):
// - monsterActionAdvisory.test.js = family base (#976): detector truthiness
//   incl. the Pursuit reactions leg :73, builder chrome :87-123, one-press/
//   refire record-only resolver :126-156, disk-lock table :159-174 (Teleport/
//   Ethereal Stride/Battle Cry — NOT Wing Shield; that byte-lock lives here).
// - ma1285-uncanny-dodge lane = reaction-category refire fold + multi-row
//   reaction render/resolver it.each. The resolver is row-agnostic
//   (monsterActionAdvisory.js:39-44 reads only name/advisory_message), so a
//   Wing-Shield-press test here was the Nth copy of the base one-press —
//   REMOVED, not weakened.
// - MonsterAction.ma1223-…-advisory-chip.test.jsx :54-78 owns the
//   row-independent AdvisoryLink press pattern + both inert lanes; ma1224
//   chip :58-78 owns the REACTION-category render face (single advisory chip,
//   press fork vs onGatedReaction); ma1450 chip :63 owns the title prefix —
//   the AdvisoryLink title template (MonsterAction.jsx:393-397) is
//   row-agnostic, so the ziz render restatement is REMOVED.
// - MonsterCard.ma1971-wing-defense.test.jsx :31-72 owns the quetzalcoatl
//   "Wing Defense" near-miss twin (full-row toEqual + getGatedMonsterReaction
//   null + no-advisory-chip render) — the ziz detection decoys are REMOVED
//   against it + base :77/:176-184 (Beak: same real-attack-row
//   detector-false leg; its bytes carry no MA-2068 meaning).
//
// 2026-12-11 maintenance + drift resolution: monsters.json prose hygiene
// (904314a00/c8e8ee73c) stripped internal engine vocabulary from the Wing
// Shield advisory_message — the "no ranged-target reaction gate" and
// "temporary-AC-vs-trigger consumer" clauses are app-gap notes, not rules
// text; the RAW trigger, the +5 AC effect, and the "GM-enforced" register are
// kept — sensible rendering, rules meaning intact → message pin re-set to the
// current disk string (same family as the base/ma1224/ma1450 re-pins).
// Old→new map (this pass): 4 tests → 1 — disk lock CONSOLIDATED into one
// full-row toEqual (drift re-pinned, name-selected fixture); detector +
// twins REMOVED (base legs + ma1971); render REMOVED (ma1224/ma1285/ma1450
// own the row-independent face); resolver REMOVED (row-agnostic; base
// one-press/refire + ma1285 reaction fold).
import { describe, it, expect } from 'vitest';
import monstersData from '../../../public/data/monsters.json';

const WING_SHIELD = monstersData
  .find((m) => m.index === 'ziz')
  .reactions.find((a) => a.name === 'Wing Shield');

describe('MA-2068 disk lock: Ziz Wing Shield reaction is a pure advisory row', () => {
  it('full row byte-lock: RAW trigger/description + wing_shield key + GM-enforced honest copy; exact key set proves zero mechanical fields (§398 honest floor — no automation, no engine-consumer claim)', () => {
    expect(WING_SHIELD).toEqual({
      name: 'Wing Shield',
      trigger: 'When the Ziz is targeted by a ranged attack.',
      description: 'Ziz folds its wings for armor, adding +5 to AC against the triggering attack.',
      advisory: 'wing_shield',
      advisory_message: 'when targeted by a ranged attack — folds wings for armor, +5 to AC against the triggering attack — GM-enforced.',
    });
  });
});

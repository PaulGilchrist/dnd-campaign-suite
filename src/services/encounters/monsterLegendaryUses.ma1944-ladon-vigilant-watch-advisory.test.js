// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1944 lane: Ladon legendary advisory row "Vigilant Watch (Costs 2 Actions)"
// (§829 original: silent-burn fix — flat advisory fields §253, Modal :755
// inspects advisory BEFORE the numeric/delegate legs). After the 2026-12-11
// trim this lane holds the ONE assertion no sibling holds: the Vigilant Watch
// row's disk lock — one full-row toEqual (ma2068 precedent: supersedes the
// fragment toBe + Object.keys + §168 toBeUndefined laundry list + the brittle
// raw-indentation anchor; the exact key set also proves delegates_to:null is
// never a weapon — MA-1847 — and the absence of attack_bonus/save_dc/
// damage_dice/uses or ANY other mechanical field, and fails on ADDED fields)
// + the one-line "Vigilant Watch is the ONLY advisory row in the block"
// census (#948 closest-confusion face). Fixture selected BY NAME, not index
// (base canon, #1094).
//
// Family map (cites — not re-machined here):
//  - monsterLegendaryUses.test.js (CANON base): gate truth-table :132-148,
//    spend/refusal lifecycle :152-222, MA-0058 advisory FALLBACK branch
//    :422-436, MA-0073 cooldown detector faces :442-453, drift-resolved
//    census :625-658 (owner of the prose-hygiene strip family — GM-enforced
//    registers pinned so register-losing strips fail).
//  - ma1581 owns the legendary advisory_message RENDER branch
//    (monsterLegendaryUses.js:295-319 — exact popup bytes + ability_use log
//    + zero roll fields): the builder is row-agnostic (reads only name/
//    advisory_message), so a Ladon render restatement is an Nth copy.
//  - ma1883 :181-218 owns the cost-2 grammar ("spends 2 legendary uses" log
//    + the gate it.each cost-2-vs-2/1, cost-1-vs-0); base owns the economy
//    walk — a Ladon press (odd pool 3→1) re-ran the same row-agnostic path
//    with different string arguments.
//  - monsterActionAdvisory.test.js :70-85 owns the isMonsterActionAdvisoryRow
//    truth table incl. the legendary-row leg.
//  - Ladon family axes: Constrict save core monsterHitConditions.ma1939;
//    Sleeping Mist recharge monsterRecharge.ma1940 — different axes, no overlap.
//
// 2026-12-11 maintenance + drift resolution (3 → 1 tests):
//  - DRIFT: owner prose hygiene (c8e8ee73c) stripped the internal consumer
//    note ("; no fixed-target or monster Opportunity Attack consumer exists
//    in the app.") from Vigilant Watch's advisory_message. The GM-enforced
//    directive — the register the rules live on — survives verbatim and the
//    full rules text rides the unchanged description; sensible rendering,
//    rules meaning intact → WATCH_MESSAGE re-pinned to the current disk
//    string (same family as the base census re-pins :625-631 and ma1581's
//    MOVE_MESSAGE re-pin).
//  - Render test REMOVED: predicate leg (base detector table), fallback-leak
//    not.toContain + popup/log/zero-roll legs (ma1581 owns the row-copy
//    branch; its exact toBe cannot equal the fallback rendering).
//  - Press test REMOVED: expendLegendaryUse (:402) has NO advisory branch —
//    the spend is row-agnostic (gate → cooldown → spend → log); base
//    lifecycle + ma1883 cost-2 table/press own the vocabulary (ma1581
//    precedent).
//  - Raw anchor, §168 toBeUndefined list, cooldown-clause leg, reactions:[]
//    floor, header uses:3 + Bite/Coil delegate pins + actions[] decoy loop
//    REMOVED: subsumed by the full-row toEqual / census, or outside MA-1944's
//    fix scope (ma1581 precedent — sibling and normal-action row shapes are
//    not this row's bytes). NOTE: Ladon's header uses:3 + Bite/Coil
//    delegates_to are no longer byte-pinned anywhere; queue to a Ladon
//    sibling lane if data-drift protection is wanted there.
//
// Disk-only asserts (#1057); no wall-clock; no source imports → no vi.mock
// needed (pure data lock, ma2068 shape).
import { describe, it, expect } from 'vitest';
import monstersData from '../../../public/data/monsters.json';

const ladon = monstersData.find((m) => m.index === 'ladon');
// Name-lookup, not brittle index (#1094).
const watch = ladon.legendary_actions.find((a) => a.name === 'Vigilant Watch (Costs 2 Actions)');
// 2026-12-11 drift re-pin: the prose-hygiene strip (c8e8ee73c) removed the
// internal consumer note; the GM-enforced register — where the rules actually
// live on — survives verbatim, so a future strip that loses it still fails here.
const WATCH_MESSAGE = 'Ladon fixes one target. Until the start of his next turn, his next Opportunity Attack against that target has +5 to hit — GM-enforced.';

describe('MA-1944 disk lock: Ladon "Vigilant Watch (Costs 2 Actions)" is a pure advisory row', () => {
  it('full-row toEqual: delegates_to:null (never a weapon — MA-1847) + vigilant_watch key + drift-resolved honest copy + description; the exact key set proves the §168 inert child (zero mechanical/economy fields); Vigilant Watch is the ONLY advisory row in the legendary block', () => {
    expect(watch).toEqual({
      name: 'Vigilant Watch (Costs 2 Actions)',
      delegates_to: null,
      advisory: 'vigilant_watch',
      advisory_message: WATCH_MESSAGE,
      description: 'Ladon fixes one target. Until the start of his next turn, his next Opportunity Attack against that target has +5 to hit.',
    });
    // MA-1944 scope census: exactly one advisory row in the block — header/
    // Bite/Coil carry no advisory (the census itself proves it; their own row
    // shapes are outside this lane's fix scope).
    expect(ladon.legendary_actions.filter((a) => a.advisory).map((a) => a.name)).toEqual(['Vigilant Watch (Costs 2 Actions)']);
  });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1962 lane: Orcus legendary advisory row "Creeping Death (Costs 2 Actions)"
// (§829 original: silent-burn MA-0510 fingerprint — gated chip spent 2 while
// resolveLegendaryRowMechanic fell to the console.error dead-end, popups[]
// empty; fixed by the flat advisory fields §253, Modal :755 inspects advisory
// BEFORE the numeric/delegate legs). After the 2026-12-11 trim this lane holds
// the ONE assertion no sibling holds: the Creeping Death row's disk lock — one
// full-row toEqual (ma2068 precedent: supersedes the fragment toBe +
// Object.keys + §168 toBeUndefined laundry list + the brittle raw-indentation
// anchor; the exact key set ALSO proves delegates_to is NEVER added — this row
// never carried one, unlike the byte-shape twins' delegates_to:null, MA-1847
// axis — and the absence of attack_bonus/save_dc/damage_dice/uses/zone or ANY
// other mechanical/economy field, and fails on ADDED fields) + the one-line
// "Creeping Death is the ONLY advisory row in the block" census (#948
// closest-confusion face). Fixture selected BY NAME, not index (base canon,
// #1094).
//
// Family map (cites — not re-machined here):
//  - monsterLegendaryUses.test.js (CANON base): gate truth-table, spend/refusal
//    lifecycle, MA-0058 advisory FALLBACK branch :423-436, MA-0073 cooldown
//    detector faces :442-453, drift-resolved census :625-658 (owner of the
//    prose-hygiene strip family — GM-enforced registers pinned so
//    register-losing strips fail).
//  - ma1581 :98-113 owns the advisory_message render branch of the legendary
//    builders (monsterLegendaryUses.js:295-319 — exact popup bytes + ability_use
//    log + zero roll fields): the builder is row-agnostic (reads only name/
//    advisory_message), so an Orcus render restatement is an Nth copy.
//  - ma1883 :181-218 owns the cost-2 grammar ("spends 2 legendary uses" log +
//    the gate it.each); ma1582 :131 owns the odd-3-pool cost-2 walk (3→1 +
//    near-miss) — expendLegendaryUse has NO advisory branch, the spend is
//    row-agnostic, an Orcus press re-ran the same path with different strings.
//  - monsterActionAdvisory.test.js :70-85 owns the isMonsterActionAdvisoryRow
//    truth table incl. the legendary-row leg + the nested-decoy face.
//  - monsterEpicCohort.test.js :59-77/:82-108 owns the Orcus CR band + economy
//    seams (header reader, cost ≤ pool, Attack→Necrotic Bolt delegate lands on
//    a numeric row).
//  - Orcus family axes: Spellcasting/Wand Spellcasting rows are
//    MonsterCardModal.ma1958/ma1959; Conjure Undead summon is
//    monsterSummon.orcus-conjure-undead.test.js — different axes, no overlap.
//
// 2026-12-11 maintenance + drift resolution (3 → 1 tests):
//  - DRIFT: owner prose hygiene (904314a00/c8e8ee73c) stripped the internal
//    consumer note ("; no cylinder-zone or vulnerability consumer exists in
//    the app.") from Creeping Death's advisory_message. The GM-enforced
//    directive — the register the rules actually live on — survives verbatim
//    and the full rules text rides the unchanged description twin; sensible
//    rendering, rules meaning intact → DEATH_MESSAGE re-pinned to the current
//    disk string (same family as the base census re-pins :625-631, ma1581's
//    MOVE_MESSAGE and ma1944's WATCH_MESSAGE re-pins).
//  - Render test REMOVED: predicate leg (base detector table), fallback-leak
//    not.toContain + popup/log/zero-roll legs (ma1581 owns the row-copy
//    branch; its exact toBe cannot equal the fallback rendering).
//  - Press test REMOVED: expendLegendaryUse has NO advisory branch — the spend
//    is row-agnostic (gate → cooldown → spend → log); base lifecycle + ma1883
//    cost-2 table + ma1582 odd-3 3→1 walk own the vocabulary (ma1944 precedent).
//  - Raw anchor, §168 toBeUndefined list, cooldown-clause leg, reactions:[]/
//    lair_actions:[] floor, header uses:3 + Attack delegate pins + Necrotic
//    Bolt numerics + actions[] decoy loop REMOVED: subsumed by the full-row
//    toEqual / census, or outside MA-1962's fix scope (ma1581/ma1944
//    precedent — sibling and normal-action row shapes are not this row's
//    bytes). NOTE: Orcus header uses:3 exact bytes, the Attack→Necrotic Bolt
//    row shape, the Necrotic Bolt numerics and reactions:[]/lair_actions:[]
//    are no longer byte-pinned anywhere (epic cohort pins bands/economy seams
//    only); queue to an Orcus sibling lane if data-drift protection is wanted.
//
// Disk-only asserts (#1057); no wall-clock; no source imports → no vi.mock
// needed (pure data lock, ma2068/ma1944 shape).
import { describe, it, expect } from 'vitest';
import monstersData from '../../../public/data/monsters.json';

const orcus = monstersData.find((m) => m.index === 'orcus');
// Name-lookup, not brittle index (#1094).
const death = orcus.legendary_actions.find((a) => a.name === 'Creeping Death (Costs 2 Actions)');
// 2026-12-11 drift re-pin: the prose-hygiene strips removed the internal
// consumer note; the GM-enforced register — where the rules actually live on —
// survives verbatim, so a future strip that loses it still fails here.
const DEATH_MESSAGE = 'Area Effect: a 60-foot-tall, 10-foot-radius Cylinder of swirling necrotic energy rises from a point Orcus can see within 100 ft. and lasts until the end of his next turn. Creatures in the area have Vulnerability to Necrotic damage — GM-enforced. No saving throw, no damage.';

describe('MA-1962 disk lock: Orcus "Creeping Death (Costs 2 Actions)" is a pure advisory row', () => {
  it('full-row toEqual: creeping_death key + drift-resolved honest copy + description; the exact key set proves the §168 inert child (zero mechanical/economy fields) AND that delegates_to is NEVER added (this row never carried one — MA-1847); Creeping Death is the ONLY advisory row in the legendary block', () => {
    expect(death).toEqual({
      name: 'Creeping Death (Costs 2 Actions)',
      advisory: 'creeping_death',
      advisory_message: DEATH_MESSAGE,
      description: 'Area Effect: a 60-foot-tall, 10-foot-radius Cylinder of swirling necrotic energy rises from a point it can see within 100 ft. and lasts until the end of Orcus\'s next turn. Creatures in the area have Vulnerability to Necrotic damage. No saving throw, no damage.',
    });
    // MA-1962 scope census: exactly one advisory row in the block — header/
    // Attack carry no advisory (the census itself proves it; their own row
    // shapes are outside this lane's fix scope).
    expect(orcus.legendary_actions.filter((a) => a.advisory).map((a) => a.name)).toEqual(['Creeping Death (Costs 2 Actions)']);
  });
});
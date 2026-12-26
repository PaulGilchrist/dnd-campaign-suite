// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1936 lane: King Kong legendary advisory row "Climbing Dash (Costs 2
// Actions)" — the silent-burn fix (§253 flat advisory fields: `advisory` +
// honest `advisory_message`, `delegates_to: null`). The modal's legendary
// resolver inspects the advisory leg BEFORE the delegate/damage leg, so the
// row lands an adjudication record (popup + ability_use log) instead of a
// console dead-end, and `delegates_to: null` stays byte-unchanged — NEVER
// delegates_to:"Slam": the copy names a mid-path "Slam attack," but MA-1847
// forbids turning this advisory into an un-optional full Slam delegate.
//
// After the 2026-12-24 trim this lane holds the ONE assertion no sibling
// holds: the Climbing Dash row's disk lock — one full-row toEqual (ma2068/
// ma1944/ma1962 precedent: supersedes the fragment toBe + Object.keys + the
// §168 toBeUndefined laundry list + the brittle raw-indentation anchor; the
// exact key set proves `delegates_to: null` is never a weapon AND that the
// row carries zero mechanical/economy fields, failing on any ADDED field) +
// the one-line "Climbing Dash is the ONLY advisory row in the block" census
// (#948 closest-confusion: the copy names "Slam," but Slam stays a delegate
// row and Rock Throw stays numeric — the census proves no sibling gained an
// advisory). Fixture selected BY NAME, not index (base canon, #1094).
//
// Family map (cites — not re-machined here):
//  - ma1581 :98-114 owns the legendary advisory_message RENDER branch
//    (buildLegendaryAdvisoryPopup/Log — exact popup bytes + ability_use log +
//    zero roll fields): the builders are row-agnostic (read only name +
//    advisory_message), so a King Kong render restatement is an Nth copy; the
//    fallback-leak not.toContain is subsumed by the exact popup toBe (the
//    MA-0058 fallback branch would render "casts climbing dash on itself via
//    Spellcasting…", which cannot equal the pinned bytes).
//  - monsterLegendaryUses.test.js (CANON base): MA-0058 advisory FALLBACK
//    branch :486-499, gate truth-table :132-148, spend/refusal lifecycle
//    :152-222, MA-0073 cooldown detector faces :505-516, King Kong lair-less
//    spend tail :749-757. expendLegendaryUse has NO advisory branch — the
//    spend is row-agnostic (gate → cooldown → spend → log) — so a King Kong
//    press re-ran the base gate table with different string arguments.
//  - ma1883 :135-221 owns the cost-2 grammar ("(Costs N Actions)" parse +
//    "spends 2 legendary uses" log + the gate it.each cost-2-vs-2/1,
//    cost-1-vs-0) and the app-wide "(Costs N Actions)" census (:149-160,
//    which already covers Climbing Dash → 2); ma1582 :132-155 owns the odd-3
//    pool 3→1 cost-2 chunk walk (King Kong's exact economy shape).
//  - monsterActionAdvisory.test.js :70-85 owns the isMonsterActionAdvisoryRow
//    truth table incl. the legendary-row leg (:75).
//  - Component modal lanes own the advisory-press end-to-end (gated click
//    spends + lands the advisory record): MonsterCardModal.legendary-uses-
//    androsphinx (MA-0269) + .legendary-uses-arch-hag (MA-0306/0308) — the
//    resolver's advisory leg (MonsterCardModal resolveLegendaryRowMechanic)
//    is row-agnostic.
//  - King Kong family axes: Grab save core monsterGrabSave.ma1931; Thunder
//    Roar recharge monsterRecharge.ma1932 — different axes, no overlap.
//
// 2026-12-24 maintenance + trim (3 → 1 tests):
//  - Disk-bytes test CONSOLIDATED to the family full-row toEqual + census:
//    raw anchor (#1086 exact-once), §168 toBeUndefined list, Object.keys,
//    hasLegendaryCooldownClause leg, and the Slam/Rock Throw/normal-action
//    byte-inert loop REMOVED — subsumed by the full-row toEqual / census, or
//    outside MA-1936's fix scope (ma1944/ma1962 precedent: sibling + normal-
//    action row shapes are not this row's bytes). NOTE: King Kong's Slam
//    delegate + Rock Throw numeric row shapes are no longer byte-pinned
//    anywhere (base :749-757 presses Slam but does not pin its bytes); queue
//    to a King Kong sibling lane if data-drift protection is wanted there
//    (same carried rec as ma1944's Ladon / ma1962's Orcus header notes).
//  - INERT-record (render) test REMOVED: predicate leg (base detector table),
//    fallback-leak not.toContain + popup/log/zero-roll legs — ma1581 owns the
//    row-copy render branch (row-agnostic builders).
//  - PRESS (cost-2 spend) test REMOVED: expendLegendaryUse has NO advisory
//    branch — the spend is row-agnostic; base lifecycle + ma1883 cost-2
//    grammar/gate + ma1582 odd-3 3→1 walk own the vocabulary; the advisory
//    record is built by the modal resolver (androsphinx/arch-hag lanes).
//
// Disk-only asserts (#1057); no wall-clock; no source imports → no vi.mock
// needed (pure data lock, ma1944/ma1962/ma2068 shape).
import { describe, it, expect } from 'vitest';
import monstersData from '../../../public/data/monsters.json';

const kingKong = monstersData.find((m) => m.index === 'king-kong');
// Name-lookup, not brittle index (#1094).
const dash = kingKong.legendary_actions.find((a) => a.name === 'Climbing Dash (Costs 2 Actions)');
// Byte-pinned to disk: the GM-enforced register (where the rules live on) +
// the mid-path Slam adjudication directive survive verbatim.
const DASH_MESSAGE = 'Kong moves up to his Speed without provoking Opportunity Attacks, climbing or swinging, and can make one Slam attack at any point along the path — GM-enforced movement; resolve any optional mid-path Slam as a separate Slam action (GM-enforced).';

describe('MA-1936 disk lock: King Kong "Climbing Dash (Costs 2 Actions)" is a pure advisory row', () => {
  it('full-row toEqual: delegates_to:null (never a weapon — MA-1847, despite the copy naming a mid-path Slam) + climbing_dash key + honest GM-enforced copy + description; the exact key set proves the §168 inert child (zero mechanical/economy fields) AND fails on any ADDED field; Climbing Dash is the ONLY advisory row in the legendary block (#948 closest-confusion census)', () => {
    expect(dash).toEqual({
      name: 'Climbing Dash (Costs 2 Actions)',
      delegates_to: null,
      advisory: 'climbing_dash',
      advisory_message: DASH_MESSAGE,
      description: 'Kong moves up to his Speed without provoking Opportunity Attacks, climbing or swinging, and can make one Slam attack at any point along the path.',
    });
    // MA-1936 scope census: exactly one advisory row in the block — header/
    // Slam/Rock Throw carry no advisory (the census itself proves it; their own
    // row shapes are outside this lane's fix scope — carried rec above).
    expect(kingKong.legendary_actions.filter((a) => a.advisory).map((a) => a.name)).toEqual(['Climbing Dash (Costs 2 Actions)']);
  });
});
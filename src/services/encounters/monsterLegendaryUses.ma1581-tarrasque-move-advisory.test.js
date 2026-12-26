// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1581: Tarrasque legendary "Move" advisory seam. After the 2026-12-11
// trim this lane holds the TWO assertions no sibling holds:
//  (1) the Move row's disk lock — one full-row toEqual (ma2068 precedent:
//      supersedes fragment toBe + Object.keys + the §168 toBeUndefined
//      laundry list + the brittle raw-indentation anchor) + the one-line
//      "Move is the only advisory row in the block" census;
//  (2) the advisory_message render branch of the legendary advisory builders
//      (monsterLegendaryUses.js:295-319) — exact popup bytes + ability_use
//      log with zero roll fields. The base CANON
//      monsterLegendaryUses.test.js:422-436 owns the MA-0058 FALLBACK branch
//      (Cloaked Flight, no advisory_message); this lane owns the row-copy
//      branch + the fallback-leak face.
//
// Family map (cites — not re-machined here):
//  - monsterLegendaryUses.test.js (CANON base): gate truth-table :132-148,
//    spend/refusal vocabulary lifecycle :152-222, MA-0073 cooldown detector
//    faces :442-453, advisory fallback CANON :422-436, drift-resolved
//    nullFields/descRe census :625-658 (owner of the prose-hygiene strip
//    family — GM-enforced registers pinned so register-losing strips fail).
//  - ma1579 :38-56 owns the header uses:3 + child uses-absence; :86-117 owns
//    the tarrasque economy live walk — incl. the press('Move') gate-reach leg
//    (:94-96, same-boundary 'turn' refusal); ma1580 :62 / ma1582 :72-78 pin
//    the Attack/Chomp delegate row shapes (advisory-absent).
//  - monsterActionAdvisory.test.js :70-85 owns the isMonsterActionAdvisoryRow
//    truth table (incl. the legendary-row leg :75).
//  - Component modal lanes own the androsphinx Teleport + arch-hag Malicious
//    Magic advisory rows (data locks + cost-spend presses + builders):
//    MonsterCardModal.legendary-uses-androsphinx.test.jsx (MA-0269) and
//    MonsterCardModal.legendary-uses-arch-hag.test.jsx (MA-0306/0308).
//
// 2026-12-11 maintenance + drift resolution (5 → 2 tests):
//  - DRIFT: owner prose hygiene (904314a00/c8e8ee73c) stripped the
//    "advisory record: … no movement-distance consumer (MA-1581)" app-gap
//    note from Move's advisory_message. The GM-enforced directive ("GM moves
//    the token. Movement-distance is GM-enforced and the spend is already
//    adjudicated by the legendary gate.") survives verbatim — sensible
//    rendering, rules meaning intact → MOVE_MESSAGE re-pinned to the current
//    disk string (same family as the base census re-pins :625-631).
//  - Press test REMOVED: expendLegendaryUse (:402) has NO advisory branch —
//    the spend is row-agnostic (gate → cooldown → spend → log); the advisory
//    record is built by the modal's resolveLegendaryRowMechanic caller. A
//    fresh Move press re-ran the base gate table + ma1579 walk path with a
//    different string argument; advisory-row spends are proven at component
//    level by the androsphinx/arch-hag modal lanes cited above.
//  - Inert-record test trimmed: predicate leg REMOVED (base detector table
//    :70-85); fallback-leak not.toContain REMOVED (subsumed by the exact
//    popup toBe — the fallback branch would render "casts movement on itself
//    via Spellcasting…", which cannot equal the pinned bytes); zero-roll
//    fields KEPT (#934 — unique to the legendary builder).
//  - Byte-twin table (androsphinx/arch-hag) REMOVED: those rows' disk locks
//    + press lanes are owned more strongly by the component modal lanes
//    cited above; the weaker service-level copy here was an Nth copy
//    (ma2068 REMOVED-not-weakened precedent).
//  - Bite/Tail/Swallow actions-decoy loop REMOVED: normal-action rows are
//    outside MA-1581's fix scope; the #948 closest-confusion face is carried
//    by the block census + the ma1580/ma1582 row locks.
//
// Fixtures test-local → no afterEach needed (#1007); no wall-clock (#app —
// log timestamps never checked); disk-only asserts (#1057).
import { describe, it, expect, vi } from 'vitest';
import {
  buildLegendaryAdvisoryPopup,
  buildLegendaryAdvisoryLog,
} from './monsterLegendaryUses.js';
import monstersData from '../../../public/data/monsters.json';

// Transitive import guard: the module graph reaches storage via
// useRuntimeState/applyHealing — storage persists via fetch.
vi.mock('../../services/ui/storage.js', () => ({
  default: { set: vi.fn(() => Promise.resolve()), get: vi.fn(() => Promise.resolve(null)) },
}));

const tarrasque = monstersData.find(m => m.index === 'tarrasque');
// Name-lookup, not brittle index (#1094).
const move = tarrasque.legendary_actions.find(a => a.name === 'Move');
// 2026-12-11 drift re-pin: the prose-hygiene strips removed the app-gap note
// ("advisory record: … no movement-distance consumer (MA-1581)"); the
// GM-enforced directive — the register the rules actually live on — survives
// verbatim, so a future strip that loses it still fails here.
const MOVE_MESSAGE = 'moves up to half its speed (40 ft.) — GM moves the token. Movement-distance is GM-enforced and the spend is already adjudicated by the legendary gate.';

describe('MA-1581 disk lock: Tarrasque "Move" is a pure advisory row', () => {
  it('full-row toEqual: movement key + drift-resolved honest copy + description; the exact key set proves the §168 inert child (zero mechanical/economy fields); Move is the ONLY advisory row in the legendary block', () => {
    expect(move).toEqual({
      name: 'Move',
      advisory: 'movement',
      advisory_message: MOVE_MESSAGE,
      description: 'The tarrasque moves up to half its speed.',
    });
    // MA-1581 scope census: exactly one advisory row in the block —
    // header/Attack/Chomp carry no advisory (their own row locks are owned
    // by ma1579/ma1580/ma1582, cited above).
    expect(tarrasque.legendary_actions.filter(a => a.advisory).map(a => a.name)).toEqual(['Move']);
  });
});

describe('MA-1581 advisory Move resolves to an INERT adjudication record — popup + ability_use log, zero rolls', () => {
  it('row-copy branch (advisory_message) of the legendary builders: exact popup bytes beat the MA-0058 fallback; the log is ability_use naming the row with zero roll fields (#934 — fallback branch + chrome are CANON monsterLegendaryUses.test.js:422-436)', () => {
    const html = buildLegendaryAdvisoryPopup({ monsterName: 'Tarrasque 1', action: move });
    // The exact toBe subsumes the fallback-leak guard: the MA-0058 branch
    // would render "casts movement on itself via Spellcasting…" instead.
    expect(html).toBe(`<div class="mc-prerequisite-refusal"><h3>Legendary Action — Move</h3><p>Tarrasque 1 ${MOVE_MESSAGE}</p></div>`);
    const entry = buildLegendaryAdvisoryLog({ monsterName: 'Tarrasque 1', action: move });
    expect(entry.type).toBe('ability_use');
    expect(entry.characterName).toBe('Tarrasque 1');
    expect(entry.abilityName).toBe('Move');
    expect(entry.description).toBe(`Tarrasque 1 legendary action Move: Tarrasque 1 ${MOVE_MESSAGE}`);
    // Advisory press never rolls.
    expect(entry.rollType).toBeUndefined();
    expect(entry.roll).toBeUndefined();
    expect(entry.automationType).toBeUndefined();
  });
});
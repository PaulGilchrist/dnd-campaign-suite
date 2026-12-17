// @maintained-by-ai 2026-12-12
// Lane: expirationQueue.js — corrupt-entry isolation (#1298) + the owner
// duration law (2026-11-29) sweep-class ladder. Posture triple (#1348):
// designed-immortal-SILENT / corrupt-LOUD-RETAINED / expired-PROCESSED.
// No-clock law: corrupt entries never get a fabricated default clock — loud
// warning + retention is the honest repair.
// Byte-exact neighbours owned elsewhere (do NOT duplicate here):
//  • producer Infinity/rounds contract — addExpiration.test.js /
//    addExpiration.ba001-single-write.test.js
//  • maturity WIRING + caller determinism (round only from the
//    getCurrentCombatRound seam, never Date.now) —
//    expirations_expireStaleEffects.test.js, which delegates arithmetic edges
//    (missing/NaN rounds, Infinity holds) HERE
//  • authored-duration parsing + sweep wrapper gates/log copy —
//    zoneDurationClock.test.js
//  • until:'combat' seam wiring at initiative/rest —
//    createCreatureHandlers.test.jsx / initiative.test.jsx / restRules-*
//    (per the zoneDurationClock.test.js + paralyzing-breath headers — the
//    old defer to MonsterCardModal.paralyzing-breath.test.jsx was never
//    honored; it pins the staged contract, not the seams)
//  • per-type clear bytes — clearExpirationEffects*.test.js; hurl queue seam —
//    clearExpirationEffects-hurlThroughHell.test.js
//  • law-ladder DERIVATION off real disk shapes — parkedSitesG3DrainMatrix /
//    concentrationBackstopDrainMatrix (consumers; the boundary table below is
//    this file's — durationLadder.js has no test file of its own)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../ui/utils.js', () => ({
  default: {
    getName: vi.fn((val) => String(val)),
  },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
  getActiveCreatureName: vi.fn(() => null),
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../ui/storage.js', () => ({
  default: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

// Clear side is recorded, not executed — per-type clear bytes are owned by
// the clearExpirationEffects*.test.js lanes (same posture as the #755 pin).
vi.mock('./clearExpirationEffects.js', () => ({
  clearExpirationEffects: vi.fn(),
  // §15 mock-surface: NB-1 registerExpiryLegHandler (lane B 2026-11-29).
  registerExpiryLegHandler: vi.fn(),
}));

import { processExpirationList, expireForCreature, expireForTarget, sweepCombatScopedExpirations, SWEEP_CLASS_SEAMS, entryDrainsAtSweepSeam, sweepClassForRounds, sweepClassEarlyEndCopy } from './expirationQueue.js';
import { clearExpirationEffects } from './clearExpirationEffects.js';
import { getRuntimeValue, setRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { KEY } from './turnStartEffects.js';

const CAMPAIGN = 'test-campaign';
const OWNER = 'Caster';

let consoleSpy;

beforeEach(() => {
  vi.clearAllMocks();
  consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleSpy.mockRestore();
});

function warnTexts() {
  return consoleSpy.mock.calls.map((c) => String(c[0]));
}

function warnCalls(matcher) {
  return consoleSpy.mock.calls.filter((c) => String(c[0]).includes(matcher));
}

// ---------------------------------------------------------------------------
// :47 era — null-entry poison can never starve siblings; :48 era — missing /
// NaN clocks are loud-retained, never silently immortal
// ---------------------------------------------------------------------------
describe('#1298 corrupt-entry isolation — poison never starves siblings', () => {
  it('3-entry list poison-at-2: entry 1 retained and entry 3 matures — starvation proven impossible', () => {
    const live = { target: 'Troll', effects: [{ type: 'condition', condition: 'blinded' }], appliedRound: 3, expiryRounds: 2, expireOnCreatureName: null };
    const expired = { target: 'Orc', effects: [{ type: 'condition', condition: 'restrained' }], appliedRound: 1, expiryRounds: 2, expireOnCreatureName: null };

    const r = processExpirationList([live, null, expired], 3, OWNER, CAMPAIGN, OWNER);

    // Entry after the poison is evaluated and cleared (pre-fix the null at :47
    // TypeErrors and this entry never existed to the loop).
    expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
    expect(clearExpirationEffects).toHaveBeenCalledWith(expired.effects, 'Orc', OWNER, CAMPAIGN, expired);
    expect(r).toEqual({ processed: [live, null], expiredCount: 1, changed: true });
    // Loud-skip byte: the null is warned (never silent) and RETAINED (never
    // silently dropped) — it leaves only via a real seam or manual cleanup.
    expect(warnTexts()).toContain('[expirationQueue] null entry skipped');
    expect(warnCalls('[expirationQueue] null entry skipped')[0][1]).toEqual({ targetOwner: OWNER, campaignName: CAMPAIGN });
  });

  it('expireForTarget cross-store isolation: poison in store A never starves matured store B', () => {
    // Pre-fix: the null TypeError propagated through expireForTarget's loop
    // into the caller outer catch (expireStaleEffects.js:113) — store B's
    // matured entry went unprocessed for the whole pass.
    getAllStoreKeys.mockReturnValue(['StoreA', 'StoreB']);
    const matured = { target: 'Orc', effects: [{ type: 'condition', condition: 'restrained' }], appliedRound: 1, expiryRounds: 2, expireOnCreatureName: null };
    getRuntimeValue.mockImplementation((name, key) => {
      if (key !== KEY) return null;
      if (name === 'StoreA') return [null];
      if (name === 'StoreB') return [matured];
      return null;
    });

    expect(expireForTarget('Orc', 3, CAMPAIGN)).toBe(true);

    expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
    expect(clearExpirationEffects).toHaveBeenCalledWith(matured.effects, 'Orc', 'StoreB', CAMPAIGN, matured);
    expect(setRuntimeValue).toHaveBeenCalledWith('StoreB', KEY, [], CAMPAIGN);
    expect(warnCalls('[expirationQueue] null entry skipped')).toHaveLength(1);
  });

  it.each([
    {
      label: 'missing appliedRound on a finite clock',
      entry: { target: 'Orc', effects: [{ type: 'condition', condition: 'restrained' }], expiryRounds: 2, expireOnCreatureName: null },
      diag: { target: 'Orc', appliedRound: undefined, expiryRounds: 2 },
    },
    {
      label: 'NaN expiryRounds — corrupt, NOT the designed-immortal Infinity sentinel',
      entry: { target: 'Orc', effects: [], appliedRound: 3, expiryRounds: NaN, expireOnCreatureName: null },
      diag: { target: 'Orc', appliedRound: 3, expiryRounds: NaN },
    },
  ])('$label: loud-retained every pass, never cleared (the silent-immortal hole is closed)', ({ entry, diag }) => {
    // The NaN arm pins the `??` operator: `NaN ?? Infinity` stays NaN (loud),
    // while a `||` rewrite would silently ride the Infinity lane forever.
    // The retain + no-clear half is already pinned caller-side by
    // expirations_expireStaleEffects.test.js; this pins the LOUD half.
    const r = processExpirationList([entry], 999, OWNER, CAMPAIGN, OWNER);
    expect(r).toEqual({ processed: [entry], expiredCount: 0, changed: false });
    expect(clearExpirationEffects).not.toHaveBeenCalled();

    const warns = warnCalls('[expirationQueue] entry cannot age — missing/non-finite appliedRound or expiryRounds; retained');
    expect(warns).toHaveLength(1);
    expect(warns[0][1]).toEqual({ ...diag, targetOwner: OWNER, campaignName: CAMPAIGN });

    // Warning is per-pass, not once-and-silent: the hole stays loud.
    processExpirationList([entry], 1000, OWNER, CAMPAIGN, OWNER);
    expect(warnCalls('entry cannot age')).toHaveLength(2);
    expect(clearExpirationEffects).not.toHaveBeenCalled();
  });

  it('expireOnCreatureName anchor without finite appliedRound is loud-retained (creature seam unresolvable)', () => {
    const corrupt = { target: 'Orc', effects: [], expiryRounds: Infinity, expireOnCreatureName: 'Caster' };

    const r = processExpirationList([corrupt], 999, OWNER, CAMPAIGN, OWNER);

    expect(r.processed).toEqual([corrupt]);
    expect(r.expiredCount).toBe(0);
    expect(r.changed).toBe(false);
    expect(clearExpirationEffects).not.toHaveBeenCalled();
    const warns = warnCalls('[expirationQueue] expireOnCreatureName anchor unresolvable — missing/non-finite appliedRound; retained');
    expect(warns).toHaveLength(1);
    expect(warns[0][1]).toEqual({ target: 'Orc', expireOnCreatureName: 'Caster', targetOwner: OWNER, campaignName: CAMPAIGN });
  });

  it('expireForCreature retains the corrupt entry with ZERO writes (changed stays false)', () => {
    const corrupt = { target: 'Orc', effects: [{ type: 'condition', condition: 'restrained' }], expiryRounds: 2, expireOnCreatureName: null };
    getRuntimeValue.mockImplementation((name, key) => (name === OWNER && key === KEY ? [corrupt] : null));

    expect(expireForCreature(OWNER, 999, CAMPAIGN)).toBe(false);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(warnCalls('entry cannot age')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Owner duration law (AGENTS.md 2026-11-29): the Infinity lanes stay SILENT
// here (sweep seams own their boundaries), including the retired disk shape
// whose Infinity serialized to `expiryRounds: null` through the JSON store.
// ---------------------------------------------------------------------------
describe('owner duration law — designed-immortal silence and retired legacy shapes', () => {
  it('Infinity legacy/hold shapes stay silent at the round seam (retired-shape disk tolerance + creature-anchor ?? Infinity hold — owner duration law 2026-11-29)', () => {
    const combatScoped = { target: 'ElderPaladin', effects: [], appliedRound: 3, expiryRounds: Infinity, until: 'combat' };
    const producerInfinity = { target: 'Crawler', effects: [] }; // rounds absent -> ?? Infinity by addExpiration :23 contract
    const creatureHeld = { target: 'Orc', effects: [], appliedRound: 3, expiryRounds: Infinity, expireOnCreatureName: 'Caster' };

    // activeName mismatch keeps the creature-anchored entry held too.
    const r = processExpirationList([combatScoped, producerInfinity, creatureHeld], 9999, OWNER, CAMPAIGN, 'Goblin');

    expect(r.processed).toEqual([combatScoped, producerInfinity, creatureHeld]);
    expect(r.expiredCount).toBe(0);
    expect(r.changed).toBe(false);
    expect(consoleSpy).not.toHaveBeenCalled(); // the Infinity lane MUST stay silent
  });

  it('RETIRED legacy disk shape (expiryRounds null — Infinity serialized through JSON): silent-retained at round seams, drained by the marker sweep', () => {
    const retired = { target: 'OldGuard', effects: [{ type: 'condition', condition: 'frightened' }], appliedRound: 1, expiryRounds: null, expireOnCreatureName: null, until: 'combat' };
    getRuntimeValue.mockImplementation((name, key) => (name === OWNER && key === KEY ? [retired] : null));
    const r = processExpirationList([retired], 99999, OWNER, CAMPAIGN, OWNER);
    expect(r.processed).toEqual([retired]);
    expect(r.changed).toBe(false);
    expect(consoleSpy).not.toHaveBeenCalled(); // tolerated legacy read, never a corrupt-warning
    expect(sweepCombatScopedExpirations({ campaignName: CAMPAIGN, ownerName: OWNER })).toBe(1);
    expect(clearExpirationEffects).toHaveBeenCalledWith(retired.effects, 'OldGuard', OWNER, CAMPAIGN, retired);
    expect(setRuntimeValue).toHaveBeenCalledWith(OWNER, KEY, [], CAMPAIGN);
  });
});

// ---------------------------------------------------------------------------
// Per-entry catch last resort (#1348): a mid-clear throw stays local
// ---------------------------------------------------------------------------
describe('#1348 clear-throws stay local (per-entry catch last resort)', () => {
  it('clearExpirationEffects throwing mid-clear is loud-retained for the next seam; later sibling still matures', () => {
    const poison = { target: 'Orc', effects: [{ type: 'condition', condition: 'restrained' }], appliedRound: 1, expiryRounds: 2, expireOnCreatureName: null };
    const sibling = { target: 'Troll', effects: [{ type: 'condition', condition: 'blinded' }], appliedRound: 1, expiryRounds: 2, expireOnCreatureName: null };
    clearExpirationEffects.mockImplementationOnce(() => { throw new Error('clear blew up'); });

    const r = processExpirationList([poison, sibling], 3, OWNER, CAMPAIGN, OWNER);

    // Poison entry fails locally and is RETAINED (retry/audit at the next
    // seam), the sibling behind it matures — pre-fix the throw escaped to
    // the caller outer catch and starved the sibling.
    expect(r.processed).toEqual([poison]);
    expect(r.expiredCount).toBe(1);
    expect(r.changed).toBe(true);
    expect(clearExpirationEffects).toHaveBeenCalledTimes(2);
    expect(clearExpirationEffects).toHaveBeenLastCalledWith(sibling.effects, 'Troll', OWNER, CAMPAIGN, sibling);
    const throws = warnCalls('[expirationQueue] entry processing failed — retained for next seam');
    expect(throws).toHaveLength(1);
    expect(throws[0][2]).toBeInstanceOf(Error);
  });
});

// ---------------------------------------------------------------------------
// OWNER DURATION LAW (AGENTS.md 2026-11-29) — the FULL SWEEP-CLASS LADDER.
// Finite counts ALWAYS ride the entry; the `until` marker selects WHICH
// seams additionally drain it:
//   class 1  NO marker   → count only, drained by NO sweep seam
//   'combat'             → newCombat (initiative roll/board clear) + short + long
//   'rest'               → short + long ONLY (never an initiative roll)
//   'longRest'           → long ONLY
//   class 5 indeterminate (no finite authored duration, no marker) → manual GM
//                          action only — survives ALL seams.
// ---------------------------------------------------------------------------
describe('owner duration law (2026-11-29) — sweep-class ladder in the queue', () => {
  const ladder = (until, over = {}) => {
    const entry = {
      target: 'Hero',
      effects: [{ type: 'condition', condition: 'restrained' }],
      appliedRound: 1,
      expiryRounds: 100,
      expireOnCreatureName: null,
    };
    if (until) entry.until = until;
    return { ...entry, ...over };
  };

  // LANE C (2026-11-29): the UNIVERSAL ELAPSED-TIME LADDER classifier —
  // single source of truth for every producer that derives a sweep class
  // from an authored FINITE round count (zoneDurationClock parser,
  // conditionHandler, greaseAreaSaveHandler, beholderEyeRayService,
  // saveProcessing immunity grant all route through it).
  it('sweepClassForRounds is the law ladder verbatim: no count ⇒ caller decides; <10 NO marker; 10–599 combat; 600–14399 rest; ≥14400 longRest (boundaries at the law rates 1 h = 600, 24 h = 14,400)', () => {
    expect(sweepClassForRounds(undefined)).toBeUndefined();
    expect(sweepClassForRounds(null)).toBeUndefined();
    expect(sweepClassForRounds(Infinity)).toBeUndefined();
    expect(sweepClassForRounds(NaN)).toBeUndefined();
    expect(sweepClassForRounds('10')).toBeUndefined(); // non-finite byte: caller decides
    expect(sweepClassForRounds(0)).toBeUndefined();
    expect(sweepClassForRounds(9)).toBeUndefined();  // class 1: sub-minute plain finite
    expect(sweepClassForRounds(10)).toBe('combat');  // 1 minute boundary
    expect(sweepClassForRounds(100)).toBe('combat'); // 10 minutes
    expect(sweepClassForRounds(599)).toBe('combat');
    expect(sweepClassForRounds(600)).toBe('rest');   // 1 hour boundary
    expect(sweepClassForRounds(4800)).toBe('rest');  // 8 hours (Mage Armor)
    expect(sweepClassForRounds(14399)).toBe('rest');
    expect(sweepClassForRounds(14400)).toBe('longRest'); // 24 hours boundary
    expect(sweepClassForRounds(86400)).toBe('longRest');
  });

  it('SWEEP_CLASS_SEAMS is the ladder verbatim; classifier verdicts land on their row; unknown marker / class-1 / null entry drain at NO seam', () => {
    expect(SWEEP_CLASS_SEAMS).toEqual({
      combat: ['newCombat', 'shortRest', 'longRest'],
      rest: ['shortRest', 'longRest'],
      longRest: ['longRest'],
    });
    // Every classified class lands on its table row.
    for (const cls of ['combat', 'rest', 'longRest']) {
      expect(entryDrainsAtSweepSeam({ until: cls }, SWEEP_CLASS_SEAMS[cls][0])).toBe(true);
    }
    // Class-1 verdicts drain at no seam.
    for (const rounds of [undefined, 1, 9]) {
      const until = sweepClassForRounds(rounds);
      for (const seam of ['newCombat', 'shortRest', 'longRest']) {
        expect(entryDrainsAtSweepSeam({ until }, seam)).toBe(false);
      }
    }
    // Unknown marker: manual-only posture, never a guessed class (raw args —
    // nothing JSON-flattened). The full class×seam drain behaviour is pinned
    // end-to-end by the seam matrix below.
    expect(entryDrainsAtSweepSeam(ladder('bonkers'), 'longRest')).toBe(false);
    expect(entryDrainsAtSweepSeam(ladder(null), 'longRest')).toBe(false);
    expect(entryDrainsAtSweepSeam(null, 'longRest')).toBe(false);
  });

  it('sweepClassEarlyEndCopy is class-true for every ladder rung and null for unmarked/unknown (Q9 display law)', () => {
    expect(sweepClassEarlyEndCopy('combat')).toBe('a new combat or a rest ends it earlier');
    expect(sweepClassEarlyEndCopy('rest')).toBe('a rest ends it earlier');
    expect(sweepClassEarlyEndCopy('longRest')).toBe('a long rest ends it earlier');
    expect(sweepClassEarlyEndCopy(undefined)).toBeNull();
    expect(sweepClassEarlyEndCopy(null)).toBeNull();
    expect(sweepClassEarlyEndCopy('bonkers')).toBeNull();
  });

  const seams = [
    ['newCombat', ['combat']],
    ['shortRest', ['combat', 'rest']],
    ['longRest', ['combat', 'rest', 'longRest']],
  ];
  for (const [seam, drainClasses] of seams) {
    it(`sweep seam '${seam}' drains exactly classes [${drainClasses.join(', ')}] — once each; unmarked and higher classes survive untouched (raw-arg capture)`, () => {
      const none = ladder(null);
      const combat = ladder('combat');
      const rest = ladder('rest');
      const longRest = ladder('longRest');
      const all = [none, combat, rest, longRest];
      getRuntimeValue.mockImplementation((name, key) => (name === OWNER && key === KEY ? all : null));

      const swept = sweepCombatScopedExpirations({ campaignName: CAMPAIGN, ownerName: OWNER, seam });

      expect(swept).toBe(drainClasses.length);
      // Exactly-once dispatch, raw entry identity, in list order.
      const dispatched = clearExpirationEffects.mock.calls.map((c) => c[4]);
      expect(dispatched).toHaveLength(drainClasses.length);
      all.filter((e) => drainClasses.includes(e.until)).forEach((e) => {
        expect(clearExpirationEffects).toHaveBeenCalledTimes(drainClasses.length);
        expect(clearExpirationEffects).toHaveBeenCalledWith(e.effects, 'Hero', OWNER, CAMPAIGN, e);
      });
      // Survivor rewrite carries the non-drained entries BY IDENTITY.
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      const [store, key, kept, campaign] = setRuntimeValue.mock.calls[0];
      expect([store, key, campaign]).toEqual([OWNER, KEY, CAMPAIGN]);
      expect(kept).toEqual(all.filter((e) => !drainClasses.includes(e.until)));
      all.filter((e) => !drainClasses.includes(e.until)).forEach((e) => {
        expect(kept.includes(e)).toBe(true); // same object identity — verbatim bytes
      });
      expect(consoleSpy).not.toHaveBeenCalled();
    });
  }

  it('default seam stays newCombat (byte-parity for every pre-ladder caller): an args-object without seam drains only until:combat', () => {
    const combat = ladder('combat');
    const rest = ladder('rest');
    getRuntimeValue.mockImplementation((name, key) => (name === OWNER && key === KEY ? [combat, rest] : null));
    expect(sweepCombatScopedExpirations({ campaignName: CAMPAIGN, ownerName: OWNER })).toBe(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(OWNER, KEY, [rest], CAMPAIGN);
  });

  it('canonical owner-law clock (1 minute = 10 rounds): the marker class NEVER affects count maturity — held at round 12, matures at exactly 13, silently, for every class', () => {
    for (const until of [null, 'combat', 'rest', 'longRest']) {
      vi.clearAllMocks();
      const entry = ladder(until, { appliedRound: 3, expiryRounds: 10 });
      const held = processExpirationList([entry], 12, OWNER, CAMPAIGN, OWNER);
      expect(held, String(until)).toEqual({ processed: [entry], expiredCount: 0, changed: false });
      const matured = processExpirationList([entry], 13, OWNER, CAMPAIGN, OWNER);
      expect(matured, String(until)).toEqual({ processed: [], expiredCount: 1, changed: true });
      expect(clearExpirationEffects).toHaveBeenCalledWith(entry.effects, 'Hero', OWNER, CAMPAIGN, entry);
      expect(consoleSpy).not.toHaveBeenCalled();
    }
  });

  it('indeterminate shapes survive EVERY seam and the round tick with ZERO writes — unmarked finite, unknown marker, creature-anchor hold, null-rounds unmarked (manual GM action is their only drain)', () => {
    const creatureAnchorHold = { target: 'Petrified', effects: [{ type: 'condition', condition: 'petrified' }], appliedRound: 1, expireOnCreatureName: 'Petrified' }; // rounds ?? Infinity creature-anchor
    const nullRoundsUnmarked = { target: 'Cursed', effects: [{ type: 'condition', condition: 'charmed' }], appliedRound: 1, expiryRounds: null, expireOnCreatureName: null }; // no marker ⇒ manual-only
    const sweepHolds = [ladder(null), ladder('bonkers'), creatureAnchorHold];
    getRuntimeValue.mockImplementation((name, key) => (name === OWNER && key === KEY ? sweepHolds : null));

    for (const [seam] of seams) {
      expect(sweepCombatScopedExpirations({ campaignName: CAMPAIGN, ownerName: OWNER, seam })).toBe(0);
    }
    // Round seams hold the no-clock shapes silently too (no fabricated clock,
    // no drain); activeName mismatch keeps the creature anchor held as well.
    const r = processExpirationList([creatureAnchorHold, nullRoundsUnmarked], 99999, OWNER, CAMPAIGN, 'Someone Else');
    expect(r).toEqual({ processed: [creatureAnchorHold, nullRoundsUnmarked], expiredCount: 0, changed: false });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(clearExpirationEffects).not.toHaveBeenCalled();
    expect(consoleSpy).not.toHaveBeenCalled();
  });
});
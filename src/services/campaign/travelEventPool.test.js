// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:49:19
// travel-events-expansion plan — the pure content machinery: the ONE picker
// (terrain filter + archetype weight bias + the per-campaign dedupe ledger +
// the seeded re-skin pass + challenge expansion), the challenge instance/outcome
// builders, the journey set-piece slot + promise hook, and the data-integrity
// pins against the real /data/ files (every challenge row resolves, ids unique,
// every terrain hosted).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  pickTravelEvent,
  buildChallengeInstance,
  determineChallengeOutcome,
  summarizeEffects,
  journeySlotHex,
  promiseHookGranted,
  pickJourneyChallenge,
  abilityModifierFor,
  readEventModShift,
  eventModShiftValue,
  routeArchetypeOf,
  shapeReadEventRows,
  shapeReadChallenges,
} from './travelEventPool.js';
import travelEventsJson from '../../../public/data/travel-events.json';
import travelChallengesJson from '../../../public/data/travel-challenges.json';

// ── Fixtures ─────────────────────────────────────────────────────────────────
const LEGACY_ROW = {
  id: 'plains-hazard-sinkhole', terrain: 'plains', type: 'hazard', weight: 15,
  title: 'Hidden Sinkhole', description: 'The ground gives way.',
};
const OTHER_ROW = {
  id: 'plains-combat-wolves', terrain: 'plains', type: 'combat', weight: 20,
  title: 'Wolves on the Hunt', description: 'A pack circles.',
};
const CHALLENGE_DEF = {
  id: 'plains-puzzle-wagon', title: 'The Broken Wagon', description: 'A wagon blocks the trail.',
  kind: 'puzzle', terrains: ['plains'],
  approaches: [
    { label: 'Lever it', ability: 'Strength', dc: 13, successText: 'Free.', failureText: 'Stuck.' },
    { label: 'Read it', ability: 'Intelligence', dc: 12, successText: 'Seen.', failureText: 'Missed.' },
  ],
  successesNeeded: 2, failuresAllowed: 2,
  onSuccess: { effects: [] },
  onPartial: { effects: [{ kind: 'timeLoss', cost: 1 }] },
  onFail: { effects: [{ kind: 'hp', mode: 'damage', amount: 4 }] },
};
const CHALLENGE_ROW = {
  id: 'plains-challenge-wagon', terrain: 'plains', type: 'challenge', weight: 8,
  challengeId: 'plains-puzzle-wagon',
};
const SETPIECE_DEF = {
  ...CHALLENGE_DEF,
  id: 'plains-setpiece-storm', kind: 'setpiece', title: 'The Storm',
};

describe('shapeReadEventRows', () => {
  it('keeps legacy rows and well-formed challenge rows, drops junk; a non-array answers []', () => {
    const rows = shapeReadEventRows([
      LEGACY_ROW, CHALLENGE_ROW,
      null, 'junk',
      { ...LEGACY_ROW, weight: 'heavy' },              // non-finite weight
      { ...LEGACY_ROW, id: '' },                       // empty id
      { id: 'x', terrain: 'plains', type: 'challenge', weight: 5 }, // no challengeId
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.map(r => r.id)).toEqual(['plains-hazard-sinkhole', 'plains-challenge-wagon']);
    expect(shapeReadEventRows(null)).toEqual([]);
    expect(shapeReadEventRows('rows')).toEqual([]);
  });
});

describe('shapeReadChallenges', () => {
  it('keeps well-formed defs and drops malformed ones', () => {
    const kept = shapeReadChallenges([
      CHALLENGE_DEF,
      { ...CHALLENGE_DEF, id: 'bad-kind', kind: 'nonsense' },
      { ...CHALLENGE_DEF, id: 'one-approach', approaches: [CHALLENGE_DEF.approaches[0]] },
      { ...CHALLENGE_DEF, id: 'bad-effect', onFail: { effects: [{ kind: 'nope' }] } },
    ]);
    expect(kept.map(c => c.id)).toEqual(['plains-puzzle-wagon']);
  });

  it('an onPartial-less def is shape-valid (normalized at build)', () => {
    const withoutPartial = { ...CHALLENGE_DEF };
    delete withoutPartial.onPartial;
    expect(shapeReadChallenges([withoutPartial])).toHaveLength(1);
  });
});

describe('pickTravelEvent — terrain filter + archetype weights', () => {
  let randomSpy;
  beforeEach(() => { randomSpy = vi.spyOn(Math, 'random'); });
  afterEach(() => randomSpy.mockRestore());

  it('only ever picks from the requested terrain', () => {
    const rows = [LEGACY_ROW, { ...OTHER_ROW, id: 'forest-x', terrain: 'forest' }];
    randomSpy.mockReturnValue(0);
    const picked = pickTravelEvent({ terrain: 'plains', eventRows: rows });
    expect(picked.instance.terrain).toBe('plains');
    expect(picked.instance.type).toBe('hazard');
  });

  it('no rows for the terrain → null (honest decline)', () => {
    expect(pickTravelEvent({ terrain: 'jungle', eventRows: [LEGACY_ROW] })).toBeNull();
    expect(pickTravelEvent({ terrain: 'plains', eventRows: [] })).toBeNull();
  });

  // The camp night watch's combat-only draw (owner ask 2027-01-02): the
  // typeFilter restricts the pool BEFORE the dedupe/reskin/weight machinery.
  // Three combat rows keep the filtered pool above the thin threshold (2), so
  // the pick stays pristine and deterministic under the mocked roll.
  it('typeFilter restricts the draw to one event type (the camp watch\'s combat draw)', () => {
    const rows = [
      LEGACY_ROW,
      OTHER_ROW,
      { ...OTHER_ROW, id: 'plains-combat-bandits', title: 'Bandits at the Fire', description: 'A cutpurse circles.' },
      { ...OTHER_ROW, id: 'plains-combat-wargs', title: 'Wargs at the Treeline', description: 'Low growls.' },
    ];
    randomSpy.mockReturnValue(0); // the FIRST band — hazard without the filter; wolves with it
    const picked = pickTravelEvent({ terrain: 'plains', eventRows: rows, typeFilter: 'combat' });
    expect(picked.instance.type).toBe('combat');
    expect(picked.instance.id).toBe('plains-combat-wolves');
    expect(picked.reskinned).toBe(false);
    // No rows of the type for the terrain → the honest decline (null).
    expect(pickTravelEvent({ terrain: 'plains', eventRows: [LEGACY_ROW], typeFilter: 'combat' })).toBeNull();
    // The filter composes with the terrain filter (a forest combat row never
    // rides a plains draw).
    expect(pickTravelEvent({
      terrain: 'plains', eventRows: [{ ...OTHER_ROW, id: 'forest-wolves', terrain: 'forest' }], typeFilter: 'combat',
    })).toBeNull();
  });

  it('the archetype weight bias reshapes the pick (combat ×2 steals the band from hazard)', () => {
    // plains pool: [hazard 15, combat 20]. Unbiomed total 35 — a 0.35 roll is
    // 12.25, inside the hazard band (ends at 15) → hazard. Biased (combat ×2 →
    // 40, total 55) the same 0.35 roll is 19.25 — past hazard's 15, inside
    // combat → combat. The bias reshapes the bands, never the rows.
    const rows = [LEGACY_ROW, OTHER_ROW];
    randomSpy.mockReturnValue(0.35);
    expect(pickTravelEvent({ terrain: 'plains', eventRows: rows }).instance.type).toBe('hazard');
    randomSpy.mockReturnValue(0.35);
    expect(pickTravelEvent({
      terrain: 'plains', eventRows: rows, routeArchetype: { eventWeights: { combat: 2 } },
    }).instance.type).toBe('combat');
  });

  it('a malformed eventWeights object degrades to unbiomed (shape-read, not a crash)', () => {
    randomSpy.mockReturnValue(0);
    const result = pickTravelEvent({
      terrain: 'plains', eventRows: [LEGACY_ROW, OTHER_ROW], routeArchetype: { eventWeights: 'combat' },
    });
    expect(result.instance.type).toBe('hazard');
  });
});

describe('pickTravelEvent — the dedupe ledger', () => {
  let randomSpy;
  // A 4-row terrain pool: 1 used leaves 3 unused (ABOVE the thin threshold →
  // pristine picks); 2 used leaves 2 (AT it → re-skin).
  const FOUR_ROWS = [
    LEGACY_ROW,
    OTHER_ROW,
    { id: 'plains-discovery-cart', terrain: 'plains', type: 'discovery', weight: 15, title: 'Abandoned Cart', description: 'A broken cart.' },
    { id: 'plains-npc-merchant', terrain: 'plains', type: 'npc', weight: 15, title: 'Travelling Merchant', description: 'A caravan waves.' },
  ];
  beforeEach(() => { randomSpy = vi.spyOn(Math, 'random'); });
  afterEach(() => randomSpy.mockRestore());

  it('the thin threshold is 2 unused: 3 unused stay pristine (used ids filtered out), 2 unused re-skin', () => {
    // 4 rows, 1 used → 3 unused (> RESKIN_THIN_UNUSED) → pristine; the used id
    // is never picked — a high roll lands on the LAST pristine row.
    randomSpy.mockReturnValue(0.99);
    const pristine = pickTravelEvent({
      terrain: 'plains', eventRows: FOUR_ROWS, usedIds: [LEGACY_ROW.id],
    });
    expect(pristine.reskinned).toBe(false);
    expect(pristine.instance.id).toBe('plains-npc-merchant');
    // 4 rows, 2 used → 2 unused (≤ 2) → re-skin.
    randomSpy.mockReturnValue(0);
    expect(pickTravelEvent({
      terrain: 'plains', eventRows: FOUR_ROWS, usedIds: [LEGACY_ROW.id, OTHER_ROW.id],
    }).reskinned).toBe(true);
  });

  it('re-skins when the unused pool runs empty (instance id gains the ledger suffix)', () => {
    const rows = [LEGACY_ROW];
    randomSpy.mockReturnValue(0);
    const picked = pickTravelEvent({ terrain: 'plains', eventRows: rows, usedIds: [LEGACY_ROW.id] });
    expect(picked.reskinned).toBe(true);
    expect(picked.instance.id).toBe(`${LEGACY_ROW.id}@r1`);
    // Visibly re-flavored: title gains an epithet, description gains a clause.
    expect(picked.instance.title).not.toBe(LEGACY_ROW.title);
    expect(picked.instance.description).not.toBe(LEGACY_ROW.description);
    expect(picked.instance.title).toContain(LEGACY_ROW.title);
  });

  it('the re-skin is deterministic for the same terrain + base + ledger size', () => {
    const rows = [LEGACY_ROW];
    const a = pickTravelEvent({ terrain: 'plains', eventRows: rows, usedIds: [LEGACY_ROW.id] });
    const b = pickTravelEvent({ terrain: 'plains', eventRows: rows, usedIds: [LEGACY_ROW.id] });
    expect(a.instance.title).toBe(b.instance.title);
    expect(a.instance.description).toBe(b.instance.description);
    expect(a.instance.id).toBe(b.instance.id);
  });
});

describe('pickTravelEvent — challenge rows', () => {
  let randomSpy;
  // A 5-row pool (4 legacy + the challenge row) keeps the challenge row in
  // PRISTINE mode (5 unused > the thin threshold) so the expansion is observed
  // without the re-skin pass.
  const PRISTINE_POOL = [
    LEGACY_ROW, OTHER_ROW,
    { id: 'plains-discovery-cart', terrain: 'plains', type: 'discovery', weight: 15, title: 'Abandoned Cart', description: 'A broken cart.' },
    { id: 'plains-npc-merchant', terrain: 'plains', type: 'npc', weight: 15, title: 'Travelling Merchant', description: 'A caravan waves.' },
    CHALLENGE_ROW,
  ];
  beforeEach(() => { randomSpy = vi.spyOn(Math, 'random'); });
  afterEach(() => randomSpy.mockRestore());

  it('expands a challenge row into a full challenge instance', () => {
    // 0.95 lands in the challenge row's weight band (the last of 5 rows).
    randomSpy.mockReturnValue(0.95);
    const picked = pickTravelEvent({
      terrain: 'plains', eventRows: PRISTINE_POOL, challengeRows: [CHALLENGE_DEF],
    });
    expect(picked.reskinned).toBe(false);
    expect(picked.instance.type).toBe('challenge');
    expect(picked.instance.id).toBe('plains-puzzle-wagon');
    expect(picked.instance.source).toBe('wander');
    expect(picked.instance.approaches).toHaveLength(2);
    expect(picked.instance.successesNeeded).toBe(2);
    expect(picked.instance.onPartial.effects).toEqual([{ kind: 'timeLoss', cost: 1 }]);
  });

  it('filters a challenge row out once its DEF id is in the ledger', () => {
    // The ledger holds the challenge DEF id (the plan's "event/challenge ids"
    // law) — the row is filtered even though its ROW id was never recorded.
    randomSpy.mockReturnValue(0.95);
    const picked = pickTravelEvent({
      terrain: 'plains', eventRows: PRISTINE_POOL, challengeRows: [CHALLENGE_DEF],
      usedIds: ['plains-puzzle-wagon'],
    });
    // 4 unused legacy rows remain (> threshold) → pristine; the challenge row
    // is gone, so the high roll lands on the last legacy row instead.
    expect(picked.reskinned).toBe(false);
    expect(picked.instance.type).not.toBe('challenge');
    expect(picked.instance.id).toBe('plains-npc-merchant');
  });

  it('a challenge row whose def is missing declines the roll (loudly, never junk)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    randomSpy.mockReturnValue(0);
    const picked = pickTravelEvent({
      terrain: 'plains', eventRows: [CHALLENGE_ROW], challengeRows: [],
    });
    expect(picked).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe('buildChallengeInstance', () => {
  it('normalizes a missing onPartial to an empty effects list (one canonical shape)', () => {
    const withoutPartial = { ...CHALLENGE_DEF };
    delete withoutPartial.onPartial;
    const instance = buildChallengeInstance(withoutPartial, { terrain: 'plains' });
    expect(instance.onPartial).toEqual({ effects: [] });
    expect(instance.successes).toBe(0);
    expect(instance.failures).toBe(0);
    expect(instance.attempts).toEqual([]);
    expect(instance.outcome).toBeNull();
    expect(instance.grantedSuccess).toBe(false);
  });

  it('carries the promise hook granted success + source + terrain', () => {
    const instance = buildChallengeInstance(CHALLENGE_DEF, {
      terrain: 'plains', source: 'journey', startSuccesses: 1,
    });
    expect(instance.successes).toBe(1);
    expect(instance.grantedSuccess).toBe(true);
    expect(instance.source).toBe('journey');
    expect(instance.terrain).toBe('plains');
  });
});

describe('determineChallengeOutcome', () => {
  const base = buildChallengeInstance(CHALLENGE_DEF, { terrain: 'plains' });

  it('null while the challenge waits below both thresholds (an empty roster never exhausts — the GM can still adjudicate)', () => {
    expect(determineChallengeOutcome({ ...base, successes: 1, failures: 1 }, 2, 4)).toBeNull();
    // A zero roster must never trip the partial line (0 attempts vs 0 pairs is
    // NOT exhaustion).
    expect(determineChallengeOutcome(base, 0, 0)).toBeNull();
  });

  it('success at the success threshold (outranks a simultaneous failure line)', () => {
    expect(determineChallengeOutcome({ ...base, successes: 2, failures: 2 }, 4, 4)).toBe('success');
  });

  it('fail at the failure threshold', () => {
    expect(determineChallengeOutcome({ ...base, successes: 0, failures: 2 }, 2, 4)).toBe('fail');
  });

  it('partial when every approach × character pair is tried', () => {
    // 2 approaches × 3 characters = 6 attempts, neither threshold reached.
    expect(determineChallengeOutcome({ ...base, successes: 1, failures: 1 }, 6, 3)).toBe('partial');
  });
});

describe('summarizeEffects', () => {
  it('summarizes every expressible kind', () => {
    expect(summarizeEffects([{ kind: 'timeLoss', cost: 1 }])).toBe('1 hex of travel lost');
    expect(summarizeEffects([{ kind: 'timeLoss', cost: 2 }])).toBe('2 hexes of travel lost');
    expect(summarizeEffects([{ kind: 'exhaustion', delta: 1 }])).toBe('1 exhaustion to all');
    expect(summarizeEffects([{ kind: 'exhaustion', delta: -1 }])).toBe('1 exhaustion eased from all');
    expect(summarizeEffects([{ kind: 'hp', mode: 'damage', amount: 5 }])).toBe('5 damage each');
    expect(summarizeEffects([{ kind: 'hp', mode: 'heal', amount: 3 }])).toBe('3 healing each');
    expect(summarizeEffects([{ kind: 'eventMod', shift: 0.05, hexes: 3 }])).toBe('+5% encounter chance for 3 hexes');
    expect(summarizeEffects([{ kind: 'eventMod', shift: -0.03, hexes: 1 }])).toBe('-3% encounter chance for 1 hex');
    expect(summarizeEffects([{ kind: 'reroll', count: 1 }])).toBe('+1 re-roll');
  });

  it('joins multiple effects, drops unknown kinds, and reads "no cost" for empty/absent lists', () => {
    expect(summarizeEffects([
      { kind: 'timeLoss', cost: 1 }, { kind: 'hp', mode: 'damage', amount: 3 }, { kind: 'nope' },
    ])).toBe('1 hex of travel lost · 3 damage each');
    expect(summarizeEffects([])).toBe('no cost');
    expect(summarizeEffects(null)).toBe('no cost');
  });
});

describe('journey slot + promise hook', () => {
  it('journeySlotHex reads the slot hex, shape-guarded', () => {
    expect(journeySlotHex({ journeyChallenge: { hex: { col: 3, row: 4 } } })).toEqual({ col: 3, row: 4 });
    expect(journeySlotHex({ journeyChallenge: null })).toBeNull();
    expect(journeySlotHex({ journeyChallenge: { hex: { col: 'x', row: 4 } } })).toBeNull();
    expect(journeySlotHex(null)).toBeNull();
  });

  it('promiseHookGranted honors a successfully-rolled firstChallengeSuccess hook', () => {
    expect(promiseHookGranted({
      knowledge: [{ effect: 'firstChallengeSuccess', success: true }],
    })).toBe(true);
    expect(promiseHookGranted({
      knowledge: [{ effect: 'firstChallengeSuccess', success: false }],
    })).toBe(false);
    expect(promiseHookGranted({
      knowledge: [{ effect: 'other', success: true }],
    })).toBe(false);
    expect(promiseHookGranted({ knowledge: [] })).toBe(false);
    expect(promiseHookGranted(null)).toBe(false);
  });

  it('pickJourneyChallenge prefers the set-piece, then any unused, then declines', () => {
    const rows = [CHALLENGE_DEF, SETPIECE_DEF];
    expect(pickJourneyChallenge({ terrain: 'plains', challengeRows: rows }).id).toBe('plains-setpiece-storm');
    // Set-piece used → the puzzle def is the fallback.
    expect(pickJourneyChallenge({
      terrain: 'plains', challengeRows: rows, usedIds: ['plains-setpiece-storm'],
    }).id).toBe('plains-puzzle-wagon');
    // Everything used → decline (the slot does not fire).
    expect(pickJourneyChallenge({
      terrain: 'plains', challengeRows: rows, usedIds: ['plains-setpiece-storm', 'plains-puzzle-wagon'],
    })).toBeNull();
    // Wrong terrain → decline.
    expect(pickJourneyChallenge({ terrain: 'desert', challengeRows: rows })).toBeNull();
  });
});

describe('abilityModifierFor', () => {
  // A skill deliberately shares the core ability's name ('Strength' under
  // Wisdom, bonus 9) so the core-first precedence is OBSERVABLE, not assumed.
  const stats = {
    abilities: [
      { name: 'Strength', bonus: 2, skills: [{ name: 'Athletics', bonus: 4 }] },
      { name: 'Wisdom', bonus: 1, skills: [{ name: 'Survival', bonus: 3 }, { name: 'Strength', bonus: 9 }] },
    ],
  };

  it('reads the core ability bonus first, falling through to a skill of that name', () => {
    // 'Strength' resolves to the CORE bonus (2), never the same-named skill (9).
    expect(abilityModifierFor(stats, 'Strength')).toBe(2);
    expect(abilityModifierFor(stats, 'Survival')).toBe(3);
    expect(abilityModifierFor(stats, 'Athletics')).toBe(4);
  });

  it('null when the stats are not hydrated (the roll lane refuses, never a silent +0)', () => {
    expect(abilityModifierFor(null, 'Strength')).toBeNull();
    expect(abilityModifierFor({}, 'Strength')).toBeNull();
    expect(abilityModifierFor(stats, 'Nonexistent')).toBeNull();
  });
});

describe('readEventModShift / eventModShiftValue', () => {
  it('reads a live shift, declines corrupt/absent bytes', () => {
    expect(readEventModShift({ shift: 0.05, hexes: 3 })).toEqual({ shift: 0.05, hexes: 3 });
    expect(readEventModShift({ shift: 0.05, hexes: 0 })).toBeNull();
    expect(readEventModShift({ shift: 'high', hexes: 3 })).toBeNull();
    expect(readEventModShift(null)).toBeNull();
    expect(eventModShiftValue({ shift: 0.05, hexes: 3 })).toBe(0.05);
    expect(eventModShiftValue(null)).toBe(0);
    expect(eventModShiftValue(undefined)).toBe(0);
  });
});

describe('routeArchetypeOf', () => {
  it('shape-reads the committed archetype (null when absent)', () => {
    const archetype = { id: 'wilderness', label: 'Wilderness' };
    expect(routeArchetypeOf({ archetype })).toBe(archetype);
    expect(routeArchetypeOf({})).toBeNull();
    expect(routeArchetypeOf(null)).toBeNull();
  });
});

describe('data integrity — the real /data/ files', () => {
  it('every event row is shape-valid with a unique id', () => {
    const rows = shapeReadEventRows(travelEventsJson);
    expect(rows).toHaveLength(travelEventsJson.length);
    const ids = rows.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every challenge def is shape-valid with a unique id', () => {
    const defs = shapeReadChallenges(travelChallengesJson);
    expect(defs).toHaveLength(travelChallengesJson.length);
    const ids = defs.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every challenge event row references a resolvable challenge def', () => {
    const defIds = new Set(shapeReadChallenges(travelChallengesJson).map(c => c.id));
    const challengeRows = shapeReadEventRows(travelEventsJson).filter(r => r.type === 'challenge');
    expect(challengeRows.length).toBeGreaterThan(0);
    for (const row of challengeRows) {
      expect(defIds.has(row.challengeId), `${row.id} -> ${row.challengeId}`).toBe(true);
    }
  });

  it('every terrain hosts event rows, and every challenge row terrain is hosted by its def', () => {
    const rows = shapeReadEventRows(travelEventsJson);
    const terrains = new Set(rows.map(r => r.terrain));
    for (const t of ['plains', 'forest', 'hills', 'mountains', 'desert', 'swamp', 'tundra', 'beach']) {
      expect(terrains.has(t), `terrain ${t} has no event rows`).toBe(true);
    }
    const defs = new Map(shapeReadChallenges(travelChallengesJson).map(c => [c.id, c]));
    for (const row of rows.filter(r => r.type === 'challenge')) {
      expect(defs.get(row.challengeId).terrains).toContain(row.terrain);
    }
  });

  it('the challenge content covers all five kinds', () => {
    // The 2–4 approaches bound needs no loop here: shapeReadChallenges DROPS a
    // def outside it, which fails the shape-valid length pin above first.
    const kinds = new Set(shapeReadChallenges(travelChallengesJson).map(c => c.kind));
    expect(kinds).toEqual(new Set(['puzzle', 'chase', 'social', 'hazard', 'setpiece']));
  });
});

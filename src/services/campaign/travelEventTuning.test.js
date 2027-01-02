// GM encounter tuning (owner request 2027-01-02): the pure recompute behind
// the event dialog's roster steppers. Pins: the qty clamp + refusal faces
// (validate-first, zero writes), the totalXP recompute, the difficulty-label
// recompute against the SAME Medium band the fire lane builds against
// (enhanceCombatEvent difficulty:1 — 4×level-4 party: threshold 1000; 8
// wolves = Medium, 9 = Hard, 20 = Deadly), the prose-follows-roster law
// (owner ruling 2026-12-06), the no-mutation guarantee, and the stale-base
// refusal (bug-travel-event-tune-multi-apply — a tune whose base diverges
// from the stored truth is refused, zero writes).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { tuneEncounterRoster, MAX_TUNED_QTY } from './travelEventTuning.js';
import { buildCombatEventProse } from './travelEventProse.js';

const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
afterEach(() => errorSpy.mockClear());

// The REAL fired-event shape: enhanceCombatEvent's encounter rows spread the
// bestiary monster row (index/name/qty/xp/type all ride) + the suggestion's
// totalXP + difficultyLabel. 4×level-4 party: Medium threshold = 4×250 =
// 1000; 8 wolves (400 XP, ratio 2 ×2) = 800 effective = Medium.
const makeEvent = (rows = [{ index: 'wolf', name: 'Wolf', qty: 8, xp: 50, type: 'beast' }]) => ({
  id: 'plains-combat-wolves-on-the-hunt',
  type: 'combat',
  terrain: 'plains',
  title: 'Pack of Wolves',
  description: 'Eight wolves emerge from the tall grass.',
  encounter: {
    difficultyLabel: 'Medium',
    totalXP: 400,
    monsters: rows,
  },
});
const LEVELS_4x4 = [4, 4, 4, 4];

describe('tuneEncounterRoster — the recompute', () => {
  // The 5th argument is the stored truth the caller read at press time; every
  // recompute leg below presses against a FRESH base (stored === the event),
  // the shape a settled single-tab dialog is always in.
  it('+1 tunes the row, recomputes totalXP, and moves the label Medium → Hard', () => {
    const event = makeEvent();
    const tuned = tuneEncounterRoster(event, 0, 1, LEVELS_4x4, event);
    expect(tuned.encounter.monsters[0].qty).toBe(9);
    expect(tuned.encounter.totalXP).toBe(450);
    // 9 wolves vs party of 4: ratio 2.25 → ×2.5 → 1125 effective / 1000 = 1.125 → Hard.
    expect(tuned.encounter.difficultyLabel).toBe('Hard');
    expect(tuned.encounter.monsters[0].xp).toBe(50);
  });

  it('-1 tunes the row down and keeps the Medium band (350 XP ×2 = 0.7)', () => {
    const event = makeEvent();
    const tuned = tuneEncounterRoster(event, 0, -1, LEVELS_4x4, event);
    expect(tuned.encounter.monsters[0].qty).toBe(7);
    expect(tuned.encounter.totalXP).toBe(350);
    expect(tuned.encounter.difficultyLabel).toBe('Medium');
  });

  it('tuning up to the stepper ceiling reads Deadly (1000 XP ×4 = 4.0)', () => {
    let event = makeEvent();
    for (let i = 0; i < MAX_TUNED_QTY - 8; i += 1) {
      // Each tune's output is the next press's base AND the stored truth —
      // the rapid same-tab press chain (the optimistic store keeps them equal).
      event = tuneEncounterRoster(event, 0, 1, LEVELS_4x4, event);
    }
    expect(event.encounter.monsters[0].qty).toBe(MAX_TUNED_QTY);
    expect(event.encounter.totalXP).toBe(1000);
    expect(event.encounter.difficultyLabel).toBe('Deadly');
  });

  it('tunes only the target row of a mixed roster', () => {
    const event = makeEvent([
      { index: 'wolf', name: 'Wolf', qty: 4, xp: 50, type: 'beast' },
      { index: 'dire-wolf', name: 'Dire Wolf', qty: 2, xp: 200, type: 'beast' },
    ]);
    const tuned = tuneEncounterRoster(event, 1, 1, LEVELS_4x4, event);
    expect(tuned.encounter.monsters[0]).toEqual(event.encounter.monsters[0]);
    expect(tuned.encounter.monsters[1].qty).toBe(3);
    expect(tuned.encounter.totalXP).toBe(4 * 50 + 3 * 200);
  });

  it('rebuilds the prose from the TUNED roster (owner ruling 2026-12-06: prose never contradicts the rows)', () => {
    const event = makeEvent();
    const tuned = tuneEncounterRoster(event, 0, 1, LEVELS_4x4, event);
    const expected = buildCombatEventProse('plains', [{ name: 'Wolf', qty: 9, type: 'beast' }]);
    expect(tuned.title).toBe(expected.title);
    expect(tuned.description).toBe(expected.description);
    expect(tuned.description).toContain('Nine wolves');
  });

  it('never mutates the input event', () => {
    const event = makeEvent();
    const snapshot = JSON.parse(JSON.stringify(event));
    tuneEncounterRoster(event, 0, 1, LEVELS_4x4, event);
    expect(event).toEqual(snapshot);
  });
});

describe('tuneEncounterRoster — refusals (loud, zero writes)', () => {
  it.each`
    face                          | event                                              | row  | delta | levels
    ${'non-combat event'}         | ${{ ...makeEvent(), type: 'npc' }}                 | ${0} | ${1}  | ${LEVELS_4x4}
    ${'no encounter block'}       | ${{ ...makeEvent(), encounter: undefined }}        | ${0} | ${1}  | ${LEVELS_4x4}
    ${'null monster list'}        | ${{ ...makeEvent(), encounter: { monsters: null } }} | ${0} | ${1}  | ${LEVELS_4x4}
    ${'empty monster list'}       | ${{ ...makeEvent([]) }}                            | ${0} | ${1}  | ${LEVELS_4x4}
    ${'no party levels'}          | ${makeEvent()}                                     | ${0} | ${1}  | ${[]}
    ${'row index out of range'}   | ${makeEvent()}                                     | ${5} | ${1}  | ${LEVELS_4x4}
    ${'row carries no xp'}        | ${{ ...makeEvent(), encounter: { ...makeEvent().encounter, monsters: [{ name: 'Wolf', qty: 8 }] } }} | ${0} | ${1}  | ${LEVELS_4x4}
  `('refuses the $face', ({ event, row, delta, levels }) => {
    // Fresh base (stored === event): each face below reaches its OWN refusal,
    // never the stale-base one.
    expect(tuneEncounterRoster(event, row, delta, levels, event)).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it('refuses a non-integer or zero delta', () => {
    const event = makeEvent();
    expect(tuneEncounterRoster(event, 0, 1.5, LEVELS_4x4, event)).toBeNull();
    expect(tuneEncounterRoster(event, 0, 0, LEVELS_4x4, event)).toBeNull();
  });

  it('refuses the qty ceiling (+1 at MAX) and the qty floor (−1 at 1)', () => {
    const atMax = { ...makeEvent(), encounter: { ...makeEvent().encounter, monsters: [{ index: 'wolf', name: 'Wolf', qty: MAX_TUNED_QTY, xp: 50, type: 'beast' }] } };
    expect(tuneEncounterRoster(atMax, 0, 1, LEVELS_4x4, atMax)).toBeNull();
    const atFloor = { ...makeEvent(), encounter: { ...makeEvent().encounter, monsters: [{ index: 'wolf', name: 'Wolf', qty: 1, xp: 50, type: 'beast' }] } };
    expect(tuneEncounterRoster(atFloor, 0, -1, LEVELS_4x4, atFloor)).toBeNull();
    // The floor of ONE per species: the roster always keeps every species it
    // has (full reshuffles are the re-roll's job, not the stepper's).
    expect(tuneEncounterRoster(atFloor, 0, 1, LEVELS_4x4, atFloor).encounter.monsters[0].qty).toBe(2);
  });
});

// bug-travel-event-tune-multi-apply: one observed press applied the tune THREE
// times to the shared travel-pendingEvent key (qty 3→4→5→6 across three
// internally-consistent writes) — the tune lane was re-entered and re-incremented
// whatever state the closure happened to hold, putting a roster the GM never
// authored into the spawn authority. The stale-base law: the caller supplies
// the LIVE stored event at press time; a tune whose base diverges from it is
// refused (loud, zero writes) instead of re-applying against stale bytes.
describe('tuneEncounterRoster — stale-base refusal (bug-travel-event-tune-multi-apply)', () => {
  it('refuses a tune whose base diverges from the stored event (loud, null)', () => {
    // The shared truth moved on (the stored roster holds qty 8); the press
    // arrives through a stale closure base (qty 7). Tuning the stale base
    // would write a qty-8 roster the GM never authored over the stored one.
    const stored = makeEvent();
    const staleBase = {
      ...stored,
      encounter: { ...stored.encounter, monsters: [{ ...stored.encounter.monsters[0], qty: 7 }] },
    };
    const tuned = tuneEncounterRoster(staleBase, 0, 1, LEVELS_4x4, stored);
    expect(tuned).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    expect(errorSpy.mock.calls.at(-1)[0]).toContain('stale base');
  });

  it('refuses when the stored key is gone (consumed event) but the closure still holds one', () => {
    // Accept/Skip consumed the event (stored null) while the dialog's closure
    // still carries it — a tune would resurrect a consumed authority.
    const event = makeEvent();
    expect(tuneEncounterRoster(event, 0, 1, LEVELS_4x4, null)).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    expect(errorSpy.mock.calls.at(-1)[0]).toContain('stale base');
  });

  it('refuses a MISSING stored read — the guard is unconditional (no-fallback law)', () => {
    const event = makeEvent();
    expect(tuneEncounterRoster(event, 0, 1, LEVELS_4x4)).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    expect(errorSpy.mock.calls.at(-1)[0]).toContain('stale base');
  });

  it('proceeds when the stored bytes equal the base under a DIFFERENT object identity (SSE echo adoption)', () => {
    // An echo adopts identical bytes under a new identity — that base is still
    // the shared truth, so the press must NOT be false-refused.
    const event = makeEvent();
    const echoAdopted = JSON.parse(JSON.stringify(event));
    const tuned = tuneEncounterRoster(event, 0, 1, LEVELS_4x4, echoAdopted);
    expect(tuned).not.toBeNull();
    expect(tuned.encounter.monsters[0].qty).toBe(9);
  });

  it('a rapid same-tab press chain never false-refuses (each output becomes the next base AND the stored truth)', () => {
    // The optimistic write lane keeps closure base === stored truth at every
    // settled press — the 8-press ride shape stays one-write-per-press.
    let event = makeEvent();
    for (let i = 0; i < 5; i += 1) {
      const stored = event;
      event = tuneEncounterRoster(event, 0, 1, LEVELS_4x4, stored);
      expect(event).not.toBeNull();
    }
    expect(event.encounter.monsters[0].qty).toBe(13);
  });
});

// GM encounter tuning (owner request 2027-01-02): the pure recompute behind
// the event dialog's roster steppers. Pins: the qty clamp + refusal faces
// (validate-first, zero writes), the totalXP recompute, the difficulty-label
// recompute against the SAME Medium band the fire lane builds against
// (enhanceCombatEvent difficulty:1 — 4×level-4 party: threshold 1000; 8
// wolves = Medium, 9 = Hard, 20 = Deadly), the prose-follows-roster law
// (owner ruling 2026-12-06), and the no-mutation guarantee.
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
  it('+1 tunes the row, recomputes totalXP, and moves the label Medium → Hard', () => {
    const event = makeEvent();
    const tuned = tuneEncounterRoster(event, 0, 1, LEVELS_4x4);
    expect(tuned.encounter.monsters[0].qty).toBe(9);
    expect(tuned.encounter.totalXP).toBe(450);
    // 9 wolves vs party of 4: ratio 2.25 → ×2.5 → 1125 effective / 1000 = 1.125 → Hard.
    expect(tuned.encounter.difficultyLabel).toBe('Hard');
    expect(tuned.encounter.monsters[0].xp).toBe(50);
  });

  it('-1 tunes the row down and keeps the Medium band (350 XP ×2 = 0.7)', () => {
    const tuned = tuneEncounterRoster(makeEvent(), 0, -1, LEVELS_4x4);
    expect(tuned.encounter.monsters[0].qty).toBe(7);
    expect(tuned.encounter.totalXP).toBe(350);
    expect(tuned.encounter.difficultyLabel).toBe('Medium');
  });

  it('tuning up to the stepper ceiling reads Deadly (1000 XP ×4 = 4.0)', () => {
    let event = makeEvent();
    for (let i = 0; i < MAX_TUNED_QTY - 8; i += 1) {
      event = tuneEncounterRoster(event, 0, 1, LEVELS_4x4);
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
    const tuned = tuneEncounterRoster(event, 1, 1, LEVELS_4x4);
    expect(tuned.encounter.monsters[0]).toEqual(event.encounter.monsters[0]);
    expect(tuned.encounter.monsters[1].qty).toBe(3);
    expect(tuned.encounter.totalXP).toBe(4 * 50 + 3 * 200);
  });

  it('rebuilds the prose from the TUNED roster (owner ruling 2026-12-06: prose never contradicts the rows)', () => {
    const tuned = tuneEncounterRoster(makeEvent(), 0, 1, LEVELS_4x4);
    const expected = buildCombatEventProse('plains', [{ name: 'Wolf', qty: 9, type: 'beast' }]);
    expect(tuned.title).toBe(expected.title);
    expect(tuned.description).toBe(expected.description);
    expect(tuned.description).toContain('Nine wolves');
  });

  it('never mutates the input event', () => {
    const event = makeEvent();
    const snapshot = JSON.parse(JSON.stringify(event));
    tuneEncounterRoster(event, 0, 1, LEVELS_4x4);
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
    expect(tuneEncounterRoster(event, row, delta, levels)).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it('refuses a non-integer or zero delta', () => {
    expect(tuneEncounterRoster(makeEvent(), 0, 1.5, LEVELS_4x4)).toBeNull();
    expect(tuneEncounterRoster(makeEvent(), 0, 0, LEVELS_4x4)).toBeNull();
  });

  it('refuses the qty ceiling (+1 at MAX) and the qty floor (−1 at 1)', () => {
    const atMax = { ...makeEvent(), encounter: { ...makeEvent().encounter, monsters: [{ index: 'wolf', name: 'Wolf', qty: MAX_TUNED_QTY, xp: 50, type: 'beast' }] } };
    expect(tuneEncounterRoster(atMax, 0, 1, LEVELS_4x4)).toBeNull();
    const atFloor = { ...makeEvent(), encounter: { ...makeEvent().encounter, monsters: [{ index: 'wolf', name: 'Wolf', qty: 1, xp: 50, type: 'beast' }] } };
    expect(tuneEncounterRoster(atFloor, 0, -1, LEVELS_4x4)).toBeNull();
    // The floor of ONE per species: the roster always keeps every species it
    // has (full reshuffles are the re-roll's job, not the stepper's).
    expect(tuneEncounterRoster(atFloor, 0, 1, LEVELS_4x4).encounter.monsters[0].qty).toBe(2);
  });
});

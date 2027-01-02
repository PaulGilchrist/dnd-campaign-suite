// GM encounter tuning (owner request 2027-01-02): the PURE math behind the
// event dialog's roster steppers. A fired combat event's roster is party-
// scaled by generateEncounterSuggestions (enhanceCombatEvent — environments,
// CR band, quantity fill to the party, Easy/Medium/Hard/Deadly label); tuning
// lets the GM nudge one species' count before Accepting. ONE canonical
// recompute per tune: qty clamp → totalXP → monsterCount → difficulty label →
// prose rebuild. The owner's 2026-12-06 law (prose and roster never
// contradict — travelEventProse's reason for existing) rides every tune, so
// the title/description always describe the tuned roster, not the generated
// one. Pure: no React, no store, no side effects beyond loud console.error
// refusals; a refused tune returns null and changes NOTHING (validate-first,
// the no-fallback law — a corrupt row is refused, never arithmetic-poisoned).
// The stale-base law (bug-travel-event-tune-multi-apply) rides the same
// discipline: the caller supplies the LIVE stored event alongside the press's
// closure base, and a tune whose base diverges from the stored truth is
// refused (loud, zero writes) — a re-entry path can never re-increment stale
// bytes into the spawn authority.
import isEqual from 'lodash/isEqual.js';
import { calculateXPThreshold, getDifficultyLabel } from '../encounters/encounterGenerator.js';
import { buildCombatEventProse } from './travelEventProse.js';

// The stepper's ceiling — a UI sanity bound on ONE species' count. The
// generator's own auto-balancer never grows a species past the party size;
// the GM override may, but 20 per species keeps the board and the prose sane.
export const MAX_TUNED_QTY = 20;

// The difficulty band the fire lane builds against (enhanceCombatEvent's
// `difficulty: 1` = the Medium budget, ENCOUNTER_CONFIG.defaultDifficulty).
// The recompute uses the SAME band, so the label the GM sees after a tune is
// the label the generator would have written for the tuned roster.
const TUNING_DIFFICULTY_INDEX = 1;

// The shape read (validate-first, loud): the event must be a combat event
// carrying a populated roster, and the row index must name a real row with a
// finite qty. Returns { monsters, row } or null (the caller refuses).
function readTunableRow(event, rowIndex) {
  if (!event || event.type !== 'combat') {
    console.error('[travelEventTuning] tune refused — not a combat event:', event);
    return null;
  }
  const monsters = event.encounter && Array.isArray(event.encounter.monsters) ? event.encounter.monsters : null;
  if (!monsters || monsters.length === 0) {
    console.error('[travelEventTuning] tune refused — combat event carries no encounter roster:', event);
    return null;
  }
  const row = monsters[rowIndex];
  if (!row || typeof row !== 'object' || !Number.isFinite(row.qty)) {
    console.error('[travelEventTuning] tune refused — no roster row at index', rowIndex, 'of', monsters.length);
    return null;
  }
  return { monsters, row };
}

// XP honesty: every row must carry its finite bestiary xp (the fire lane's
// rows always do — buildSuggestion spreads the monster row). A hole is a data
// defect: refuse loudly, never sum a fabricated zero.
function hasXpHole(monsters) {
  return monsters.some((m) => !Number.isFinite(m.xp));
}

/**
 * Tune one species' count on a fired combat event's roster.
 *
 * @param {object|null} event the pending event (must be type 'combat' with a
 *   populated encounter.monsters — the shape enhanceCombatEvent produced)
 * @param {number} rowIndex the roster row to tune
 * @param {number} delta +1 or -1 (any other integer is refused)
 * @param {Array<number>} playerLevels the party's levels (the difficulty
 *   budget's source — the same array the fire lane passed to the generator)
 * @param {object|null|undefined} storedEvent the LIVE stored travel-pendingEvent
 *   the caller read at press time (the shared truth). The event being tuned is
 *   the press's render-time closure base; the two must deep-equal or the base
 *   is stale and the tune is refused — see the stale-base law in the header.
 * @returns {object|null} a NEW event (the input is never mutated) with the
 *   tuned roster, the recomputed encounter block (totalXP + difficultyLabel),
 *   and rebuilt prose — or null with a loud console.error on every refusal.
 */
export function tuneEncounterRoster(event, rowIndex, delta, playerLevels, storedEvent) {
  // Stale-base refusal (bug-travel-event-tune-multi-apply): the tune must apply
  // to the LIVE shared truth. If the stored event diverges from the press's
  // closure base — a re-entry path re-applied the tune against bytes the
  // closure doesn't hold, or a newer write landed between render and press —
  // tuning the closure would fabricate a roster the GM never authored into
  // the spawn authority (the observed multi-apply: one press wrote qty
  // 4→5→6). Refuse loudly, zero writes; the next press re-reads the adopted
  // truth. Deep equality (not reference): an SSE echo adopts identical bytes
  // under a new object identity, and that base is still the truth — a
  // reference compare would false-refuse a legitimate press in the
  // echo-adopt window. A missing stored read refuses too (the guard is
  // unconditional — no-fallback law, never a silent skip).
  if (!isEqual(storedEvent, event)) {
    console.error('[travelEventTuning] tune refused — stale base: the event this press arrived through does not match the stored travel-pendingEvent (the shared key moved on; re-applying the tune would write a roster the GM never authored). Stored:', storedEvent, 'press base:', event);
    return null;
  }
  const read = readTunableRow(event, rowIndex);
  if (!read) return null;
  const { monsters, row } = read;

  if (!Array.isArray(playerLevels) || playerLevels.length === 0) {
    console.error('[travelEventTuning] tune refused — no party levels to budget against (the difficulty recompute would fabricate a threshold).');
    return null;
  }
  if (!Number.isInteger(delta) || delta === 0) {
    console.error('[travelEventTuning] tune refused — delta must be a non-zero integer:', delta);
    return null;
  }
  const nextQty = row.qty + delta;
  if (nextQty < 1 || nextQty > MAX_TUNED_QTY) {
    console.error(`[travelEventTuning] tune refused — ${row.name} at qty ${row.qty} ${delta > 0 ? 'cannot exceed' : 'cannot go below'} the stepper bounds (1..${MAX_TUNED_QTY}).`);
    return null;
  }
  if (hasXpHole(monsters)) {
    console.error('[travelEventTuning] tune refused — a roster row carries no finite xp (the totalXP recompute would fabricate):', monsters);
    return null;
  }

  const tunedMonsters = monsters.map((m, i) => (i === rowIndex ? { ...m, qty: nextQty } : { ...m }));
  const totalXP = tunedMonsters.reduce((sum, m) => sum + m.xp * m.qty, 0);
  const monsterCount = tunedMonsters.reduce((sum, m) => sum + m.qty, 0);
  const threshold = calculateXPThreshold(playerLevels, TUNING_DIFFICULTY_INDEX);
  const difficultyLabel = getDifficultyLabel(totalXP, monsterCount, threshold, playerLevels.length);

  const tuned = {
    ...event,
    encounter: { ...event.encounter, monsters: tunedMonsters, totalXP, difficultyLabel },
  };
  // Prose follows the roster (owner ruling 2026-12-06): the title/description
  // rebuild from the TUNED roster so the dialog never claims a count the rows
  // contradict. The builder returns null only for a roster with no countable
  // creature — unreachable here (every qty >= 1, names ride the bestiary) —
  // but the null face keeps the seeded prose rather than guessing.
  const prose = buildCombatEventProse(event.terrain, tunedMonsters);
  if (prose) {
    tuned.title = prose.title;
    tuned.description = prose.description;
  }
  return tuned;
}

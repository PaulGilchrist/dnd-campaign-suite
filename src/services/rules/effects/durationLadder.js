/**
 * LANE C (2026-11-29) — the UNIVERSAL ELAPSED-TIME LADDER pure-function
 * leaf. Re-exported by ./expirationQueue.js (the canonical law surface, next
 * to SWEEP_CLASS_SEAMS); UI-adjacent formatters (dragonWingsService) import
 * THIS module directly so they never drag the queue's engine graph
 * (turnStartEffects → applyDamage → …) into component lanes. See
 * expirationQueue.js' SWEEP_CLASS_SEAMS doc for the seam map this ladder
 * classifies into; proofs live in expirationQueue.test.js.
 */
/**
 * OWNER DURATION LAW (AGENTS.md 'Duration policy', restated 2026-11-29 —
 * THE UNIVERSAL ELAPSED-TIME LADDER, single source of truth): the marker is
 * the first seam whose elapsed time provably exceeds the authored duration.
 * Classify a FINITE round count (1 round = 6 seconds):
 *   • undefined/null/non-finite ⇒ undefined — NO COUNT TO CLASSIFY; the
 *     caller decides (never guess a class: MA-1215 no-fabrication).
 *   • < 10 rounds      (< 1 minute)   ⇒ undefined — class 1: sub-minute
 *     clocks stay PLAIN FINITE, NO marker; they mature inside the round
 *     cadence and no sweep seam may drain them early.
 *   • 10–599 rounds    (≥ 1 m, < 1 h)  ⇒ 'combat' — two combats that close
 *     together are one encounter with reinforcements; the initiative roll is
 *     the accepted elapsed-time proxy (1 minute = 10 rounds).
 *   • 600–14399 rounds (≥ 1 h, < 24 h) ⇒ 'rest' — 1 hour = 600 rounds; a
 *     new initiative roll must NEVER drain an hour-scale effect.
 *   • ≥ 14400 rounds   (≥ 24 h)        ⇒ 'longRest' — 24 hours = 14,400
 *     rounds (day-scale).
 * Boundaries are the law's own conversion rates. Returns the `until` marker
 * consumed by addExpiration/entryDrainsAtSweepSeam; `undefined` means NO
 * marker key is written (callers whose contract demands null normalise it).
 * LANE C NOTE (2026-11-29): these law functions are PURE and live in a
 * zero-import LEAF module so UI-adjacent formatters (dragonWingsService)
 * can share the single source without dragging the queue's engine graph
 * (turnStartEffects → applyDamage → …) into component lanes; expirationQueue
 * re-exports them next to SWEEP_CLASS_SEAMS as the canonical law surface.
 */
export function sweepClassForRounds(rounds) {
    if (!Number.isFinite(rounds)) return undefined;
    if (rounds < 10) return undefined;
    if (rounds < 600) return 'combat';
    if (rounds < 14400) return 'rest';
    return 'longRest';
}

/**
 * Class-true early-end LOG COPY (owner duration law 2026-11-29 + Q9 display
 * law: wording must be duration-TRUE for the class; round math optional,
 * never wrong). Mirrors SWEEP_CLASS_SEAMS exactly: 'combat' drains at a new
 * initiative roll OR any rest; 'rest' at a short OR long rest ONLY;
 * 'longRest' at a long rest only; unmarked/indeterminate entries drain at NO
 * sweep seam → null (count maturity or manual GM action only). Shared by
 * saveProcessing/postCastRiderHandler/zoneDurationClock so no lane ever
 * borrows another class's wording (lane C dedupe, 2026-11-29).
 */
export function sweepClassEarlyEndCopy(until) {
    if (until === 'combat') return 'a new combat or a rest ends it earlier';
    if (until === 'rest') return 'a rest ends it earlier';
    if (until === 'longRest') return 'a long rest ends it earlier';
    return null;
}

/**
 * Lane G2 (owner ruling 2026-11-29 D1=B, Haste-family dedupe allowance) — the
 * ONE emitter for a `remove_active_buff` concentration-backstop clock.
 *
 * The Haste family previously emitted this SAME byte-shape from THREE lanes
 * (hasteHandler.js applyHaste, buffAllyHandler.js — disk type 'buff_ally' IS
 * the Haste automation row on BOTH rulesets — and buffHandler.js
 * handleHasteToggle, gated to auto.effect === 'haste'), all three as
 * designed-hold entries with no rounds and no marker. Single-source-of-truth
 * law folds them into this helper; every former lane now emits through here.
 *
 * CLOCK DOCTRINE (fix#32-Hex, AGENTS.md universal ladder): the authored
 * duration text is converted by the CANONICAL parser
 * clauseCombatScopedDuration (zoneDurationClock.js — 1 round = 6 seconds,
 * minutes×10/hours×600) and the sweep class rides the same count
 * (sweepClassForRounds): Haste 'Concentration, up to 1 minute' (2024
 * spells.json buff_ally row; 5e automation carries the same byte; the 5e
 * SPELL row reads 'Up to 1 minute' — same ladder rung) ⇒ {rounds:10,
 * until:'combat'}. The clock is a BACKSTOP ONLY — CONCENTRATION remains the
 * primary ender (clearPendingExpirations, concentrationService.js:289 on
 * break/replace/save-fail, untouched); whichever seam/clock hits first ends it.
 *
 * Unparseable duration text falls back to the disk-certified family constant
 * LOUDLY (known-value default per the Code Simplicity law — 'Concentration, up
 * to 1 minute' is the verbatim automation byte on both disk rows); if even the
 * constant somehow failed, NO clock is armed (MA-1215: never fabricate).
 */
import { addExpiration } from '../../rules/effects/expirations.js';
import { clauseCombatScopedDuration } from '../../rules/effects/zoneDurationClock.js';

/** Verbatim automation.duration byte of the disk buff_ally/Haste rows. */
export const HASTE_AUTHORED_DURATION = 'Concentration, up to 1 minute';

export function armBuffBackstopClock({ attackerName, targetName, buffName, durationText, campaignName }) {
    const parsed = clauseCombatScopedDuration(durationText);
    const clock = parsed || clauseCombatScopedDuration(HASTE_AUTHORED_DURATION);
    if (!parsed) {
        console.error(`[buffBackstopClock] Unparseable authored duration "${durationText}" for buff '${buffName}' — armed the disk-certified Haste row clock {${clock ? `${clock.rounds},${clock.until}` : 'no clock'}} instead (MA-1215: never fabricate beyond the quoted automation byte)`);
    }
    addExpiration({
        attackerName,
        targetName,
        effects: [{ type: 'remove_active_buff', buffName }],
        campaignName,
        ...(clock || {}),
    });
    return clock;
}

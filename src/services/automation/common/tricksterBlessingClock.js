import { addExpiration } from '../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../rules/effects/zoneDurationClock.js';

/**
 * W-MONK #44 — the Trickery Blessing confirm-leg duration clock.
 *
 * The 5e Trickery Cleric row (public/data/classes.json, Trickery subclass
 * level 1) authors "This blessing lasts for 1 hour" — 2014 PHB: "you can use
 * your action to touch a willing creature other than yourself to give it
 * advantage on Dexterity (Stealth) checks. This blessing lasts for 1 hour or
 * until you use this feature again." Owner duration law (AGENTS.md, restated
 * 2026-11-29 — the universal elapsed-time ladder): an authored ≥1-hour
 * duration converts via the canonical clauseDurationClock parser to a FINITE
 * round count (1 hour → 600 at 1 round = 6 seconds) carrying the 'rest'
 * sweep marker — a short OR long rest drains it early (SWEEP_CLASS_SEAMS.
 * rest), count maturity ends it at 1 hour, and an initiative roll NEVER
 * does. Unparseable/indefinite text arms NO clock (MA-1215: never fabricate)
 * — the 2024 row's 'long_rest' marker rides the long-rest wipe as its ender,
 * so this stays ruleset-neutral: the disk duration byte drives it.
 *
 * The clock rides the CASTER's pendingExpirations store (addExpiration's
 * owner contract) with the entry's target = the blessed creature, so the
 * remove_active_buff effect lands on the holder's activeBuffs bucket. The
 * per-character rest sweeps are the backup enders (a short rest keeps only
 * Mage Armor/shape_shift buffs, a long rest wipes activeBuffs wholesale).
 * Feature-effect idiom: avengingAngelHandler / wardingBondHandler arm the
 * same {600, 'rest'} shape for their 1-hour effects.
 *
 * @param {Object} opts
 * @param {string} opts.casterName    store the clock rides on (the cleric)
 * @param {string} opts.targetName    the blessed creature (effect target)
 * @param {string} opts.buffName      the buff row remove_active_buff drops
 * @param {string} opts.durationText  the authored automation duration
 * @param {string} opts.campaignName
 * @returns {{ rounds: number, until: string }|null} the armed clock, or null
 *   when the authored duration parses to no clock
 */
export function armTricksterBlessingClock({ casterName, targetName, buffName, durationText, campaignName }) {
    const clock = clauseDurationClock(durationText);
    if (!clock) return null;
    addExpiration({
        attackerName: casterName,
        targetName,
        effects: [{ type: 'remove_active_buff', buffName }],
        campaignName,
        rounds: clock.rounds,
        until: clock.until,
    });
    return clock;
}
import { addExpiration, KEY } from '../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../rules/effects/zoneDurationClock.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';

/**
 * W-MONK #44 — the Trickery Blessing confirm-leg duration clock.
 * Two legs share the one clock contract: armTricksterBlessingClock (the
 * grant leg — append the finite clock) and refreshTricksterBlessingClock
 * (the re-grant leg — owner ruling 6.6(2), 2026-12-21: RESET the live
 * clock's anchor instead of stacking a twin).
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

/**
 * Owner ruling 6.6(2) (2026-12-21, #931 residual) — the RE-GRANT leg's
 * duration refresh. A re-grant must RESET the live blessing clock's
 * duration, never stack a second one: addExpiration APPENDS
 * (expirationQueue.js — no per-target/buff dedupe), so a second
 * addExpiration would leave the ORIGINAL earlier-firing entry as the
 * effective ender (a stale early removal) plus a duplicate row — the
 * ruling bars "stacking rows with separate clocks". The refresh instead
 * resets the ONE live entry's appliedRound anchor to the current round:
 * single row, duration reset, ONE clock. The entry's finite round count
 * + sweep marker (the 5e row's {600, 'rest'}) ride UNTOUCHED (owner
 * duration-law shape preserved — only the anchor moves), and count
 * maturity stays at the round seam — never wall-clock.
 *
 * The 2024 row arms NO clock ('long_rest' parses to no clock — the
 * long-rest wipe is its ender), so its re-grant finds nothing to
 * refresh: returns false, ZERO writes, and the buff row simply persists
 * (the caller's honest wording follows the boolean).
 *
 * Single merged write (the BA-001 lesson — two un-awaited writes on the
 * same replace route could reorder network-side): one read-modify-write
 * carries the replaced entry. The anchor contract matches addExpiration's
 * (getCurrentCombatRound — finite, default 1); a same-round re-grant
 * produces a byte-identical list, which the store's valuesEqual skip
 * absorbs as an honest no-write.
 *
 * @param {Object} opts
 * @param {string} opts.casterName   the store the clock rides on (the cleric)
 * @param {string} opts.targetName   the blessed creature (entry target)
 * @param {string} opts.buffName     the buff row remove_active_buff drops
 * @param {string} opts.campaignName
 * @returns {boolean} true when a live clock was refreshed
 */
export function refreshTricksterBlessingClock({ casterName, targetName, buffName, campaignName }) {
    const list = getRuntimeValue(casterName, KEY);
    if (!Array.isArray(list)) return false;
    const index = list.findIndex(entry => entry?.target === targetName
        && Array.isArray(entry.effects)
        && entry.effects.some(effect => effect?.type === 'remove_active_buff' && effect.buffName === buffName));
    if (index === -1) return false;
    const next = [...list];
    next[index] = { ...list[index], appliedRound: getCurrentCombatRound(campaignName) };
    setRuntimeValue(casterName, KEY, next, campaignName);
    return true;
}
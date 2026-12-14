// BUG CLA-099: retirement seam for the 2024 Draconic Sorcery Dragon Wings
// self-buff — RETRACT PATH ONLY (re-click the active row, verified
// affordance). Actual coverage (census re-verified 2026-12-14, owner ruling
// item 3 = B): the live production callers are the CharSummary badge remove
// button and dragonWingsHandler's re-click retraction, both on the retracted
// face — every path strips the buff, clears the active flag, and logs
// (project rule: every automation logs). The 1-hour duration clock does NOT
// flow through here: the live expiry producer is the inline 'dragon_wings'
// entry in clearExpirationEffects.js, so the former zero-caller 'expired'
// reason leg was DELETED, not kept as fiction. The once-per-Long-Rest use is
// NOT refunded on retire; it stands at 0 until LONG_REST_RESOURCES re-arms
// dragonWingsUses (CLA-130 rule: any latch must be in LONG_REST_RESOURCES or
// the use dies permanently).
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { sweepClassForRounds, sweepClassEarlyEndCopy } from '../effects/durationLadder.js';

export const DRAGON_WINGS_BUFF_NAME = 'Dragon Wings';
export const DRAGON_WINGS_EFFECT = 'dragon_wings';
export const DRAGON_WINGS_USES_KEY = 'dragonWingsUses';
export const DRAGON_WINGS_ACTIVE_KEY = 'dragonWingsActive';

export function isDragonWingsBuff(buff) {
    return !!buff && buff.effect === DRAGON_WINGS_EFFECT && buff.name === DRAGON_WINGS_BUFF_NAME;
}

// '1_hour' → '1 hour' (CLA-099 F6: popups/logs rendered the raw enum).
// OWNER DURATION LAW display copy (lane-5, L1-2): ≥1-minute strings are the
// clause-lane durations — the emitter arms them as a FINITE count at
// 1 round = 6 seconds (minutes ×10, hours ×600) carrying its UNIVERSAL
// ELAPSED-TIME LADDER class (sweepClassForRounds: minutes 'combat', hours
// 'rest'/'longRest'), so the user-visible string states the round math +
// the CLASS-TRUE earlier-drain note (lane C: an hour-scale wings note must
// never claim an initiative roll ends it early). A pure 'N_rounds' string
// is a sub-minute clock with NO sweep marker (dragonWingsHandler.
// wingsDurationToExpiry until:null), so it stays
// plain — no false early-clear claim.
export function formatWingsDuration(duration) {
    const match = String(duration || '').match(/^(\d+)_(rounds?|minutes?|hours?)$/i);
    if (!match) return duration || '';
    const n = parseInt(match[1], 10);
    const unit = match[2].toLowerCase();
    const isHour = unit.startsWith('hour');
    const isMinute = unit.startsWith('minute');
    const label = isHour ? 'hour' : isMinute ? 'minute' : 'round';
    const text = `${n} ${label}${n === 1 ? '' : 's'}`;
    if (!isHour && !isMinute) return text;
    const rounds = isHour ? n * 600 : n * 10;
    return `${text} (${rounds} rounds at 1 round = 6 seconds; ${sweepClassEarlyEndCopy(sweepClassForRounds(rounds))})`;
}

// Clears the active flag always (idempotent), removes the standing buff via one
// spread write, and logs the retraction. Returns true when a standing buff was
// taken down; false = no-op. The uses latch is deliberately untouched here —
// retiring the wings never refunds the once-per-Long-Rest use. Call-shape
// note: the retracted-face call sites (CharSummary.jsx, dragonWingsHandler.js)
// pass a third 'retracted' argument that this signature no longer declares —
// JavaScript ignores the extra argument; the single face is the honest shape
// after the 2026-12-14 dead-leg deletion.
export function endDragonWingsBuff(characterName, campaignName) {
    setRuntimeValue(characterName, DRAGON_WINGS_ACTIVE_KEY, false, campaignName);
    const stored = getRuntimeValue(characterName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const filtered = buffs.filter(b => !isDragonWingsBuff(b));
    if (filtered.length === buffs.length) return false;
    setRuntimeValue(characterName, 'activeBuffs', filtered, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: DRAGON_WINGS_BUFF_NAME,
        description: `${characterName} dismisses the draconic wings — Dragon Wings deactivated.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[dragonWingsService] Error:', e); });
    return true;
}

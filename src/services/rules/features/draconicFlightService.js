// BUG CLA-096: retirement seam for the 2024 spectral-wing flight buffs —
// RETRACT PATH ONLY. TWO disk rows share the fly_speed_equals_walk_speed
// effect (Dragonborn "Draconic Flight" 10_minutes + Aasimar "Heavenly Wings"
// 1_minute, both recharge:'long_rest') and the buffHandler retract gate
// admits BOTH names (isLongRestFlightBuff: effect + recharge) — so the strip
// matcher keys on the EFFECT, never the name (triage head #20: the former
// name-locked strip silently no-oped every retraction whose buff was not
// named exactly 'Draconic Flight'). Actual coverage (census re-verified
// 2026-12-14, owner ruling item 3 = B): the live production callers are the
// CharSummary badge remove button and buffHandler's re-click retraction, both
// on the retracted face — every path strips the buff and logs (project rule:
// every automation logs). The RAW Incapacitated and 10-minute duration-clock
// end clauses do NOT flow through here: they are inline seams by design
// (turnStartEffects.js endDraconicFlightIfIncapacitated; clearExpirationEffects.js
// handleFlySpeedEqualsWalkSpeed — the expiry seam is effect-keyed too), so the
// former zero-caller 'expired'/'incapacitated' reason legs were DELETED, not
// kept as fiction. Once used, the long-rest use flag stands until
// LONG_REST_RESOURCES re-arms it; retiring the wings never refunds the use.
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

export const DRACONIC_FLIGHT_BUFF_NAME = 'Draconic Flight';
export const DRACONIC_FLIGHT_EFFECT = 'fly_speed_equals_walk_speed';

// The strip matcher: identity is the EFFECT KEY, not the name — both disk
// rows are spectral wings, and the gate (buffHandler isLongRestFlightBuff)
// and the strip must agree on what "the long-rest flight buff" is.
export function isDraconicFlightBuff(buff) {
    return !!buff && buff.effect === DRACONIC_FLIGHT_EFFECT;
}

// Removes the standing spectral-wing buff (single spread write, §39) and logs
// the retraction under the REAL buff name (either disk row). Returns true when
// a standing buff was taken down; false = no-op — callers MUST honor the false
// return: never claim a retraction that did not happen.
// Call-shape note: the retracted-face call sites (CharSummary.jsx,
// buffHandler.js) pass a third 'retracted' argument that this signature no
// longer declares — JavaScript ignores the extra argument; the single face is
// the honest shape after the 2026-12-14 dead-leg deletion.
export function endDraconicFlightBuff(characterName, campaignName) {
    const stored = getRuntimeValue(characterName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const standing = buffs.filter(b => isDraconicFlightBuff(b));
    if (standing.length === 0) return false;
    const buffName = standing[0].name;
    const filtered = buffs.filter(b => !isDraconicFlightBuff(b));
    setRuntimeValue(characterName, 'activeBuffs', filtered, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: buffName,
        description: `${characterName} retracts the spectral wings (no action required) — ${buffName} ends.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[draconicFlightService] Error:', e); });
    return true;
}

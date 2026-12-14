// BUG CLA-096: retirement seam for the 2024 Dragonborn Draconic Flight
// spectral-wing buff — RETRACT PATH ONLY. Actual coverage (census re-verified
// 2026-12-14, owner ruling item 3 = B): the live production callers are the
// CharSummary badge remove button and buffHandler's re-click retraction, both
// on the retracted face — every path strips the buff and logs (project rule:
// every automation logs). The RAW Incapacitated and 10-minute duration-clock
// end clauses do NOT flow through here: they are inline seams by design
// (turnStartEffects.js endDraconicFlightIfIncapacitated; clearExpirationEffects.js
// handleFlySpeedEqualsWalkSpeed), so the former zero-caller 'expired'/
// 'incapacitated' reason legs were DELETED, not kept as fiction. Once used,
// the long-rest use flag stands until LONG_REST_RESOURCES re-arms it;
// retiring the wings never refunds the use.
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

export const DRACONIC_FLIGHT_BUFF_NAME = 'Draconic Flight';
export const DRACONIC_FLIGHT_EFFECT = 'fly_speed_equals_walk_speed';

export function isDraconicFlightBuff(buff) {
    return !!buff && buff.effect === DRACONIC_FLIGHT_EFFECT && buff.name === DRACONIC_FLIGHT_BUFF_NAME;
}

// Removes the buff (single spread write, §39) and logs the retraction.
// Returns true when a standing buff was taken down; false = no-op.
// Call-shape note: the retracted-face call sites (CharSummary.jsx,
// buffHandler.js) pass a third 'retracted' argument that this signature no
// longer declares — JavaScript ignores the extra argument; the single face is
// the honest shape after the 2026-12-14 dead-leg deletion.
export function endDraconicFlightBuff(characterName, campaignName) {
    const stored = getRuntimeValue(characterName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const filtered = buffs.filter(b => !isDraconicFlightBuff(b));
    if (filtered.length === buffs.length) return false;
    setRuntimeValue(characterName, 'activeBuffs', filtered, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: DRACONIC_FLIGHT_BUFF_NAME,
        description: `${characterName} retracts the spectral wings (no action required) — Draconic Flight ends.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[draconicFlightService] Error:', e); });
    return true;
}

import { getRuntimeValue, setRuntimeValue, getRuntimeKeysByPrefix } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';

const MAJESTY_KEY = 'unbreakableMajestyActive';
const MAJESTY_DC_KEY = 'unbreakableMajestySaveDc';
const MAJESTY_BLOCKED_KEY_PREFIX = 'unbreakableMajestyBlocked_';

export function isUnbreakableMajestyActive(characterName, campaignName) {
    return getRuntimeValue(characterName, MAJESTY_KEY, campaignName) === true;
}

export function getUnbreakableMajestySaveDc(characterName, campaignName) {
    return Number(getRuntimeValue(characterName, MAJESTY_DC_KEY, campaignName) || 0);
}

export function clearUnbreakableMajesty(characterName, campaignName) {
    setRuntimeValue(characterName, MAJESTY_KEY, null, campaignName);
    setRuntimeValue(characterName, MAJESTY_DC_KEY, null, campaignName);
}

export function hasAttackerTriggeredMajesty(characterName, attackerName, campaignName) {
    const round = getCurrentCombatRound(campaignName);
    const key = `${MAJESTY_BLOCKED_KEY_PREFIX}${attackerName}`;
    const stored = getRuntimeValue(characterName, key, campaignName);
    // Validate-first guard (fixpass#849 census F4 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH C, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): the per-attacker tracker is the canonical { round, activeCreature }
    // record the writer stamps (B5-1 re-census convergence 2026-12-20 — the
    // former { round } subset now carries activeCreature = the HOLDER, mirroring
    // markOncePerTurn / the landed grant-marker template; the reader and the
    // round-wrap clearer read only .round, so the added field is inert to both).
    // A corrupt stored face resolves to a non-finite round, and the old
    // `stored?.round === round` FAILED OPEN — "not triggered" — so the
    // Majesty save RE-DISPATCHED with a fresh log row (hitResolution.js:16;
    // a DECISION leak, not a NaN write — the writer stamps a finite round).
    // FAIL CLOSED: loud console.error + the TRIGGERED face (return true —
    // the save is NOT re-dispatched), ZERO writes (no stamp, corrupt face
    // never repaired; the round-wrap clearer nulls stale faces at the seam).
    // Finiteness, not typeof.
    const latchRound = Number(stored == null ? 0 : stored.round);
    if (!Number.isFinite(latchRound)) {
        console.error('[unbreakableMajesty] Refusing Majesty trigger check — stored round latch is not a finite number:', characterName, key);
        return true;
    }
    return latchRound === round;
}

export function markAttackerTriggeredMajesty(characterName, attackerName, campaignName) {
    const round = getCurrentCombatRound(campaignName);
    const key = `${MAJESTY_BLOCKED_KEY_PREFIX}${attackerName}`;
    // B5-1 convergence (2026-12-20): canonical { round, activeCreature } record —
    // activeCreature is the HOLDER's name (FT-082 recipe; markOncePerTurn twin).
    setRuntimeValue(characterName, key, { round, activeCreature: characterName }, campaignName);
}

// CLA-370: round must be the round the caller is entering (roundToSet at
// round-wrap) — the combatSummary cache lags one round behind at that point.
export function clearPerRoundMajestyTrackers(characterName, campaignName, currentRound) {
    const round = currentRound ?? getCurrentCombatRound(campaignName);
    const keys = getRuntimeKeysByPrefix(characterName, MAJESTY_BLOCKED_KEY_PREFIX);
    for (const key of keys) {
        const stored = getRuntimeValue(characterName, key, campaignName);
        if (stored && stored.round !== round) {
            setRuntimeValue(characterName, key, null, campaignName);
        }
    }
}

export function buildMajestyPromptData(defenderName, attackerName, saveDc) {
    return {
        targetName: attackerName,
        saveType: 'CHA',
        saveDc,
        sourceName: defenderName,
    };
}

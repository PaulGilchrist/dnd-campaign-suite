import { buildSaveDc } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import * as mapsService from '../../../maps/mapsService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { clauseDurationRounds, clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';

const EFFECT_OPTIONS = [
    { key: 'asleep', label: 'Asleep', condition: 'unconscious' },
    { key: 'panicked', label: 'Panicked', condition: 'frightened' },
    { key: 'sickened', label: 'Sickened', condition: 'poisoned' },
];

// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — 1 round = 6 seconds):
// Eyebite's clock is AUTHORED, not a fabricated concentration countdown — both
// disk rows (spells.json + 2024/spells.json) author automation
// "duration": "1_minute" ("Concentration, up to 1 minute"; the concentration
// seam ends it EARLIER, the authored minute count is its ceiling). ≥1 MINUTE ⇒
// the canonical FINITE minutes×10 count (10 rounds) carrying the until:'combat'
// sweep marker (expirationQueue.js:7-22; clauseCombatScopedDuration,
// zoneDurationClock.js:75-80; postCastRiderHandler.riderDurationToExpiry twin,
// fix#31). The payload used to hardcode durationRounds: 10 with no marker and
// no consumer (EyebiteEffectModal emitted the RETIRED rounds-less Infinity
// sentinel shape); the resolver now reads the authored byte and threads
// durationRounds + expirationUntil (fix#36 SetConditionModal additive-thread
// idiom) to the modal's two addExpiration emission points. An unparseable or
// missing authored duration is a producer data hole — LOUD throw, never a
// fabricated clock (fix#24; saveProcessing:561-566 idiom).
function eyebrowiteDurationToExpiry(duration) {
    const lower = String(duration || '').toLowerCase().replace(/_/g, ' ');
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseCombatScopedDuration(lower);
    if (combatScoped) return combatScoped;
    console.error(`[eyebiteHandler] Unparseable authored duration "${duration}" — refusing to arm a fabricated clock`);
    throw new Error(`eyebiteHandler: unparseable duration "${duration}" — expected N_rounds (finite) or a ≥1-minute combat-scoped duration`);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const saveDc = buildSaveDc(auto, playerStats);
    const rangeFeet = rangeToFeet(auto.range) || 60;
    const expiry = eyebrowiteDurationToExpiry(auto.duration);

    const cs = await getCombatContext(campaignName);

    let attackerPos = null;
    let mapData = null;
    if (_mapName) {
        try {
            mapData = await mapsService.loadMapData(campaignName, _mapName);
            const attackerPlayer = mapData?.players?.find(p => p.name === playerStats.name);
            if (attackerPlayer) {
                attackerPos = { gridX: attackerPlayer.gridX, gridY: attackerPlayer.gridY };
            }
        } catch (error) { console.warn('[eyebiteHandler] Attacker position unavailable:', error); }
    }

    return {
        type: 'modal',
        modalName: 'eyebiteEffect',
        payload: {
            combatSummary: cs,
            attackerName: playerStats.name,
            attackerPos,
            saveDc,
            campaignName,
            mapData,
            featureName: action.name,
            rangeFeet,
            durationRounds: expiry.rounds,
            expirationUntil: expiry.until,
        },
    };
}

export function getEffectOptions() {
    return EFFECT_OPTIONS;
}

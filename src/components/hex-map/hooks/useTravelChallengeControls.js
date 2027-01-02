import { useCallback } from 'react';
import { rollD20 } from '../../../services/dice/diceRoller.js';
import { hexKey } from '../../../services/maps/hexMapUtils.js';

/**
 * Travel challenge controls (travel-events-expansion plan §1/§4) — the
 * HexMap-side orchestration + audit rows for the skill-challenge mechanic,
 * mirroring useTravelRoutePlanning's shape (the hook owns its log rows because
 * the challenge lane's rows carry challenge identity fields the generic
 * logTravel shape does not). The store lanes live in useTravelChallengeLanes;
 * this hook wires the shared modal / panel presses to them and writes the
 * canonical log rows (every row authors its own `message` — the LogTravelEntry
 * message line reads it).
 *
 * The roll is THIS device's canonical d20 (rollD20 — the logged-roll lane's
 * primitive, one roll per attempt); the lane owns the modifier/DC/tally math so
 * every device writes the same bytes into the shared key. The refusal toast
 * carries the lane's visible reason (the once-per-character gate's
 * second-attempt refusal the verification matrix demands).
 */

// Terrain label seam shared by the hook's audit rows (HexMap's hexTerrainAt
// twin — the party's current hex's authored terrain, 'plains' fallback).
function terrainAt(terrain, pos) {
    if (!pos) return null;
    return terrain[hexKey(pos.col, pos.row)] || 'plains';
}

// Audit-message builders (the rows author their own canonical `message` so the
// Log view and the AI-memory lane read honest prose instead of the generic
// type-label stamp). Module scope — the handlers stay under the complexity
// ceiling.
const challengeOpenedMessage = (instance) => `Challenge opened — "${instance.title}".`;

const challengeRollMessage = (attempt) => {
    const mod = attempt.modifier >= 0 ? ` + ${attempt.modifier}` : ` - ${Math.abs(attempt.modifier)}`;
    return `Challenge roll — ${attempt.character} ${attempt.ability} DC ${attempt.dc}: `
        + `rolled ${attempt.roll}${mod} = ${attempt.total}, ${attempt.success ? 'success' : 'failure'}.`;
};

const challengeResolvedMessage = (instance, outcome, effectsSummary) =>
    `Challenge resolved — "${instance.title}": ${outcome}. ${effectsSummary}.`;

const eventProvokeMessage = (title, type) => `Event provoked by the GM — "${title}" (${type}).`;

export default function useTravelChallengeControls({
    travelMgmt, addEntry, showMapToast, terrain, weather, partyPosition,
}) {
    const weatherLabel = weather ? weather.label || null : null;
    const weatherIcon = weather ? weather.icon || null : null;

    // The challenge_opened row's producer (shared by the step, re-roll and
    // provoke seams — one shape, one builder). Returned so HexMap's handleStep
    // / handleEventReroll can mint it for the challenge their seams fire.
    const logChallengeOpened = useCallback((instance, pos, tileTerrain) => {
        addEntry({
            type: 'travel', action: 'challenge_opened',
            hex: pos ? { col: pos.col, row: pos.row } : null,
            terrain: tileTerrain || null,
            weather: weatherLabel,
            weatherIcon,
            challengeId: instance.id,
            challengeKind: instance.kind,
            title: instance.title,
            source: instance.source,
            message: challengeOpenedMessage(instance),
        });
    }, [addEntry, weatherLabel, weatherIcon]);

    const handleChallengeRoll = useCallback((approachIndex, roller) => {
        const roll = rollD20();
        const result = travelMgmt.rollChallengeApproach(approachIndex, roller, roll);
        if (result.refused) {
            showMapToast(result.refused, 4000);
            return;
        }
        const pos = travelMgmt.currentPosition || partyPosition;
        addEntry({
            type: 'travel', action: 'challenge_roll',
            hex: pos ? { col: pos.col, row: pos.row } : null,
            terrain: terrainAt(terrain, pos),
            weather: weatherLabel,
            weatherIcon,
            challengeId: result.instance.id,
            challengeKind: result.instance.kind,
            title: result.instance.title,
            ...result.attempt,
            message: challengeRollMessage(result.attempt),
        });
    }, [travelMgmt, partyPosition, terrain, weatherLabel, weatherIcon, addEntry, showMapToast]);

    const handleChallengeResolve = useCallback((outcome) => {
        // Phase 1: the GM's adjudicate/confirm press applies the outcome's
        // effects, clears the shared key, and resumes the interrupted mode.
        const result = travelMgmt.resolveChallenge(outcome);
        if (!result) return;
        const pos = travelMgmt.currentPosition || partyPosition;
        addEntry({
            type: 'travel', action: 'challenge_resolved',
            hex: pos ? { col: pos.col, row: pos.row } : null,
            terrain: terrainAt(terrain, pos),
            weather: weatherLabel,
            weatherIcon,
            challengeId: result.instance.id,
            challengeKind: result.instance.kind,
            title: result.instance.title,
            outcome: result.outcome,
            message: challengeResolvedMessage(result.instance, result.outcome, result.effectsSummary),
        });
        // The camp night watch's owed beat (owner clarification 2027-01-02:
        // the encounter is a camp-night beat that fires AFTER the enforced
        // foraging): a camp-forage instance with the watch owed rolls the night
        // the moment its adjudication lands — the ambush gets its own row here
        // (the camp row above is the day refresh + the foraging beat).
        if (result.nightEncounter) {
            addEntry({
                type: 'travel', action: 'camp_encounter',
                hex: pos ? { col: pos.col, row: pos.row } : null,
                terrain: terrainAt(terrain, pos),
                weather: weatherLabel,
                weatherIcon,
                eventType: result.nightEncounter.type || null,
                eventTitle: result.nightEncounter.title || null,
                ...(typeof result.nightEncounter.description === 'string' && result.nightEncounter.description
                    ? { eventDescription: result.nightEncounter.description }
                    : {}),
            });
        }
    }, [travelMgmt, partyPosition, terrain, weatherLabel, weatherIcon, addEntry]);

    const handleProvoke = useCallback(() => {
        // The GM's Provoke Event (plan §4): force one event roll NOW on the
        // party's current-hex terrain (frequency bypassed, ledger respected).
        const pos = travelMgmt.currentPosition || partyPosition;
        const tileTerrain = terrainAt(terrain, pos);
        const fired = travelMgmt.provokeEvent(tileTerrain);
        if (!fired) {
            showMapToast('No event available for this terrain — advance the journey or try again.', 4000);
            return;
        }
        const title = fired.challenge ? fired.challenge.title : fired.event?.title;
        const type = fired.challenge ? 'challenge' : fired.event?.type;
        addEntry({
            type: 'travel', action: 'event_provoke',
            hex: pos ? { col: pos.col, row: pos.row } : null,
            terrain: tileTerrain,
            weather: weatherLabel,
            weatherIcon,
            eventType: type || null,
            eventTitle: title || null,
            message: eventProvokeMessage(title, type),
        });
        if (fired.challenge) logChallengeOpened(fired.challenge, pos, tileTerrain);
    }, [travelMgmt, partyPosition, terrain, weatherLabel, weatherIcon, addEntry, showMapToast, logChallengeOpened]);

    return { logChallengeOpened, handleChallengeRoll, handleChallengeResolve, handleProvoke };
}

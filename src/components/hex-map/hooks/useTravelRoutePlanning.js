import { useCallback, useEffect, useState } from 'react';
import {
    loadTravelRouteArchetypes,
    loadTravelRouteKnowledge,
} from '../../../services/ui/dataLoader.js';
import { generateRouteCandidates } from '../../../services/maps/travelRouteService.js';
import { rollD20 } from '../../../services/dice/diceRoller.js';
import { hexKey } from '../../../services/maps/hexMapUtils.js';
import { ROUTE_CHOICE_VISITOR_REFUSAL } from '../../../services/maps/travelSession.js';
import useJourneyChoices from '../../../hooks/management/useJourneyChoices.js';

// Terrain label seam shared by the hook's audit rows (HexMap's hexTerrainAt
// twin — the party's current hex's authored terrain, 'plains' fallback).
function terrainAt(terrain, pos) {
    if (!pos) return null;
    return terrain[hexKey(pos.col, pos.row)] || 'plains';
}

// Audit-message builders (the rows author their own canonical `message` so the
// Log view and the AI-memory lane read honest prose instead of the generic
// type-label stamp — logService's stampAuditText passes authored text through
// byte-identically).
const committedMessage = (route) =>
    `Route committed — "${route.name}" (${route.archetype.label}, danger ${route.danger}/5).`;

const knowledgeMessage = (routeName, hook, roll, success) =>
    `Route knowledge — ${hook.ability} DC ${hook.dc} on "${routeName}": rolled ${roll}, ${success ? 'success' : 'failure'}.`;

/**
 * Journey route-choice orchestration (travel-route-choices plan §3): the
 * ephemeral GM-side picker state + the destination-click branching. The
 * candidates are PER-CLIENT UI state (plan: "Route options are ephemeral
 * GM-local pre-commit UI state; only the committed route persists") — plain
 * useState, never the runtime store, no timers.
 *
 * planRouteChoice(hex) branches (in order):
 *  1. journeyChoices OFF → setDestination (the plain advisor target — the
 *     feature switch is a switch, never a compat branch);
 *  2. visitor origin → named refusal toast + one advisory audit row (owner
 *     ruling 2026-12-09: route choice is GM-only on outdoor maps);
 *  3. GM → generate the corridors; 0 candidates (unusable pools / no
 *     corridor) → today's commit; 1 candidate → auto-commit (today's
 *     behavior — one click, route identity attached); 2–3 → the picker.
 *
 * The log rows (route_committed / knowledge_check / route_refused) ride the
 * same campaign-log lane as every travel row (automation-must-log law) and
 * are READ-only narration seams — the route descriptor speaks off
 * route_committed; the other two stay silent (narrationService contract).
 */
export default function useTravelRoutePlanning({
    campaignName, mapName, isLocalhost,
    partyPosition, hexCols, hexRows, terrain, pois, weather,
    travelMgmt, addEntry, showMapToast,
}) {
    const [routeCandidates, setRouteCandidates] = useState([]);

    // The campaign-meta feature gate (default ON) — read HERE so HexMap's
    // body stays at its statement ceiling and the gate + its only consumer
    // (the picker branching) live in one lane.
    const { journeyChoices } = useJourneyChoices(campaignName);

    // Weather stamp reads hoisted to plain values: the audit rows below read
    // them in three callbacks, and the closure members stay single-reference
    // (the exhaustive-deps law rides the values, not the object's members).
    const weatherLabel = weather ? weather.label || null : null;
    const weatherIcon = weather ? weather.icon || null : null;

    // Warm the content-pool cache at mount so the first destination click
    // pays no fetch (the click path still awaits the loaders — cached
    // promises resolve instantly). Fire-and-forget: the loaders never
    // reject (fail-loud [] on any error), and an empty pool simply declines
    // the feature for this board.
    useEffect(() => {
        loadTravelRouteArchetypes();
        loadTravelRouteKnowledge();
    }, []);

    // The picker dies with the trip: cancel/arrival flip travel inactive and
    // the candidates (keyed to the trip's plan moment) clear with it.
    useEffect(() => {
        if (!travelMgmt.isTravelActive) setRouteCandidates([]);
    }, [travelMgmt.isTravelActive]);

    const logRow = useCallback((entry) => {
        addEntry(entry);
    }, [addEntry]);

    const logRouteCommitted = useCallback((route) => {
        const pos = partyPosition;
        logRow({
            type: 'travel', action: 'route_committed',
            hex: pos ? { col: pos.col, row: pos.row } : null,
            terrain: terrainAt(terrain, pos),
            weather: weatherLabel,
            weatherIcon,
            routeName: route.name,
            message: committedMessage(route),
        });
    }, [partyPosition, terrain, weatherLabel, weatherIcon, logRow]);

    const logKnowledgeCheck = useCallback((routeName, hook, roll, success) => {
        const pos = travelMgmt.currentPosition || partyPosition;
        logRow({
            type: 'travel', action: 'knowledge_check',
            hex: pos ? { col: pos.col, row: pos.row } : null,
            terrain: terrainAt(terrain, pos),
            weather: weatherLabel,
            weatherIcon,
            routeName,
            ability: hook.ability,
            dc: hook.dc,
            roll,
            success,
            message: knowledgeMessage(routeName, hook, roll, success),
        });
    }, [travelMgmt.currentPosition, partyPosition, terrain, weatherLabel, weatherIcon, logRow]);

    const commitRoute = useCallback((route) => {
        if (!travelMgmt.commitRoute(route)) return;
        setRouteCandidates([]);
        logRouteCommitted(route);
    }, [travelMgmt, logRouteCommitted]);

    /**
     * The destination-click branch (see the block doc). Async ONLY across the
     * content-pool loaders (cached after the mount warm-up) — generation and
     * every write are synchronous at click, no timers.
     */
    const planRouteChoice = useCallback(async (hex) => {
        if (!journeyChoices) {
            travelMgmt.setDestination(hex);
            return;
        }
        if (!isLocalhost) {
            showMapToast(ROUTE_CHOICE_VISITOR_REFUSAL, 4000);
            const pos = partyPosition;
            logRow({
                type: 'travel', action: 'route_refused',
                hex: pos ? { col: pos.col, row: pos.row } : null,
                terrain: terrainAt(terrain, pos),
                weather: weatherLabel,
                weatherIcon,
                refusal: 'gm-only',
                message: 'Route choice refused — visitor origin (route choice is a GM-only feature). Nothing was changed.',
            });
            return;
        }
        const [archetypes, knowledgePool] = await Promise.all([
            loadTravelRouteArchetypes(),
            loadTravelRouteKnowledge(),
        ]);
        const candidates = generateRouteCandidates({
            start: partyPosition,
            end: hex,
            hexCols,
            hexRows,
            terrain,
            pois,
            boardId: mapName,
            pace: travelMgmt.travelPace,
            horseback: travelMgmt.horseback,
            archetypes,
            knowledgePool,
        });
        if (candidates.length === 0) {
            // Unusable pools or no corridor — the plain destination commit (the
            // feature declines this board honestly instead of offering a junk
            // picker).
            travelMgmt.setDestination(hex);
            return;
        }
        if (candidates.length === 1) {
            commitRoute(candidates[0]);
            return;
        }
        setRouteCandidates(candidates);
    }, [
        journeyChoices, isLocalhost, partyPosition, hexCols, hexRows, terrain,
        pois, mapName, travelMgmt, logRow, showMapToast, commitRoute,
        weatherLabel, weatherIcon,
    ]);

    // Pre-commit knowledge roll: the GM rolls on the CANDIDATE's hook (the
    // result rides the commit into travel-route.knowledge; a plan that is
    // never committed keeps no state — the plan's ephemeral law).
    const rollCandidateKnowledge = useCallback((candidateId, hookIndex) => {
        const candidate = routeCandidates.find(c => c.id === candidateId);
        const hook = candidate?.knowledge?.[hookIndex];
        if (!hook || typeof hook.roll === 'number') return;
        const roll = rollD20();
        const success = roll >= hook.dc;
        setRouteCandidates(prev => prev.map(c => (
            c.id === candidateId
                ? { ...c, knowledge: c.knowledge.map((h, i) => (i === hookIndex ? { ...h, roll, success } : h)) }
                : c
        )));
        logKnowledgeCheck(candidate.name, hook, roll, success);
    }, [routeCandidates, logKnowledgeCheck]);

    // Post-commit knowledge roll: writes through useTravelManagement's
    // synced key (server-first — the revealed state survives reload) and
    // logs the group check.
    const rollCommittedKnowledge = useCallback((hookIndex) => {
        const result = travelMgmt.rollRouteKnowledge(hookIndex);
        if (!result) return;
        logKnowledgeCheck(travelMgmt.travelRoute.name, result.hook, result.roll, result.success);
    }, [travelMgmt, logKnowledgeCheck]);

    return {
        routeCandidates,
        planRouteChoice,
        commitRoute,
        rollCandidateKnowledge,
        rollCommittedKnowledge,
    };
}
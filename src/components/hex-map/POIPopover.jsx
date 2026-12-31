import { useEffect, useLayoutEffect, useState } from 'react';
import { POI_TYPES } from '../../config/outdoorConfig';
import { popoverScreenAnchor } from '../../services/maps/hexViewMath';
import { formatEncounterName } from '../../services/encounters/encountersService.js';
import QuestStatusPill from '../common/QuestStatusPill.jsx';
import CreatureBadge from '../common/CreatureBadge.jsx';

/**
 * POI story popover (map-campaign-weave plan §2) — the read-only card every
 * origin gets when it clicks a BOUND POI: the settlement's published face,
 * its anchored quests with live status badges, and the present NPCs/factions
 * as chips. Unbound POIs never open this card (their click keeps today's
 * behavior — Enter badge or dead drag area), so the regression surface is
 * zero by construction.
 *
 * DATA LAW: renders ONLY resolved board-lane rows handed in by the caller
 * (usePoiStoryData → buildPoiStory) — the popover fetches nothing itself and
 * never reads GM-only fields (the board lanes are field-whitelisted
 * server-side; GM description/notes/threat cannot arrive). A dangling binding
 * resolves to nothing and its section is simply omitted. SSE keeps it live:
 * a quest flipped to Completed flips its QuestStatusPill here with no reload.
 *
 * GM-ONLY FACES: the dungeon and encounter sections (encounter-map-bindings
 * Phase 2) ride the GM-only lanes — visitors resolve nothing there (empty
 * lane) and the isLocalhost gate is defense-in-depth. The encounter section
 * also carries the START button: prop contract `onStartEncounter(encounterName)`
 * — an optional function receiving the encounter's RAW lane name; the HOST
 * owns the confirm tier + startSavedEncounterFromMap + toast (HexMap/SettlementMap
 * wire it), the popover only offers the button. It renders only when the
 * section resolves AND isLocalhost AND the handler is provided.
 *
 * Chrome: the TravelChallengeModal precedent — dark theme-agnostic card,
 * role=dialog, phone-legible (max-width/max-height + internal scroll, the
 * 390px screenshot leg needs no extra breakpoint). Anchored beside the POI's
 * screen position via the pure popoverScreenAnchor (hexViewMath); the
 * computed left/top is the one dynamic value (the house inline-style
 * exception for computed position — EventDialog's dynamic border color
 * precedent); every other style lives in HexMap.css `.poi-popover-*`.
 */

// The card's CSS width (.poi-popover) — the anchor math needs it to decide
// which side of the marker the card fits on.
const CARD_WIDTH_PX = 300;

// Attitude → CreatureBadge semantic class (the badge family the plan names).
const ATTITUDE_CLS = {
    positive: 'effect-buff',
    negative: 'effect-debuff',
};

const attitudeCls = (attitude) => ATTITUDE_CLS[attitude] || 'effect-neutral';

const typeName = (poi) => POI_TYPES.find((t) => t.id === poi.type)?.name || poi.type;

const firstLine = (text) => (typeof text === 'string' ? text.split('\n')[0].trim() : '');

const capitalize = (word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : '');

// The settlement card's derived display values — ONE pure formatter so the
// section component carries no arithmetic of its own (complexity-ceiling law).
// Owner ruling 2026-12-10: playerDescription is the authored player-facing
// line; atmosphere (whitelisted) is the fallback so existing settlements never
// render an empty card. description/notes/threat never arrive (server-side
// whitelist) — the formatter cannot read them even by accident.
function settlementCardFacts(settlement) {
    const services = Array.isArray(settlement.services) ? settlement.services : [];
    const rumors = Array.isArray(settlement.rumors) ? settlement.rumors : [];
    return {
        serviceCount: services.length,
        servicePlural: services.length === 1 ? '' : 's',
        rumor: rumors.length > 0 ? String(rumors[0] || '') : '',
        blurb: (settlement.playerDescription || '').trim() || (settlement.atmosphere || '').trim(),
    };
}

// True when the card has at least one section (or the Enter lane) — a bound
// POI whose every binding dangles still opens an honest header-only card
// rather than a blank rectangle.
function popoverHasContent(resolved, enterable) {
    return !!resolved.settlement
        || !!resolved.dungeon
        || !!resolved.encounter
        || resolved.quests.length > 0
        || resolved.npcs.length > 0
        || resolved.factions.length > 0
        || enterable;
}

export function SettlementSection({ settlement, isLocalhost, onOpenSettlements }) {
    const facts = settlementCardFacts(settlement);
    return (
        <div className="poi-popover-section" data-testid="poi-popover-settlement">
            <div className="poi-popover-section-head">
                <span className="poi-popover-settlement-name">{settlement.name}</span>
                {settlement.size && (
                    <span className="poi-popover-size-badge">{capitalize(settlement.size)}</span>
                )}
            </div>
            {facts.blurb && <p className="poi-popover-blurb">{facts.blurb}</p>}
            {settlement.government && (
                <p className="poi-popover-fact"><span>Government:</span> {settlement.government}</p>
            )}
            {settlement.population && (
                <p className="poi-popover-fact"><span>Population:</span> {settlement.population}</p>
            )}
            {facts.serviceCount > 0 && (
                <p className="poi-popover-fact">
                    <i className="fa-solid fa-store"></i> {facts.serviceCount} service{facts.servicePlural}
                </p>
            )}
            {facts.rumor && (
                <p className="poi-popover-rumor" title={facts.rumor}>
                    <i className="fa-solid fa-comment-dots"></i> {facts.rumor}
                </p>
            )}
            {isLocalhost && typeof onOpenSettlements === 'function' && (
                <button
                    type="button"
                    className="poi-popover-deeplink"
                    data-testid="poi-popover-open-settlement"
                    onClick={onOpenSettlements}
                    title={`Open ${settlement.name} in the Settlements planner`}
                >
                    <i className="fa-solid fa-arrow-up-right-from-square"></i> Open in Settlements
                </button>
            )}
        </div>
    );
}

// Dungeon section (dungeons-lane plan Phase 2) — the GM-only face of a bound
// dungeon. Visitors never resolve a dungeon (the dungeons lane is GM-only —
// usePoiStoryData hands them an empty lane, so resolved.dungeon is null), and
// the isLocalhost gate is defense-in-depth on top of that data flow.
export function DungeonSection({ dungeon, isLocalhost, onOpenDungeons }) {
    const excerpt = typeof dungeon.description === 'string' && dungeon.description.length > 160
        ? `${dungeon.description.slice(0, 160).trimEnd()}…`
        : dungeon.description;
    return (
        <div className="poi-popover-section" data-testid="poi-popover-dungeon">
            <div className="poi-popover-section-head">
                <span className="poi-popover-settlement-name">
                    <i className="fa-solid fa-dungeon"></i> {dungeon.name}
                </span>
            </div>
            {excerpt && <p className="poi-popover-blurb">{excerpt}</p>}
            {dungeon.tags && (
                <p className="poi-popover-fact"><span>Tags:</span> {dungeon.tags}</p>
            )}
            {isLocalhost && typeof onOpenDungeons === 'function' && (
                <button
                    type="button"
                    className="poi-popover-deeplink"
                    data-testid="poi-popover-open-dungeons"
                    onClick={onOpenDungeons}
                    title={`Open ${dungeon.name} in the Dungeons planner`}
                >
                    <i className="fa-solid fa-arrow-up-right-from-square"></i> Open in Dungeons
                </button>
            )}
        </div>
    );
}

// Encounter section (encounter-map-bindings Phase 2) — the GM-only face of a
// bound saved encounter, mirroring the dungeon section's gate law: visitors
// never resolve one (the encounters lane is GM-only — usePoiStoryData hands
// them an empty lane, so resolved.encounter is null), and the isLocalhost
// gate is defense-in-depth on top of that data flow. The START button rides
// the same triple gate (section resolved AND isLocalhost AND the host
// supplied onStartEncounter) and hands the encounter's RAW lane name to the
// host — the host owns confirm + startSavedEncounterFromMap + toast. Exported
// for SettlementBuildingPopover (the section-reuse idiom).
export function EncounterSection({ encounter, isLocalhost, onStartEncounter }) {
    return (
        <div className="poi-popover-section" data-testid="poi-popover-encounter">
            <div className="poi-popover-section-head">
                <span className="poi-popover-settlement-name">
                    <i className="fa-solid fa-skull"></i> {formatEncounterName(encounter.name)}
                </span>
            </div>
            {encounter.effectiveXP ? (
                <p className="poi-popover-fact"><span>XP:</span> {encounter.effectiveXP}</p>
            ) : null}
            {isLocalhost && typeof onStartEncounter === 'function' && (
                <button
                    type="button"
                    className="poi-popover-deeplink"
                    data-testid="poi-popover-start-encounter"
                    onClick={() => onStartEncounter(encounter.name)}
                    title={`Start "${formatEncounterName(encounter.name)}" — its monsters join the initiative board`}
                >
                    <i className="fa-solid fa-play"></i> Start Encounter
                </button>
            )}
        </div>
    );
}

export function QuestSection({ quests }) {
    return (
        <div className="poi-popover-section" data-testid="poi-popover-quests">
            {quests.map((quest, index) => (
                <div key={`${quest.id}:${index}`} className="poi-popover-quest">
                    <div className="poi-popover-quest-head">
                        <QuestStatusPill status={quest.status} />
                        <span className="poi-popover-quest-name">{quest.name}</span>
                    </div>
                    {firstLine(quest.description) && (
                        <p className="poi-popover-quest-objective">{firstLine(quest.description)}</p>
                    )}
                    {quest.rewards && (
                        <p className="poi-popover-quest-reward"><span>Reward:</span> {quest.rewards}</p>
                    )}
                </div>
            ))}
        </div>
    );
}

export function NpcSection({ npcs }) {
    return (
        <div className="poi-popover-section" data-testid="poi-popover-npcs">
            <span className="poi-popover-section-label">Present here</span>
            <div className="poi-popover-chips">
                {npcs.map((npc) => (
                    <CreatureBadge
                        key={npc.name}
                        icon="fa-user"
                        label={npc.name}
                        cls={attitudeCls(npc.attitude)}
                        tooltip={npc.attitude ? `Attitude: ${npc.attitude}` : npc.name}
                        ariaLabel={`${npc.name}${npc.attitude ? `, attitude ${npc.attitude}` : ''}`}
                    />
                ))}
            </div>
        </div>
    );
}

export function FactionSection({ factions }) {
    return (
        <div className="poi-popover-section" data-testid="poi-popover-factions">
            <span className="poi-popover-section-label">Faction interest</span>
            <div className="poi-popover-chips">
                {factions.map((faction) => (
                    <CreatureBadge
                        key={faction.id}
                        icon="fa-flag"
                        label={faction.name}
                        cls="effect-neutral"
                        tooltip={faction.name}
                    />
                ))}
            </div>
        </div>
    );
}

// The GM-only faces (dungeons-lane plan Phase 2 + encounter-map-bindings
// Phase 2): both sections ride GM-only lanes (visitors resolve nothing —
// empty lanes), and the isLocalhost gate is defense-in-depth on top of that
// data flow. Hoisted so the main export stays under its complexity ceiling
// (the Map.jsx hoist precedent).
function GmOnlySections({ resolved, isLocalhost, onOpenDungeons, onStartEncounter }) {
    return (
        <>
            {isLocalhost && resolved.dungeon && (
                <DungeonSection
                    dungeon={resolved.dungeon}
                    isLocalhost={isLocalhost}
                    onOpenDungeons={onOpenDungeons}
                />
            )}
            {/* The encounter section's Start button rides the host-supplied
                handler — the host owns confirm + service + toast. */}
            {isLocalhost && resolved.encounter && (
                <EncounterSection
                    encounter={resolved.encounter}
                    isLocalhost={isLocalhost}
                    onStartEncounter={onStartEncounter}
                />
            )}
        </>
    );
}

function POIPopover({ poi, story, view, svgRef, anchorBaseRef, anchorPoint, isLocalhost, onOpenSettlements, onOpenDungeons, onStartEncounter, enterable = false, onEnter, onClose }) {
    const [anchor, setAnchor] = useState(null);

    // Re-measure on every view change (pan/zoom/map-switch) so the card tracks
    // its POI; the resize listener covers container resizes. No game state —
    // pure display positioning. Phase-4 anchor lane (plan 3d-gameplay.md):
    // `anchorPoint` (the 3D POI pick's static click point, already in the
    // host-root space) WINS and skips measurement entirely; `anchorBaseRef`
    // converts the svg-space projection into the card's offsetParent space
    // (the card mounts at the .hex-map root while the projection is
    // svg-rect-relative — the sidebar offset between the two is the delta).
    useLayoutEffect(() => {
        if (anchorPoint || !poi || !svgRef?.current) { setAnchor(null); return undefined; }
        const measure = () => {
            const svgRect = svgRef.current.getBoundingClientRect();
            const projected = popoverScreenAnchor(poi, view, svgRect, CARD_WIDTH_PX);
            const baseRect = anchorBaseRef?.current?.getBoundingClientRect();
            setAnchor(baseRect && baseRect.width > 0
                ? { left: projected.left + svgRect.left - baseRect.left, top: projected.top + svgRect.top - baseRect.top }
                : projected);
        };
        measure();
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [poi, view, svgRef, anchorBaseRef, anchorPoint]);

    // Escape closes (the modal-family dismiss law: plain close, zero writes).
    useEffect(() => {
        if (!poi) return undefined;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [poi, onClose]);

    if (!poi) return null;

    const resolved = story || { settlement: null, dungeon: null, encounter: null, quests: [], npcs: [], factions: [] };
    const hasContent = popoverHasContent(resolved, enterable);
    // Phase-4 anchor lane: the 3D pick's click anchor (root-space, set by
    // the host) wins over the measured svg-projection anchor.
    const effectiveAnchor = anchorPoint || anchor;

    return (
        <div
            className="poi-popover no-print"
            data-testid="poi-popover"
            role="dialog"
            aria-label={`${poi.label || typeName(poi)} details`}
            style={effectiveAnchor ? { left: `${effectiveAnchor.left}px`, top: `${effectiveAnchor.top}px` } : undefined}
        >
            <div className="poi-popover-header">
                <span className="poi-popover-type">
                    <i className="fa-solid fa-location-dot"></i> {typeName(poi)}
                </span>
                <span className="poi-popover-label">{poi.label}</span>
                <button
                    type="button"
                    className="poi-popover-close"
                    data-testid="poi-popover-close"
                    onClick={onClose}
                    title="Close"
                    aria-label="Close"
                >
                    <i className="fa-solid fa-xmark"></i>
                </button>
            </div>
            <div className="poi-popover-body">
                {resolved.settlement && (
                    <SettlementSection
                        settlement={resolved.settlement}
                        isLocalhost={isLocalhost}
                        onOpenSettlements={onOpenSettlements}
                    />
                )}
                <GmOnlySections
                    resolved={resolved}
                    isLocalhost={isLocalhost}
                    onOpenDungeons={onOpenDungeons}
                    onStartEncounter={onStartEncounter}
                />
                {resolved.quests.length > 0 && <QuestSection quests={resolved.quests} />}
                {resolved.npcs.length > 0 && <NpcSection npcs={resolved.npcs} />}
                {resolved.factions.length > 0 && <FactionSection factions={resolved.factions} />}
                {enterable && (
                    <button
                        type="button"
                        className="poi-popover-enter"
                        data-testid="poi-popover-enter"
                        onClick={onEnter}
                    >
                        <i className="fa-solid fa-door-open"></i> Enter {poi.linkedMap}
                    </button>
                )}
                {!hasContent && (
                    <p className="poi-popover-empty">No published details here yet.</p>
                )}
            </div>
        </div>
    );
}

export default POIPopover;
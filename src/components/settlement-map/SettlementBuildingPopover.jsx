// @maintained-by-ai 2026-12-16
// Settlement building story popover (settlement-maps plan §4 items 5.2/5.4)
// — the read-only card EVERY origin gets when it clicks a building: the
// building's resolved story (settlement card, anchored quests with live
// status pills, present NPCs / faction chips, the GM-only encounter section —
// the POIPopover sections reused UNCHANGED) plus the Enter lane into the
// linked interior map.
//
// DATA LAW: renders ONLY resolved board-lane rows handed in by the caller
// (useSettlementWeave → buildPoiStory over building rows) — the card fetches
// nothing and never reads GM-only fields. A dangling binding resolves to
// nothing and its section is simply omitted (the existing law). SSE keeps it
// live: a quest flipped to Completed flips its pill here with no reload.
//
// START lane (encounter-map-bindings Phase 2): the encounter section's Start
// button rides the shared EncounterSection + the `onStartEncounter(rawName)`
// prop — SettlementMap owns the confirm tier, the start service and the toast.
//
// Chrome: the .poi-popover family (HexMap.css, global) — the same dark
// card, sections and chips the outdoor POI card wears, so the two boards
// read as one app. Anchored beside the building's screen position via the
// module-pure letterbox projection (the popoverScreenAnchor twin); the
// computed left/top is the one dynamic value (the house inline-style
// exception for computed position).
import { useEffect, useLayoutEffect, useState } from 'react';
import { getBuildingTypeDef, SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';
import { buildingCenter } from '../../services/maps/settlementGeometry.js';
import {
    SettlementSection, EncounterSection, QuestSection, NpcSection, FactionSection,
} from '../hex-map/POIPopover.jsx';

// The card's CSS width (.poi-popover) — the anchor math needs it.
const CARD_WIDTH_PX = 300;

// Building → screen anchor (the popoverScreenAnchor twin): the viewBox
// (`panX panY svgSize/zoom svgSize/zoom`) is meet-letterboxed into the
// container, so scale = min(rect.w/windowW, rect.h/windowH) with the
// leftover split as letterbox offsets; the building's footprint CENTER in
// px maps through (user - pan) * scale + offset. The card sits RIGHT of the
// marker when it fits, else LEFT, clamped inside the container. A zero-size
// rect (jsdom harnesses, hidden mounts) answers the container corner. Pure.
function buildingScreenAnchor(building, view, rect) {
    const margin = 8;
    if (!building || !rect || rect.width <= 0 || rect.height <= 0) {
        return { left: margin, top: margin };
    }
    const { panX, panY, zoom, svgWidth, svgHeight } = view;
    const windowW = svgWidth / zoom;
    const windowH = svgHeight / zoom;
    const scale = Math.min(rect.width / windowW, rect.height / windowH);
    const offsetX = (rect.width - windowW * scale) / 2;
    const offsetY = (rect.height - windowH * scale) / 2;
    const center = buildingCenter(building);
    const sx = (center.x * SETTLEMENT_CELL_SIZE - panX) * scale + offsetX;
    const sy = (center.y * SETTLEMENT_CELL_SIZE - panY) * scale + offsetY;

    const gap = 16;
    let left = sx + gap;
    if (left + CARD_WIDTH_PX > rect.width - margin) {
        left = sx - gap - CARD_WIDTH_PX;
    }
    left = Math.max(margin, Math.min(left, rect.width - margin - CARD_WIDTH_PX));
    const top = Math.max(margin, Math.min(sy - 48, rect.height - margin - 120));
    return { left, top };
}

// True when the card has at least one section (or the Enter lane) — a bound
// building whose every binding dangles still opens an honest header-only
// card rather than a blank rectangle (the popoverHasContent twin).
function popoverHasContent(resolved, enterable) {
    return !!resolved.settlement
        || !!resolved.encounter
        || resolved.quests.length > 0
        || resolved.npcs.length > 0
        || resolved.factions.length > 0
        || enterable;
}

function SettlementBuildingPopover({
    building, story, view, svgRef,
    isLocalhost, onOpenSettlements, onStartEncounter,
    enterable = false, onEnter, onClose,
}) {
    const [anchor, setAnchor] = useState(null);

    // Re-measure on every view change (pan/zoom/map-switch) so the card
    // tracks its building; the resize listener covers container resizes.
    // No game state — pure display positioning.
    useLayoutEffect(() => {
        if (!building || !svgRef?.current) { setAnchor(null); return undefined; }
        const measure = () => {
            setAnchor(buildingScreenAnchor(building, view, svgRef.current.getBoundingClientRect()));
        };
        measure();
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [building, view, svgRef]);

    // Escape closes (the modal-family dismiss law: plain close, zero writes).
    useEffect(() => {
        if (!building) return undefined;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [building, onClose]);

    if (!building) return null;

    const def = getBuildingTypeDef(building.type);
    const resolved = story || { settlement: null, encounter: null, quests: [], npcs: [], factions: [] };
    const hasContent = popoverHasContent(resolved, enterable);

    return (
        <div
            className="poi-popover no-print settlement-building-popover"
            data-testid="settlement-building-popover"
            role="dialog"
            aria-label={`${building.name} details`}
            style={anchor ? { left: `${anchor.left}px`, top: `${anchor.top}px` } : undefined}
        >
            <div className="poi-popover-header">
                <span className="poi-popover-type">
                    <i className={def ? def.icon : 'fa-solid fa-building'} aria-hidden="true"></i>
                    {' '}{def ? def.name : building.type}
                </span>
                <span className="poi-popover-label">{building.name}</span>
                <button
                    type="button"
                    className="poi-popover-close"
                    data-testid="settlement-building-popover-close"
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
                {/* The encounter section is GM-only on the same law as the hex
                    card (the encounters lane is GM-only); the Start button
                    inside rides the host-supplied handler. */}
                {isLocalhost && resolved.encounter && (
                    <EncounterSection
                        encounter={resolved.encounter}
                        isLocalhost={isLocalhost}
                        onStartEncounter={onStartEncounter}
                    />
                )}
                {resolved.quests.length > 0 && <QuestSection quests={resolved.quests} />}
                {resolved.npcs.length > 0 && <NpcSection npcs={resolved.npcs} />}
                {resolved.factions.length > 0 && <FactionSection factions={resolved.factions} />}
                {enterable && (
                    <button
                        type="button"
                        className="poi-popover-enter"
                        data-testid="settlement-building-enter"
                        onClick={onEnter}
                    >
                        <i className="fa-solid fa-door-open"></i> Enter {building.linkedMap}
                    </button>
                )}
                {!hasContent && (
                    <p className="poi-popover-empty">No published details here yet.</p>
                )}
            </div>
        </div>
    );
}

export default SettlementBuildingPopover;

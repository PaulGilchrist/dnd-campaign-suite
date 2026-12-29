import { useEffect, useRef, useState } from 'react';
import './POILayer.css';
import { HEX_SIZE, POI_MINOR_LABEL_ZOOM } from '../../config/outdoorConfig';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';
import { hexToPixel, offsetDistance } from '../../services/maps/hexMapUtils';
import { poiSpriteHref } from '../../services/maps/poiSprites';
import { poiTierScale } from '../../services/maps/poiTiers';

// Label law (map-visual-polish Phase 1, screen-floor extension 2026-12-10):
// POI names keep a CONSTANT screen size across the normal zoom band (user
// units scale 1/zoom, capped at LABEL_FONT_BASE), wear a theme-aware halo via
// the .poi-label CSS class (paint-order stroke — no inline textShadow), and
// HIDE rather than clip when their estimated extent would spill past the view
// edge. The floor is now SCREEN-AWARE (owner: settlement names had to be
// readable on 150-row world boards): at the live px-per-user-unit
// (boardScreenScale × zoom — measured below), a label never renders below
// MIN_LABEL_SCREEN_PX. The old fixed 3-user-unit floor read ~3px on a world
// board even at the zoom cap; boards whose zoom-1 scale is ≥ 1 px/unit are
// byte-identical (the 12/zoom term still dominates), and an unmeasured scale
// (0 — jsdom, hidden mounts) falls back to the legacy law exactly.
const LABEL_FONT_BASE = 12;
const LABEL_FONT_MIN = 3;
const MIN_LABEL_SCREEN_PX = 12;

function labelFontSize(zoom, boardScreenScale) {
    const shrunk = LABEL_FONT_BASE / (zoom || 1);
    const pxPerUnit = (boardScreenScale || 0) * (zoom || 1);
    const screenFloor = pxPerUnit > 0 ? MIN_LABEL_SCREEN_PX / pxPerUnit : 0;
    return Math.min(LABEL_FONT_BASE, Math.max(LABEL_FONT_MIN, screenFloor, shrunk));
}

function labelFitsView(cx, cy, label, fontSize, viewBounds) {
    if (!viewBounds) return true;
    const halfWidth = fontSize * 0.3 * label.length;
    return cx - halfWidth >= viewBounds.x
        && cx + halfWidth <= viewBounds.x + viewBounds.w
        && cy + 24 + fontSize <= viewBounds.y + viewBounds.h
        && cy - 30 >= viewBounds.y;
}

// One POI's grounded sprite nodes: the feathered contact shadow (grounds the
// sprite on the terrain — see the layer-level defs comment) plus the icon
// itself (Blender-rendered sprite when available, real materials/lighting and
// isometric framing; else the inline SVG symbol for legacy/unknown types).
// Module scope so the per-POI callback stays under the eslint complexity cap.
function poiGroundedNodes(cx, cy, poi) {
    const shadow = (
        <ellipse
            cx={cx}
            cy={cy + 16}
            rx={17}
            ry={6}
            fill="url(#poi-contact-shadow)"
            pointerEvents="none"
        />
    );
    const icon = poiSpriteHref(poi.type) ? (
        <image
            href={poiSpriteHref(poi.type)}
            x={cx - 23}
            y={cy - 27}
            width={46}
            height={46}
            className="poi-sprite"
            pointerEvents="none"
        />
    ) : (
        <use href={`#poi-${poi.type}`} x={cx - 18} y={cy - 18} />
    );
    return { shadow, icon };
}

// Label gating (map-visual-polish Phase 1 + map-campaign-weave §4): cities
// always; every other type waits for POI_MINOR_LABEL_ZOOM so world-scale
// boards (hundreds of POIs) stay readable at fit-zoom instead of piling
// labels into mush. Big-picture mode lifts the gate for STORY-BOUND POIs
// only — the atlas view's whole point is legible story anchors; unbound
// minor labels stay gated. Hoisted module pure (the complexity-ceiling law).
function poiLabelVisible(poi, zoom, bigPicture, boundPoiIds) {
    if (!poi.label) return false;
    if (poi.type === 'city') return true;
    if (zoom >= POI_MINOR_LABEL_ZOOM) return true;
    return bigPicture && !!boundPoiIds && boundPoiIds.has(poi.id);
}

function POILayer({ pois, onPoiPointerDown, onPoiContextMenu, poiDragging, poiHover, isLocalhost = false, partyPosition, onPoiEnter, validLinkedMaps, roadStartPoiId, zoom, viewBounds, boundPoiIds = null, onPoiActivate, bigPicture = false, boardWidth = 0, boardHeight = 0 }) {
    // Screen-scale measurement (the label law's floor, 2026-12-10): the
    // container's px per board user-unit AT ZOOM 1 — min(rect.w/boardW,
    // rect.h/boardH), the uniform scale the letterboxed viewBox
    // (preserveAspectRatio meet) applies, with zoom factored OUT so a zoom
    // commit never re-renders the layer twice (the 751-POI overview board
    // pays for every extra pass). The layer measures its own owner SVG
    // (TravelRouteCandidatesLayer's precedent) off the board extent HexMap
    // passes as boardWidth/boardHeight. Re-measures on mount, on container
    // resize (ResizeObserver), and on board-extent change (grid-size edit;
    // a map switch remounts the layer). jsdom rects are zero, so the scale
    // stays 0 and labelFontSize keeps its legacy law in tests.
    const layerRef = useRef(null);
    const [boardScreenScale, setBoardScreenScale] = useState(0);
    useEffect(() => {
        const svg = layerRef.current && layerRef.current.ownerSVGElement;
        if (!svg || !(boardWidth > 0) || !(boardHeight > 0)) return undefined;
        const measure = () => {
            const rect = svg.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                setBoardScreenScale(Math.min(rect.width / boardWidth, rect.height / boardHeight));
            }
        };
        measure();
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
        if (observer) observer.observe(svg);
        return () => { if (observer) observer.disconnect(); };
    }, [boardWidth, boardHeight]);

    const isAdjacentToParty = (poi) => {
        if (!partyPosition) return false;
        const dist = offsetDistance(partyPosition, { col: poi.col, row: poi.row });
        return dist === 1;
    };

    const isEnterable = (poi) => {
        if (poi.visible === false) return false;
        if (!poi.linkedMap) return false;
        if (!validLinkedMaps || !validLinkedMaps.has(poi.linkedMap)) return false;
        return isAdjacentToParty(poi);
    };

    // Story-bound POIs (map-campaign-weave §2): the row carries ≥1 binding
    // field, so a click opens the read-only popover instead of the dead-drag /
    // enter behavior. UNBOUND POIs keep today's click semantics byte-for-byte
    // (the plan's zero-regression law): enterable → Enter, else inert drag.
    // A bound AND enterable POI opens the popover, which carries the Enter
    // button inside (the enter lane itself is unchanged).
    const isBound = (poi) => !!boundPoiIds && boundPoiIds.has(poi.id);

    return (
        <g className="poi-layer" ref={layerRef}>
            {/* Grounding law (map-visual-polish Phase 1): a feathered radial
                 contact shadow under every sprite so it sits ON the terrain
                 instead of floating. The hard-edged ground decal baked into the
                 Blender sprites themselves is removed in the art pass; this
                 shadow is the code-side half of the fix. */}
            <defs>
                <radialGradient id="poi-contact-shadow">
                    <stop offset="0%" stopColor="rgba(0,0,0,0.38)" />
                    <stop offset="70%" stopColor="rgba(0,0,0,0.16)" />
                    <stop offset="100%" stopColor="rgba(0,0,0,0)" />
                </radialGradient>
            </defs>
            {pois.map(poi => {
                const center = hexToPixel(poi.col, poi.row, HEX_SIZE);
                const cx = center.x;
                const cy = center.y;
                const isDragging = poiDragging?.poiId === poi.id;
                const enterable = isEnterable(poi);
                const tierScale = poiTierScale(poi.type, zoom);
                const { shadow, icon } = poiGroundedNodes(cx, cy, poi);

                // Players cannot see hidden POIs at all
                if (!isLocalhost && poi.visible === false) return null;

                return (
                    <g
                        key={poi.id}
                        className={`poi-item${enterable ? ' poi-item-enterable' : ''}`}
                        opacity={poi.visible !== false ? 1 : HIDDEN_MARKER_OPACITY}
                    >
                        {/* Road-start selection ring */}
                        {roadStartPoiId === poi.id && (
                            <circle
                                cx={cx}
                                cy={cy}
                                r={22}
                                fill="none"
                                stroke="#A08060"
                                strokeWidth={2.5}
                                strokeDasharray="4 3"
                                opacity={0.9}
                                pointerEvents="none"
                            />
                        )}

                        {/* Golden glow ring for enterable POIs */}
                        {enterable && (
                            <circle
                                cx={cx}
                                cy={cy}
                                r={22}
                                fill="none"
                                stroke="#FFD700"
                                strokeWidth={2.5}
                                strokeDasharray="5 3"
                                opacity={0.9}
                                pointerEvents="none"
                            />
                        )}

                        {/* Overview tier scale (audit item 18): below the
                            overview threshold the sprite and its contact shadow
                            scale about the POI center by the type's tier, so a
                            fit-zoom atlas reads capitals > towns > waypoints
                            instead of same-size confetti. At/above the threshold
                            there is no wrapper — byte-identical world-size face. */}
                        {tierScale === 1 ? (
                            <>
                                {shadow}
                                {icon}
                            </>
                        ) : (
                            <g transform={`translate(${cx} ${cy}) scale(${tierScale}) translate(${-cx} ${-cy})`}>
                                {shadow}
                                {icon}
                            </g>
                        )}

                        {/* Label text below the POI — gating in poiLabelVisible
                            above (cities always; minor types at
                            POI_MINOR_LABEL_ZOOM; big-picture mode lifts the
                            gate for story-bound POIs only). Label law: constant
                            screen size, CSS halo, edge-clamped (helpers above). */}
                        {poiLabelVisible(poi, zoom, bigPicture, boundPoiIds) && (() => {
                            const fontSize = labelFontSize(zoom, boardScreenScale);
                            if (!labelFitsView(cx, cy, poi.label, fontSize, viewBounds)) return null;
                            return (
                                <text
                                    className="poi-label"
                                    x={cx}
                                    y={cy + 20 + fontSize}
                                    textAnchor="middle"
                                    fontSize={fontSize}
                                    strokeWidth={fontSize * 0.28}
                                >
                                    {poi.label}
                                </text>
                            );
                        })()}

                        {/* "Enter" badge for enterable POIs */}
                        {enterable && (
                            <g>
                                <rect
                                    x={cx - 16}
                                    y={cy + 24}
                                    width={32}
                                    height={14}
                                    rx={3}
                                    fill="#FFD700"
                                    opacity={0.9}
                                />
                                <text
                                    x={cx}
                                    y={cy + 35}
                                    textAnchor="middle"
                                    fill="#1a1a1a"
                                    fontSize="8"
                                    fontWeight="bold"
                                >
                                    Enter
                                </text>
                            </g>
                        )}

                        {/* Hit area for drag and context menu (non-enterable) or click-to-enter.
                            The enterable rect MUST stopPropagation on pointerdown: the svg root
                            calls setPointerCapture in its onPointerDown (pan/paint lanes), and
                            pointer capture retargets the ensuing click to the svg — a real mouse
                            click would never reach this rect's onClick (bug 2026-10-30). Same
                            pattern as POIContextMenu's menu <g> and the non-enterable branch's
                            handlePoiPointerDown. Height 56 covers the full golden Enter badge
                            (rect + text) so no pixel of the affordance is inert. Cursors ride
                            the scoped CSS classes (.poi-hit-enterable / .poi-hit-drag — no
                            inline styles). */}
                        {enterable ? (
                            <rect
                                x={cx - 18}
                                y={cy - 18}
                                width={36}
                                height={56}
                                fill="transparent"
                                className="placed-hit-area poi-hit-enterable"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (isBound(poi) && onPoiActivate) onPoiActivate(poi);
                                    else onPoiEnter(poi);
                                }}
                                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onPoiContextMenu(poi.id, e); }}
                            />
                        ) : (
                            <rect
                                x={cx - 18}
                                y={cy - 18}
                                width={36}
                                height={36}
                                fill="transparent"
                                className="placed-hit-area poi-hit-drag"
                                onPointerDown={(e) => onPoiPointerDown(poi.id, e)}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (isBound(poi) && onPoiActivate) onPoiActivate(poi);
                                }}
                                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onPoiContextMenu(poi.id, e); }}
                            />
                        )}

                        {/* Drag highlight */}
                        {isDragging && (
                            <rect x={cx - 20} y={cy - 20} width={40} height={40} fill="none" stroke="#FFD700" strokeWidth={2} rx={4} />
                        )}
                    </g>
                );
            })}

            {/* Drop preview when hovering new hex with a POI being placed */}
            {poiHover && (
                <rect
                    x={poiHover.x - 18}
                    y={poiHover.y - 18}
                    width={36}
                    height={36}
                    fill="rgba(255,215,0,0.2)"
                    stroke="#FFD700"
                    strokeWidth={2}
                    rx={4}
                    strokeDasharray="4 2"
                    pointerEvents="none"
                />
            )}
        </g>
    );
}

export default POILayer;

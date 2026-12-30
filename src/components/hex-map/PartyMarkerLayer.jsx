import { useRef } from 'react';
import './PartyMarkerLayer.css';
import { hexToPixel, pixelToHexSnapped, hexToSVGPath } from '../../services/maps/hexMapUtils.js';

function PartyMarkerLayer({ position, ghostPosition = null, HEX_SIZE, hexCols, hexRows, onPositionChange, svgRef, onEncounter, contextMenuOpen, onContextMenu, travelMode, onCamp, onCancelTravel, viewPortBounds }) {
    const draggingRef = useRef(false);

    if (!position) return null;

    const center = hexToPixel(position.col, position.row, HEX_SIZE);
    const cx = center.x;
    const cy = center.y;
    const hexPath = hexToSVGPath(cx, cy, HEX_SIZE);
    // GM ghost (hex-crawl-travel-rework Phase 2, owner ruling R5): while the
    // party is LOST the believed hex is what every client's marker shows —
    // the GM also gets the ACTUAL hex as a dashed ghost so the table's truth
    // is one glance away. The caller gates this prop (GM-only, and only while
    // believed ≠ actual); null renders exactly the old face.
    const ghostCenter = ghostPosition ? hexToPixel(ghostPosition.col, ghostPosition.row, HEX_SIZE) : null;

    // Viewport clamp — the POI menu's shipped law (POIContextMenu.jsx, the
    // family standard both menu faces below mirror): a menu anchored near the
    // visible viewBox edge is pulled back in by ITS OWN width/height so the
    // ENTIRE box renders inside the board. Host passes no viewPortBounds →
    // raw anchor verbatim.
    const clampMenuToViewport = (x, y, w, h) => {
        if (!viewPortBounds) return { x, y };
        return {
            x: Math.max(viewPortBounds.left + 4, Math.min(x, viewPortBounds.right - w - 4)),
            y: Math.max(viewPortBounds.top + 4, Math.min(y, viewPortBounds.bottom - h - 4)),
        };
    };

    const getHexFromEvent = (e) => {
        const svg = svgRef?.current;
        if (!svg) return null;
        const pt = svg.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        const svgP = pt.matrixTransform(svg.getScreenCTM().inverse());
        const hex = pixelToHexSnapped(svgP.x, svgP.y, HEX_SIZE);
        if (hex.col < 0 || hex.col >= hexCols || hex.row < 0 || hex.row >= hexRows) return null;
        return hex;
    };

    const handlePointerDown = (e) => {
        // The RIGHT button MUST stopPropagation before returning: the svg root
        // calls setPointerCapture in its onPointerDown (pan/paint lanes), and
        // pointer capture retargets the ensuing contextmenu away from this
        // path — a real right-click never reached onContextMenu, so the party
        // menu was unreachable for real mice (bug 2026-12-09). Same law as the
        // POILayer hit rects (POILayer.jsx "enterable rect MUST stopPropagation
        // on pointerdown"). The contextmenu itself opens the menu below.
        if (e.button === 2) {
            e.stopPropagation();
            return;
        }
        if (disabled) return;
        e.preventDefault();
        e.stopPropagation();
        draggingRef.current = true;

        const handlePointerMove = (ev) => {
            if (!draggingRef.current) return;
            const hex = getHexFromEvent(ev);
            if (hex) {
                onPositionChange({ col: hex.col, row: hex.row });
            }
        };

        const handlePointerUp = () => {
            draggingRef.current = false;
            document.removeEventListener('pointermove', handlePointerMove);
            document.removeEventListener('pointerup', handlePointerUp);
        };

        document.addEventListener('pointermove', handlePointerMove);
        document.addEventListener('pointerup', handlePointerUp);
    };

    const handleContextMenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (onContextMenu) onContextMenu(position.col, position.row);
    };

    const handleStartEncounter = () => {
        if (onEncounter) {
            // onEncounter is the ASYNC encounter-generator hook (HexMap passes
            // useEncounterGeneration's handleStartEncounter): a throw from the
            // outdoor-encounter generator REJECTS the returned promise, and this
            // fire-and-forget lane has no post-resolution outcome — so normalize
            // + catch exactly like the HexMap travel-accept lane
            // (Promise.resolve(spawn).catch → loud console.error) instead of
            // dropping the rejection on the floor as an unhandled rejection
            // (test-maintain-backlog run2#3446).
            Promise.resolve(onEncounter(position.col, position.row)).catch((e) => {
                console.error('[PartyMarkerLayer] manual encounter spawn failed:', e);
            });
        }
    };

    const handleCamp = () => {
        if (onCamp) onCamp();
    };

    const handleCancelTravel = () => {
        if (onCancelTravel) onCancelTravel();
    };

    const disabled = travelMode && travelMode !== 'inactive';

    return (
        <g className="party-marker-layer">
            {ghostCenter && (
                <g className="party-marker-ghost" pointerEvents="none">
                    <path
                        d={hexToSVGPath(ghostCenter.x, ghostCenter.y, HEX_SIZE)}
                        fill="none"
                        stroke="#B8C0CC"
                        strokeWidth={2}
                        strokeDasharray="4 4"
                        opacity={0.85}
                    />
                    <text
                        x={ghostCenter.x}
                        y={ghostCenter.y + 4}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#B8C0CC"
                        fontSize={HEX_SIZE * 0.55}
                        fontWeight="bold"
                        pointerEvents="none"
                        className="party-marker-label"
                    >
                        GM
                    </text>
                </g>
            )}
            <path
                d={hexPath}
                fill="#FFD700"
                fillOpacity={0.25}
                stroke="#FFD700"
                strokeWidth={3}
                strokeDasharray="6 3"
                className="party-marker-hex"
                onPointerDown={handlePointerDown}
                onContextMenu={handleContextMenu}
            />
            <text
                x={cx}
                y={cy + 4}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#FFD700"
                fontSize={HEX_SIZE * 0.8}
                fontWeight="bold"
                pointerEvents="none"
                className="party-marker-label"
            >
                P
            </text>
            {contextMenuOpen && travelMode === 'inactive' && (() => {
                const menuW = 140;
                const menuH = 30;
                const { x: menuX, y: menuY } = clampMenuToViewport(cx + 15, cy - 15, menuW, menuH);
                return (
                    <g className="party-context-menu" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
                        <rect x={menuX} y={menuY} width={menuW} height={menuH} rx="4" fill="#2a2a2a" stroke="#555" strokeWidth="1" />
                        <rect x={menuX} y={menuY} width={menuW} height={menuH} rx="4" fill="transparent" className="party-menu-hit" onClick={handleStartEncounter} />
                        <text
                            x={menuX + 8}
                            y={menuY + 20}
                            fill="#FFD700"
                            fontSize="11"
                            className="party-menu-text"
                            pointerEvents="none"
                        >
                            Start Encounter
                        </text>
                    </g>
                );
            })()}

            {contextMenuOpen && travelMode !== 'inactive' && (() => {
                const menuW = 160;
                const menuH = 70;
                const { x: menuX, y: menuY } = clampMenuToViewport(cx + 15, cy - 35, menuW, menuH);
                return (
                    <g className="party-context-menu" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
                        <rect x={menuX} y={menuY} width={menuW} height={menuH} rx="4" fill="#2a2a2a" stroke="#FFD700" strokeWidth="1" />
                        <rect x={menuX} y={menuY} width={menuW} height={menuH / 2 - 2} rx="4" fill="transparent" className="party-menu-hit" onClick={handleCamp} />
                        <text
                            x={menuX + 8}
                            y={menuY + 20}
                            fill="#FFD700"
                            fontSize="11"
                            className="party-menu-text"
                            pointerEvents="none"
                        >
                            Camp Here
                        </text>
                        <rect x={menuX} y={menuY + menuH / 2 + 2} width={menuW} height={menuH / 2 - 2} rx="4" fill="transparent" className="party-menu-hit" onClick={handleCancelTravel} />
                        <text
                            x={menuX + 8}
                            y={menuY + menuH / 2 + 22}
                            fill="#e88"
                            fontSize="11"
                            className="party-menu-text"
                            pointerEvents="none"
                        >
                            End Travel
                        </text>
                    </g>
                );
            })()}
        </g>
    );
}

export default PartyMarkerLayer;

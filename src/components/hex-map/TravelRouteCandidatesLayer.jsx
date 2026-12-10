import { useLayoutEffect, useRef, useState } from 'react';
import { HEX_SIZE } from '../../config/outdoorConfig';
import { hexToPixel } from '../../services/maps/hexMapUtils';
import { ROUTE_CANDIDATE_COLORS } from '../../services/maps/travelRouteService';

// Constant on-screen label size (POILayer's intent, measured honestly): the
// viewBox is letterboxed (preserveAspectRatio meet), so the on-screen scale is
// NOT the zoom prop — it is the live CTM. The layer measures px-per-unit off
// its own owner SVG (layout effect + resize observer, re-measured on zoom
// change) and sizes the label so it renders at LABEL_PX on screen at ANY
// zoom/viewport. jsdom has no getScreenCTM — the guard falls back to a fixed
// unit size there (tests pin the fallback face).
const LABEL_PX = 12;
const LABEL_MIN_UNITS = 10;
const LABEL_MAX_UNITS = 48;

// Stroke weights scale with the SAME measured scale: the visible dash keeps a
// ~3.5px on-screen line at any zoom, the click hit-stroke stays ~14px wide so
// an overview-zoom click is not a 2px needle.
const LINE_PX = 3.5;
const LINE_MIN_UNITS = 2;
const LINE_MAX_UNITS = 10;
const HIT_PX = 14;
const HIT_MIN_UNITS = 10;
const HIT_MAX_UNITS = 40;

function labelUnitsFor(pxPerUnit) {
    if (!(pxPerUnit > 0)) return 12; // jsdom / pre-measure fallback face
    return Math.max(LABEL_MIN_UNITS, Math.min(LABEL_MAX_UNITS, LABEL_PX / pxPerUnit));
}

function lineUnitsFor(pxPerUnit) {
    if (!(pxPerUnit > 0)) return 3;
    return Math.max(LINE_MIN_UNITS, Math.min(LINE_MAX_UNITS, LINE_PX / pxPerUnit));
}

function hitUnitsFor(pxPerUnit) {
    if (!(pxPerUnit > 0)) return 16;
    return Math.max(HIT_MIN_UNITS, Math.min(HIT_MAX_UNITS, HIT_PX / pxPerUnit));
}

/**
 * Pre-commit route candidates on the board (travel-route-choices plan §3):
 * one dashed polyline per candidate in its own hue (distinct from the gold
 * committed path and the weather overlays), a name label at the corridor's
 * mid-hex, and a wide invisible hit-stroke so the GM can click the LINE to
 * commit (the plan: "GM clicks a route (line or card) to commit"). The label
 * keeps a constant on-screen size via the measured CTM scale, so fit-zoom and
 * zoom-2 both read.
 *
 * Click hygiene: the hit-stroke stops propagation, so a line click never
 * doubles as a destination click underneath; every other hex on the board
 * stays a normal destination click (which regenerates the candidates).
 */
function TravelRouteCandidatesLayer({ candidates = [], zoom = 1, onCommit }) {
    const groupRef = useRef(null);
    const [pxPerUnit, setPxPerUnit] = useState(0);

    useLayoutEffect(() => {
        const svg = groupRef.current && groupRef.current.ownerSVGElement;
        if (!svg || typeof svg.getScreenCTM !== 'function') return undefined;
        const measure = () => {
            const matrix = svg.getScreenCTM();
            if (matrix && matrix.a > 0) setPxPerUnit(matrix.a);
        };
        measure();
        // Resize re-measures (the letterbox scale moves with the viewport);
        // zoom changes re-run this effect (the CTM scale moves with zoom);
        // the group's FIRST MOUNT re-runs it too — the picker opens with the
        // layer unmounted (candidates empty at HexMap mount), so a mount-time
        // measure would read a null ref and never retry.
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
        if (observer) observer.observe(svg);
        return () => { if (observer) observer.disconnect(); };
    }, [zoom, candidates.length]);

    if (!Array.isArray(candidates) || candidates.length === 0) return null;

    const labelSize = labelUnitsFor(pxPerUnit);
    const lineSize = lineUnitsFor(pxPerUnit);
    const hitSize = hitUnitsFor(pxPerUnit);

    return (
        <g ref={groupRef} className="travel-route-candidates-layer" data-testid="travel-route-candidate-lines">
            {candidates.map((candidate, index) => {
                const color = ROUTE_CANDIDATE_COLORS[index % ROUTE_CANDIDATE_COLORS.length];
                const points = candidate.hexes
                    .map(h => {
                        const p = hexToPixel(h.col, h.row, HEX_SIZE);
                        return `${p.x},${p.y}`;
                    })
                    .join(' ');
                const midHex = candidate.hexes[Math.floor(candidate.hexes.length / 2)];
                const mid = hexToPixel(midHex.col, midHex.row, HEX_SIZE);
                return (
                    <g key={candidate.id} data-testid={`travel-route-line-${candidate.id}`}>
                        <polyline
                            points={points}
                            fill="none"
                            stroke={color}
                            strokeWidth={lineSize}
                            strokeOpacity={0.85}
                            strokeDasharray="7 5"
                            strokeLinejoin="round"
                            pointerEvents="none"
                        />
                        <polyline
                            className="travel-route-candidate-hit"
                            points={points}
                            fill="none"
                            stroke="transparent"
                            strokeWidth={hitSize}
                            onClick={(e) => {
                                e.stopPropagation();
                                onCommit(candidate);
                            }}
                        />
                        <text
                            className="travel-route-candidate-label"
                            x={mid.x}
                            y={mid.y - labelSize}
                            textAnchor="middle"
                            fill={color}
                            fontSize={labelSize}
                            fontWeight="bold"
                            pointerEvents="none"
                        >
                            {candidate.name}
                        </text>
                    </g>
                );
            })}
        </g>
    );
}

export default TravelRouteCandidatesLayer;
import { HEX_SIZE } from '../../config/outdoorConfig';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';
import { hexToPixel } from '../../services/maps/hexMapUtils';
import { withConsumedMarks } from '../../services/maps/placedEncounters.js';
import { formatEncounterName } from '../../services/encounters/encountersService.js';

// Placed-encounter markers (encounter-map-bindings Phase 1): the map-side
// face of the R7 `placedEncounters` rows — until now the GM placed them
// blind (the builder modal wrote rows no layer ever drew). The crosshair
// speaks the `placed_fired` log row's color (#e87040) so the marker and the
// audit row read as one face.
//
// Visibility law = the POI law verbatim (owner ruling 2026-12-28): a hidden
// placement (`visible !== true` — the drop default, ambush-safe) renders
// DIMMED for the GM and NOT AT ALL for LAN players. A consumed one-shot
// (spent: `consumed` without `repeat`) dims further — the zone no longer
// guards its hexes (placedEncounterChanceAt's own law). LAN players only
// ever see revealed placements, spent or not: it already fired in front of
// them, so the spent face leaks nothing new.
const MARKER_COLOR = '#e87040';

function PlacedEncounterLayer({ placedEncounters, consumedPlacements, isLocalhost = false, onMarkerContextMenu }) {
    const entries = withConsumedMarks(placedEncounters, consumedPlacements);
    return (
        <g className="placed-encounter-layer">
            {entries.map((entry) => {
                const center = hexToPixel(entry.col, entry.row, HEX_SIZE);
                const cx = center.x;
                const cy = center.y;
                const hidden = entry.visible !== true;
                // Players cannot see hidden placements at all (the POI law).
                if (!isLocalhost && hidden) return null;
                const spent = entry.consumed === true && entry.repeat !== true;
                const opacity = spent
                    ? HIDDEN_MARKER_OPACITY * 0.6
                    : (hidden ? HIDDEN_MARKER_OPACITY : 1);
                return (
                    <g
                        key={entry.id}
                        className={`placed-encounter-marker${spent ? ' placed-encounter-spent' : ''}`}
                        opacity={opacity}
                    >
                        {/* Crosshair: ring + four ticks (the hit rect below
                             covers the full 32px face, ticks included). */}
                        <circle cx={cx} cy={cy} r={10} fill="rgba(0,0,0,0.35)" stroke={MARKER_COLOR} strokeWidth={2} pointerEvents="none" />
                        <line x1={cx - 15} y1={cy} x2={cx - 5} y2={cy} stroke={MARKER_COLOR} strokeWidth={2} pointerEvents="none" />
                        <line x1={cx + 5} y1={cy} x2={cx + 15} y2={cy} stroke={MARKER_COLOR} strokeWidth={2} pointerEvents="none" />
                        <line x1={cx} y1={cy - 15} x2={cx} y2={cy - 5} stroke={MARKER_COLOR} strokeWidth={2} pointerEvents="none" />
                        <line x1={cx} y1={cy + 5} x2={cx} y2={cy + 15} stroke={MARKER_COLOR} strokeWidth={2} pointerEvents="none" />
                        {/* Name label — the .poi-label halo class carries the
                             theme-aware paint-order stroke (no inline
                             textShadow). Placements are sparse: no zoom gate. */}
                        <text
                            className="poi-label"
                            x={cx}
                            y={cy + 27}
                            textAnchor="middle"
                            fontSize={10}
                            strokeWidth={2.8}
                            pointerEvents="none"
                        >
                            {formatEncounterName(entry.encounterId)}
                        </text>
                        {/* Hit area — the POILayer stopPropagation law: the svg
                             root captures pointers for pan/paint, so the rect
                             must stop the pointerdown or the contextmenu ever
                             fires. Cursor rides the scoped CSS class (no
                             inline styles). */}
                        <rect
                            x={cx - 16}
                            y={cy - 16}
                            width={32}
                            height={32}
                            fill="transparent"
                            className="placed-hit-area placed-encounter-hit"
                            onPointerDown={(e) => e.stopPropagation()}
                            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onMarkerContextMenu(entry.id); }}
                        />
                    </g>
                );
            })}
        </g>
    );
}

export default PlacedEncounterLayer;

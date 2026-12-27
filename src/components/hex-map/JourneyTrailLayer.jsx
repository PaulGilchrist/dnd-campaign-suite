import { HEX_SIZE } from '../../config/outdoorConfig';
import { hexToPixel } from '../../services/maps/hexMapUtils';

/**
 * Journey-so-far trail (map-campaign-weave plan §4) — the PERSISTENT record
 * of where the party has been, across trips and reloads (travelState.
 * visitedHexes on the map document — trips come and go, the trail does not).
 * Rendered as breadcrumb dots (not a polyline): the manual-step model
 * (owner ruling 2026-12-27) retired the active trip's path layer, so the
 * dots are the board's only route line language — one stroke, no confusion.
 * Muted amber-brown, distinct from the party marker's gold.
 *
 * Render law: pointerEvents none (the trail is chrome, never a hit target)
 * and NO zoom gating — the dots are thin enough that a world board's history
 * reads as a ribbon, and big-picture mode guarantees the framing (fitPointSet-
 * View frames the trail itself).
 */
function JourneyTrailLayer({ trail }) {
    const hexes = Array.isArray(trail?.visitedHexes) ? trail.visitedHexes : [];
    if (hexes.length === 0) return null;

    return (
        <g className="journey-trail-layer" data-testid="journey-trail" pointerEvents="none">
            {hexes.map((hex, i) => {
                const p = hexToPixel(hex.col, hex.row, HEX_SIZE);
                return (
                    <circle
                        key={`${hex.col},${hex.row},${i}`}
                        className="journey-trail-dot"
                        cx={p.x}
                        cy={p.y}
                        r={3}
                    />
                );
            })}
        </g>
    );
}

export default JourneyTrailLayer;
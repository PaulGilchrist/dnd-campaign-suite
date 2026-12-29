import { hexToPixel } from '../../services/maps/hexMapUtils.js';
import { formatMoveCost } from '../../services/campaign/travelService.js';
import './HexStepCostBadges.css';

/**
 * HexStepCostBadges (hex-crawl-travel-rework Phase 1.5, owner rulings R11+R12)
 * — the shared decision face for the manual-step lane: a cost chip on each
 * hex adjacent to the party's BELIEVED position, so whoever declares the next
 * step (the players are the ones who tell the GM where to head) reads every
 * option's price before committing — including the ones that would blow the
 * day's remaining budget (red face), turning camp-vs-push into a conscious
 * call instead of a post-click surprise.
 *
 * Pure chrome: pointerEvents none on the whole layer (the hex's own click
 * lane stays the only hit target), rendered for EVERY origin while travel
 * mode is active (R12 — not gated on the locally-selected tool), and the only
 * GM-private face in the travel lane stays the lost-ghost elsewhere.
 *
 * Props:
 *  - `center`  — the hex the badges ring (the BELIEVED position while lost)
 *  - `entries` — [{ hex: {col,row}, cost: number, exceeds: boolean }] — the
 *                caller owns the economics (the hook's cost seam); this layer
 *                only draws. Empty/missing renders nothing.
 */
function HexStepCostBadges({ center, entries, HEX_SIZE }) {
    if (!center || !Array.isArray(entries) || entries.length === 0) return null;
    return (
        <g className="hex-step-cost-badges" pointerEvents="none">
            {entries.map((entry) => {
                const { x, y } = hexToPixel(entry.hex.col, entry.hex.row, HEX_SIZE);
                const r = HEX_SIZE * 0.42;
                const stroke = entry.exceeds ? '#E05555' : '#FFD700';
                const fill = entry.exceeds ? 'rgba(120, 30, 30, 0.55)' : 'rgba(40, 40, 40, 0.55)';
                return (
                    <g key={`${entry.hex.col},${entry.hex.row}`}>
                        <circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={1.5} opacity={0.9} />
                        <text
                            className="hex-step-cost-label"
                            x={x}
                            y={y + 1}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill={entry.exceeds ? '#FFD9D9' : '#FFF3C4'}
                            fontSize={HEX_SIZE * 0.42}
                            fontWeight="bold"
                            pointerEvents="none"
                        >
                            {formatMoveCost(entry.cost)}
                        </text>
                    </g>
                );
            })}
        </g>
    );
}

export default HexStepCostBadges;

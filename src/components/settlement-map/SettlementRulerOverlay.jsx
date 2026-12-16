// @maintained-by-ai 2026-12-16
// Settlement ruler overlay (settlement-maps plan §9.4): the two-click measure
// lane's rendering — start→end (or live preview) line through CELL CENTERS,
// with the distance labeled in FEET through the doc's own feetPerCell (the
// board stores cells; feet are always derived, never a second scale source).
// The click state machine itself is the shared useRuler hook (the indoor
// board's lane, adopted unchanged).
import { SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';

// useRuler stores FLOORED cell indices — the overlay draws through cell
// CENTERS (+0.5) so the measure reads point-to-point, not corner-to-corner.
const cell = (p) => ({
    x: (p.gridX + 0.5) * SETTLEMENT_CELL_SIZE,
    y: (p.gridY + 0.5) * SETTLEMENT_CELL_SIZE,
});

function SettlementRulerOverlay({ rulerStart, rulerEnd, rulerPreview, feetPerCell }) {
    const target = rulerEnd || rulerPreview;
    if (!rulerStart || !target) return null;
    const a = cell(rulerStart);
    const b = cell(target);
    const dxCells = Math.abs(rulerStart.gridX - target.gridX);
    const dyCells = Math.abs(rulerStart.gridY - target.gridY);
    const feet = Math.round(Math.hypot(dxCells, dyCells) * feetPerCell);
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    return (
        <g className="settlement-ruler-overlay" data-testid="settlement-ruler-overlay">
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#f0d78c" strokeWidth={2} strokeDasharray="6 4" />
            <circle cx={a.x} cy={a.y} r={4} fill="#f0d78c" />
            <circle cx={b.x} cy={b.y} r={4} fill="#f0d78c" />
            <text x={midX} y={midY - 8} textAnchor="middle" className="settlement-ruler-label">
                {feet} ft
            </text>
        </g>
    );
}

export default SettlementRulerOverlay;

// Single source of truth for ruler distance math (plan 3d-gameplay Phase 1):
// the 2D RulerOverlay and the 3D ruler lane must never drift into two readings
// of "how many feet is that". 2D board law: 1 grid cell = 5 feet.

export const FEET_PER_CELL = 5;

/** Euclidean leg length in CELLS between two grid cells. */
export function rulerLegCells(start, end) {
    const dx = end.gridX - start.gridX;
    const dy = end.gridY - start.gridY;
    return Math.sqrt(dx * dx + dy * dy);
}

/**
 * The ruler's human label — the exact bytes the 2D overlay has always shown
 * ("25 ft (5 cells)"), now shared by every surface. Integer grids can never
 * produce a sub-cell distance (smallest non-zero leg is 1 cell), so no "<1"
 * case: a zero-length leg reads "0 cells", a 1-cell leg is singular.
 */
export function rulerLabel(start, end) {
    const cellDist = rulerLegCells(start, end);
    const feetDist = Math.round(cellDist * FEET_PER_CELL);
    const cells = Math.round(cellDist);
    return `${feetDist} ft (${cells} cell${cells === 1 ? '' : 's'})`;
}

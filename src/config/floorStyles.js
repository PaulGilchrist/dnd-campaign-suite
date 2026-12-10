/**
 * Indoor floor styles (map-visual-polish Phase 3, audit item 15 + owner
 * ruling 2026-12-09): the GM-authored floor material lane. ONE optional
 * document field, `floorStyle`, on the indoor map doc — absent or unknown
 * means the theme face (flagstone pattern in the dark theme, parchment paper
 * in the light theme), exactly like bgFill's content-wins law; a KNOWN style
 * inlines over both faces because authored material is map content.
 *
 * 5' GRID LAW (owner 2026-12-09): every style is floor FILL under the grid —
 * the CELL_SIZE squares and their grid lines keep painting over any of them
 * (distance/movement readability is untouched by material).
 *
 * The set is closed and known-rules: the picker offers these four and
 * nothing else; a hand-edited junk value renders the theme face (the guard
 * below), never an invented pattern.
 */
export const FLOOR_STYLES = Object.freeze(['stone', 'tile', 'wood', 'dirt']);

/** Known style id → itself; anything else (absent, junk) → null (theme face). */
export function knownFloorStyle(value) {
    return FLOOR_STYLES.includes(value) ? value : null;
}

/** The 2D SVG pattern id for a style value, or null for the theme face. */
export function floorPatternId(value) {
    const style = knownFloorStyle(value);
    return style ? `map-floor-${style}` : null;
}

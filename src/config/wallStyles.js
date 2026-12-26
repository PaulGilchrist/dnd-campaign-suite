/**
 * Indoor wall styles (owner decision 2026-12-26): the GM-authored wall
 * RENDERING lane — the twin of floorStyle's content-wins law. ONE optional
 * document field, `wallStyle`, on the indoor map doc — absent or unknown
 * means BUILT (the straight masonry rects), a KNOWN 'cavern' inlines the
 * rocky organic face over both theme faces (authored content wins).
 *
 * The 5' GRID LAW is untouched: wallStyle is RENDERING ONLY — walls stay
 * cell keys ("gx,gy") on the doc, and paint/erase, fog, line-of-sight and
 * distance math never consult the style.
 *
 * The set is closed and known-rules: the picker offers these two and
 * nothing else; a hand-edited junk value renders the built face (the guard
 * below), never invented geometry.
 */
export const WALL_STYLES = Object.freeze(['built', 'cavern']);

/** Known style id → itself; anything else (absent, junk) → null (built face). */
export function knownWallStyle(value) {
    return WALL_STYLES.includes(value) ? value : null;
}

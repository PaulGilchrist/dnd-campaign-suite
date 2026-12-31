/**
 * Shared per-hex terrain colour jitter used by BOTH the 2D SVG TerrainLayer
 * and the read-only 3D hex scene, so a hex reads with the same colour in
 * either view. Pure string/math helpers, no DOM, no React.
 */

export function hexToRgb(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return { r, g, b };
}

export function rgbToString(r, g, b) {
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

export function applyVariation(r, g, b, factor) {
    const f = 1 + factor;
    return {
        r: r * f,
        g: g * f,
        b: b * f,
    };
}

/**
 * Deterministic ±0.08 brightness factor for a hex, based only on its offset
 * (col,row) coordinates (stable across reloads, mirrors the SVG paint).
 * Amplitude raised from ±0.05 in map-visual-polish Phase 1 (owner-approved
 * 2026-12-09): the old jitter was too subtle to break the flat-mosaic look at
 * fit zoom. Shared with the 3D scene by design — a hex reads the same in both.
 */
export function hexVariation(col, row) {
    let h = (col ^ (row << 13)) * 0x45D9F3B;
    h = ((h ^ (h >> 13)) * 0x27D4EB2D) & 0x7FFFFFFF;
    const normalized = (h & 0x7FFFFFFF) / 0x7FFFFFFF;
    return (normalized - 0.5) * 0.16;
}

/** Tinted {r,g,b} (0-255, may exceed on the bright side like the SVG did). */
export function tintedTerrainRgb(fill, col, row) {
    const base = hexToRgb(fill);
    return applyVariation(base.r, base.g, base.b, hexVariation(col, row));
}

/** rgb() string form used by the SVG fill attribute. */
export function tintedTerrainFill(fill, col, row) {
    const { r: rr, g: gg, b: bb } = tintedTerrainRgb(fill, col, row);
    return rgbToString(rr, gg, bb);
}

/**
 * Shoreline tint for water hexes that touch land (map-visual-polish Phase 1,
 * water package): a lifted, slightly desaturated band so lakes/coasts read with
 * a soft shore edge instead of a hard flat-blue hex cut. Fill-level only — the
 * tile geometry never changes (owner law 2026-12-08: one colour per bordered
 * hex, zero overlap). Deterministic: same hex → same bytes.
 */
export function shoreTerrainFill(fill, col, row) {
    const base = hexToRgb(fill);
    // Lift toward the shore: brighter + a touch cooler/greyer than open water.
    const lifted = {
        r: base.r * 1.22 + 14,
        g: base.g * 1.22 + 16,
        b: base.b * 1.18 + 18,
    };
    const f = 1 + hexVariation(col, row) * 0.5;
    return rgbToString(lifted.r * f, lifted.g * f, lifted.b * f);
}

/**
 * Mid-shore tint (P2-03 coast blending): water hexes TWO steps from land get a
 * HALF-lift between the open-water and shore tints, so a coast reads as a soft
 * gradient across hex steps instead of one lifted band cut against flat blue.
 * Same determinism and fill-level-only law as shoreTerrainFill (owner law
 * 2026-12-08: one colour per bordered hex, zero overlap).
 */
export function midShoreTerrainFill(fill, col, row) {
    const base = hexToRgb(fill);
    // Half of the shore lift (×1.22+14 / +16 / +18) — strictly between the
    // open-water tint and the shore tint on every channel.
    const lifted = {
        r: base.r * 1.11 + 7,
        g: base.g * 1.11 + 8,
        b: base.b * 1.09 + 9,
    };
    const f = 1 + hexVariation(col, row) * 0.5;
    return rgbToString(lifted.r * f, lifted.g * f, lifted.b * f);
}

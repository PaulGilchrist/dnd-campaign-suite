/**
 * POI overview tiers (map-visual-polish Phase 3, audit item 18): at overview
 * zoom an atlas board's sprites all collapse to the same ~hex-sized blob and
 * read "too small, too similar to terrain" (the audit's finding on
 * icewind-dale at 46%). Below POI_OVERVIEW_ZOOM the hierarchy gets its size
 * back: major sites (cities) scale up hardest, settlements/landmarks
 * mid-tier, everything else rides 1× — so a fit-zoom atlas reads as a map
 * with capitals, towns and waypoints instead of confetti.
 *
 * Above the threshold the world-size sprite is untouched (byte-identical to
 * the pre-tier face), and unknown types ride 1× — the tier table is known
 * rules data, no invented defaults.
 */
export const POI_OVERVIEW_ZOOM = 1;

export const POI_TIER_SCALE = {
    city: 1.6,
    settlement: 1.35,
    landmark: 1.2,
    naturalWonder: 1.2,
};

/** Sprite scale multiplier for a POI type at a given zoom (1 at/above overview threshold). */
export function poiTierScale(type, zoom) {
    if (zoom >= POI_OVERVIEW_ZOOM) return 1;
    return POI_TIER_SCALE[type] ?? 1;
}

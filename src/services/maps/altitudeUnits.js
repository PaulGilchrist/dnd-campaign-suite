// Phase 6 flight cross-surface law (improve 2027-01-01, owner ruling
// 2027-01-01 "fix both now"): the ONE feet → world-units converter for the
// NON-indoor 3D boards. The indoor scene keeps its OWN local ftToUnits
// (map3dSpellOverlays.js — 5-ft cells × CELL_SIZE; UNTOUCHED by this lane,
// per the improvement fence). The settlement diorama rides the SHARED
// converter because its world scale is per-doc: 1 cell = 1 world unit
// (owner ruling 12 — the building GLBs are authored at that scale) and the
// feet-per-cell comes from the document (`feetPerCell`, the ruler lane's
// scale law — never a second scale source).
//
//   units = (feet / feetPerCell) × unitsPerCell
//
// The indoor local copy is the SAME formula with feetPerCell 5 and
// unitsPerCell CELL_SIZE (documented here, not imported — the indoor lane
// stays untouched).
//
// Pure: a junk scale (non-finite or ≤ 0) or a non-finite foot count reads
// null — the caller refuses loudly (the settlement ruler lane's scale law),
// never fabricates a height from a missing scale.
export function ftToUnits(ft, feetPerCell, unitsPerCell) {
    if (!Number.isFinite(ft)) return null;
    if (!Number.isFinite(feetPerCell) || feetPerCell <= 0) return null;
    if (!Number.isFinite(unitsPerCell) || unitsPerCell <= 0) return null;
    return (ft / feetPerCell) * unitsPerCell;
}

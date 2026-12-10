// Journey trail — the persistent "journey so far" record (map-campaign-weave
// plan §4). The trail lives in the map document's `travelState` block as two
// optional arrays — `visitedHexes` ({col,row} objects, visit order) and
// `visitedPois` (POI ids, first-visit order, deduped) — NOT runtime keys:
// the trip keys (travel-mode/-path/…) are trip-scoped and retire on arrival,
// while the trail must outlive trips and reloads and is cleared only by the
// deliberate GM reset action (or a document rewrite). These helpers are the
// ONE shape authority for the two keys: normalize-on-read, ring-buffer cap on
// append, and the save-lane sync that stamps the trail onto every travelState
// snapshot the publisher emits — so a trip-scoped snapshot never drops the
// trail and a null snapshot over a non-empty trail becomes the trail-only
// object that keeps it on disk.

// Documented bounds (plan: "capped/ring-buffered at a documented bound"):
// 400 hexes ≈ tens of trips of overland marching (~7 KB of JSON — the whole
// doc flushes on every save, so the trail stays a thin line item); 200
// visited landmarks. Past a cap the OLDEST entries slide off (the journey
// window moves; the current position and recent history always render).
export const JOURNEY_TRAIL_HEX_CAP = 400;
export const JOURNEY_TRAIL_POI_CAP = 200;

export const emptyJourneyTrail = () => ({ visitedHexes: [], visitedPois: [] });

const isHex = (hex) => !!hex && typeof hex === 'object'
  && Number.isInteger(hex.col) && Number.isInteger(hex.row);

const isPoiId = (id) => typeof id === 'string' && id !== '';

// Normalize ANY read of a document travelState into the canonical trail shape.
// Absent/malformed entries are dropped — a hand-edited doc can never poison
// the renderer (the same coercions buildTravelInit applies to trip fields).
export function trailFromTravelState(travelState) {
  const visitedHexes = Array.isArray(travelState?.visitedHexes)
    ? travelState.visitedHexes.filter(isHex)
    : [];
  const visitedPois = Array.isArray(travelState?.visitedPois)
    ? [...new Set(travelState.visitedPois.filter(isPoiId))]
    : [];
  return { visitedHexes, visitedPois };
}

export function trailIsEmpty(trail) {
  if (!trail) return true;
  const hexes = Array.isArray(trail.visitedHexes) ? trail.visitedHexes.length : 0;
  const pois = Array.isArray(trail.visitedPois) ? trail.visitedPois.length : 0;
  return hexes === 0 && pois === 0;
}

// Append one entered hex — visit order preserved, ring-buffered at the cap.
// A repeated hex (the party loops back) appends again: the trail is honest
// history, and the polyline over repeats simply retraces.
export function appendVisitedHex(trail, hex) {
  if (!isHex(hex)) return trail;
  const visitedHexes = [...(trail?.visitedHexes || []), { col: hex.col, row: hex.row }];
  const capped = visitedHexes.length > JOURNEY_TRAIL_HEX_CAP
    ? visitedHexes.slice(visitedHexes.length - JOURNEY_TRAIL_HEX_CAP)
    : visitedHexes;
  return { visitedHexes: capped, visitedPois: [...(trail?.visitedPois || [])] };
}

// Append visited POI ids — SET semantics: a POI revisited on a later trip is
// still one story beat (first-visit order kept, duplicates dropped), so the
// identity return on a no-op lets the append lane skip the flush entirely.
export function appendVisitedPois(trail, poiIds) {
  const current = Array.isArray(trail?.visitedPois) ? trail.visitedPois : [];
  const additions = (Array.isArray(poiIds) ? poiIds : [])
    .filter((id) => isPoiId(id) && !current.includes(id));
  if (additions.length === 0) return trail;
  const visitedPois = [...current, ...additions];
  const capped = visitedPois.length > JOURNEY_TRAIL_POI_CAP
    ? visitedPois.slice(visitedPois.length - JOURNEY_TRAIL_POI_CAP)
    : visitedPois;
  return { visitedHexes: [...(trail?.visitedHexes || [])], visitedPois: capped };
}

// The save-lane sync (the loader's ONE writer of travelStateRef bytes): stamp
// the trail onto the travelState bytes the publisher emitted.
//   • empty trail   → the bytes pass through with the trail keys STRIPPED (a
//                     trip-only snapshot stays byte-identical; a trail-only
//                     object collapses to null — the pristine no-trip shape);
//   • non-empty     → a copy carrying visitedHexes/visitedPois stamped on.
// The publisher itself never learns the trail exists — this is the ONE seam
// where the two lifetimes (trip-scoped snapshots, persistent trail) meet.
export function syncTrailIntoTravelState(travelState, trail) {
  const normalized = trailFromTravelState(trail);
  const empty = trailIsEmpty(normalized);
  if (travelState == null) {
    return empty
      ? null
      : { visitedHexes: [...normalized.visitedHexes], visitedPois: [...normalized.visitedPois] };
  }
  const { visitedHexes, visitedPois, ...rest } = travelState;
  const hadTrailKeys = visitedHexes !== undefined || visitedPois !== undefined;
  if (empty) {
    if (!hadTrailKeys) return travelState;
    return Object.keys(rest).length === 0 ? null : rest;
  }
  return {
    ...rest,
    visitedHexes: [...normalized.visitedHexes],
    visitedPois: [...normalized.visitedPois],
  };
}
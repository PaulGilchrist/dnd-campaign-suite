// The POI Enter affordance's ONE predicate (plan 3d-gameplay.md Phase 4):
// a POI is enterable when the party stands ADJACENT to it, the row is not
// hidden, and its linked map exists and was verified loadable. Three faces
// read this single law so they can never drift: POILayer's golden ring +
// Enter badge + click lane (2D), usePoiWeave's popover Enter button, and the
// 3D diorama's POI pick routing (HexMap3D → HexMap.handlePoiPick3D).
// Hidden-POI culling is unchanged: a hidden row is never enterable, and LAN
// clients never see the row at all (POILayer returns null / the 3D scene
// skips building it).
import { offsetDistance } from './hexMapUtils.js';

export function poiEnterable(poi, validLinkedMaps, partyPosition) {
    if (!poi || poi.visible === false) return false;
    if (!poi.linkedMap) return false;
    if (!validLinkedMaps || !validLinkedMaps.has(poi.linkedMap)) return false;
    if (!partyPosition) return false;
    return offsetDistance(partyPosition, { col: poi.col, row: poi.row }) === 1;
}

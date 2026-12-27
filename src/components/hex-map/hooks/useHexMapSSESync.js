import { useCallback } from 'react';
import useSSEEqualityGuard from '../../../hooks/runtime/useSSEEqualityGuard';

/**
 * WARNING: SSE re-render loop risk
 * All setters called in this handler are wrapped with useSSEEqualityGuard so
 * that echoed-back updates identical to current state are ignored.  This prevents
 * re-render loops when the local client's own changes come back through publish().
 */
function useHexMapSSESync({ campaignName, mapName, setGridSize, setHexCols, setTerrain, setRivers, setRoads, setPois, setPlacedEncounters, setZoom, setPanX, setPanY, setMarchingOrder, setPartyPosition, setMapData, setWeather, onTravelStateChange, mergeUnflushedMarchingOrder }) {
    const setGridSizeG = useSSEEqualityGuard(setGridSize);
    // hexCols adopts alongside gridSize (plan map-resize.md): a resize grows
    // BOTH dimensions, and the board reads its column count from the doc — a
    // frame that lands gridSize but not hexCols would render stale cols and the
    // next autosave would write them back over the resize.
    const setHexColsG = useSSEEqualityGuard(setHexCols);
    const setTerrainG = useSSEEqualityGuard(setTerrain);
    const setRiversG = useSSEEqualityGuard(setRivers);
    const setRoadsG = useSSEEqualityGuard(setRoads);
    const setPoisG = useSSEEqualityGuard(setPois);
    // Placed-encounter rows (hex-crawl-travel-rework R7): a GM placement (or
    // the fire lane's consume stamp) lands through the map-data frame — every
    // tab adopts the document's list so the travel roll lane reads the same
    // ambush zones. Adoption alone never flushes (quiet-board zero-PUT
    // contract); the save lane re-stamps on the next local write.
    const setPlacedEncountersG = useSSEEqualityGuard(setPlacedEncounters);
    const setZoomG = useSSEEqualityGuard(setZoom);
    const setPanXG = useSSEEqualityGuard(setPanX);
    const setPanYG = useSSEEqualityGuard(setPanY);
    const setMarchingOrderG = useSSEEqualityGuard(setMarchingOrder);
    const setPartyPositionG = useSSEEqualityGuard(setPartyPosition);
    const setMapDataG = useSSEEqualityGuard(setMapData);
    const setWeatherG = useSSEEqualityGuard(setWeather);

    const handleSSEEvent = useCallback((event) => {
        if (!event || !event.data) return;
        const expectedKey = `map-data-${campaignName}-${mapName}`;
        if (event.key !== expectedKey) return;

        const data = event.data;
        const fieldSetters = [
            ['gridSize', setGridSizeG],
            ['hexCols', setHexColsG],
            ['terrain', setTerrainG],
            ['rivers', setRiversG],
            ['pois', setPoisG],
            ['roads', setRoadsG],
            ['placedEncounters', setPlacedEncountersG],
            ['zoom', setZoomG],
            ['panX', setPanXG],
            ['panY', setPanYG],
            ['partyPosition', setPartyPositionG],
            ['weather', setWeatherG],
        ];

        for (const [field, setter] of fieldSetters) {
            if (data[field] !== undefined) setter(data[field]);
        }

        // marchingOrder is the one ARRAY lane this board edits by name
        // (Move up/down/Remove/Add). A present snapshot used to wholesale-
        // REPLACE local state, so a flip still inside the loader's 1s autosave
        // debounce — or already flushed but whose ack has not yet advanced the
        // last-saved baseline — was stomped by a concurrent tab's snapshot,
        // and the loser's echo-chase flush then replayed the winner's bytes
        // (bug-hex-map-field-lanes-two-tab-lost-update, indoor twin of
        // bdbdb850d). When the loader supplies the merge, route the snapshot
        // through it via the functional setter form so the loader's live
        // localOrder and last-saved baseline are consulted before adoption;
        // clean boards and un-wired lanes keep the pre-fix replace verbatim.
        if (data.marchingOrder !== undefined) {
            setMarchingOrderG(mergeUnflushedMarchingOrder
                ? (prev => mergeUnflushedMarchingOrder(data.marchingOrder, prev))
                : data.marchingOrder);
        }

        if (data.travelState !== undefined && onTravelStateChange) {
            onTravelStateChange(data.travelState);
           }
        if (data.type) {
            setMapDataG(prev => ({ ...prev, ...data }));
           }
       }, [campaignName, mapName, setGridSizeG, setHexColsG, setTerrainG, setRiversG, setRoadsG, setPoisG, setPlacedEncountersG, setZoomG, setPanXG, setPanYG, setMarchingOrderG, setPartyPositionG, setMapDataG, setWeatherG, onTravelStateChange, mergeUnflushedMarchingOrder]);

    return { handleSSEEvent };
}

export default useHexMapSSESync;

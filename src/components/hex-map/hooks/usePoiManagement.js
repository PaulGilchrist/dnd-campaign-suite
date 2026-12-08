import { useState, useCallback } from 'react';
import useDeleteRequest from '../../common/useDeleteRequest.js';
import { isRoadConnectable, findHexPath } from '../../../services/maps/hexMapUtils.js';
import { TOOL_ROAD } from '../../../config/outdoorConfig.js';

function usePoiManagement({ pois, setPois, roads, setRoads, terrain, hexCols, hexRows, getHexFromEvent, tool }) {
    const [selectedPoiMenu, setSelectedPoiMenu] = useState(null);
    const [showRename, setShowRename] = useState(null);
    const [poiDragging, setPoiDragging] = useState(null);
    const [roadStartPoiId, setRoadStartPoiId] = useState(null);
    // Delete-confirm staging (backlog 2026-11-01 BA): the menu arms a
    // pendingDelete descriptor here; HexMap.jsx renders it through
    // DeleteFromMapModal (shared DeleteConfirmModal role=dialog tier — same
    // seam as the indoor token/prop/player/POI lanes), never a native
    // window.confirm.

    const handlePoiPointerDown = useCallback((poiId, e) => {
        // Right-press over a POI is CLAIMED but inert (owner 2026-12-07): it
        // must not start a POI drag (left button only), and it must not reach
        // the svg root — the root's pointer capture would retarget the
        // ensuing contextmenu event away from this rect and silently swallow
        // the POI context menu. stopPropagation alone keeps that lane intact;
        // right-drag pan still works everywhere else on the board.
        if (e.button !== 0) {
            e.stopPropagation();
            return;
        }
        e.preventDefault();
        e.stopPropagation();

        if (tool === TOOL_ROAD) {
            const poi = pois.find(p => p.id === poiId);
            if (!poi) return;
            if (!isRoadConnectable(poi.type, poi.type)) {
                setRoadStartPoiId(null);
                return;
            }

            if (roadStartPoiId === null) {
                setRoadStartPoiId(poiId);
            } else if (roadStartPoiId === poiId) {
                setRoadStartPoiId(null);
            } else {
                const fromPoi = pois.find(p => p.id === roadStartPoiId);
                const toPoi = poi;
                if (!fromPoi || !toPoi) { setRoadStartPoiId(null); return; }

                const exists = roads.some(r =>
                    (r.fromPoiId === roadStartPoiId && r.toPoiId === poiId) ||
                    (r.toPoiId === roadStartPoiId && r.fromPoiId === poiId)
                );
                if (exists) {
                    setRoads(prev => prev.filter(r =>
                        !((r.fromPoiId === roadStartPoiId && r.toPoiId === poiId) ||
                          (r.toPoiId === roadStartPoiId && r.fromPoiId === poiId))
                    ));
                    setRoadStartPoiId(null);
                    return;
                }

                const path = findHexPath(fromPoi, toPoi, hexCols, hexRows, terrain);
                if (path) {
                    const newRoad = {
                        id: `road-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
                        fromPoiId: roadStartPoiId,
                        toPoiId: poiId,
                        hexes: path.map(h => `${h.col},${h.row}`),
                    };
                    setRoads(prev => [...prev, newRoad]);
                }
                setRoadStartPoiId(null);
            }
            return;
        }

        const poi = pois.find(p => p.id === poiId);
        if (!poi) return;
        setPoiDragging({ poiId, startCol: poi.col, startRow: poi.row });
    }, [pois, tool, roadStartPoiId, roads, terrain, hexCols, hexRows, setRoads]);

    const handlePoiPointerMove = useCallback((e) => {
        if (!poiDragging) return;
        const hex = getHexFromEvent(e);
        if (!hex) return;
        if (hex.col < 0 || hex.col >= hexCols || hex.row < 0 || hex.row >= hexRows) return;

        const exists = pois.some(p => p.id !== poiDragging.poiId && p.col === hex.col && p.row === hex.row);
        if (exists) return;

        setPois(prev => prev.map(p =>
            p.id === poiDragging.poiId ? { ...p, col: hex.col, row: hex.row } : p
        ));
    }, [poiDragging, pois, getHexFromEvent, hexCols, hexRows, setPois]);

    const handlePoiPointerUp = useCallback(() => {
        if (poiDragging) {
            const draggedId = poiDragging.poiId;
            setRoads(prev => prev.map(road => {
                if (road.fromPoiId === draggedId || road.toPoiId === draggedId) {
                    const otherPoiId = road.fromPoiId === draggedId ? road.toPoiId : road.fromPoiId;
                    const movedPoi = pois.find(p => p.id === draggedId);
                    const otherPoi = pois.find(p => p.id === otherPoiId);
                    if (movedPoi && otherPoi) {
                        const path = findHexPath(movedPoi, otherPoi, hexCols, hexRows, terrain);
                        if (path) {
                            return { ...road, hexes: path.map(h => `${h.col},${h.row}`) };
                        }
                    }
                }
                return road;
            }));
        }
        setPoiDragging(null);
    }, [poiDragging, pois, terrain, hexCols, hexRows, setRoads]);

    const handlePoiContextMenu = useCallback((poiId) => {
        const poi = pois.find(p => p.id === poiId);
        if (!poi) return;
        setSelectedPoiMenu({ id: poi.id, col: poi.col, row: poi.row });
    }, [pois]);

    const handleTogglePoiVisibility = useCallback((poiId) => {
        setPois(prev => prev.map(p =>
            p.id === poiId ? { ...p, visible: !p.visible } : p
        ));
        setSelectedPoiMenu(null);
    }, [setPois]);

    // Named-confirm before removal (house pattern `Delete "<label>" from the
    // map?`): the request STAGES here; the setPois/setRoads edits only run on
    // dialog confirm — cancel is fully inert (no write, no autosave PUT).
    // Label mirrors the retired native copy's source: the POI label, falling
    // back to the row id, with an honest generic for unknown ids.
    const {
        pendingDelete,
        requestDelete,
        cancelDelete,
        confirmDelete,
    } = useDeleteRequest();

    const handleDeletePoi = useCallback((poiId) => {
        const poi = (pois || []).find(p => p.id === poiId);
        requestDelete({
            label: (poi && (poi.label || poi.id)) || 'POI',
            confirm: () => {
                setPois(prev => prev.filter(p => p.id !== poiId));
                setRoads(prev => prev.filter(r => r.fromPoiId !== poiId && r.toPoiId !== poiId));
                setSelectedPoiMenu(null);
            },
        });
    }, [pois, requestDelete, setPois, setRoads]);

    const handleRenamePoi = useCallback((poiId, newLabel) => {
        // Trim before committing; a whitespace-only (or empty) label is
        // REFUSED with `false` and nothing is written at all (backlog
        // 2026-11-13, replaces the silent close): the caller (RenameInput)
        // visibly restores the old label and the editor stays open, so the
        // user can see the blank was not accepted. `true` = committed, old
        // editor/menu state cleared.
        const trimmed = typeof newLabel === 'string' ? newLabel.trim() : '';
        if (!trimmed) return false;
        setPois(prev => prev.map(p =>
            p.id === poiId ? { ...p, label: trimmed } : p
        ));
        setShowRename(null);
        setSelectedPoiMenu(null);
        return true;
    }, [setPois]);

    const handleLinkMap = useCallback((poiId, mapName) => {
        setPois(prev => prev.map(p =>
            p.id === poiId ? { ...p, linkedMap: mapName } : p
        ));
        setSelectedPoiMenu(null);
    }, [setPois]);

    const handleUnlinkMap = useCallback((poiId) => {
        setPois(prev => prev.map(p =>
            p.id === poiId ? { ...p, linkedMap: undefined } : p
        ));
        setSelectedPoiMenu(null);
    }, [setPois]);

    const handleRemoveRoads = useCallback((poiId) => {
        setRoads(prev => prev.filter(r => r.fromPoiId !== poiId && r.toPoiId !== poiId));
    }, [setRoads]);

    return {
        selectedPoiMenu, setSelectedPoiMenu,
        showRename, setShowRename,
        poiDragging,
        roadStartPoiId, setRoadStartPoiId,
        handlePoiPointerDown, handlePoiPointerMove, handlePoiPointerUp,
        handlePoiContextMenu, handleTogglePoiVisibility, handleDeletePoi,
        handleRenamePoi, handleLinkMap, handleUnlinkMap, handleRemoveRoads,
        pendingDelete, cancelDelete, confirmDelete,
    };
}

export default usePoiManagement;

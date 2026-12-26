import { useCallback, useState } from 'react';
import { rowWithBindings } from '../../../services/maps/poiStory.js';

/**
 * Indoor POI render/manage lane (bug-ai-dress-poi-invisible-on-indoor-maps).
 *
 * AI Dress happily authors `pois` rows onto INDOOR map documents
 * (server/services/ai/authoring/dressMap.js addPoi stores gridX/gridY), and
 * useSSESync already adopts the lane into editor state — but nothing drew or
 * removed them, so applied POI ops were silently invisible. This hook owns the
 * right-click selection + the two document edits, mirroring the outdoor lane
 * (hex-map/hooks/usePoiManagement.js: selectedPoiMenu, toggle visibility,
 * staged named-confirm delete) on the indoor square-grid geometry.
 *
 * It ALSO owns the GM story-bind flow (dungeons-lane plan Phase 2): the
 * context menu's Bind… row arms POIBindModal, and Apply writes the bindings
 * through the shared rowWithBindings merge (the absence-is-unbound law) onto
 * the one setMapData chokepoint — the same autosave PUT + SSE echo every
 * indoor document lane rides. The modal is GM-only (the marker hit area is
 * isLocalhost-gated upstream), so bindPoiId only ever arms on the GM lane.
 *
 * Writes go through setMapData (useMapLoader), the same chokepoint every
 * indoor document lane uses: spread-new-array (never in-place splice), the
 * debounced autosave PUTs the whole document, and the SSE echo is adopted by
 * useSSESync for other tabs.
 *
 * Delete-confirm staging (backlog 2026-11-01 BA): the removal no longer pays
 * a native confirm. The request arms the SHARED requestDelete descriptor seam
 * (Map.jsx's usePlacedItems instance → DeleteFromMapModal, the same
 * role=dialog tier as the token/prop/player lanes):
 * `Delete "<label>" from the map?`. Cancel is fully inert — the staged
 * setMapData closure never runs, so the autosave PUT lane never fires.
 */
function useIndoorPois({ setMapData, mapData, requestDelete }) {
    const [selectedPoi, setSelectedPoi] = useState(null);
    // The POI whose story-bind modal is open (null = closed). Id-keyed so the
    // modal resolves the row LIVE from mapData (a GM edit under an open card
    // re-renders it; a deleted POI renders null).
    const [bindPoiId, setBindPoiId] = useState(null);

    const closePoiMenu = useCallback(() => {
        setSelectedPoi(null);
    }, []);

    // Payload mirrors the placed-item lane ({ id, gridX, gridY }): the menu
    // anchors at the right-clicked POI's own cell, never a stale lookup.
    const handlePoiContextMenu = useCallback((poi, e) => {
        e.preventDefault();
        e.stopPropagation();
        setSelectedPoi({ id: poi.id, gridX: poi.gridX, gridY: poi.gridY });
    }, []);

    const handleTogglePoiVisibility = useCallback((id) => {
        setMapData(prev => ({
            ...prev,
            pois: (prev.pois || []).map(p => (p.id === id ? { ...p, visible: p.visible === false } : p)),
        }));
    }, [setMapData]);

    // Named-confirm before removal (house pattern `Delete "<label>" from the
    // map?`): the label mirrors the retired native copy's source — the POI
    // label, falling back to the row id — with an honest generic for unknown
    // ids; the filter then fires exactly once on dialog confirm.
    const handleDeletePoi = useCallback((id) => {
        const poi = (mapData?.pois || []).find(p => p.id === id);
        requestDelete({
            label: (poi && (poi.label || poi.id)) || 'POI',
            confirm: () => setMapData(prev => ({
                ...prev,
                pois: (prev.pois || []).filter(p => p.id !== id),
            })),
        });
    }, [mapData, requestDelete, setMapData]);

    // ── GM story-bind flow (dungeons-lane plan Phase 2) ────────────────────
    // The context menu's Bind… row closes the menu + arms the modal; Apply
    // writes the staged draft through the shared rowWithBindings merge (the
    // canonical unbound shape is key ABSENCE) onto the one setMapData
    // chokepoint, then closes. Cancel/Escape close with zero writes.
    const bindPoi = bindPoiId ? (mapData?.pois || []).find(p => p.id === bindPoiId) || null : null;

    const openBind = useCallback((id) => {
        setSelectedPoi(null);
        setBindPoiId(id);
    }, []);

    const closeBind = useCallback(() => {
        setBindPoiId(null);
    }, []);

    const applyBinding = useCallback((poiId, draft) => {
        setMapData(prev => ({
            ...prev,
            pois: (prev.pois || []).map(p => (p.id === poiId ? rowWithBindings(p, draft) : p)),
        }));
        setBindPoiId(null);
    }, [setMapData]);

    // ── Manual marker lane (dungeons-lane plan Phase 3, owner ruling) ──────
    // GMs could not hand-author indoor markers before (AI Dress addPoi only),
    // so room anchoring had no GM-created surface. handleAddPoi drops a
    // labeled landmark row at a cell through the one setMapData chokepoint
    // (the autosave PUT + SSE echo every indoor lane rides); it RETURNS the new
    // row id so the caller can arm the rename popover immediately (the GM names
    // the marker at placement time). The row mirrors the AI-Dress shape
    // { id, type:'landmark', label, visible, gridX, gridY } — the shape
    // IndoorPoiLayer renders and poiBindingShapeError already validates.
    const handleAddPoi = useCallback((gridX, gridY, label = 'Marker') => {
        const id = `indoor-poi-${gridX}-${gridY}-${Date.now().toString(36)}`;
        setMapData(prev => ({
            ...prev,
            pois: [...(prev.pois || []), {
                id, type: 'landmark', label, visible: true, gridX, gridY,
            }],
        }));
        return id;
    }, [setMapData]);

    // Rename a marker's label (the rename popover's POI commit leg).
    const handleRenamePoi = useCallback((poiId, newLabel) => {
        const label = (newLabel || '').trim();
        if (!label) return;
        setMapData(prev => ({
            ...prev,
            pois: (prev.pois || []).map(p => (p.id === poiId ? { ...p, label } : p)),
        }));
    }, [setMapData]);

    return {
        selectedPoi,
        closePoiMenu,
        handlePoiContextMenu,
        handleTogglePoiVisibility,
        handleDeletePoi,
        bindPoi,
        openBind,
        closeBind,
        applyBinding,
        handleAddPoi,
        handleRenamePoi,
    };
}

export default useIndoorPois;

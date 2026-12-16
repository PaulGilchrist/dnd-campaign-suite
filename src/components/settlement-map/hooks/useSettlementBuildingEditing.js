// @maintained-by-ai 2026-12-16
// Settlement building editing lane (settlement-maps plan §9.4) — selection,
// palette arming, drag-move and the inspector's transform callbacks. Every
// document write routes through the authoring service and the loader's
// setMapData (the one write lane); the facing laws live there too:
//
//   • drag-move commits the cell-snapped anchor and re-derives ROTATION ONLY
//     for autoFacing rows — the GM chose the position, the door still faces
//     the nearest road (road EDITS re-anchor; see useSettlementRoadPainting);
//   • placement stamps the registry defaults through createBuildingRow and
//     selects the new row so the GM can rename it immediately;
//   • visitors never reach any of it (SettlementMap gates the pointer lanes;
//     the server's settlementEditorDelta is the backstop).
import { useState, useRef, useCallback } from 'react';
import {
    createBuildingRow,
    placementAnchorFor,
    updateBuilding,
    deleteBuilding,
    deleteRoad,
    renameBuilding,
    retypeBuilding,
    setBuildingRotation,
    toggleAutoFacing,
    snapToRoad,
    resizeBuilding,
    resizeFromHandle,
    toggleBuildingVisible,
    refaceRotationOnly,
} from '../../../services/maps/settlementAuthoring.js';

function useSettlementBuildingEditing({ mapData, setMapData, isLocalhost, getGridFromEvent, svgRef, onPureSelect }) {
    // Ephemeral per-client UI state (the AGENTS.md "stays local" category):
    // selection, palette arming and the drag ghost are view state, never
    // game state — the document itself rides the loader's setMapData lane.
    const [selection, setSelection] = useState(null);
    const [armedType, setArmedType] = useState(null);
    const [dragPreview, setDragPreview] = useState(null);
    const dragRef = useRef(null);
    // The SE resize-handle drag (plan §4): the DOCUMENT is the live preview —
    // each pointermove commits a cell-stepped resize (the debounce coalesces
    // the stroke), so no separate preview state exists for it.
    const resizeRef = useRef(null);

    // ── Selection + drag-move ───────────────────────────────────────────────

    // The select lane's building grab: select on press, arm the drag; the
    // svg captures so a drag that leaves the building keeps tracking. A press
    // without movement is a pure select (handleDragEnd commits nothing).
    const handleBuildingPointerDown = useCallback((e, building) => {
        if (!isLocalhost) return;
        e.stopPropagation();
        setSelection({ kind: 'building', id: building.id });
        const grid = getGridFromEvent(e);
        if (!grid) return;
        dragRef.current = {
            id: building.id,
            startGx: Math.floor(grid.gridX),
            startGy: Math.floor(grid.gridY),
            origX: building.x,
            origY: building.y,
            w: building.w,
            h: building.h,
            moved: false,
        };
        const svg = svgRef.current;
        if (svg) svg.setPointerCapture(e.pointerId);
    }, [isLocalhost, getGridFromEvent, svgRef]);

    const handleDragMove = useCallback((e) => {
        const drag = dragRef.current;
        if (!drag) return;
        const grid = getGridFromEvent(e);
        if (!grid) return;
        const dx = Math.floor(grid.gridX) - drag.startGx;
        const dy = Math.floor(grid.gridY) - drag.startGy;
        if (dx === 0 && dy === 0 && !drag.moved) return;
        drag.moved = true;
        const x = Math.max(0, Math.min(drag.origX + dx, mapData.gridSize - drag.w));
        const y = Math.max(0, Math.min(drag.origY + dy, mapData.gridSize - drag.h));
        setDragPreview({ id: drag.id, x, y });
    }, [getGridFromEvent, mapData]);

    const handleDragEnd = useCallback((e) => {
        const drag = dragRef.current;
        if (!drag) return;
        dragRef.current = null;
        const svg = svgRef.current;
        if (svg) svg.releasePointerCapture(e.pointerId);
        if (drag.moved && dragPreview) {
            const { id, x, y } = dragPreview;
            setMapData((prev) => ({
                ...prev,
                buildings: (prev.buildings || []).map((b) => {
                    if (b.id !== id) return b;
                    const movedRow = { ...b, x, y };
                    // The MOVE facing law: rotation re-derives, anchor stays.
                    return b.autoFacing === true ? refaceRotationOnly(movedRow, prev.roads) : movedRow;
                }),
            }));
        } else if (!drag.moved && onPureSelect) {
            // The pure click (settlement-maps plan §4 item 5.4): selection
            // already happened on press — the host opens the read-only story
            // popover for it here (the drag never arms the popover).
            onPureSelect(drag.id);
        }
        setDragPreview(null);
    }, [dragPreview, svgRef, setMapData, onPureSelect]);

    // ── SE resize handle (the board's cell-step resize affordance) ─────────

    const handleResizePointerDown = useCallback((e, building) => {
        if (!isLocalhost) return;
        e.stopPropagation();
        setSelection({ kind: 'building', id: building.id });
        resizeRef.current = { id: building.id };
        const svg = svgRef.current;
        if (svg) svg.setPointerCapture(e.pointerId);
    }, [isLocalhost, svgRef]);

    const handleResizeMove = useCallback((e) => {
        const resize = resizeRef.current;
        if (!resize) return;
        const grid = getGridFromEvent(e);
        if (!grid) return;
        const id = resize.id;
        setMapData((prev) => updateBuilding(
            prev, id, (row) => resizeFromHandle(row, grid.gridX, grid.gridY, prev.gridSize),
        ));
    }, [getGridFromEvent, setMapData]);

    const handleResizeEnd = useCallback((e) => {
        if (!resizeRef.current) return;
        resizeRef.current = null;
        const svg = svgRef.current;
        if (svg) svg.releasePointerCapture(e.pointerId);
    }, [svgRef]);

    // ── Placement ───────────────────────────────────────────────────────────

    const placeArmedBuildingAt = useCallback((gx, gy) => {
        if (!armedType || !mapData) return;
        const anchor = placementAnchorFor(armedType, gx, gy, mapData.gridSize);
        if (!anchor) return;
        const row = createBuildingRow({
            typeId: armedType,
            x: anchor.x,
            y: anchor.y,
            roads: mapData.roads,
            gridSize: mapData.gridSize,
        });
        if (!row) return;
        setMapData((prev) => ({ ...prev, buildings: [...(prev.buildings || []), row] }));
        setSelection({ kind: 'building', id: row.id });
    }, [armedType, mapData, setMapData]);

    // ── Delete + inspector transforms ───────────────────────────────────────

    const deleteSelection = useCallback(() => {
        if (!selection) return;
        if (selection.kind === 'building') {
            setMapData((prev) => deleteBuilding(prev, selection.id));
        } else {
            setMapData((prev) => deleteRoad(prev, selection.id));
        }
        setSelection(null);
    }, [selection, setMapData]);

    const transformSelected = useCallback((transform) => {
        if (!selection || selection.kind !== 'building') return;
        const id = selection.id;
        setMapData((prev) => updateBuilding(prev, id, transform));
    }, [selection, setMapData]);

    const roads = mapData ? mapData.roads : [];
    const gridSize = mapData ? mapData.gridSize : 0;

    const inspector = {
        onRename: (name) => transformSelected((row) => renameBuilding(row, name)),
        onRetype: (typeId) => transformSelected((row) => retypeBuilding(row, typeId)),
        onRotate: (degrees) => transformSelected((row) => setBuildingRotation(row, degrees)),
        onToggleAutoFacing: (armed) => transformSelected((row) => toggleAutoFacing(row, roads, gridSize, armed)),
        onSnapToRoad: () => transformSelected((row) => snapToRoad(row, roads, gridSize)),
        onResize: (w, h) => transformSelected((row) => resizeBuilding(row, w, h, gridSize)),
        onToggleVisible: () => transformSelected(toggleBuildingVisible),
        // The building→interior link (settlement-maps plan §4 item 5.2): the
        // canonical unlinked shape for a building row is `linkedMap: null`
        // (the row is stamped with it at creation — unlike the POI binding
        // keys, whose unbound shape is ABSENCE).
        onLinkMap: (name) => transformSelected((row) => ({ ...row, linkedMap: name || null })),
        onDelete: () => {
            if (!selection) return;
            setMapData((prev) => deleteBuilding(prev, selection.id));
            setSelection(null);
        },
    };

    const selectedBuilding = selection && selection.kind === 'building' && mapData
        ? (mapData.buildings || []).find((b) => b.id === selection.id) || null
        : null;
    // The road selection's id (null unless a road is selected) — the road
    // layer's highlight reads this directly.
    const selectedRoadId = selection && selection.kind === 'road' ? selection.id : null;

    return {
        selection,
        setSelection,
        armedType,
        setArmedType,
        dragPreview,
        selectedBuilding,
        selectedRoadId,
        handleBuildingPointerDown,
        handleDragMove,
        handleDragEnd,
        handleResizePointerDown,
        handleResizeMove,
        handleResizeEnd,
        placeArmedBuildingAt,
        deleteSelection,
        inspector,
    };
}

export default useSettlementBuildingEditing;

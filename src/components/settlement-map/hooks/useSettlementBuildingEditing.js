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
//
// The OVERLAP LAW (owner ruling 2026-12-16, plan §9.14): occupied cells are
// disjoint across ALL building rows — buildings AND areas, one rule. Four
// choke points enforce it: place refuses, drag-commit refuses (snap back),
// resize sticks at the neighbor, and geometry-changing transforms refuse —
// with `onOverlapRefused` naming the neighbor (refusal is never silent). The
// server's settlementBuildingsOverlapError is the write-seam backstop.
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
import { findBuildingOverlap } from '../../../services/maps/settlementGeometry.js';

function useSettlementBuildingEditing({
    mapData, setMapData, isLocalhost, getGridFromEvent, svgRef, onPureSelect, onOverlapRefused,
}) {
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
    // The overlap law's resize notice fires once per blocked gesture (not per
    // pointermove) — reset when the stroke frees up or ends.
    const resizeBlockedRef = useRef(false);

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
        // The overlap law's live warning: the preview tints red while the
        // dragged footprint sits on another row's cells. The COMMIT is the
        // authority — an autoFacing re-face can still change the verdict.
        const row = (mapData.buildings || []).find((b) => b.id === drag.id);
        const overlap = row
            ? Boolean(findBuildingOverlap({ ...row, x, y }, mapData.buildings))
            : false;
        setDragPreview({ id: drag.id, x, y, overlap });
    }, [getGridFromEvent, mapData]);

    const handleDragEnd = useCallback((e) => {
        const drag = dragRef.current;
        if (!drag) return;
        dragRef.current = null;
        const svg = svgRef.current;
        if (svg) svg.releasePointerCapture(e.pointerId);
        if (drag.moved && dragPreview) {
            const { id, x, y } = dragPreview;
            const current = (mapData?.buildings || []).find((b) => b.id === id);
            if (current) {
                const movedRow = { ...current, x, y };
                // The MOVE facing law: rotation re-derives, anchor stays.
                const finalRow = current.autoFacing === true
                    ? refaceRotationOnly(movedRow, mapData.roads)
                    : movedRow;
                const overlap = findBuildingOverlap(finalRow, mapData.buildings);
                if (overlap) {
                    // The overlap law: the commit is REFUSED — the building
                    // snaps back to its stored anchor and the notice names the
                    // neighbor (refusal is never silent).
                    if (onOverlapRefused) onOverlapRefused(overlap.building);
                } else {
                    setMapData((prev) => ({
                        ...prev,
                        buildings: (prev.buildings || []).map((b) => (b.id === id ? finalRow : b)),
                    }));
                }
            }
        } else if (!drag.moved && onPureSelect) {
            // The pure click (settlement-maps plan §4 item 5.4): selection
            // already happened on press — the host opens the read-only story
            // popover for it here (the drag never arms the popover).
            onPureSelect(drag.id);
        }
        setDragPreview(null);
    }, [dragPreview, mapData, svgRef, setMapData, onPureSelect, onOverlapRefused]);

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
        // The overlap law: the corner STICKS at the neighbor — a step that
        // would land on another row's cells writes nothing, so the footprint
        // stops at the boundary. The notice fires once per blocked gesture
        // (not per pointermove); the functional updater below is the
        // authoritative stick (it reads the latest document, not this
        // event-time snapshot).
        const row = (mapData?.buildings || []).find((b) => b.id === id);
        const candidate = row
            ? resizeFromHandle(row, grid.gridX, grid.gridY, mapData.gridSize)
            : null;
        const overlap = candidate ? findBuildingOverlap(candidate, mapData.buildings) : null;
        if (overlap) {
            if (!resizeBlockedRef.current && onOverlapRefused) {
                resizeBlockedRef.current = true;
                onOverlapRefused(overlap.building);
            }
        } else {
            resizeBlockedRef.current = false;
        }
        setMapData((prev) => updateBuilding(prev, id, (current) => {
            const resized = resizeFromHandle(current, grid.gridX, grid.gridY, prev.gridSize);
            return findBuildingOverlap(resized, prev.buildings) ? current : resized;
        }));
    }, [getGridFromEvent, mapData, setMapData, onOverlapRefused]);

    const handleResizeEnd = useCallback((e) => {
        if (!resizeRef.current) return;
        resizeRef.current = null;
        resizeBlockedRef.current = false;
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
        const overlap = findBuildingOverlap(row, mapData.buildings);
        if (overlap) {
            // The overlap law: the placement is REFUSED — nothing lands and
            // the notice names the neighbor (refusal is never silent).
            if (onOverlapRefused) onOverlapRefused(overlap.building);
            return;
        }
        setMapData((prev) => ({ ...prev, buildings: [...(prev.buildings || []), row] }));
        setSelection({ kind: 'building', id: row.id });
    }, [armedType, mapData, setMapData, onOverlapRefused]);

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
        const row = (mapData?.buildings || []).find((b) => b.id === id);
        if (!row) return;
        const next = transform(row);
        const overlap = findBuildingOverlap(next, mapData.buildings);
        if (overlap) {
            // The overlap law: a geometry-changing transform (rotate / snap /
            // auto-face / resize) that would land on another row is REFUSED —
            // the notice names the neighbor. Non-geometry transforms (rename /
            // retype / visibility / link) keep the same occupied cells and
            // pass untouched (the predicate simply finds no shared cell).
            if (onOverlapRefused) onOverlapRefused(overlap.building);
            return;
        }
        setMapData((prev) => updateBuilding(prev, id, () => next));
    }, [selection, mapData, setMapData, onOverlapRefused]);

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

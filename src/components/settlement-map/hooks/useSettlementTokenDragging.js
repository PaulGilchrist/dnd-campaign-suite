// @maintained-by-ai 2026-12-16
// useSettlementTokenDragging — the settlement token drag lane (Phase 3, plan
// §4). The indoor usePlayerDragging laws, adapted to the settlement board's
// two differences:
//
//   • OBSTACLES are the BUILDING FOOTPRINTS (settlementGeometry.occupiedCells
//     rasterization — derived geometry, never stored), not walls; there is NO
//     movement budget and NO reachable-BFS (ruling: free token movement) — a
//     cell is valid iff no building occupies it;
//   • the DOCUMENT is not the drag preview: the moved token rides a local
//     `tokenPreview` (the Phase 2 building-drag idiom) and the commit lands
//     ONCE on drop — players through the loader's `updatePlayers` seam (the
//     all-tab lane), placedItems through setMapData (the GM editor lane).
//
// The indoor guard laws ride verbatim: tool/ruler interlock BEFORE
// stopPropagation (the press bubbles to the paint/pan lanes), the button-0
// guard (a right-button capture steals the contextmenu event), pointer capture
// AFTER the guards (#910), and the drop redirect to the nearest free cell
// (findNearestValid — the map-type-agnostic reachability helper).
//
// Ownership (ruling 8, client convention): a visitor drags ONLY their own
// player token (name === localCharacterName); the GM drags any player token
// and any placedItem (placedItems is the GM editor lane — visitors never
// touch it). GM Shift bypasses obstacles (the indoor narrative-teleport law).
import { useState, useCallback } from 'react';
import {
    cellKey,
    occupiedCells,
} from '../../../services/maps/settlementGeometry.js';
import { findNearestValid } from '../../../services/maps/reachability.js';
import { SETTLEMENT_CELL_SIZE, TOOL_SELECT } from '../../../config/settlementConfig.js';

const CELL = SETTLEMENT_CELL_SIZE;
const clampToGrid = (v, gridSize) => Math.max(0, Math.min(gridSize - 1, v));

// The press gate, hoisted pure (the complexity ratchet): who may grab which
// token kind on this origin. A refused press returns WITHOUT stopping
// propagation, so the board's pan lane owns the gesture.
const pressAllowed = ({ kind, isLocalhost, localCharacterName, tokenName }) => {
    if (kind === 'item') return isLocalhost;
    return isLocalhost || (Boolean(localCharacterName) && tokenName === localCharacterName);
};

export default function useSettlementTokenDragging({
    svgRef, mapData, gridSize, updatePlayers, setMapData,
    isLocalhost, localCharacterName, rulerMode, tool, getGridFromEvent,
}) {
    // The live drag: kind 'player' | 'item', the pointer offset from the
    // token's cell center (so the disc does not jump), the obstacle Set for
    // player drags, and the current snapped cell (the preview).
    const [drag, setDrag] = useState(null);

    const handleTokenPointerDown = useCallback((e, token) => {
        if (rulerMode || tool !== TOOL_SELECT) return;
        const kind = token.kind;
        if (!pressAllowed({ kind, isLocalhost, localCharacterName, tokenName: token.name })) return;
        e.stopPropagation();
        if (e.button !== 0) return;
        e.preventDefault();
        const svg = svgRef.current;
        const grid = getGridFromEvent(e);
        if (!svg || !grid) return;
        const cx = token.gridX * CELL + CELL / 2;
        const cy = token.gridY * CELL + CELL / 2;
        // getGridFromEvent returns CELL-space floats; the offset is the
        // pointer's distance from the token's center in the same space.
        const unconstrained = Boolean(isLocalhost && kind === 'player' && e.shiftKey);
        const obstacles = kind === 'player'
            ? new Set((mapData.buildings || []).flatMap((b) => [...occupiedCells(b)]))
            : null;
        try { svg.setPointerCapture(e.pointerId); } catch (_err) { /* synthetic events */ }
        setDrag({
            kind,
            id: token.id,
            name: token.name,
            pointerId: e.pointerId,
            offsetX: grid.gridX * CELL - cx,
            offsetY: grid.gridY * CELL - cy,
            unconstrained,
            obstacles,
            startX: token.gridX,
            startY: token.gridY,
            gridX: token.gridX,
            gridY: token.gridY,
            invalid: false,
        });
    }, [rulerMode, tool, isLocalhost, localCharacterName, svgRef, getGridFromEvent, mapData]);

    const handleTokenPointerMove = useCallback((e) => {
        if (!drag) return;
        const grid = getGridFromEvent(e);
        if (!grid) return;
        const gx = clampToGrid(Math.floor(grid.gridX - drag.offsetX / CELL), gridSize);
        const gy = clampToGrid(Math.floor(grid.gridY - drag.offsetY / CELL), gridSize);
        const invalid = Boolean(drag.obstacles) && !drag.unconstrained
            && drag.obstacles.has(cellKey(gx, gy));
        setDrag((prev) => (prev ? { ...prev, gridX: gx, gridY: gy, invalid } : prev));
    }, [drag, getGridFromEvent, gridSize]);

    const handleTokenPointerUp = useCallback((e) => {
        if (!drag) return;
        const svg = svgRef.current;
        if (svg) {
            try { svg.releasePointerCapture(e.pointerId); } catch (_err) { /* synthetic events */ }
        }
        const current = drag;
        setDrag(null);
        if (current.invalid) return; // an invalid drop leaves the token home
        if (current.kind === 'item') {
            setMapData((prev) => ({
                ...prev,
                placedItems: (prev.placedItems || []).map((item) => (
                    item.id === current.id ? { ...item, gridX: current.gridX, gridY: current.gridY } : item
                )),
            }));
            return;
        }
        // Player drop: the nearest cell that is neither building-occupied nor
        // carrying another player token (the indoor redirect law, minus the
        // budget clamp — settlements have no movement budget).
        const occupiedByOthers = new Set((mapData.players || [])
            .filter((p) => p.id !== current.id)
            .map((p) => cellKey(p.gridX, p.gridY)));
        const free = (x, y) => !(current.obstacles && current.obstacles.has(cellKey(x, y)))
            && !occupiedByOthers.has(cellKey(x, y));
        const target = findNearestValid(current.gridX, current.gridY, free, gridSize)
            || { x: current.startX, y: current.startY };
        updatePlayers((mapData.players || []).map((p) => (
            p.id === current.id ? { ...p, gridX: target.x, gridY: target.y } : p
        )));
    }, [drag, svgRef, setMapData, mapData, gridSize, updatePlayers]);

    // The two shapes buildTokenStackOffsets consumes (its dragging/playerId +
    // itemDragging/itemId contract — the shared-square fan rides unchanged).
    const dragging = drag && drag.kind === 'player' ? { playerId: drag.id } : null;
    const itemDragging = drag && drag.kind === 'item' ? { itemId: drag.id } : null;
    const tokenPreview = drag
        ? { id: drag.id, kind: drag.kind, gridX: drag.gridX, gridY: drag.gridY, invalid: drag.invalid }
        : null;

    return {
        dragging,
        itemDragging,
        tokenPreview,
        handleTokenPointerDown,
        handleTokenPointerMove,
        handleTokenPointerUp,
    };
}

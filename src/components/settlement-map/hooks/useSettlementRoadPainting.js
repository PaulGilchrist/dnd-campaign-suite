// @maintained-by-ai 2026-12-16
// Settlement road paint/erase lane (settlement-maps plan §9.4) — the square-
// grid twin of hex-map's useTerrainPainting: pointerdown starts a stroke,
// pointermove extends it (paint) or eats cells (erase), pointerup commits the
// stroke as ONE road row through the authoring service. The in-progress
// stroke rides STATE (not a ref) so the board can preview it live; the commit
// re-derives autoFacing in the same setMapData update — a road edit and the
// town's reaction to it land as ONE document change (one save, one SSE echo).
//
// Erase commits per visited cell (the fog-erase idiom): roads change under
// the drag and the debounced save coalesces the stroke into one PUT.
//
// Authored timers: none — pointer-driven only ("No Game Timers" untouched).
import { useState, useRef, useCallback } from 'react';
import { cellKey } from '../../../services/maps/settlementGeometry.js';
import {
    commitRoadStroke,
    eraseCellFromRoads,
    rederiveAutoFacing,
} from '../../../services/maps/settlementAuthoring.js';
import { TOOL_ROAD, TOOL_ERASE } from '../../../config/settlementConfig.js';

function useSettlementRoadPainting({
    getGridFromEvent,
    gridSize,
    enabled,
    roadWidth,
    roadSurface,
    setMapData,
    svgRef,
}) {
    // Ephemeral per-client UI state: the in-progress stroke is a view
    // preview; the committed road rides the setMapData lane.
    const [strokePreview, setStrokePreview] = useState([]);
    const strokeRef = useRef([]);
    const paintingRef = useRef(false);

    const inBounds = useCallback((cell) =>
        cell && cell.gx >= 0 && cell.gy >= 0 && cell.gx < gridSize && cell.gy < gridSize,
    [gridSize]);

    const cellFromEvent = useCallback((e) => {
        const grid = getGridFromEvent(e);
        if (!grid) return null;
        return { gx: Math.floor(grid.gridX), gy: Math.floor(grid.gridY) };
    }, [getGridFromEvent]);

    const handleRoadPointerDown = useCallback((e, tool) => {
        if (!enabled || (tool !== TOOL_ROAD && tool !== TOOL_ERASE)) return;
        const cell = cellFromEvent(e);
        if (!inBounds(cell)) return;
        e.preventDefault();
        const svg = svgRef.current;
        if (svg) svg.setPointerCapture(e.pointerId);
        paintingRef.current = true;
        const key = cellKey(cell.gx, cell.gy);
        if (tool === TOOL_ROAD) {
            strokeRef.current = [key];
            setStrokePreview([key]);
            return;
        }
        setMapData((prev) => rederiveAutoFacing({
            ...prev,
            roads: eraseCellFromRoads(prev.roads, key),
        }));
    }, [enabled, cellFromEvent, inBounds, svgRef, setMapData]);

    const handleRoadPointerMove = useCallback((e, tool) => {
        if (!paintingRef.current || !enabled) return;
        if (tool !== TOOL_ROAD && tool !== TOOL_ERASE) return;
        const cell = cellFromEvent(e);
        if (!inBounds(cell)) return;
        const key = cellKey(cell.gx, cell.gy);
        if (tool === TOOL_ERASE) {
            setMapData((prev) => rederiveAutoFacing({
                ...prev,
                roads: eraseCellFromRoads(prev.roads, key),
            }));
            return;
        }
        if (strokeRef.current[strokeRef.current.length - 1] === key) return;
        strokeRef.current = [...strokeRef.current, key];
        setStrokePreview(strokeRef.current);
    }, [enabled, cellFromEvent, inBounds, setMapData]);

    const handleRoadPointerUp = useCallback((e, tool) => {
        if (!paintingRef.current) return;
        paintingRef.current = false;
        const svg = svgRef.current;
        if (svg) svg.releasePointerCapture(e.pointerId);
        if (tool !== TOOL_ROAD) return;
        const stroke = strokeRef.current;
        strokeRef.current = [];
        setStrokePreview([]);
        if (stroke.length === 0) return;
        setMapData((prev) => rederiveAutoFacing({
            ...prev,
            roads: commitRoadStroke(prev.roads, stroke, { width: roadWidth, surface: roadSurface }),
        }));
        // `tool` arrives per call (the caller mirrors the indoor paint idiom);
        // it is deliberately NOT a dependency.
    }, [roadWidth, roadSurface, svgRef, setMapData]);

    return { strokePreview, handleRoadPointerDown, handleRoadPointerMove, handleRoadPointerUp };
}

export default useSettlementRoadPainting;

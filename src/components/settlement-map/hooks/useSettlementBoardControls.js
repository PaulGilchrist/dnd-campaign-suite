// @maintained-by-ai 2026-12-16
// Settlement board pointer + keyboard routing (settlement-maps plan §9.4) —
// the indoor handleToolPanStart idiom restated for the settlement lanes:
//
//   • ruler and visitor presses are PAN-ONLY (a measurement/view gesture must
//     never mutate the doc — the indoor interlock law);
//   • the paint/erase tools own their pointer lane (the road-painting hook);
//   • the select lane places an armed palette type, grabs buildings and
//     roads (the editing hook), and empty ground deselects + pans;
//   • Escape disarms/closes, Delete removes the selection — input fields are
//     exempt so typing never triggers a board action.
//
// Lives in a hook so SettlementMap stays a composition root (the complexity
// ceiling law) — every branch here is one routing decision, nothing else.
import { useState, useCallback, useEffect } from 'react';
import { TOOL_SELECT, TOOL_ROAD, TOOL_ERASE } from '../../../config/settlementConfig.js';

function useSettlementBoardControls({
    isLocalhost,
    tool,
    panX,
    panY,
    handlePanStart,
    handlePanMove,
    handlePanEnd,
    getGridFromEvent,
    rulerMode,
    rulerStart,
    rulerEnd,
    handleRulerPointerMove,
    handleRulerPointerUp,
    svgRef,
    painting,
    editing,
    setPaletteOpen,
    onVisitorBuildingPress,
}) {
    // Ephemeral per-client view state: the hovered cell drives the coords
    // chip and the placement ghost — never game state.
    const [hoverCell, setHoverCell] = useState(null);
    const {
        selection, setSelection, armedType, setArmedType, deleteSelection,
        handleBuildingPointerDown: grabBuilding,
        handleResizePointerDown: grabResizeHandle,
        placeArmedBuildingAt, handleDragMove, handleDragEnd,
        handleResizeMove, handleResizeEnd,
    } = editing;
    const {
        handleRoadPointerDown, handleRoadPointerMove, handleRoadPointerUp,
    } = painting;

    const handleBoardPointerDown = useCallback((e) => {
        if (rulerMode || !isLocalhost) {
            handlePanStart(e, panX, panY);
            return;
        }
        if (tool === TOOL_ROAD || tool === TOOL_ERASE) {
            handleRoadPointerDown(e, tool);
            return;
        }
        if (armedType) {
            const grid = getGridFromEvent(e);
            if (grid) placeArmedBuildingAt(Math.floor(grid.gridX), Math.floor(grid.gridY));
            return;
        }
        setSelection(null);
        handlePanStart(e, panX, panY);
    }, [rulerMode, isLocalhost, tool, armedType, panX, panY, handlePanStart, getGridFromEvent, placeArmedBuildingAt, setSelection, handleRoadPointerDown]);

    const handleBoardPointerMove = useCallback((e) => {
        const grid = getGridFromEvent(e);
        const nextCell = grid ? { gx: Math.floor(grid.gridX), gy: Math.floor(grid.gridY) } : null;
        setHoverCell((prev) => (
            prev && nextCell && prev.gx === nextCell.gx && prev.gy === nextCell.gy ? prev : nextCell
        ));
        handleRulerPointerMove(e, rulerMode, rulerStart, rulerEnd, getGridFromEvent);
        handleRoadPointerMove(e, tool);
        handleDragMove(e);
        handleResizeMove(e);
        handlePanMove(e);
    }, [getGridFromEvent, handleRulerPointerMove, rulerMode, rulerStart, rulerEnd, handleRoadPointerMove, tool, handleDragMove, handleResizeMove, handlePanMove]);

    const handleBoardPointerUp = useCallback((e) => {
        handleRulerPointerUp(e, rulerMode, svgRef);
        handleRoadPointerUp(e, tool);
        handleDragEnd(e);
        handleResizeEnd(e);
        handlePanEnd(e);
    }, [handleRulerPointerUp, rulerMode, svgRef, handleRoadPointerUp, tool, handleDragEnd, handleResizeEnd, handlePanEnd]);

    // Building/road presses: the select lane grabs them; the ruler/paint/
    // erase/armed lanes let the press BUBBLE to the svg root so their own
    // gesture owns it. The VISITOR's building press arms the read-only story
    // popover (settlement-maps plan §4 item 5.4) and then still bubbles to
    // the pan lane — a click event would never survive it: the pan's pointer
    // capture retargets the click to the svg (the POILayer hit-area law), so
    // the popover arms on the PRESS, never on a click.
    const handleBuildingPress = useCallback((e, building) => {
        if (rulerMode || tool !== TOOL_SELECT || armedType) return;
        if (!isLocalhost) {
            if (onVisitorBuildingPress) onVisitorBuildingPress(building);
            return;
        }
        grabBuilding(e, building);
    }, [rulerMode, tool, isLocalhost, armedType, grabBuilding, onVisitorBuildingPress]);

    const handleRoadPress = useCallback((e, road) => {
        if (rulerMode || tool !== TOOL_SELECT || !isLocalhost || armedType) return;
        e.stopPropagation();
        setSelection({ kind: 'road', id: road.id });
    }, [rulerMode, tool, isLocalhost, armedType, setSelection]);

    // The resize handle lives INSIDE the selected building's group — outside
    // the select tool (or with a type armed) its press must BUBBLE so the
    // paint/place lane owns the gesture, exactly like the building press.
    const handleResizePress = useCallback((e, building) => {
        if (rulerMode || tool !== TOOL_SELECT || !isLocalhost || armedType) return;
        grabResizeHandle(e, building);
    }, [rulerMode, tool, isLocalhost, armedType, grabResizeHandle]);

    // ── Keyboard: Escape disarms/closes, Delete removes the selection ──────
    useEffect(() => {
        if (!isLocalhost) return undefined;
        const handleKeyDown = (e) => {
            const tag = e.target ? e.target.tagName : '';
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
            if (e.key === 'Escape') {
                setArmedType(null);
                setSelection(null);
                setPaletteOpen(false);
            } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection) {
                e.preventDefault();
                deleteSelection();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isLocalhost, selection, deleteSelection, setArmedType, setSelection, setPaletteOpen]);

    return {
        hoverCell,
        handleBoardPointerDown,
        handleBoardPointerMove,
        handleBoardPointerUp,
        handleBuildingPress,
        handleResizePress,
        handleRoadPress,
    };
}

export default useSettlementBoardControls;

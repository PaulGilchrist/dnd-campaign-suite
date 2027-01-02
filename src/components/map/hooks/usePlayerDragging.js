import { useState, useCallback } from 'react';
import { CELL_SIZE, isPaintTool } from '../../../config/mapConfig';
import { commitTokenMove, computeMoveContext } from '../../../services/maps/tokenMoveCommit.js';

function toSvgPoint(svg, clientX, clientY) {
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    return pt.matrixTransform(ctm.inverse());
}

/**
 * The 2D drag lane. ALL move semantics (occupied redirect, walkable-region
 * redirect, L5-002 budget clamp + log row, redirect toast copy, players[]
 * write, steady-aim/charge/opportunity bookkeeping) live in the shared
 * services/maps/tokenMoveCommit.js service — the 3D click-to-move lane calls
 * the SAME pipeline, so a drag and a raycast click can never drift into two
 * readings of one move. This hook keeps only the DOM/SVG half: press-time
 * context, the live ghost move, and pointer capture discipline.
 */
export default function usePlayerDragging({
    svgRef,
    mapData,
    gridSize,
    setMapData,
    gridCenterX,
    gridCenterY,
    rulerMode,
    spellMode,
    tool,
    campaignName,
    isLocalhost,
    walls,
    placedItems,
    // Movement-budget speed source: the campaign character sheets (same
    // `characters` lane the Initiative header strip resolves — see
    // resolveSpeedFeet). Map tokens only carry {id,name,gridX,gridY}; without
    // this the budget would cap every mover at DEFAULT_SPEED_FEET.
    characters,
    // Underwater-encounters rule A: the bestiary so MONSTER movers resolve
    // their swim speed in water (the lanes carry characters but not the pool).
    monsters,
    // §8.4 advisory sink (Map.jsx's .map-toast channel) — threaded into the
    // onTokenMoveLanded ctx so opportunity-attack advisories render on the
    // board, not only in the campaign log.
    setPopupHtml,
}) {
    const [dragging, setDragging] = useState(null);
    // Enforcement snap-back visibility (backlog 2026-10-25): the drop-side clamp
    // repositions the token onto the snapped cell — silent reverts read as the
    // drag "sticking", so surface a plain-English toast naming the creature and
    // the budget it landed on. Display-only: mirrors the SoundPlayer toast
    // pattern (state + auto-hide timer, no game state on the clock).
    const [snapToast, setSnapToast] = useState(null);

    const showSnapToast = useCallback((message) => {
        setSnapToast({ id: Date.now(), message });
        setTimeout(() => setSnapToast(null), 2500); // toast auto-hide (display only, no game state)
    }, []);

    const handlePointerDown = useCallback((e, playerId) => {
        // Pass-through interlock (paint-swallows-token-cell fix 2026-11-24):
        // the ruler/spell suppression below already returns BEFORE
        // stopPropagation so the press bubbles to the svg root; the paint/
        // erase tools join it. With a wall-stroke tool armed the token hit
        // area must NOT capture the press at all — Map's handleToolPanStart
        // routes it to the grid paint lane instead (the token drag lane only
        // owns the press when no paint tool is armed).
        if (rulerMode || spellMode || isPaintTool(tool)) return;
        e.stopPropagation();
        // House law (2026-11-16 XC, applied at the source in useSelectMove/
        // useWallDrawing/useZoomPan/useItemDragging:54): button-0 ONLY. A
        // right-button press used to start a drag and setPointerCapture, and
        // the active capture retargets the trusted contextmenu event to the
        // svg root — away from the token circle's onContextMenu, so the player
        // context menu (Remove from Map / Light cycle) never opened for a real
        // right-click (found live 2026-11-22 shipping the PC light row).
        if (e.button !== 0) return;
        e.preventDefault();
        const svg = svgRef.current;
        if (!svg) return;

        const svgPt = toSvgPoint(svg, e.clientX, e.clientY);
        if (!svgPt) return;

        const player = mapData.players.find((c) => c.id === playerId);
        if (!player) return;

        const cx = gridCenterX(player.gridX);
        const cy = gridCenterY(player.gridY);

        // The GM can hold Shift to bypass the walkable-cell constraint
        // (narrative teleports); everyone else may only drag the token
        // through cells it could actually walk through.
        const unconstrained = Boolean(isLocalhost && e.shiftKey);
        const { reachable, budgetReachable } = computeMoveContext({
            player, mapData, walls, placedItems, gridSize, unconstrained, campaignName, characters, monsters,
        });

        // #910: capture only once the drag has verifiably started (house pattern:
        // useRuler.js guards, validates, then captures; mirrors the #883 fix in
        // useItemDragging.js). Capturing before the ctm/player guards stranded the
        // pointer on failed starts — up bails on null dragging, so release never
        // ran and the implicit capture swallowed every later click. dragging !== null
        // now strictly implies a capture attempt.
        // Synthetic/assistive pointer events (evaluate-dispatched PointerEvents, some
        // AT input) carry no active pointer, so setPointerCapture throws
        // NotFoundError there. Swallow it: losing capture only degrades event
        // routing — it must not abort drag-start mid-tick.
        try {
            svg.setPointerCapture(e.pointerId);
        } catch (err) {
            console.debug('[usePlayerDragging] setPointerCapture failed (drag continues)', err);
        }

        setDragging({
            playerId,
            pointerId: e.pointerId,
            offsetX: svgPt.x - cx,
            offsetY: svgPt.y - cy,
            unconstrained,
            reachable,
            // L5-002: budget-pinned ghost cells (null ⇒ enforcement off).
            budgetReachable,
            // L5-002: mapData.players mutates live during pointermove, so the
            // turn-start cell must be captured at press time for budget clamping.
            startX: player.gridX,
            startY: player.gridY,
        });
    }, [rulerMode, spellMode, tool, mapData, gridCenterX, gridCenterY, svgRef, isLocalhost, walls, placedItems, gridSize, campaignName, characters, monsters]);

    const handlePointerMove = useCallback((e) => {
        if (!dragging) return;
        e.preventDefault();

        const svg = svgRef.current;
        if (!svg) return;

        const svgPt = toSvgPoint(svg, e.clientX, e.clientY);
        if (!svgPt) return;

        const player = mapData.players.find((c) => c.id === dragging.playerId);
        if (!player) return;

        const cx = svgPt.x - dragging.offsetX;
        const cy = svgPt.y - dragging.offsetY;

        const clampedGridX = Math.max(0, Math.min(gridSize - 1, Math.floor(cx / CELL_SIZE)));
        const clampedGridY = Math.max(0, Math.min(gridSize - 1, Math.floor(cy / CELL_SIZE)));

        if (!dragging.unconstrained) {
            // Keep the token inside its walkable region so the fog of war
            // cannot be lifted across walls or closed doors. On the L5-002
            // enforcement lane the region is additionally intersected with the
            // cells its remaining speed can pay for (budgetReachable) — a RAW
            // over-budget commit would ride autosave to disk and its SSE echo
            // would overwrite the clamped pointerUp write (the token persisting
            // past budget while the log claims a snap).
            const key = `${clampedGridX},${clampedGridY}`;
            const valid = dragging.reachable.has(key)
                && (!dragging.budgetReachable || dragging.budgetReachable.has(key));
            if (!valid) {
                setDragging((prev) => (prev && !prev.invalid ? { ...prev, invalid: true } : prev));
                return;
            }
            if (dragging.invalid) {
                setDragging((prev) => (prev && prev.invalid ? { ...prev, invalid: false } : prev));
            }
        }

        setMapData((prev) => ({
            ...prev,
            players: prev.players.map((c) =>
                c.id === dragging.playerId ? { ...c, gridX: clampedGridX, gridY: clampedGridY } : c
            )
        }));
    }, [dragging, mapData, gridSize, setMapData, svgRef]);

    const handlePointerUp = useCallback((e) => {
        if (!dragging) return; // failed down never captured — bailing strands nothing (#910)
        e.preventDefault();

        // #910 capture discipline (mirrors the #883 fix in useItemDragging.js:
        // release-first in up): dragging !== null strictly implies captured (down
        // captures only after its guards), so release runs BEFORE the ctm/player
        // guards below — a guarded up must never strand the held capture. Pointer
        // capture routes the captured pointer's later events to the capturing
        // element carrying that pointer's own id, so e.pointerId here is the id
        // held since down; releasing it drops exactly that hold.
        const svg = svgRef.current;
        if (svg) svg.releasePointerCapture(e.pointerId);

        const svgPt = toSvgPoint(svg, e.clientX, e.clientY);
        if (!svgPt) { setDragging(null); return; }

        const player = mapData.players.find((c) => c.id === dragging.playerId);
        if (!player) {
            setDragging(null);
            return;
        }

        const cx = svgPt.x - dragging.offsetX;
        const cy = svgPt.y - dragging.offsetY;

        // The whole drop pipeline (redirects, budget clamp, toast, write,
        // bookkeeping) is the shared commit service — same bytes the 3D lane
        // runs for a raycast click.
        commitTokenMove({
            player,
            mapData,
            gridSize,
            walls,
            placedItems,
            campaignName,
            characters,
            monsters,
            requestedX: Math.floor(cx / CELL_SIZE),
            requestedY: Math.floor(cy / CELL_SIZE),
            startX: dragging.startX,
            startY: dragging.startY,
            unconstrained: dragging.unconstrained,
            reachable: dragging.reachable,
            setMapData,
            showSnapToast,
            setPopupHtml,
        });

        setDragging(null);
    }, [dragging, mapData, gridSize, walls, placedItems, campaignName, characters, monsters, setMapData, showSnapToast, setPopupHtml, svgRef]);

    return { dragging, snapToast, showSnapToast, handlePointerDown, handlePointerMove, handlePointerUp };
}

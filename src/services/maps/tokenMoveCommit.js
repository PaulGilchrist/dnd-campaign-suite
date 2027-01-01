// DOM-free token-move commit (plan 3d-gameplay Phase 2): the ONE canonical
// move pipeline shared by the 2D drag lane (usePlayerDragging) and the 3D
// click-to-move lane (Map3D). Everything that used to live inline in the drag
// hook's pointerup — occupied-cell redirect, movement-budget clamp + its log
// row, the redirect toast copy, the players[] write, and the post-move
// bookkeeping (steady-aim stamp, budget charge, §8.4 opportunity trigger) —
// lives here so a raycast click and an SVG drag can never drift into two
// readings of one move. No DOM, no SVG, no React: pure logic + the callers'
// setMapData/toast sinks.
import { setRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import {
    computeMovementObstacles,
    computeReachable,
    findNearestValid,
} from './reachability.js';
import { clampMovementDrop, reachableWithinBudget } from '../combat/movementBudget.js';
import { altitudeBand } from './tokenAltitude.js';
import { remainingMovement, resolveMoveCeilingFeet } from '../combat/turnState.js';
import { chargeMovement } from '../combat/chargeEconomy.js';
import { onTokenMoveLanded } from '../combat/opportunityTrigger.js';
import { addEntry } from '../ui/logService.js';

function findFreeSquare(startX, startY, occupiedSquares, gridSize) {
    const found = findNearestValid(
        startX,
        startY,
        (x, y) => !occupiedSquares.has(`${x},${y}`),
        gridSize
    );
    return { targetX: found ? found.x : startX, targetY: found ? found.y : startY };
}

/**
 * Press/selection-time context: the walkable region and (on the L5-002
 * enforcement lane) the budget-pinned ghost region. null reachable/unconstrained
 * ⇒ GM Shift narrative-teleport lane, byte-identical to the pre-L5 drag.
 */
// Underwater-encounters rule A/B context (owner 2026-12-31): the scene-kind is
// the ONE stored read. 'underwater' = swimming (swim or half-walk ceiling);
// 'shipDeck' = aboard a vessel (full walk — the boat exception); 'biome'/absent
// = normal ground movement.
function moveModeCtx(mapData) {
    const sceneKind = mapData?.sceneKind;
    return { inWater: sceneKind === 'underwater', onBoat: sceneKind === 'shipDeck' };
}

export function computeMoveContext({ player, mapData, walls, placedItems, gridSize, unconstrained, campaignName, characters, monsters }) {
    const obstacles = computeMovementObstacles(walls, placedItems);
    const reachable = unconstrained
        ? null
        : computeReachable(player.gridX, player.gridY, obstacles, gridSize);
    let budgetReachable = null;
    if (!unconstrained && campaignName) {
        const enforcement = getRuntimeValue('campaign', 'enforcement');
        if (enforcement && enforcement.mode === 'on' && enforcement.movementBudget) {
            budgetReachable = reachableWithinBudget({
                from: { gridX: player.gridX, gridY: player.gridY },
                obstacles,
                terrain: mapData.terrain,
                gridSize,
                budgetFeet: remainingMovement(
                    getRuntimeValue('campaign', 'turnState') || {},
                    player.name || player.id,
                    // Phase 6 flight: the ghost region pins to the MODE-AWARE
                    // ceiling (airborne movers bill fly speed), so the live
                    // preview never offers a drop the clamp would refuse.
                    // Underwater-encounters rule A: in-water movers bill swim
                    // (or half walk), so the ghost pins to the swim ceiling too.
                    resolveMoveCeilingFeet(player, characters, moveModeCtx(mapData), monsters),
                ),
            });
        }
    }
    return { obstacles, reachable, budgetReachable };
}

/**
 * Drop-time redirect: clamp to the movement budget (L5-002) AFTER the
 * walkable-region + occupied-cell redirect. Returns the final cell plus the
 * display-only fields the toast copy law needs. budgetActive:false ⇒
 * passthrough (enforcement off) — byte-identical to the pre-L5 drag.
 */
export function resolveMovementBudgetDrop({ startX, startY, unconstrained, targetX, targetY, player, mapData, walls, placedItems, gridSize, campaignName, characters, monsters }) {
    const enforcement = campaignName ? getRuntimeValue('campaign', 'enforcement') : null;
    const passthrough = { targetX, targetY, moveCostFeet: 0, requestedFeet: 0, speedFeet: 0, budgetActive: false, snapped: false, creatureName: null };
    if (!enforcement || enforcement.mode !== 'on' || !enforcement.movementBudget || unconstrained) {
        return passthrough;
    }
    const creatureName = player.name || player.id;
    // Phase 6 flight (owner ruling 2026-12-31): the clamp bills against the
    // MODE-AWARE ceiling — an airborne mover's horizontal move charges its FLY
    // speed, a grounded mover its walk speed exactly as before. One pool, one
    // read (resolveMoveCeilingFeet), both doors share it. Underwater-encounters
    // rule A: in-water movers bill swim (or half walk without one).
    const speedFeet = resolveMoveCeilingFeet(player, characters, moveModeCtx(mapData), monsters);
    const clamped = clampMovementDrop({
        turnState: getRuntimeValue('campaign', 'turnState') || {},
        creatureName,
        speedFeet,
        from: { gridX: startX, gridY: startY },
        to: { gridX: targetX, gridY: targetY },
        obstacles: computeMovementObstacles(walls, placedItems),
        terrain: mapData.terrain,
        gridSize,
    });
    let outX = targetX;
    let outY = targetY;
    let snapped = false;
    if (clamped.target.gridX !== targetX || clamped.target.gridY !== targetY) {
        snapped = true;
        addEntry(campaignName, {
            type: 'enforcement_denied',
            creature: creatureName,
            bucket: 'movement',
            rule: 'movementBudget',
            source: 'map-drag',
            reason: `Out of movement — snapped to the remaining budget (${clamped.costFeet} ft this move).`,
        }).catch((e) => console.error('[tokenMoveCommit:movement-log]', e));
        outX = clamped.target.gridX;
        outY = clamped.target.gridY;
    }
    return { targetX: outX, targetY: outY, moveCostFeet: clamped.costFeet, requestedFeet: clamped.requestedFeet, speedFeet, budgetActive: true, snapped, creatureName };
}

/**
 * Post-drop bookkeeping: Steady Aim's moved-this-turn stamp, the movement-budget
 * charge (budgetActive:false ⇒ no-op), and the §8.4 opportunity-attack trigger
 * (zero work while enforcement.opportunityAttacks is off).
 */
function finalizePlayerMove({ player, startX, startY, targetX, targetY, campaignName, budget, mapData, setPopupHtml }) {
    if (!campaignName || !player) return;
    if (startX === targetX && startY === targetY) return;
    setRuntimeValue(player.name || player.id, 'steadyAimMovedThisTurn', true, campaignName);
    if (budget.budgetActive) {
        chargeMovement({ creatureName: player.name || player.id, feet: budget.moveCostFeet, campaignName });
    }
    onTokenMoveLanded({
        campaignName,
        moverName: player.name || player.id,
        moverIsPlayer: true,
        fromCell: { gridX: startX, gridY: startY },
        toCell: { gridX: targetX, gridY: targetY },
        mapData,
        setPopupHtml,
    }).catch((e) => console.error('[tokenMoveCommit:opportunity-trigger]', e));
}

/**
 * Drop-time redirect toast copy (display-only, one honest toast per move).
 * Copy law (backlog 2026-11-09 + Item 6 #1): a zero-cost snap names the full
 * block; a charged move names BOTH quantities; an occupied-cell redirect names
 * the landing cell. Never a bare number that reads as "remaining movement".
 */
export function showDropRedirectToast({ showSnapToast, budget, dropOccupied, clampedGridX, clampedGridY, targetX, targetY, startX, startY, player }) {
    if (budget.snapped) {
        if (budget.moveCostFeet === 0) {
            showSnapToast(`${budget.creatureName} cannot move — no movement left this turn.`);
        } else if (budget.moveCostFeet >= budget.speedFeet) {
            showSnapToast(`${budget.creatureName}'s movement used up at ${budget.speedFeet} ft.`);
        } else {
            showSnapToast(`${budget.creatureName} moved only ${budget.moveCostFeet} ft of ${budget.requestedFeet} requested.`);
        }
        return;
    }
    if (!dropOccupied || (targetX === clampedGridX && targetY === clampedGridY)) return;
    const moverName = player.name || player.id;
    showSnapToast(targetX === startX && targetY === startY
        ? `Cell occupied — ${moverName} stayed at (${targetX},${targetY}).`
        : `Cell occupied — ${moverName} moved to (${targetX},${targetY}).`);
}

/**
 * Resolve a requested drop cell through the full pipeline and commit it:
 * occupied redirect → walkable-region redirect → budget clamp → toast →
 * players[] write → post-move bookkeeping. Returns the drop result so callers
 * (the 3D selection lane) can surface their own snap feedback if they choose.
 */
export function commitTokenMove({
    player,
    mapData,
    gridSize,
    walls,
    placedItems,
    campaignName,
    characters,
    monsters,
    requestedX,
    requestedY,
    startX,
    startY,
    unconstrained,
    reachable,
    setMapData,
    showSnapToast,
    setPopupHtml,
}) {
    // Phase 6 flight (owner ruling 2026-12-31, Q3): the occupancy/redirect
    // law applies PER BAND — a flyer may occupy the cell above a walker (the
    // bands differ, so neither blocks the other); two tokens in the SAME band
    // still cannot share a cell (the redirect law verbatim, per band). Absent/
    // junk altitude reads as the ground band (altitudeBand), so a grounded
    // board behaves byte-identically to the pre-Phase-6 law.
    const moverBand = altitudeBand(player);
    const occupiedSquares = new Set(
        mapData.players
            .filter((c) => c.id !== player.id && altitudeBand(c) === moverBand)
            .map((c) => `${c.gridX},${c.gridY}`)
    );
    const clampedGridX = Math.max(0, Math.min(gridSize - 1, requestedX));
    const clampedGridY = Math.max(0, Math.min(gridSize - 1, requestedY));
    const dropOccupied = occupiedSquares.has(`${clampedGridX},${clampedGridY}`);

    let targetX;
    let targetY;
    if (unconstrained) {
        ({ targetX, targetY } = findFreeSquare(clampedGridX, clampedGridY, occupiedSquares, gridSize));
    } else {
        // The drop must be a cell the creature could walk to from where the
        // move STARTED and unoccupied; else snap to the nearest such cell
        // (turn-start cell as the last-resort fallback). NOTE: the budget is
        // NOT in this predicate — the drop-side clamp below is the billing/
        // logging authority (L5-002): budgetReachable gates the LIVE ghost at
        // press time only, so an over-budget request always reaches the clamp
        // and produces its denied row + toast. Adding it here would silence
        // both (caught by the movement-budget pins on first extraction).
        const found = findNearestValid(
            clampedGridX,
            clampedGridY,
            (x, y) => reachable.has(`${x},${y}`) && !occupiedSquares.has(`${x},${y}`),
            gridSize
        );
        targetX = found ? found.x : player.gridX;
        targetY = found ? found.y : player.gridY;
    }

    const budget = resolveMovementBudgetDrop({
        startX, startY, unconstrained, targetX, targetY,
        player, mapData, walls, placedItems, gridSize, campaignName, characters, monsters,
    });
    targetX = budget.targetX;
    targetY = budget.targetY;

    showDropRedirectToast({
        showSnapToast, budget, dropOccupied, clampedGridX, clampedGridY,
        targetX, targetY, startX, startY, player,
    });

    setMapData((prev) => ({
        ...prev,
        players: prev.players.map((c) =>
            c.id === player.id ? { ...c, gridX: targetX, gridY: targetY } : c
        ),
    }));

    finalizePlayerMove({ player, startX, startY, targetX, targetY, campaignName, budget, mapData, setPopupHtml });

    return { targetX, targetY, budget, snapped: budget.snapped, dropOccupied };
}

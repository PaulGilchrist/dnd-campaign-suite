// @maintained-by-ai 2026-12-16
// useSettlementTokenActions — the settlement token menu + chip-drop lanes
// (Phase 3, plan §4). Hoisted out of SettlementMap to keep the board's
// composition under the complexity ceiling: the menu handlers (remove/rename
// for both token kinds) and the HTML5 drop lane (character dedupe + building
// snap, NPC/monster rows) all live here, writing players through the loader's
// updatePlayers seam (the all-tab lane) and placedItems through setMapData
// (the GM editor lane).
//
// Rename law (the indoor Map.jsx lane): the popover commits a NAME; the row
// is renamed by ID (duplicate names exist — every default NPC is named
// 'NPC'), and the renamed name's cached bestiary image is cleared so the
// token never inherits another NPC's portrait.
//
// Phase 6 flight (owner ruling 2027-01-01 "fix both now"): the altitude door
// commit seam (commitAltitudeStep) — the indoor Map.jsx commitAltitudeStep's
// twin. The decision (fly gate, face-value charge, refusal-never-snap) lives
// in resolveAltitudeStep (pure + runtime reads); this seam performs the
// players[] write through the loader's updatePlayers lane (the sanctioned
// map-doc write lane) and the chargeMovement billing so a refusal can never
// half-write. A refusal is loud where the lane makes noise: a named
// enforcement_denied row in the move lane's own denial family (source
// 'altitude-step') — byte-parity with the indoor row; the altitude simply
// does not move (honest absence on every face — the toast sink is
// drag-hook-local and drilling it into the menu for a rare refusal is
// disproportionate, the same recorded known limit as indoor).
import { useState } from 'react';
import {
    placeCharacterToken,
    createCreatureTokenRow,
} from '../../../services/maps/settlementAuthoring.js';
import { resolveAltitudeStep } from '../../../services/maps/altitudeCommit.js';
import { addEntry } from '../../../services/ui/logService.js';
import { chargeMovement } from '../../../services/combat/chargeEconomy.js';

export default function useSettlementTokenActions({
    mapData, setMapData, updatePlayers, getGridFromEvent, isLocalhost, setNpcImages,
    campaignName, characters = [],
}) {
    const [selectedToken, setSelectedToken] = useState(null);
    const [renamePopover, setRenamePopover] = useState(null);

    const removePlayerToken = (id) => {
        updatePlayers((mapData.players || []).filter((p) => p.id !== id));
    };

    // Phase 6 flight (owner ruling 2027-01-01): ONE 5-ft altitude step on a
    // players[] row. Settlement rides no water scene and no bestiary lane, so
    // the decision's inWater/monsters inputs stay at their land defaults —
    // the fly gate reads the row's own flySpeed field first, then the roster
    // sheet by name (resolveFlySpeedFeet's precedence).
    const commitAltitudeStep = (player, direction) => {
        const decision = resolveAltitudeStep({ player, direction, campaignName, characters });
        if (!decision.ok) {
            addEntry(campaignName, {
                type: 'enforcement_denied',
                creature: player.name || player.id,
                bucket: 'movement',
                rule: 'movementBudget',
                source: 'altitude-step',
                reason: decision.denial.reason,
            }).catch((e) => console.error('[settlement:altitude-log]', e));
            return;
        }
        updatePlayers((mapData.players || []).map((c) => (c.id === player.id
            ? { ...c, altitudeFt: decision.altitudeFt }
            : c)));
        if (decision.budgetActive && decision.feet > 0) {
            chargeMovement({ creatureName: player.name || player.id, feet: decision.feet, campaignName });
        }
    };

    const removeItemToken = (id) => {
        setMapData((prev) => ({
            ...prev,
            placedItems: (prev.placedItems || []).filter((i) => i.id !== id),
        }));
    };

    const openRename = (token) => {
        setSelectedToken(null);
        setRenamePopover({ id: token.id, name: token.name, x: token.x, y: token.y });
    };

    const commitRename = (newName) => {
        const popover = renamePopover;
        setRenamePopover(null);
        if (!popover || !newName || !newName.trim()) return;
        const name = newName.trim();
        setMapData((prev) => ({
            ...prev,
            placedItems: (prev.placedItems || []).map((i) => (
                i.id === popover.id ? { ...i, name } : i
            )),
        }));
        setNpcImages((prev) => ({ ...prev, [name]: null }));
    };

    // The chip-drop lane (GM only — the panel sourcing the chips is GM-only;
    // this gate is the client's honesty, the server's settlementEditorDelta
    // is the authority). Characters dedupe by name + snap off building cells
    // (placeCharacterToken); NPC/monster chips land the default-name row.
    const handleDragOver = (e) => {
        if (isLocalhost) e.preventDefault();
    };

    const handleDrop = (e) => {
        if (!isLocalhost) return;
        const data = e.dataTransfer?.getData('text/plain');
        if (!data) return;
        e.preventDefault();
        const grid = getGridFromEvent(e);
        if (!grid) return;
        const gridSize = mapData.gridSize;
        const gx = Math.min(gridSize - 1, Math.max(0, Math.floor(grid.gridX)));
        const gy = Math.min(gridSize - 1, Math.max(0, Math.floor(grid.gridY)));
        if (data.startsWith('character:')) {
            const row = placeCharacterToken(mapData, data.slice('character:'.length), gx, gy, gridSize);
            if (row) updatePlayers([...(mapData.players || []), row]);
            return;
        }
        if (data === 'npc' || data === 'monster') {
            setMapData((prev) => ({
                ...prev,
                placedItems: [...(prev.placedItems || []), createCreatureTokenRow(data, gx, gy)],
            }));
        }
    };

    return {
        selectedToken,
        setSelectedToken,
        renamePopover,
        removePlayerToken,
        removeItemToken,
        openRename,
        commitRename,
        commitAltitudeStep,
        handleDragOver,
        handleDrop,
    };
}

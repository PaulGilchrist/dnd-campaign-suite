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
import { useState } from 'react';
import {
    placeCharacterToken,
    createCreatureTokenRow,
} from '../../../services/maps/settlementAuthoring.js';

export default function useSettlementTokenActions({
    mapData, setMapData, updatePlayers, getGridFromEvent, isLocalhost, setNpcImages,
}) {
    const [selectedToken, setSelectedToken] = useState(null);
    const [renamePopover, setRenamePopover] = useState(null);

    const removePlayerToken = (id) => {
        updatePlayers((mapData.players || []).filter((p) => p.id !== id));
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
        handleDragOver,
        handleDrop,
    };
}

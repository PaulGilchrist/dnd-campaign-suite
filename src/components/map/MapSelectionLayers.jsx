import { CELL_SIZE } from '../../config/mapConfig';
import { getSelectionBounds } from './selectionBounds.js';
import { CREATURE_ITEM_TYPES } from '../../services/maps/tokenStackOffsets.js';
import { tokenSpanCells } from '../../services/maps/tokenSize.js';

const WIDE_ITEM_TYPES = ['table', 'bed', 'altar', 'bookshelf'];

export function SelectionPreviewRect({ visible = true, rect, className }) {
    if (!visible || !rect) return null;
    const { minX, maxX, minY, maxY } = rect;
    return (
        <rect
            x={minX * CELL_SIZE}
            y={minY * CELL_SIZE}
            width={(maxX - minX + 1) * CELL_SIZE}
            height={(maxY - minY + 1) * CELL_SIZE}
            className={className}
        />
    );
}

export function SelectionOutline({ selectionActive, moveActive, selectedWalls, selectedItems, placedItems, monsters = [] }) {
    if (selectionActive || moveActive) return null;
    if (selectedWalls.size === 0 && selectedItems.size === 0) return null;
    const bounds = getSelectionBounds(selectedWalls, selectedItems, placedItems, monsters);
    if (!bounds) return null;
    const { mnX, mxX, mnY, mxY } = bounds;
    return (
        <rect
            x={mnX * CELL_SIZE}
            y={mnY * CELL_SIZE}
            width={(mxX - mnX + 1) * CELL_SIZE}
            height={(mxY - mnY + 1) * CELL_SIZE}
            className="selection-outline"
        />
    );
}

export function MovePreview({ moveOffset, selectedWalls, selectedItems, placedItems, monsters = [] }) {
    if (!moveOffset || (moveOffset.dx === 0 && moveOffset.dy === 0)) return null;
    if (selectedWalls.size === 0 && selectedItems.size === 0) return null;
    const bounds = getSelectionBounds(selectedWalls, selectedItems, placedItems, monsters);
    if (!bounds) return null;
    const { mnX, mxX, mnY, mxY } = bounds;
    return (
        <rect
            x={(mnX + moveOffset.dx) * CELL_SIZE}
            y={(mnY + moveOffset.dy) * CELL_SIZE}
            width={(mxX - mnX + 1) * CELL_SIZE}
            height={(mxY - mnY + 1) * CELL_SIZE}
            className="selection-preview"
        />
    );
}

export function SelectedWalls({ selectedWalls }) {
    if (selectedWalls.size === 0) return null;
    return Array.from(selectedWalls).map(key => {
        const [gx, gy] = key.split(',').map(Number);
        return (
            <rect
                key={`sel-wall-${key}`}
                x={gx * CELL_SIZE}
                y={gy * CELL_SIZE}
                width={CELL_SIZE}
                height={CELL_SIZE}
                className="selection-wall"
            />
        );
    });
}

export function SelectedItemHighlights({ selectedItems, placedItems, monsters = [] }) {
    if (selectedItems.size === 0) return null;
    return placedItems.filter(item => selectedItems.has(item.id)).map(item => {
        // Size-aware creature footprints (owner request 2026-12-31): a creature
        // row's highlight IS its avatar box — span × span cells anchored at the
        // token's cell (the same box the 2D disc and 3D footprint paint).
        // Props keep the historic wide/narrow logic byte-unchanged.
        if (CREATURE_ITEM_TYPES.includes(item.type)) {
            const side = CELL_SIZE * tokenSpanCells(item, monsters);
            return (
                <rect
                    key={`sel-item-${item.id}`}
                    x={item.gridX * CELL_SIZE}
                    y={item.gridY * CELL_SIZE}
                    width={side}
                    height={side}
                    className="selection-item-highlight"
                />
            );
        }
        const wide = WIDE_ITEM_TYPES.includes(item.type);
        const sideways = item.rotation === 90 || item.rotation === 270;
        const w = wide && !sideways ? CELL_SIZE * 2 : CELL_SIZE;
        const h = wide && sideways ? CELL_SIZE * 2 : CELL_SIZE;
        return (
            <rect
                key={`sel-item-${item.id}`}
                x={item.gridX * CELL_SIZE}
                y={item.gridY * CELL_SIZE}
                width={w}
                height={h}
                className="selection-item-highlight"
            />
        );
    });
}

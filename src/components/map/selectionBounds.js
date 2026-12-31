import { CREATURE_ITEM_TYPES } from '../../services/maps/tokenStackOffsets.js';
import { tokenSpanCells } from '../../services/maps/tokenSize.js';

/**
 * The selection/move bounds of the current selection, in anchor-cell units.
 *
 * Size-aware creature footprints (owner request 2026-12-31): a creature row
 * whose avatar spans s cells per edge extends the bounds right/down by
 * ceil(s) - 1 cells from its anchor — the SAME footprint box the 2D disc and
 * the 3D body paint (anchored AT the anchor cell). Tiny/1-cell answer 0
 * (byte-identical bounds); props keep their historic anchor-cell behavior
 * (the wide-prop lane has its own highlight geometry, unchanged).
 *
 * `monsters` is the campaign bestiary for the span resolution (Map.jsx's
 * monstersLoaded); the default [] keeps a bestiary-less caller on the
 * 1-cell default.
 */
export function getSelectionBounds(selectedWalls, selectedItems, placedItems, monsters = []) {
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity;
    for (const key of selectedWalls) {
        const [x, y] = key.split(',').map(Number);
        mnX = Math.min(mnX, x); mxX = Math.max(mxX, x);
        mnY = Math.min(mnY, y); mxY = Math.max(mxY, y);
    }
    for (const id of selectedItems) {
        const item = placedItems.find(i => i.id === id);
        if (!item) continue;
        mnX = Math.min(mnX, item.gridX); mxX = Math.max(mxX, item.gridX);
        mnY = Math.min(mnY, item.gridY); mxY = Math.max(mxY, item.gridY);
        if (CREATURE_ITEM_TYPES.includes(item.type)) {
            const reach = Math.ceil(tokenSpanCells(item, monsters)) - 1;
            mxX = Math.max(mxX, item.gridX + reach);
            mxY = Math.max(mxY, item.gridY + reach);
        }
    }
    if (mnX === Infinity) return null;
    return { mnX, mxX, mnY, mxY };
}
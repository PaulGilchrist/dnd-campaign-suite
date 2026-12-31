// P2-04: the settlement 2D prop grove — the SAME seeded scatter the 3D diorama
// paints (settlementPropScatter.js) drawn as family sprites (itemSpriteHref:
// tree.png / boulder.png / bush.png — the encounter 2D mapping law), so the
// authoring board wears the same greenery as both other surfaces.
//
// AUTHORING-SURFACE LAW: pointer-events none + aria-hidden — the grove is pure
// decoration; every press passes through to the cell/road/building lanes
// underneath. Drawn between the ground+grid layer and the roads layer, so
// ribbons and footprints stay on top.
import { useMemo } from 'react';
import { SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';
import { scatterSettlementProps } from '../../services/maps/settlementPropScatter.js';
import { itemSpriteHref } from '../../services/maps/itemSprites.js';

// Sprite edge at s=1 — a touch over one cell so canopies read at board zoom
// (the encounter 2D lane's 36px-on-40px sprite law, scaled to the grove).
const SPRITE_BASE = SETTLEMENT_CELL_SIZE * 1.15;

function SettlementPropLayer({ gridSize, roads, buildings }) {
    const lanes = useMemo(
        () => scatterSettlementProps(gridSize, roads, buildings),
        [gridSize, roads, buildings],
    );
    const items = useMemo(() => Object.values(lanes).flat(), [lanes]);
    if (items.length === 0) return null;
    return (
        <g className="settlement-prop-layer" pointerEvents="none" aria-hidden="true">
            {items.map((it, i) => {
                const edge = SPRITE_BASE * it.s;
                return (
                    <image
                        key={i}
                        href={itemSpriteHref(it.family)}
                        x={it.x * SETTLEMENT_CELL_SIZE - edge / 2}
                        y={it.z * SETTLEMENT_CELL_SIZE - edge / 2}
                        width={edge}
                        height={edge}
                    />
                );
            })}
        </g>
    );
}

export default SettlementPropLayer;

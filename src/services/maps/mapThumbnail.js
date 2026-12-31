// P2-02: map-manager row thumbnails — a tiny canvas render of the map document
// (the plan's "mini canvas render per map row"). PURE canvas-2d painting, one
// painter per doc type, reusing the boards' OWN geometry laws so a thumbnail
// reads like the map it names:
//   • indoor   — wall cells as grey blocks + player dots on the bg fill
//   • outdoor  — per-hex tinted fills (the 2D TerrainLayer's tint law via
//                tintedTerrainFill), hexes from the SAME hexToPixel/hexCorner
//                geometry, scaled to fit
//   • settlement — ground tint + road centerlines (roadMergeOrder/
//                roadRenderPoints, the 2D paint-order law) + building footprints
//                in their type roof tint
// Headless (jsdom) carries no canvas context: getContext returns null and the
// painter refuses honestly (false) — the component shows its icon placeholder,
// never a silent blank square.

import { HEX_SIZE, TERRAIN_TYPES } from '../../config/outdoorConfig.js';
import {
    hexToPixel, hexCornerOffset, getAllHexes, hexKey, getHexGridPixelDimensions,
} from './hexMapUtils.js';
import { tintedTerrainFill } from './hexColors.js';
import { roadMergeOrder, roadRenderPoints } from './settlementGeometry.js';
import { getBuildingTypeDef, DEFAULT_ROAD_WIDTH } from '../../config/settlementConfig.js';

export const THUMB_SIZE = 96; // canvas backing size (CSS renders at half)

const INDOOR_BG = '#232830';
const INDOOR_WALL = '#696969';
const INDOOR_PLAYER = '#4a90d9';
const OUTDOOR_VOID = '#20242c';
const SETTLEMENT_GROUND = '#66754d';
const SETTLEMENT_ROAD = '#8a7a5f';
const SETTLEMENT_FALLBACK_ROOF = '#a08c6a';

// The ONE palette source for outdoor fills (config on disk), never a second
// copy of the swatches — same law as terrainDetail.js.
const FILL_BY_ID = Object.fromEntries(TERRAIN_TYPES.map(t => [t.id, t.fill]));

function drawIndoor(ctx, doc, W, H) {
    ctx.fillStyle = doc.bgFill || INDOOR_BG;
    ctx.fillRect(0, 0, W, H);
    const grid = doc.gridSize || 20;
    const cell = Math.min(W, H) / grid;
    const ox = (W - cell * grid) / 2;
    const oy = (H - cell * grid) / 2;
    ctx.fillStyle = INDOOR_WALL;
    for (const key of doc.walls || []) {
        const parts = String(key).split(',');
        const x = Number(parts[0]);
        const y = Number(parts[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
    ctx.fillStyle = INDOOR_PLAYER;
    for (const p of doc.players || []) {
        if (!Number.isFinite(p.gridX) || !Number.isFinite(p.gridY)) continue;
        ctx.beginPath();
        ctx.arc(ox + (p.gridX + 0.5) * cell, oy + (p.gridY + 0.5) * cell, cell * 0.32, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawOutdoor(ctx, doc, W, H) {
    ctx.fillStyle = OUTDOOR_VOID;
    ctx.fillRect(0, 0, W, H);
    const cols = doc.hexCols || 1;
    // Board law (HexMap.jsx outdoor stage): the outdoor board's ROW count rides
    // the doc's gridSize — there is no hexRows field on outdoor docs (terrain
    // keys happen to fill cols×gridSize).
    const rows = doc.gridSize || 1;
    const terrain = doc.terrain || {};
    const dims = getHexGridPixelDimensions(cols, rows, HEX_SIZE);
    const s = Math.min(W / dims.width, H / dims.height);
    const ox = -dims.offsetX * s + (W - dims.width * s) / 2;
    const oy = -dims.offsetY * s + (H - dims.height * s) / 2;
    for (const { col, row } of getAllHexes(cols, rows)) {
        const id = terrain[hexKey(col, row)];
        const p = hexToPixel(col, row, HEX_SIZE);
        ctx.fillStyle = tintedTerrainFill(FILL_BY_ID[id] || FILL_BY_ID.plains, col, row);
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
            const o = hexCornerOffset(i, HEX_SIZE);
            const px = ox + p.x * s;
            const py = oy + p.y * s;
            const cx = px + o.x * s;
            const cy = py + o.y * s;
            if (i === 0) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
        }
        ctx.closePath();
        ctx.fill();
    }
}

function drawSettlement(ctx, doc, W, H) {
    ctx.fillStyle = SETTLEMENT_GROUND;
    ctx.fillRect(0, 0, W, H);
    const span = doc.gridSize || 60;
    const s = Math.min(W, H) / span;
    const roads = doc.roads || [];
    ctx.strokeStyle = SETTLEMENT_ROAD;
    ctx.lineCap = 'round';
    for (const road of roadMergeOrder(roads)) {
        const pts = roadRenderPoints(road, roads);
        if (pts.length < 2) continue;
        ctx.lineWidth = Math.max(1.5, (road.width || DEFAULT_ROAD_WIDTH) * s);
        ctx.beginPath();
        pts.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x * s, p.y * s);
            else ctx.lineTo(p.x * s, p.y * s);
        });
        ctx.stroke();
    }
    for (const b of doc.buildings || []) {
        const def = getBuildingTypeDef(b.type);
        ctx.fillStyle = (def && def.roof) || SETTLEMENT_FALLBACK_ROOF;
        ctx.fillRect(b.x * s, b.y * s, b.w * s, b.h * s);
    }
}

const PAINTERS = {
    indoor: drawIndoor,
    outdoor: drawOutdoor,
    settlement: drawSettlement,
};

// The honest gate: returns true when the doc painted, false when the surface
// (jsdom carries no canvas context) or the doc type cannot carry a thumbnail —
// the component shows its icon placeholder, never a silent blank square.
export function drawMapThumbnail(canvas, doc) {
    if (!canvas || !doc || typeof doc !== 'object') return false;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const painter = PAINTERS[doc.type];
    if (!painter) return false;
    painter(ctx, doc, canvas.width, canvas.height);
    return true;
}

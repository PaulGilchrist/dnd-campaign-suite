// Size-aware creature-token footprints (owner request 2026-12-31): a placed
// monster's map avatar is sized from the creature's D&D size — Tiny 0.5 cells
// per edge, Small/Medium 1, Large 2, Huge 3, Gargantuan 4. The 3D surface
// scales all THREE dimensions; the 2D surface reflects width × height.
//
// ONE derivation, render-time: size is NEVER stamped onto token rows — it is
// resolved from the bestiary (public/data/monsters.json `size`) by the token's
// name, the same name→bestiary association the View Stats lane already uses
// (Map.jsx handleViewStats: strip a trailing " N", case-insensitive match).
// Every placement lane (encounter deploy, palette NPC, AI-Dress, hex staging)
// AND every existing saved token then renders sized with zero migration.
//
// Unknown size (a custom NPC the bestiary doesn't know, the generic palette
// NPC row) → UNKNOWN_SIZE_SPAN_CELLS: the app's historical 1-cell token
// shape. A defined product default for a defined case — not a fabricated
// fallback value.
import { CELL_SIZE } from '../../config/mapConfig';

// The size ladder, exactly as the books state it (cells per edge).
export const SIZE_CELL_SPANS = {
    tiny: 0.5,
    small: 1,
    medium: 1,
    large: 2,
    huge: 3,
    gargantuan: 4,
};

// The documented default for a token whose size the app cannot know.
export const UNKNOWN_SIZE_SPAN_CELLS = 1;

// The shared 1-cell token disc radius (SVG units in 2D, world units in 3D —
// the two surfaces are 1:1). Consumers: PlacedItems.jsx creature discs,
// TokenStatusIndicators.jsx ring/chip anchors, map3dScene.js token bodies.
export const TOKEN_DISC_RADIUS = 20;

// The creature-row types whose footprint follows the size ladder (the same
// registry tokenStackOffsets exports for the chip layer — one reading).
const CREATURE_ROW_TYPES = new Set(['monster', 'npc']);

// Trailing duplicate-number suffix ("Goblin 2" → "Goblin") — the exact idiom
// Map.jsx handleViewStats/monsterFound already use to associate a token with
// its bestiary entry.
const TRAILING_NUMBER = /\s+\d+$/;

/**
 * The bestiary size string for a token name, or null when the name matches no
 * monster. Case-insensitive both sides (the handleViewStats precedent), and
 * tolerant of the duplicate-number suffix deploy stamps ("Goblin 3").
 */
export function resolveMonsterSize(name, monsters) {
    if (typeof name !== 'string' || name.trim() === '' || !Array.isArray(monsters)) return null;
    const baseName = name.replace(TRAILING_NUMBER, '').trim().toLowerCase();
    if (baseName === '') return null;
    const monster = monsters.find(m =>
        m && typeof m.name === 'string' && m.name.trim().toLowerCase() === baseName);
    return monster && typeof monster.size === 'string' ? monster.size : null;
}

/**
 * Cells-per-edge for a bestiary size string. Case-normalised ("large" ==
 * "Large"); multi-size strings ("Medium or Small" — the template rows in
 * monsters.json) resolve to the LARGEST listed span, deterministically. An
 * unrecognised string is the unknown case → UNKNOWN_SIZE_SPAN_CELLS.
 */
export function spanFromSizeString(size) {
    if (typeof size !== 'string') return UNKNOWN_SIZE_SPAN_CELLS;
    const words = size.toLowerCase().split(/[^a-z]+/).filter(Boolean);
    let span = null;
    for (const word of words) {
        const candidate = SIZE_CELL_SPANS[word];
        if (candidate !== undefined && (span === null || candidate > span)) span = candidate;
    }
    return span === null ? UNKNOWN_SIZE_SPAN_CELLS : span;
}

/**
 * THE footprint rule: cells per edge for a placed token's avatar. Only
 * npc/monster rows have creature sizes; every other row type and every
 * bestiary miss answer UNKNOWN_SIZE_SPAN_CELLS. Never returns undefined.
 */
export function tokenSpanCells(item, monsters) {
    if (!item || !CREATURE_ROW_TYPES.has(item.type)) return UNKNOWN_SIZE_SPAN_CELLS;
    return spanFromSizeString(resolveMonsterSize(item.name, monsters));
}

/**
 * The disc-centre offset from the anchor cell's centre, in px/world units.
 * The avatar's footprint box is anchored AT the token's cell extending
 * right/down (the wide-prop idiom: x = gridX × CELL_SIZE), so a span-s disc
 * centres at (s-1)/2 cells past the anchor centre. span 1 → 0: every 1-cell
 * token stays byte-identical. span 0.5 → the centre sits in the cell's
 * top-left quadrant half.
 */
export function tokenAnchorOffsetPx(span) {
    return (span - 1) * CELL_SIZE / 2;
}
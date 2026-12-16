// @maintained-by-ai 2026-12-16
// Per-origin census line for the settlement 3D header — the map3dCensus.js
// law applied to the settlement doc: counts derive from the SAME predicates
// the scene's build dispatch applies, so the header chip never counts a row
// the viewer cannot see:
//   buildings → _buildBuildings (players NEVER see visible === false rows —
//               the 2D hidden-building law; the GM sees them dimmed, so the
//               GM total includes them)
//   roads     → straight doc count (roads carry no visibility law)
//   players   → always visible (the players[] lane has no hidden state)
//   npcs / monsters → placedItems creature rows (CREATURE_ITEM_TYPES) with
//               the same hidden-row gate as buildings
// The GM (isLocalhost) short-circuits every hidden gate, so GM lines keep
// the full doc counts. An all-zero doc reads one honest empty face instead
// of a zero-row string (the NOTHING_REVEALED precedent, settlement wording).
import { CREATURE_ITEM_TYPES } from '../../../services/maps/tokenStackOffsets.js';

const plural = (count, noun) => `${count} ${count === 1 ? noun : `${noun}s`}`;

export const EMPTY_SETTLEMENT_LINE = 'Empty settlement';

export function censusCounts({ buildings, roads, players, placedItems, isLocalhost }) {
    const rows = buildings || [];
    const items = (placedItems || []).filter((i) => CREATURE_ITEM_TYPES.includes(i.type));
    const live = (row) => isLocalhost || row.visible !== false;
    return {
        buildings: rows.filter(live).length,
        roads: (roads || []).length,
        players: (players || []).length,
        npcs: items.filter((i) => i.type === 'npc' && live(i)).length,
        monsters: items.filter((i) => i.type === 'monster' && live(i)).length,
    };
}

export function buildCensusLine(data) {
    const c = censusCounts(data);
    if (!c.buildings && !c.roads && !c.players && !c.npcs && !c.monsters) {
        return EMPTY_SETTLEMENT_LINE;
    }
    return [
        plural(c.buildings, 'building'),
        plural(c.roads, 'road'),
        plural(c.players, 'player'),
        plural(c.npcs, 'npc'),
        plural(c.monsters, 'monster'),
    ].join(' · ');
}

import { getMonsterData } from '../npcs/monsterUtils.js';
import { speedModeToFeet } from '../combat/turnState.js';
import {
    shipSceneArt, isShipDeckCellAt, shipFittingCells, shipWaterSpawnRing, SHIP_ART_BOUNDS,
} from './shipDeckLayout.js';

/**
 * Monster-token placement for battle maps (extracted VERBATIM from
 * hooks/useEncounterGeneration.js by the encounter-playtest lane, 2026-11-25,
 * so the travel-event staging and the Encounter Builder playtest share ONE
 * placement rule instead of a second copy). Polar random ring 6–12 cells from
 * the grid centre — the enemy spawn ring the staging cover layout flanks.
 */
export function generateMonsterPlacements(monsters, gridSize) {
    const center = Math.floor(gridSize / 2);
    const items = [];
    let idCounter = 0;
    const occupied = new Set();

    for (const group of monsters) {
        for (let i = 0; i < group.qty; i++) {
            let attempts = 0;
            let gx, gy, key;
            do {
                const angle = Math.random() * Math.PI * 2;
                const distance = 6 + Math.random() * 6;
                gx = Math.round(center + Math.cos(angle) * distance);
                gy = Math.round(center + Math.sin(angle) * distance);
                gx = Math.max(1, Math.min(gridSize - 2, gx));
                gy = Math.max(1, Math.min(gridSize - 2, gy));
                key = `${gx},${gy}`;
                attempts++;
            } while (occupied.has(key) && attempts < 20);

            occupied.add(key);
            items.push({
                id: `enc-monster-${idCounter++}`,
                type: 'npc',
                name: group.name,
                gridX: gx,
                gridY: gy,
                visible: true,
            });
        }
    }

    return items;
}

// ── Ship-deck zone placement (underwater-encounters Phase 3) ──────────────
//
// The ship-deck board is a hull in the middle of water: the SAME monster roster
// splits by capability — a SWIMMER (bestiary speed.swim > 0, the exact read the
// underwater movement Rule A already uses) fights from the water RING around
// the hull (kraken, sharks, merrows — the sea-attack fantasy), a non-swimmer
// BOARDS the deck (pirates, ogres). The rule is the swim SPEED, not the
// `underwater` environment: the app's own bestiary lists Pirate/Pirate Captain
// as underwater-dwelling (they board — swim 0) while kraken/sharks carry no
// underwater environment (they swim). One capability read, one source
// (speedModeToFeet, shared with turnState).

/** Free-cell gate: boarders need a clear DECK cell (hull curve, no fitting,
 *  not occupied); swimmers need a clear cell in the water SPAWN RING (the band
 *  hugging the hull — they attack the ship, so they surface beside it). */
function shipDeckCellIsFree(boardX, boardY, group, ctx) {
    if (boardX < 1 || boardX > ctx.gridSize - 2 || boardY < 1 || boardY > ctx.gridSize - 2) return false;
    if (ctx.occupied.has(`${boardX},${boardY}`)) return false;
    const onDeck = isShipDeckCellAt(boardX, boardY, ctx.sceneArt);
    if (group.swimmer) return ctx.ring.has(`${boardX},${boardY}`);
    if (!onDeck) return false;
    const localX = boardX - ctx.sceneArt.gridX + SHIP_ART_BOUNDS.minX;
    const localY = boardY - ctx.sceneArt.gridY + SHIP_ART_BOUNDS.minY;
    return !ctx.fittings.has(`${localX},${localY}`);
}

/**
 * Pure zone placement: `groups` are { name, qty, swimmer } — the swimmer flag
 * is resolved by the caller (resolveShipDeckSwimmers). Mirrors the biome
 * lane's bounded-attempts idiom (the last sample is placed when the budget
 * runs out — token stacking handles any pathological crowding, and the zones
 * are large enough that exhaustion is unreachable in practice).
 */
export function generateShipDeckMonsterPlacements(groups, { sceneArt, gridSize, occupied = new Set() }) {
    const ctx = {
        sceneArt, gridSize, occupied,
        fittings: shipFittingCells(),
        ring: shipWaterSpawnRing(sceneArt, gridSize),
    };
    const items = [];
    let idCounter = 0;
    for (const group of groups) {
        for (let i = 0; i < group.qty; i += 1) {
            let gx = 1;
            let gy = 1;
            let attempts = 0;
            do {
                gx = Math.floor(Math.random() * (gridSize - 2)) + 1;
                gy = Math.floor(Math.random() * (gridSize - 2)) + 1;
                attempts += 1;
            } while (!shipDeckCellIsFree(gx, gy, group, ctx) && attempts < 40);
            occupied.add(`${gx},${gy}`);
            items.push({
                id: `enc-monster-${idCounter++}`,
                type: 'npc',
                name: group.name,
                gridX: gx,
                gridY: gy,
                visible: true,
            });
        }
    }
    return items;
}

/** Bestiary swim-capability per unique name: swimmer ⇔ speedModeToFeet(swim)
 *  resolves. A name the bestiary misses (a custom monster) defaults to the
 *  DECK (boarder) with one loud log — placement refuses to guess silently. */
async function resolveShipDeckSwimmers(names) {
    const unique = [...new Set(names)];
    const rows = await Promise.all(unique.map((name) => getMonsterData(name, null)));
    const swimmers = new Map();
    unique.forEach((name, i) => {
        const row = rows[i];
        if (!row) {
            console.error(`[monsterTokenPlacement] no bestiary row for "${name}" — the ship-deck zone defaults it to the deck (boarder).`);
            swimmers.set(name, false);
            return;
        }
        swimmers.set(name, speedModeToFeet(row.speed?.swim) !== null);
    });
    return swimmers;
}

/**
 * The ship-deck spawn lane (mintScene calls this instead of appending the
 * caller's rows): group the token rows by name, resolve each group's swim
 * capability, and zone-place the roster on the gridSize board around the
 * sceneArt hull. `playerRows` seed the occupied set so no boarder spawns on
 * the party's deck cells.
 */
export async function placeShipDeckMonsters(monsterRows, gridSize, playerRows = []) {
    if (!Array.isArray(monsterRows) || monsterRows.length === 0) return [];
    const groups = new Map();
    for (const row of monsterRows) {
        const entry = groups.get(row.name) || { name: row.name, qty: 0 };
        entry.qty += 1;
        groups.set(row.name, entry);
    }
    const swimmers = await resolveShipDeckSwimmers([...groups.keys()]);
    const occupied = new Set(playerRows.map((p) => `${p.gridX},${p.gridY}`));
    return generateShipDeckMonsterPlacements(
        [...groups.values()].map((g) => ({ ...g, swimmer: swimmers.get(g.name) })),
        { sceneArt: shipSceneArt(gridSize), gridSize, occupied },
    );
}

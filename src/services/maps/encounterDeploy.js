// Encounter deploy planner (encounter-map-bindings Phase 3) — PURE helpers,
// zero I/O. The indoor drop lane (hooks/useMapDrops.js) turns a saved
// encounter's roster into individually-placeable monster token rows stamped
// `fromEncounter` (the schema field the AI dressMap token lane already uses),
// clustered on FREE cells around the drop cell. Every refusal is a loud throw:
// the caller toasts the message and writes NOTHING (no-fallback law — never a
// silent partial deploy).
import utils from '../ui/utils.js';
import { findNearestValid } from './reachability.js';

// ONE armed predicate for the whole feature: a creature token (npc/monster)
// carrying a non-empty `fromEncounter` stamp. The GM armed badge
// (PlacedItems.jsx), the context menu's Start Encounter row + set-delete
// routing (ItemContextMenu.jsx) and the token-action hook
// (useEncounterTokenActions.js) all gate on THIS — no second reading of the
// stamp anywhere.
export function isEncounterArmed(item) {
    if (!item) return false;
    if (item.type !== 'npc' && item.type !== 'monster') return false;
    return typeof item.fromEncounter === 'string' && item.fromEncounter.trim() !== '';
}

// Unique display name against the tokens already on the map (getNextUnique-
// MonsterName spirit, encounterToInitiative.js): the base name while it is
// free, then " 2", " 3"… past the highest existing numbered sibling.
function uniqueTokenName(baseName, takenNames) {
    if (!takenNames.has(baseName)) return baseName;
    const escaped = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const numberedPattern = new RegExp(`^${escaped} (\\d+)$`);
    let maxNum = 0;
    for (const name of takenNames) {
        const match = name.match(numberedPattern);
        if (match) maxNum = Math.max(maxNum, parseInt(match[1], 10));
    }
    return `${baseName} ${Math.max(maxNum + 1, 2)}`;
}

// Validate-first roster normalization: every row must name a monster; `qty`
// counts the units (absent/null = 1, the EB label idiom `m.qty || 1`'s
// canonical meaning — an explicit qty must be a positive integer, anything
// else is a corrupt saved row and refuses the WHOLE deploy loudly). Returns
// the normalized { name, qty } list; one read, validated once.
function normalizeRoster(roster, encounterName) {
    const units = [];
    for (const entry of roster) {
        if (!entry || typeof entry.name !== 'string' || entry.name.trim() === '') {
            console.error('[encounterDeploy] refused — roster row without a monster name:', entry);
            throw new Error(`Encounter deploy refused — "${encounterName}" has a roster row without a name`);
        }
        const qty = entry.qty === undefined || entry.qty === null ? 1 : entry.qty;
        if (!Number.isInteger(qty) || qty < 1) {
            console.error('[encounterDeploy] refused — roster row carries an invalid qty:', entry);
            throw new Error(`Encounter deploy refused — "${encounterName}" has a roster row with an invalid quantity`);
        }
        units.push({ name: entry.name, qty });
    }
    return units;
}

// Validate-first (no-fallback law): a malformed ask refuses loudly with zero
// rows out — every guard below console.errors + throws. Hoisted out of the
// builder to keep it under the complexity cap (one verdict per guard).
function validateDeployArgs({ encounterName, roster, existingTokens, gridX, gridY, gridSize }) {
    if (typeof encounterName !== 'string' || encounterName.trim() === '') {
        console.error('[encounterDeploy] refused — encounterName must be a non-empty string');
        throw new Error('Encounter deploy refused — the encounter name is required');
    }
    if (!Array.isArray(roster) || roster.length === 0) {
        console.error('[encounterDeploy] refused — the saved encounter carries no monster roster');
        throw new Error(`Encounter deploy refused — "${encounterName}" has no monster roster`);
    }
    if (!Array.isArray(existingTokens)) {
        console.error('[encounterDeploy] refused — existingTokens must be the placedItems array');
        throw new Error('Encounter deploy refused — the map tokens are unavailable');
    }
    if (!Number.isInteger(gridSize) || gridSize < 1) {
        console.error('[encounterDeploy] refused — gridSize must be a positive integer, got', gridSize);
        throw new Error('Encounter deploy refused — the board size is unavailable');
    }
    if (!Number.isFinite(gridX) || !Number.isFinite(gridY)
        || gridX < 0 || gridY < 0 || gridX > gridSize - 1 || gridY > gridSize - 1) {
        console.error(`[encounterDeploy] refused — drop cell (${gridX}, ${gridY}) is outside the ${gridSize}×${gridSize} board`);
        throw new Error('Encounter deploy refused — the drop cell is off the board');
    }
}

/**
 * Builds the placedItems rows for deploying `roster` (a saved encounter's
 * `selectedMonsters`) at the drop cell. One row per roster UNIT (3 goblins →
 * 3 rows), names unique against `existingTokens`, cells clustered on the
 * nearest free cells around (gridX, gridY) — BFS via the shared
 * findNearestValid, bounded by the gridSize×gridSize board, walls deliberately
 * NOT consulted (walls are a separate lane; this is cells only).
 *
 * Returns the rows (id/type/name/gridX/gridY/visible/fromEncounter) or throws
 * a loud honest Error — the caller NEVER receives a partial set.
 */
export function buildEncounterTokenRows({ roster, existingTokens, gridX, gridY, gridSize, encounterName }) {
    validateDeployArgs({ encounterName, roster, existingTokens, gridX, gridY, gridSize });
    const units = normalizeRoster(roster, encounterName);

    // Seed the taken-name + occupied-cell sets from what the map already
    // holds (names from any named row; cells from every row's anchor — the
    // nearest-free search then treats all of them as unavailable).
    const takenNames = new Set();
    const occupied = new Set();
    for (const row of existingTokens) {
        if (typeof row.name === 'string' && row.name !== '') takenNames.add(row.name);
        if (Number.isFinite(row.gridX) && Number.isFinite(row.gridY)) occupied.add(`${row.gridX},${row.gridY}`);
    }

    const totalUnits = units.reduce((sum, unit) => sum + unit.qty, 0);
    const rows = [];
    for (const unit of units) {
        for (let n = 0; n < unit.qty; n++) {
            const name = uniqueTokenName(unit.name, takenNames);
            takenNames.add(name);
            const cell = findNearestValid(gridX, gridY, (x, y) => !occupied.has(`${x},${y}`), gridSize);
            if (!cell) {
                // Pluralization follows the sibling mapLoadNotice idiom
                // (`${count} token${count === 1 ? '' : 's'}`).
                const totalLabel = `${totalUnits} token${totalUnits === 1 ? '' : 's'}`;
                console.error(`[encounterDeploy] refused — the ${gridSize}×${gridSize} board has no free cell for all ${totalLabel} of "${encounterName}"`);
                throw new Error(`Encounter deploy refused — the board cannot host ${totalLabel}; free some cells or deploy somewhere else`);
            }
            occupied.add(`${cell.x},${cell.y}`);
            rows.push({
                id: utils.safeUuid(),
                type: 'monster',
                name,
                gridX: cell.x,
                gridY: cell.y,
                visible: true,
                fromEncounter: encounterName,
            });
        }
    }
    return rows;
}
import {
    addMonstersToInitiative,
    hasMonsterVariant,
    normalizeMonsterSeries,
    getNextUniqueMonsterName,
} from './encounterToInitiative.js';
import { loadCombatSummary } from './combatData.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import * as mapsService from '../maps/mapsService.js';
import { buildSpawnTokenRows, renumberSeriesToken } from '../maps/spawnTokenPlacement.js';

// The item-qty-gate family's whole-number check — mirrored locally from
// PartyInventory.jsx's isWholeQuantity (module-scoped there, not exported; that
// file is the read-only precedent for this lane — same mirror rationale as
// WizardStepInventory.jsx / QuickMonsterSpawn.jsx). Whole integer ≥ 1, or not
// a quantity.
function isWholeQuantity(value) {
    const qty = Number(value);
    return Number.isInteger(qty) && qty >= 1;
}

// Quick mob spawn (roadmap Item 4, 2026-11-19): the tracker's "+ Monster"
// picker spawns N initiative-ready cards of ONE published monster through the
// SAME encounter-expansion lane the Encounter Builder's Join rides —
// addMonstersToInitiative owns quantity expansion, numbering continuation
// (Goblin 3/4 after Goblin 1/2), initiative rolls + sorting, the strict
// read → ack-gated board write, cache publish, pending-OA drop and the
// `initiative-rolled` dispatch. This service adds only the roster disclosure
// row, in the exact EB `joined` log shape (`type:'encounter'` +
// `action:'joined'` + encounterName + `N× Name` labels) so the Log renderer
// (LogEncounterEntry.jsx) needs no new type.
//
// npcs.json invariant (AGENTS.md): a spawn NEVER writes an NPC row — the
// monster arrives with its real bestiary stat block via the join lane, the
// same way an Encounter Builder join delivers it.
//
// Post-ack logging law (bug-eb-join-swallowed-network-fail-phantom-row): a
// rejected write throws with zero log rows, so the caller's failure toast can
// never diverge from the durable log. Torn-window law (bugs-quick-spawn-
// encounter-joined-row-lost-mid-ack-window + preack-tear-board-commits-with-
// zero-log-rows): the joined row is HANDED TO the join lane, which rides it as
// the board write's `{ logEntries }` companion — the server commits board and
// audit trio in one synchronous tick, so no tab reload, whenever it lands,
// can split the `Encounter Joined` row from the board it audits.
//
// Opt-in map-token stamp (2026-11-20 CCC backlog): tokenless quick-spawns
// degrade the monster's range/cover lane to leniency, so the picker may ask
// for a `placedItems` token per spawn (`options.placeToken`). OFF keeps the
// exact historical flow: ONE board read (the join's own strict read) and zero
// map requests. ON adds a pre-read to derive the EXACT board names the join
// lane is about to mint (predictSpawnedNames mirrors its numbering helpers),
// then stamps them party-relative onto the ACTIVE indoor map through the GM
// map-document PUT lane (open map tabs live-update on the existing SSE). A
// stamp failure never falsifies the committed board join — it logs loudly.

export const QUICK_SPAWN_ENCOUNTER_NAME = 'Quick spawn';

/**
 * Mirror of addMonstersToInitiative's naming law over a board carrying exactly
 * `boardCreatures` (name/type rows): needsNumbering gate, the series-renumber
 * of a plain row, then one getNextUniqueMonsterName draw per instance. Reusing
 * the join lane's OWN helpers is what guarantees the token names equal the
 * board names the spawn will mint.
 *
 * Module-private by design: quickSpawnMonster's opt-in stamp lane below is its
 * ONLY caller — the export was a test-only seam (dead-export filing, resolved
 * 2026-12-14). The mirror law (including the player-name guard face) is pinned
 * through that production surface in quickMonsterSpawn.test.js — do NOT
 * re-export this as a test seam.
 */
function predictSpawnedNames(baseName, count, boardCreatures) {
    const creatures = (boardCreatures || []).map(c => ({ name: c.name, type: c.type }));
    const needsNumbering = count > 1 || hasMonsterVariant(baseName, creatures);
    normalizeMonsterSeries(baseName, creatures);
    const names = [];
    for (let i = 0; i < count; i++) {
        const name = needsNumbering ? getNextUniqueMonsterName(baseName, creatures) : baseName;
        creatures.push({ name, type: 'npc' });
        names.push(name);
    }
    return names;
}

async function stampSpawnTokens({ campaignName, baseName, spawnedNames, combatSummary }) {
    const activeMapName = getRuntimeValue('__map__', 'activeMapName');
    if (!activeMapName || spawnedNames.length === 0) return;
    const mapDoc = await mapsService.loadMapData(campaignName, activeMapName);
    if (!mapDoc) {
        throw new Error(`quick-spawn token stamp: active map "${activeMapName}" could not be loaded`);
    }
    if (mapDoc.type !== 'indoor') {
        console.error(`[quickMonsterSpawn] token stamp skipped — map "${activeMapName}" is ${mapDoc.type || 'untyped'}; `
            + 'placedItems tokens only exist on indoor grid maps.');
        return;
    }
    const placedItems = (mapDoc.placedItems || []).map(item => ({ ...item }));
    const boardNames = combatSummary.creatures.map(c => c.name);
    const renamed = renumberSeriesToken(placedItems, boardNames, baseName);
    const rows = buildSpawnTokenRows({ ...mapDoc, placedItems }, spawnedNames);
    if (rows.length === 0 && !renamed) return;
    if (rows.length < spawnedNames.length) {
        console.error(`[quickMonsterSpawn] no free cell within scan range of the party — `
            + `${spawnedNames.length - rows.length} of ${spawnedNames.length} token(s) not placed.`);
    }
    await mapsService.saveMapData(campaignName, activeMapName, { ...mapDoc, placedItems: [...placedItems, ...rows] });
}

export async function quickSpawnMonster(monster, qty, characters, campaignName, options = {}) {
    // Honest-refusal belt (item-qty-gate family, the A1 idiom — the picker's
    // CTA gate and handleQuickSpawnMonster's guard are the upstream faces):
    // the retired `Math.max(1, parseInt(qty, 10) || 1)` must never fabricate a
    // count into addMonstersToInitiative. The guard runs BEFORE any read, join
    // or write — a refusal produces zero traffic.
    if (!isWholeQuantity(qty)) {
        console.error(`[quickMonsterSpawn] refusing spawn — qty must be a whole number ≥ 1, got ${JSON.stringify(qty)}`);
        throw new Error(`quickSpawnMonster: qty must be a whole number ≥ 1 (got ${JSON.stringify(qty)})`);
    }
    // Number() is a coercion of the VALIDATED draft (ItemQtyCell idiom) — the
    // join payload is never the raw string, never a fabricated fallback.
    const count = Number(qty);
    const placeToken = Boolean(options.placeToken);
    // Opt-in lane only: the pre-read boards the names the join is about to
    // mint. Option OFF performs byte-identical historical traffic.
    const boardBefore = placeToken ? await loadCombatSummary(campaignName) : null;
    const combatSummary = await addMonstersToInitiative(
        [{ ...monster, qty: count }], characters, campaignName,
        {
            type: 'encounter',
            action: 'joined',
            encounterName: QUICK_SPAWN_ENCOUNTER_NAME,
            monsters: [`${count}x ${monster.name}`],
        });
    if (placeToken) {
        const expected = predictSpawnedNames(monster.name, count, boardBefore?.creatures || []);
        const landed = expected.filter(name => combatSummary.creatures.some(c => c.name === name));
        if (landed.length !== expected.length) {
            console.error('[quickMonsterSpawn] token stamp skipped — another tab reshaped the '
                + `${monster.name} series between the pre-read and the join (expected ${expected.join(', ')}).`);
        }
        await stampSpawnTokens({ campaignName, baseName: monster.name, spawnedNames: landed, combatSummary })
            .catch((e) => { console.error('[quickMonsterSpawn] map token stamp failed:', e); });
    }
    return combatSummary;
}

import { useCallback } from 'react';
import * as mapsService from '../../../services/maps/mapsService.js';
import { hexKey } from '../../../services/maps/hexMapUtils.js';
import { generateOutdoorEncounter, generateShipDeckEncounter } from '../../../services/encounters/outdoorEncounterGenerator.js';
import { SHIP_DECK_GRID } from '../../../services/encounters/shipDeckLayout.js';
import { buildEncounterMapDisplayName } from '../../../services/encounters/encounterMapNaming.js';
import { stageEventEncounterMap } from '../../../services/encounters/encounterStagingService.js';
import { generateMonsterPlacements, placeShipDeckMonsters } from '../../../services/encounters/monsterTokenPlacement.js';
import useMintEncounterConfirm from './useMintEncounterConfirm.js';

// The mint body, extracted from handleStartEncounter to keep the callback under
// the complexity ceiling (the water-mode discriminator pushed it over). Pure
// sequencing of the two spawn lanes: accepted travel events stage the shared
// staging map; the manual party-marker door keeps the per-encounter arena lane.
async function mintScene({ campaignName, mapName, parentDisplayName, terrainType, marchingOrder, onEncounterCreated, sceneKind, col, row, extraPlacedItems, eventTitle }) {
    // A real-sized ship deck needs a real-sized board (owner 2026-12-31:
    // the 30x30 board made the ship read tiny); every other scene keeps the
    // standard encounter grid.
    const grid = sceneKind === 'shipDeck' ? SHIP_DECK_GRID : 30;
    const encounterData = sceneKind === 'shipDeck'
        ? generateShipDeckEncounter(grid, marchingOrder, col, row)
        : generateOutdoorEncounter(terrainType, grid, marchingOrder, col, row);

    try {
        // Ship-deck zone placement (Phase 3): the callers place monster rows on
        // the standard 30-grid ring — coords that mean nothing on the 50x50
        // deck board. HERE (the one seam where the scene kind is known) the
        // scene lane owns placement: swimmers spawn in the water ring around
        // the hull, boarders on the deck. Every other scene keeps the
        // caller's rows as-is.
        const monsterItems = sceneKind === 'shipDeck'
            ? await placeShipDeckMonsters(extraPlacedItems, grid, encounterData.players)
            : extraPlacedItems;

        if (eventTitle) {
            // Accepted travel event (backlog 2026-10-26 run E): reuse the
            // campaign's single staging map instead of spawning a
            // per-event arena — the write wipes the previous placed items
            // and seeds a fresh randomized 1/2 + 3/4 + full cover layout
            // around the combatant spawn zone. Ship-deck staging carries the
            // sceneArt hull and SKIPS the random cover layout: the fittings
            // are sprite art (object cover for them is Phase 5), and random
            // barrels/doors would double-render on the deck or float on the
            // water ring.
            const { label } = await stageEventEncounterMap({
                campaignName,
                terrainType,
                sceneKind,
                col,
                row,
                gridSize: grid,
                decorItems: encounterData.placedItems,
                monsterItems,
                players: encounterData.players,
                bgFill: encounterData.bgFill,
                sceneArt: sceneKind === 'shipDeck' ? encounterData.sceneArt : undefined,
                coverLayout: sceneKind !== 'shipDeck',
            });
            if (onEncounterCreated) {
                onEncounterCreated(label);
            }
            return label;
        }

        // Manual party-marker spawn keeps the per-encounter arena lane.
        // Readable display label ("Test Map - Ambush from the Brush at (5,5)")
        // — shared with the auto-encounter log copy so the Maps list and the
        // log name the arena identically (backlog 2026-10-25 pm). The parent's
        // AUTHORED displayName wins verbatim when the caller knows it, so a
        // map like "QA Hex 2" is never re-title-cased into "Qa Hex 2"
        // (backlog 2026-10-25 eve). The server still slugs this into the
        // on-disk fileName unchanged in kind.
        const encounterName = buildEncounterMapDisplayName({ parentMapName: mapName, col, row, eventTitle, parentDisplayName });

        // Re-mint on an occupied hex: the create lane refuses duplicate names
        // with a 400 by contract (maps.js create gate), so the door REUSES the
        // existing arena instead of colliding (owner 2026-12-31: water
        // Start Encounter 400'd on Frostfall's already-minted hex). Opening the
        // old arena is the honest answer — deleting/renaming it is GM work.
        // The probe is the QUIET mapExists lane (a 404 here is the normal
        // "no arena yet" answer — bug-mint-probe-expected-404-logs-console-error).
        const exists = await mapsService.mapExists(campaignName, encounterName);
        if (exists) {
            if (onEncounterCreated) {
                onEncounterCreated(encounterName);
            }
            return encounterName;
        }

        if (monsterItems.length > 0) {
            encounterData.placedItems = [...encounterData.placedItems, ...monsterItems];
        }

        const result = await mapsService.createMap(campaignName, encounterName, {
            type: 'indoor',
            gridSize: grid,
            placedItems: encounterData.placedItems,
            players: encounterData.players,
            fog: [],
            walls: [],
            parentTerrain: terrainType,
            parentHex: { col, row },
            sceneKind,
            bgFill: encounterData.bgFill,
        });

        if (!result?.alreadyExists) {
            // The PUT route persists the body verbatim, so the authored
            // display metadata must ride IN the save payload or the label
            // created above is wiped and the Maps list falls back to the
            // raw kebab slug (2026-10-25 backlog).
            await mapsService.saveMapData(campaignName, encounterName, {
                ...encounterData,
                displayName: encounterName,
                name: mapsService.toKebabCase(encounterName),
            });
        }

        if (onEncounterCreated) {
            onEncounterCreated(encounterName);
        }

        return encounterName;
    } catch (err) {
        console.error('[handleStartEncounter] FAILED:', err);
        return null;
    }
}

function useEncounterGeneration({
    campaignName,
    mapName,
    terrain,
    marchingOrder,
    boat,
    onEncounterCreated,
    parentDisplayName,
}) {
    // Placement rule lives in services/encounters/monsterTokenPlacement.js
    // (shared verbatim with the playtest staging lane since 2026-11-25); the
    // hook keeps returning it so existing HexMap wiring/tests are unchanged.

    const handleStartEncounter = useCallback(async (col, row, extraPlacedItems = [], eventTitle = null, waterMode = null) => {
        const terrainType = terrain[hexKey(col, row)] || 'plains';
        // Underwater-encounters Phase 2: the scene-kind discriminator. A water
        // hex aboard a vessel is a SHIP-DECK encounter; a water hex on foot is
        // the underwater scene; every other hex is a plain biome. The manual
        // door cannot infer vessel-vs-swim from live travel state (owner
        // 2026-12-31: outside travel mode the boat flag does not exist), so the
        // confirm door lets the GM declare it (`waterMode`); while travel is
        // ACTIVE the live boat flag remains the source.
        const aboard = waterMode ? waterMode === 'boat' : Boolean(boat);
        const sceneKind = terrainType === 'water' ? (aboard ? 'shipDeck' : 'underwater') : 'biome';
        return mintScene({
            campaignName, mapName, parentDisplayName, terrainType, marchingOrder,
            onEncounterCreated, sceneKind, col, row, extraPlacedItems, eventTitle,
        });
    }, [campaignName, mapName, terrain, marchingOrder, boat, onEncounterCreated, parentDisplayName]);

    // The manual-door confirm tier (unified confirm family —
    // MintEncounterConfirm): the party-marker "Start Encounter" door ARMS this
    // pending descriptor instead of firing the bare mint; confirm runs the SAME
    // handleStartEncounter lane above and only then writes the one audit row;
    // cancel is inert. Composed HERE rather than as a second hook call in
    // HexMap — HexMap sits AT its statement/complexity ceiling (the
    // usePlacedEncounterActions hoist precedent).
    const mintConfirm = useMintEncounterConfirm({
        campaignName, mapName, parentDisplayName, mintEncounterMap: handleStartEncounter,
    });

    return { generateMonsterPlacements, handleStartEncounter, ...mintConfirm };
}

export default useEncounterGeneration;

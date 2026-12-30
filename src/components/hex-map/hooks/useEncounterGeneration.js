import { useCallback } from 'react';
import * as mapsService from '../../../services/maps/mapsService.js';
import { hexKey } from '../../../services/maps/hexMapUtils.js';
import { generateOutdoorEncounter } from '../../../services/encounters/outdoorEncounterGenerator.js';
import { buildEncounterMapDisplayName } from '../../../services/encounters/encounterMapNaming.js';
import { stageEventEncounterMap } from '../../../services/encounters/encounterStagingService.js';
import { generateMonsterPlacements } from '../../../services/encounters/monsterTokenPlacement.js';
import useMintEncounterConfirm from './useMintEncounterConfirm.js';

function useEncounterGeneration({
    campaignName,
    mapName,
    terrain,
    marchingOrder,
    onEncounterCreated,
    parentDisplayName,
}) {
    // Placement rule lives in services/encounters/monsterTokenPlacement.js
    // (shared verbatim with the playtest staging lane since 2026-11-25); the
    // hook keeps returning it so existing HexMap wiring/tests are unchanged.

    const handleStartEncounter = useCallback(async (col, row, extraPlacedItems = [], eventTitle = null) => {
        const terrainType = terrain[hexKey(col, row)] || 'plains';
        const grid = 30;
        const encounterData = generateOutdoorEncounter(terrainType, grid, marchingOrder, col, row);

        try {
            if (eventTitle) {
                // Accepted travel event (backlog 2026-10-26 run E): reuse the
                // campaign's single staging map instead of spawning a
                // per-event arena — the write wipes the previous placed items
                // and seeds a fresh randomized 1/2 + 3/4 + full cover layout
                // around the combatant spawn zone.
                const { label } = await stageEventEncounterMap({
                    campaignName,
                    terrainType,
                    col,
                    row,
                    gridSize: grid,
                    decorItems: encounterData.placedItems,
                    monsterItems: extraPlacedItems,
                    players: encounterData.players,
                    bgFill: encounterData.bgFill,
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

            if (extraPlacedItems.length > 0) {
                encounterData.placedItems = [...encounterData.placedItems, ...extraPlacedItems];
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
    }, [campaignName, mapName, terrain, marchingOrder, onEncounterCreated, parentDisplayName]);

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

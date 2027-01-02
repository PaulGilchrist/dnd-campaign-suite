// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useEncounterGeneration from './useEncounterGeneration.js';
import { createMap, saveMapData, mapExists } from '../../../services/maps/mapsService.js';
import { generateOutdoorEncounter, generateShipDeckEncounter } from '../../../services/encounters/outdoorEncounterGenerator.js';
import { stageEventEncounterMap } from '../../../services/encounters/encounterStagingService.js';
import { placeShipDeckMonsters } from '../../../services/encounters/monsterTokenPlacement.js';

// Use the REAL pure helpers (toKebabCase / formatMapName) so the display-name
// and slug assertions match production bytes; only the fetch transport is mocked.
// The re-mint probe rides mapExists (the quiet existence lane —
// bug-mint-probe-expected-404-logs-console-error), NOT loadMapData.
vi.mock('../../../services/maps/mapsService.js', async () => {
    const actual = await vi.importActual('../../../services/maps/mapsService.js');
    return { ...actual, createMap: vi.fn(), saveMapData: vi.fn(), mapExists: vi.fn().mockResolvedValue(false) };
});

vi.mock('../../../services/encounters/outdoorEncounterGenerator.js', () => ({
    generateOutdoorEncounter: vi.fn(),
    generateShipDeckEncounter: vi.fn(),
}));

// Phase 3: the ship-deck zone placement lane (monsterTokenPlacement) is a
// mocked seam HERE — its own behavioral owner is
// monsterTokenPlacement.ship-deck-zones.test.js; this file pins only the hook
// wiring (the scene lane calls it with the deck grid + the party's deck cells,
// and appends its rows). The BIOME lane's generateMonsterPlacements stays the
// REAL implementation (the comment above owns that rule's behavior).
vi.mock('../../../services/encounters/monsterTokenPlacement.js', async () => {
    const actual = await vi.importActual('../../../services/encounters/monsterTokenPlacement.js');
    return { ...actual, placeShipDeckMonsters: vi.fn() };
});

// Staging lane (backlog 2026-10-26 run E): the accepted-event branch defers
// entirely to encounterStagingService — that service's own test file owns
// create-once/reuse-wipe semantics, and encounterMapNaming.test.js owns the
// label-assembly matrix. This file pins only the HOOK seams: routing
// (eventTitle ⇒ staging, manual ⇒ per-encounter arena), argument forwarding,
// payload bytes, and failure handling. monsterTokenPlacement.js has no test
// file of its own, so the placement-rule leg below (generateMonsterPlacements
// is re-exported verbatim) is that rule's only behavioral owner.
vi.mock('../../../services/encounters/encounterStagingService.js', () => ({
    stageEventEncounterMap: vi.fn(async () => ({ label: 'Travel Encounter Stage', reused: false })),
}));

const TERRAIN = { '0,0': 'plains', '1,0': 'forest' };

const setup = ({
    mapName = 'test-map.json',
    terrain = TERRAIN,
    marchingOrder = ['Alice', 'Bob'],
    onEncounterCreated = vi.fn(),
    parentDisplayName = undefined,
    boat = undefined,
} = {}) => {
    generateOutdoorEncounter.mockReturnValue({
        placedItems: [],
        players: [],
        bgFill: '#7A9B6A',
    });
    createMap.mockResolvedValue({});
    saveMapData.mockResolvedValue({});
    stageEventEncounterMap.mockResolvedValue({ label: 'Travel Encounter Stage', reused: false });

    const { result } = renderHook(() =>
        useEncounterGeneration({
            campaignName: 'test-campaign',
            mapName,
            terrain,
            marchingOrder,
            boat,
            onEncounterCreated,
            parentDisplayName,
        })
    );
    return { result, onEncounterCreated };
};

function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

describe('useEncounterGeneration', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks keeps implementations: the reuse-lane test overrides
        // mapExists mid-file, so every test re-arms the "no arena yet"
        // default (clearAllMocks alone would leak the override forward).
        mapExists.mockResolvedValue(false);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('generateMonsterPlacements', () => {
        beforeEach(() => {
            vi.spyOn(Math, 'random').mockImplementation(seededRandom(42));
        });

        it('places one visible NPC per monster, uniquely identified, on distinct cells in a ring around the grid centre', () => {
            const { result } = setup();
            const items = result.current.generateMonsterPlacements(
                [
                    { name: 'Goblin', qty: 3 },
                    { name: 'Orc', qty: 2 },
                ],
                30
            );

            expect(items.filter((i) => i.name === 'Goblin')).toHaveLength(3);
            expect(items.filter((i) => i.name === 'Orc')).toHaveLength(2);
            expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
            expect(new Set(items.map((i) => `${i.gridX},${i.gridY}`)).size).toBe(items.length);

            for (const item of items) {
                expect(item.type).toBe('npc');
                expect(item.visible).toBe(true);
                expect(item.id).toMatch(/^enc-monster-\d+$/);
                expect(item.gridX).toBeGreaterThanOrEqual(1);
                expect(item.gridX).toBeLessThanOrEqual(28);
                expect(item.gridY).toBeGreaterThanOrEqual(1);
                expect(item.gridY).toBeLessThanOrEqual(28);
                // Spawn ring is 6-12 hexes from centre (15,15); allow ±1 for rounding.
                const dist = Math.hypot(item.gridX - 15, item.gridY - 15);
                expect(dist).toBeGreaterThanOrEqual(5);
                expect(dist).toBeLessThan(13);
            }

            expect(result.current.generateMonsterPlacements([], 30)).toEqual([]);
        });
    });

    describe('handleStartEncounter', () => {
        // One parameterized test pins the full manual-arena pipeline for BOTH
        // naming inputs the hook can receive: with no parentDisplayName the
        // slug-only path title-cases the parent map (proves the hook forwards
        // mapName), and an AUTHORED parentDisplayName wins verbatim (proves
        // the hook forwards parentDisplayName). The label-assembly rules
        // themselves are owned by encounterMapNaming.test.js; what is pinned
        // here is the hook's wiring and the exact map-document bytes.
        it.each([
            {
                desc: 'a slug-only parent title-cases into the label',
                props: { mapName: 'dungeon-exploration.json' },
                label: 'Dungeon Exploration - Encounter at (1,0)',
                slug: 'dungeon-exploration---encounter-at-10',
            },
            {
                desc: "the parent's AUTHORED displayName wins verbatim",
                props: { mapName: 'qa-hex-2.json', parentDisplayName: 'QA Hex 2' },
                label: 'QA Hex 2 - Encounter at (1,0)',
                slug: 'qa-hex-2---encounter-at-10',
            },
        ])('runs the manual arena pipeline end-to-end — $desc', async ({ props, label, slug }) => {
            const players = [
                { id: 'alice', name: 'Alice', gridX: 14, gridY: 14 },
                { id: 'bob', name: 'Bob', gridX: 15, gridY: 14 },
            ];
            const extras = [
                { id: 'extra-1', type: 'chest' },
                { id: 'extra-2', type: 'trap' },
            ];
            const { result, onEncounterCreated } = setup(props);
            generateOutdoorEncounter.mockReturnValue({
                placedItems: [{ id: 'item-1', type: 'bush' }],
                players,
                bgFill: '#2D5E37',
            });

            await result.current.handleStartEncounter(1, 0, extras);

            // Hex '1,0' is forest in the terrain table; the lookup result
            // drives both the generator and the map document's parentTerrain.
            expect(generateOutdoorEncounter).toHaveBeenCalledTimes(1);
            expect(generateOutdoorEncounter).toHaveBeenCalledWith('forest', 30, ['Alice', 'Bob'], 1, 0);

            // Caller extras append AFTER the generated decor; the createMap
            // document is pinned byte-for-byte.
            const mergedPlacedItems = [{ id: 'item-1', type: 'bush' }, ...extras];
            expect(createMap).toHaveBeenCalledTimes(1);
            expect(createMap).toHaveBeenCalledWith('test-campaign', label, {
                type: 'indoor',
                gridSize: 30,
                placedItems: mergedPlacedItems,
                players,
                fog: [],
                walls: [],
                parentTerrain: 'forest',
                parentHex: { col: 1, row: 0 },
                sceneKind: 'biome',
                bgFill: '#2D5E37',
            });
            // The PUT route persists the body verbatim, so the authored display
            // metadata must ride IN the save payload or the label is wiped and
            // the Maps list falls back to the raw slug.
            expect(saveMapData).toHaveBeenCalledTimes(1);
            expect(saveMapData).toHaveBeenCalledWith('test-campaign', label, {
                placedItems: mergedPlacedItems,
                players,
                bgFill: '#2D5E37',
                displayName: label,
                name: slug,
            });
            expect(onEncounterCreated).toHaveBeenCalledTimes(1);
            expect(onEncounterCreated).toHaveBeenCalledWith(label);
            // Manual (event-less) spawns never touch the shared staging lane.
            expect(stageEventEncounterMap).not.toHaveBeenCalled();
        });

        it('reuses an already-minted arena instead of colliding on the duplicate-name 400', async () => {
            // The create lane refuses duplicate names with a 400 by contract,
            // so the door pre-checks and REUSES (owner 2026-12-31: water
            // Start Encounter 400'd on Frostfall's already-minted hex).
            const { result, onEncounterCreated } = setup({ mapName: 'qa-hex-2.json', parentDisplayName: 'QA Hex 2' });
            generateOutdoorEncounter.mockReturnValue({ placedItems: [], players: [], bgFill: '#2D5E37' });
            mapExists.mockResolvedValue(true);

            const label = await result.current.handleStartEncounter(1, 0);

            expect(label).toBe('QA Hex 2 - Encounter at (1,0)');
            expect(createMap).not.toHaveBeenCalled();
            expect(saveMapData).not.toHaveBeenCalled();
            expect(onEncounterCreated).toHaveBeenCalledWith('QA Hex 2 - Encounter at (1,0)');
        });

        it('routes an event-titled spawn to the shared staging map with the exact roster — no per-event arena', async () => {
            const generated = {
                placedItems: [{ id: 'bush-0', type: 'bush', gridX: 3, gridY: 20, visible: true }],
                players: [{ id: 'alice', name: 'Alice', gridX: 14, gridY: 14 }],
                bgFill: '#7A9B6A',
            };
            const { result, onEncounterCreated } = setup();
            generateOutdoorEncounter.mockReturnValue(generated);
            const monsters = [{ id: 'enc-monster-0', type: 'npc', name: 'Wolf', gridX: 9, gridY: 15 }];

            const label = await result.current.handleStartEncounter(5, 5, monsters, 'Ambush from the Brush');

            // One staging write with THIS event's roster; the per-event
            // arena POST/PUT lane is never touched (AC1/AC2 routing).
            expect(stageEventEncounterMap).toHaveBeenCalledTimes(1);
            expect(stageEventEncounterMap).toHaveBeenCalledWith({
                campaignName: 'test-campaign',
                terrainType: 'plains',
                sceneKind: 'biome',
                col: 5,
                row: 5,
                gridSize: 30,
                decorItems: generated.placedItems,
                monsterItems: monsters,
                players: generated.players,
                bgFill: '#7A9B6A',
                // Phase 3: every staging call carries the cover-layout switch
                // (shipDeck skips it; biome/underwater keep it) and the
                // sceneArt slot (undefined off the ship-deck lane).
                sceneArt: undefined,
                coverLayout: true,
            });
            expect(createMap).not.toHaveBeenCalled();
            expect(saveMapData).not.toHaveBeenCalled();
            // Navigation + audit label carry the STABLE staging name — never
            // a "…- <Event> at (q,r)" orphan label. The hook returns whatever
            // label the staging service reports (create-once/reuse semantics
            // are pinned in encounterStagingService.test.js).
            expect(label).toBe('Travel Encounter Stage');
            expect(onEncounterCreated).toHaveBeenCalledWith('Travel Encounter Stage');
        });

        it('treats a missing hex key as plains terrain', async () => {
            const { result } = setup();

            await result.current.handleStartEncounter(5, 5);

            // '5,5' is absent from the terrain table — the lookup falls back to
            // plains, and that one value drives both the generator call and the
            // map document (whose payload shape is pinned byte-for-byte in the
            // manual-arena test above).
            expect(generateOutdoorEncounter).toHaveBeenCalledWith('plains', 30, ['Alice', 'Bob'], 5, 5);
        });

        it('skips saving but still notifies the caller when the map already exists', async () => {
            const { result, onEncounterCreated } = setup();
            createMap.mockResolvedValue({ alreadyExists: true });

            await result.current.handleStartEncounter(0, 0);

            expect(saveMapData).not.toHaveBeenCalled();
            expect(onEncounterCreated).toHaveBeenCalledWith('Test Map - Encounter at (0,0)');
        });

        it.each([
            { lane: 'createMap', args: [0, 0], message: 'Map create failed' },
            { lane: 'saveMapData', args: [0, 0], message: 'Map save failed' },
            { lane: 'stageEventEncounterMap', args: [0, 0, [], 'Ambush'], message: 'Staging save failed' },
        ])('resolves null, logs, and skips the callback when $lane rejects', async ({ lane, args, message }) => {
            const { result, onEncounterCreated } = setup();
            const laneMocks = { createMap, saveMapData, stageEventEncounterMap };
            laneMocks[lane].mockRejectedValue(new Error(message));
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            await expect(result.current.handleStartEncounter(...args)).resolves.toBeNull();

            expect(consoleSpy).toHaveBeenCalledWith(
                '[handleStartEncounter] FAILED:',
                expect.objectContaining({ message })
            );
            expect(onEncounterCreated).not.toHaveBeenCalled();
        });

        it('propagates a generator failure as a rejection — no map work, no callback, no swallowed log', async () => {
            // The generator call sits OUTSIDE the try, so a throw REJECTS the
            // promise instead of resolving null: the HexMap accept lane
            // (Promise.resolve(mapSpawn).catch, HexMap.jsx) relies on this
            // reject-vs-resolve-with-null distinction to log the accept itself.
            const { result, onEncounterCreated } = setup();
            generateOutdoorEncounter.mockImplementation(() => {
                throw new Error('Encounter generation failed');
            });

            await expect(result.current.handleStartEncounter(0, 0)).rejects.toThrow(
                'Encounter generation failed'
            );

            expect(createMap).not.toHaveBeenCalled();
            expect(saveMapData).not.toHaveBeenCalled();
            expect(onEncounterCreated).not.toHaveBeenCalled();
        });

        it('completes the map work without an onEncounterCreated callback', async () => {
            const { result } = setup({ onEncounterCreated: undefined });

            await expect(result.current.handleStartEncounter(0, 0)).resolves.toBe('Test Map - Encounter at (0,0)');

            expect(createMap).toHaveBeenCalledTimes(1);
            expect(saveMapData).toHaveBeenCalledTimes(1);
        });
    });

    // Underwater-encounters Phase 3 — the ship-deck spawn lane. The scene kind
    // is known ONLY at mintScene (the callers place rows on the 30-grid ring),
    // so the hook swaps in the zone placement HERE: swimmers → water ring,
    // boarders → deck, on the 50×50 board. The placement rule itself is owned
    // by monsterTokenPlacement.ship-deck-zones.test.js; these pins own the
    // wiring (grid, roster swap, sceneArt/cover staging args).
    describe('ship-deck lane (Phase 3)', () => {
        const WATER_TERRAIN = { '0,0': 'water' };
        // A FACTORY, not a shared constant: mintScene reassigns
        // encounterData.placedItems on the manual lane, and a shared object
        // would leak that mutation into later tests' assertions.
        const makeShipDeckData = () => ({
            placedItems: [],
            players: [{ id: 'alice', name: 'Alice', gridX: 22, gridY: 20 }],
            bgFill: '#356090',
            sceneKind: 'shipDeck',
            sceneArt: { image: '/images/maps/ship-sloop.png', gridX: 1, gridY: 17, cellsW: 47, cellsH: 15 },
        });
        const zoneRows = [
            { id: 'enc-monster-0', type: 'npc', name: 'Kraken', gridX: 44, gridY: 25, visible: true },
        ];
        let shipDeckData;

        beforeEach(() => {
            shipDeckData = makeShipDeckData();
            generateShipDeckEncounter.mockReturnValue(shipDeckData);
            placeShipDeckMonsters.mockResolvedValue(zoneRows);
        });

        it('a water hex aboard a vessel mints the 50×50 deck scene with the ZONE-placed roster', async () => {
            const { result, onEncounterCreated } = setup({ terrain: WATER_TERRAIN, boat: true });
            const callerRows = [{ id: 'x', type: 'npc', name: 'Kraken', gridX: 9, gridY: 9, visible: true }];
            // Captured BEFORE the call: the manual lane reassigns
            // encounterData.placedItems on the (shared) mock object.
            const expectedPlaced = [...shipDeckData.placedItems, ...zoneRows];

            const label = await result.current.handleStartEncounter(0, 0, callerRows);

            expect(generateShipDeckEncounter).toHaveBeenCalledWith(50, ['Alice', 'Bob'], 0, 0);
            // The scene lane owns placement: the caller's 30-grid rows are
            // replaced by the zone-placed rows, seeded with the party's cells.
            expect(placeShipDeckMonsters).toHaveBeenCalledWith(callerRows, 50, shipDeckData.players);
            const createBody = createMap.mock.calls[0][2];
            expect(createBody.sceneKind).toBe('shipDeck');
            expect(createBody.gridSize).toBe(50);
            expect(createBody.placedItems).toEqual(expectedPlaced);
            // The PUT body carries the full document — sceneArt included (the
            // sprite lane reads it off the map document).
            expect(saveMapData.mock.calls[0][2].sceneArt).toEqual(shipDeckData.sceneArt);
            expect(label).toBe('Test Map - Encounter at (0,0)');
            expect(onEncounterCreated).toHaveBeenCalledWith('Test Map - Encounter at (0,0)');
        });

        it('stages an event-titled ship-deck spawn with the sceneArt hull and NO random cover layout', async () => {
            const { result } = setup({ terrain: WATER_TERRAIN, boat: true });
            await result.current.handleStartEncounter(0, 0, zoneRows, 'Something Beneath');

            expect(stageEventEncounterMap).toHaveBeenCalledTimes(1);
            const call = stageEventEncounterMap.mock.calls[0][0];
            expect(call.sceneKind).toBe('shipDeck');
            expect(call.gridSize).toBe(50);
            expect(call.sceneArt).toEqual(shipDeckData.sceneArt);
            // The ship's fittings are sprite art; random barrels/doors would
            // double-render on the deck or float on the water ring.
            expect(call.coverLayout).toBe(false);
            expect(call.monsterItems).toEqual(zoneRows);
        });

        it('biome scenes keep the caller rows untouched and the random cover layout', async () => {
            const { result } = setup(); // plains hex, no vessel
            const callerRows = [{ id: 'w', type: 'npc', name: 'Wolf', gridX: 9, gridY: 15, visible: true }];

            await result.current.handleStartEncounter(5, 5, callerRows, 'Ambush from the Brush');

            expect(placeShipDeckMonsters).not.toHaveBeenCalled();
            const call = stageEventEncounterMap.mock.calls[0][0];
            expect(call.coverLayout).toBe(true);
            expect(call.sceneArt).toBeUndefined();
            expect(call.monsterItems).toBe(callerRows);
        });
    });

    // The manual-door mint-confirm tier (unified confirm family): the hook
    // composes useMintEncounterConfirm and exposes its members flat — the
    // party-marker "Start Encounter" door arms through them (HexMap sits AT
    // its statement ceiling, so the tier rides this hook's return). The tier's
    // behavior is owned by useMintEncounterConfirm.test.js; this pin locks the
    // composition seam (the surface HexMap destructures).
    describe('manual-door mint-confirm surface', () => {
        it('exposes the mint-confirm members the party-marker door arms through', () => {
            const { result } = setup();
            expect(result.current.pendingMint).toBe(null);
            expect(typeof result.current.requestMint).toBe('function');
            expect(typeof result.current.cancelMint).toBe('function');
            expect(typeof result.current.confirmMint).toBe('function');
        });
    });
});
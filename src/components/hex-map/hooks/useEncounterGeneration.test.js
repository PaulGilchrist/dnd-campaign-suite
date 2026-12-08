// @maintained-by-ai 2026-11-28
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useEncounterGeneration from './useEncounterGeneration.js';
import { createMap, saveMapData } from '../../../services/maps/mapsService.js';
import { generateOutdoorEncounter } from '../../../services/encounters/outdoorEncounterGenerator.js';
import { stageEventEncounterMap } from '../../../services/encounters/encounterStagingService.js';

// Use the REAL pure helpers (toKebabCase / formatMapName) so the display-name
// and slug assertions match production bytes; only the fetch transport is mocked.
vi.mock('../../../services/maps/mapsService.js', async () => {
    const actual = await vi.importActual('../../../services/maps/mapsService.js');
    return { ...actual, createMap: vi.fn(), saveMapData: vi.fn() };
});

vi.mock('../../../services/encounters/outdoorEncounterGenerator.js', () => ({
    generateOutdoorEncounter: vi.fn(),
}));

// Staging lane (backlog 2026-10-26 run E): the accepted-event branch defers
// entirely to encounterStagingService — that service's own test file owns
// create-once/reuse-wipe semantics, and encounterMapNaming.test.js owns the
// label-construction rules. This file pins only the HOOK seams: routing
// (eventTitle ⇒ staging, manual ⇒ per-encounter arena), argument forwarding,
// payload bytes, and failure handling. monsterTokenPlacement.js has no test
// file of its own, so the placement-rule leg below (generateMonsterPlacements
// is re-exported verbatim) is that rule's only behavioral owner.
vi.mock('../../../services/encounters/encounterStagingService.js', () => ({
    STAGING_MAP_NAME: 'Travel Encounter Stage',
    stageEventEncounterMap: vi.fn(async () => ({ label: 'Travel Encounter Stage', reused: false })),
}));

const TERRAIN = { '0,0': 'plains', '1,0': 'forest' };

const setup = ({
    mapName = 'test-map.json',
    terrain = TERRAIN,
    marchingOrder = ['Alice', 'Bob'],
    onEncounterCreated = vi.fn(),
    parentDisplayName = undefined,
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
        it('runs the manual arena pipeline: generates from hex terrain, appends extra items after the generated ones, creates the map with the exact payload, saves the generated data plus readable display metadata, and notifies the caller', async () => {
            const players = [
                { id: 'alice', name: 'Alice', gridX: 14, gridY: 14 },
                { id: 'bob', name: 'Bob', gridX: 15, gridY: 14 },
            ];
            const extras = [
                { id: 'extra-1', type: 'chest' },
                { id: 'extra-2', type: 'trap' },
            ];
            const { result, onEncounterCreated } = setup({ mapName: 'dungeon-exploration.json' });
            generateOutdoorEncounter.mockReturnValue({
                placedItems: [{ id: 'item-1', type: 'bush' }],
                players,
                bgFill: '#2D5E37',
            });

            await result.current.handleStartEncounter(1, 0, extras);

            // Readable authored label (event-less manual spawn keeps the
            // "Encounter" wording; slug title-case fallback lives here because
            // no parentDisplayName was passed); the label — not the raw slug —
            // is what the Maps list shows, and it must survive the verbatim
            // PUT save.
            const label = 'Dungeon Exploration - Encounter at (1,0)';
            const mergedPlacedItems = [{ id: 'item-1', type: 'bush' }, ...extras];
            expect(generateOutdoorEncounter).toHaveBeenCalledTimes(1);
            expect(generateOutdoorEncounter).toHaveBeenCalledWith('forest', 30, ['Alice', 'Bob'], 1, 0);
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
                bgFill: '#2D5E37',
            });
            expect(saveMapData).toHaveBeenCalledTimes(1);
            expect(saveMapData).toHaveBeenCalledWith('test-campaign', label, {
                placedItems: mergedPlacedItems,
                players,
                bgFill: '#2D5E37',
                displayName: label,
                name: 'dungeon-exploration---encounter-at-10',
            });
            expect(onEncounterCreated).toHaveBeenCalledTimes(1);
            expect(onEncounterCreated).toHaveBeenCalledWith(label);
            expect(stageEventEncounterMap).not.toHaveBeenCalled();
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
                col: 5,
                row: 5,
                gridSize: 30,
                decorItems: generated.placedItems,
                monsterItems: monsters,
                players: generated.players,
                bgFill: '#7A9B6A',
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

        it('keeps the readable arena label on MANUAL (event-less) spawns — parent displayName verbatim', async () => {
            const { result, onEncounterCreated } = setup({
                mapName: 'qa-hex-2.json',
                parentDisplayName: 'QA Hex 2',
            });

            await result.current.handleStartEncounter(25, 10);

            // The authored-bytes label lane (583458652) now only governs the
            // manual party-marker arena; staging took the event-titled labels
            // out of it (backlog 2026-10-26 run E). The hook must FORWARD
            // parentDisplayName so "QA Hex 2" is never re-title-cased.
            const label = 'QA Hex 2 - Encounter at (25,10)';
            expect(createMap).toHaveBeenCalledWith(
                'test-campaign',
                label,
                expect.objectContaining({ parentHex: { col: 25, row: 10 } })
            );
            expect(saveMapData).toHaveBeenCalledWith('test-campaign', label, expect.objectContaining({
                displayName: label,
                name: 'qa-hex-2---encounter-at-2510',
            }));
            expect(onEncounterCreated).toHaveBeenCalledWith(label);
            expect(stageEventEncounterMap).not.toHaveBeenCalled();
        });

        it('treats a missing hex key as plains terrain', async () => {
            const { result } = setup();

            await result.current.handleStartEncounter(5, 5);

            expect(generateOutdoorEncounter).toHaveBeenCalledWith('plains', 30, ['Alice', 'Bob'], 5, 5);
            expect(createMap).toHaveBeenCalledWith(
                'test-campaign',
                'Test Map - Encounter at (5,5)',
                expect.objectContaining({ parentTerrain: 'plains' })
            );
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

        it('rejects and skips all map work when generateOutdoorEncounter throws (the call is outside the try, so the error propagates unlogged)', async () => {
            const { result, onEncounterCreated } = setup();
            generateOutdoorEncounter.mockImplementation(() => {
                throw new Error('Encounter generation failed');
            });
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            await expect(result.current.handleStartEncounter(0, 0)).rejects.toThrow(
                'Encounter generation failed'
            );

            expect(createMap).not.toHaveBeenCalled();
            expect(saveMapData).not.toHaveBeenCalled();
            expect(onEncounterCreated).not.toHaveBeenCalled();
            expect(consoleSpy).not.toHaveBeenCalled();
        });

        it('completes the map work without an onEncounterCreated callback', async () => {
            const { result } = setup({ onEncounterCreated: undefined });

            await expect(result.current.handleStartEncounter(0, 0)).resolves.toBe('Test Map - Encounter at (0,0)');

            expect(createMap).toHaveBeenCalledTimes(1);
            expect(saveMapData).toHaveBeenCalledTimes(1);
        });
    });
});

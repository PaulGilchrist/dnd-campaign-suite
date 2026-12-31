// Story Atlas (visual-enhancement plan P3-01) — the GM relationship view.
// Pins the composition contract: the fold's bound rows resolve through the
// REAL buildPoiStory (the map-popover resolver — dangling targets omit their
// chip, never a ghost), encounter links read the encounters list-row
// projection, the dungeon ledger cross-cuts rooms/maps/encounters, session
// link chips render names (note ids resolve through the notes lane), and
// every chip is a click-through door to its owning view. Lane loading and the
// SSE funnel are mocked — this file pins the VIEW, not the lanes.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Atlas from './Atlas.jsx';

const mocks = vi.hoisted(() => ({
    lanes: null,
    handleLaneFrame: vi.fn(),
    bindings: { maps: [] },
    bindingsReject: false,
    sessions: [],
    notes: [],
    maps: [],
}));

vi.mock('../hex-map/hooks/usePoiStoryData.js', () => ({
    default: vi.fn(() => ({ lanes: mocks.lanes, handleLaneFrame: mocks.handleLaneFrame })),
}));
vi.mock('../../services/maps/mapsService.js', () => ({
    loadMapBindings: vi.fn(() => mocks.bindingsReject ? Promise.reject(new Error('boom')) : Promise.resolve(mocks.bindings)),
    loadMaps: vi.fn(() => Promise.resolve({ maps: mocks.maps })),
}));
vi.mock('../../services/campaign/sessionsService.js', () => ({
    loadSessions: vi.fn(() => Promise.resolve({ sessions: mocks.sessions })),
}));
vi.mock('../../services/campaign/notesService.js', () => ({
    loadNotes: vi.fn(() => Promise.resolve({ notes: mocks.notes })),
}));
vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));

const BASE_LANES = {
    settlements: [{ name: 'Ironhaven' }],
    npcs: [{ name: 'Marta Copperkettle' }],
    quests: [{ id: 'q-1', name: 'The Lost Artifact' }],
    factions: [{ id: 'f-1', name: 'The Iron Consortium' }],
    dungeons: [{
        name: 'Undermountain',
        rooms: [{ id: 'r-1', name: 'Hall of Echoes' }, { id: 'r-2', name: 'Sunless Shaft' }],
    }],
    encounters: [
        { name: 'Goblin Ambush', dungeonId: 'Undermountain', questIds: ['q-1'], roomId: 'r-1' },
        // Every link dangling — the row still reads as linked (the GM authored
        // it) but every chip is honestly omitted.
        { name: 'Dungeon Gone', dungeonId: 'Nowhere', questIds: ['q-missing'], roomId: 'r-404' },
        // No links at all — the section omits the row entirely.
        { name: 'Lone Wolf' },
    ],
};

const BASE_BINDINGS = {
    maps: [{
        name: 'POI Showcase',
        fileName: 'poi-showcase.json',
        rows: [
            {
                id: 'poi-1', kind: 'poi', label: 'Thornhold', type: 'city',
                settlementId: 'Ironhaven', questIds: ['q-1', 'q-missing'],
                npcIds: ['Marta Copperkettle', 'Ghost NPC'], factionTags: ['f-1'],
            },
            { id: 'poi-2', kind: 'building', name: 'Smithy', dungeonId: 'Undermountain' },
        ],
    }],
};

beforeEach(() => {
    mocks.lanes = BASE_LANES;
    mocks.handleLaneFrame = vi.fn();
    mocks.bindings = BASE_BINDINGS;
    mocks.bindingsReject = false;
    mocks.sessions = [];
    mocks.notes = [];
    mocks.maps = [];
});

// Wait for the fold leg to settle (the loading line clears). Names that
// appear in SEVERAL sections (a dungeon chip in the bind row, the encounter
// row AND the ledger) are queried with getAllByText below — one text can be
// many honest doors to the same place.
async function renderAtlas(onNavigate = vi.fn()) {
    const utils = render(<Atlas campaignName="test-campaign" onNavigate={onNavigate} />);
    await waitFor(() => expect(screen.queryByText(/Reading the bind graph/)).toBeNull());
    return { ...utils, onNavigate };
}

describe('Atlas (P3-01)', () => {
    it('resolves fold rows through the real buildPoiStory — dangling binds omit their chip, resolved binds chip through', async () => {
        await renderAtlas();
        // Thornhold's resolved binds render as chips…
        // (q-1 "The Lost Artifact" resolves in TWO sections — the bind row and
        // the Goblin Ambush encounter row — one quest, many honest doors.)
        expect(screen.getAllByText('The Lost Artifact').length).toBeGreaterThan(0);
        expect(screen.getByText('Marta Copperkettle')).toBeTruthy();
        expect(screen.getByText('The Iron Consortium')).toBeTruthy();
        expect(screen.getAllByText('Ironhaven').length).toBeGreaterThan(0); // settlement chip (Places + bind row)
        // …while the dangling quest/npc ids render NOTHING (never a ghost).
        expect(screen.queryByText('q-missing')).toBeNull();
        expect(screen.queryByText('Ghost NPC')).toBeNull();
        // The building row resolves its dungeon chip.
        expect(screen.getByText('Smithy')).toBeTruthy();
        expect(screen.getAllByText('Undermountain').length).toBeGreaterThan(0);
    });

    it('every chip is a click-through door to its owning view', async () => {
        const { onNavigate } = await renderAtlas();
        // (q-1 chips in TWO sections — the bind row and the Goblin Ambush
        // encounter row; either is an honest door.)
        fireEvent.click(screen.getAllByText('The Lost Artifact')[0]);
        expect(onNavigate).toHaveBeenCalledWith('quests');
        fireEvent.click(screen.getByText('The Iron Consortium'));
        expect(onNavigate).toHaveBeenCalledWith('factions');
        // Places: the settlement chip goes to the settlements planner.
        fireEvent.click(screen.getAllByText('Ironhaven')[0]);
        expect(onNavigate).toHaveBeenCalledWith('settlements');
    });

    it('the back door returns to the GM hub — the only entry point to the Atlas', async () => {
        const { onNavigate } = await renderAtlas();
        fireEvent.click(screen.getByRole('button', { name: /GM Screen/ }));
        expect(onNavigate).toHaveBeenCalledWith('gmScreen');
    });

    it('encounters & links read the list-row projection — linked rows chip, unlinked rows omit', async () => {
        await renderAtlas();
        // Goblin Ambush: dungeon + room + quest chips. (Hall of Echoes also
        // rides the ledger's room chips — two honest homes for one room.)
        expect(screen.getAllByText('Goblin Ambush').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Hall of Echoes').length).toBeGreaterThan(0);
        // Dungeon Gone: the row renders (authored links) with zero chips.
        expect(screen.getAllByText('Dungeon Gone').length).toBeGreaterThan(0);
        // Lone Wolf: no links — the row is not in this section at all.
        expect(screen.queryByText('Lone Wolf')).toBeNull();
    });

    it('the dungeon ledger cross-cuts rooms (content) with linked maps and encounters (doors)', async () => {
        mocks.maps = [
            { name: 'Undermount Deep', fileName: 'undermount-deep.json', dungeonId: 'Undermountain' },
            { name: 'Blank Keep', fileName: 'blank-keep.json' },
        ];
        await renderAtlas();
        expect(screen.getAllByText('Undermountain').length).toBeGreaterThan(0);
        expect(screen.getByText('Sunless Shaft')).toBeTruthy(); // room content chip
        // Undermount Deep rides BOTH the Places stamp chip and the ledger's
        // linked-map door — two honest homes for one stamp.
        expect(screen.getAllByText('Undermount Deep').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Goblin Ambush').length).toBeGreaterThan(0); // linked encounter door
        expect(screen.getAllByText('Dungeon Gone').length).toBeGreaterThan(0); // linked encounter (dangling links, still linked)
        // The room chips are spans, not buttons — content, not navigation.
        const roomChip = screen.getByText('Sunless Shaft').closest('.atlas-room-chip');
        expect(roomChip.tagName).toBe('SPAN');
    });

    it('session rows render link chips; note ids resolve through the notes lane', async () => {
        mocks.sessions = [{
            name: 'Session One',
            status: 'planned',
            links: {
                maps: ['POI Showcase'], encounters: ['Goblin Ambush'], npcs: ['Marta Copperkettle'],
                quests: ['The Lost Artifact'], settlements: ['Ironhaven'], notes: ['n-1'],
            },
        }];
        mocks.notes = [{ id: 'n-1', description: 'The party meets at #the dawn.' }];
        const { onNavigate } = await renderAtlas();
        expect(await screen.findByText('Session One')).toBeTruthy();
        expect(screen.getByText('planned')).toBeTruthy();
        // The note chip shows the resolved label (markdown stripped), not the id.
        expect(screen.getByText('The party meets at the dawn.')).toBeTruthy();
        expect(screen.queryByText('n-1')).toBeNull();
        // A session name chip is a door to the sessions planner.
        fireEvent.click(screen.getByText('Session One'));
        expect(onNavigate).toHaveBeenCalledWith('sessions');
    });

    it('a failing fold leg shows the honest error face — the other sections still render', async () => {
        mocks.bindingsReject = true;
        render(<Atlas campaignName="test-campaign" onNavigate={vi.fn()} />);
        expect(await screen.findByText(/bind graph could not be loaded/i)).toBeTruthy();
        // The lane-driven sections still render (fail-soft per leg).
        expect(screen.getAllByText('Goblin Ambush').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Undermountain').length).toBeGreaterThan(0);
    });

    it('an all-empty campaign reads honest empty states — nothing fabricated', async () => {
        mocks.lanes = { settlements: [], npcs: [], quests: [], factions: [], dungeons: [], encounters: [] };
        mocks.bindings = { maps: [] };
        render(<Atlas campaignName="test-campaign" onNavigate={vi.fn()} />);
        await waitFor(() => expect(screen.getByText(/no story bindings on any map yet/i)).toBeTruthy());
        expect(screen.getByText(/no settlements or tied maps yet/i)).toBeTruthy();
        expect(screen.getByText(/no encounter carries a dungeon/i)).toBeTruthy();
        expect(screen.getByText(/no dungeons yet/i)).toBeTruthy();
        expect(screen.getByText(/no sessions yet/i)).toBeTruthy();
    });

    it('places chips the maps carrying a settlement/dungeon stamp', async () => {
        mocks.maps = [
            { name: 'Audit Haven', fileName: 'audit-haven.json', settlementId: 'Ironhaven' },
            { name: 'Blank Keep', fileName: 'blank-keep.json' },
        ];
        await renderAtlas();
        expect(screen.getByText('Audit Haven')).toBeTruthy();
        expect(screen.queryByText('Blank Keep')).toBeNull(); // no stamp — not a place chip
    });
});

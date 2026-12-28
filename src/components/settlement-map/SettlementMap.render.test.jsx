// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:33:12
// SettlementMap Phase-0 render laws (settlement-maps plan §3.1): the board
// renders straight off the document — grid, smoothed road ribbons, rotated
// building footprints with counter-rotated name labels — behind the shared
// map-editor testid, the back-button chrome and the scale readout. The hidden-
// building law is the shared HIDDEN_MARKER one: players never see the row,
// the GM sees it dimmed. Unknown types ride the generic shell, never a crash.
//
// Phase 2 (plan §9.4) adds the authoring-face laws: the GM toolbar (tools,
// palette, ruler, zoom), the visitor read-only face, building select→
// inspector (rename/rotate/delete), road select→delete, palette arm→place,
// and the road paint stroke→commit lane (the CTM-stub idiom the indoor hook
// tests ship with drives the pointer math in jsdom).
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as mapsService from '../../services/maps/mapsService.js';
import { loadEncounters } from '../../services/encounters/encountersService.js';
import { startSavedEncounterFromMap } from '../../services/encounters/startEncounterFromMap.js';
import { BUILDING_TYPES } from '../../config/settlementConfig.js';
import SettlementMap from './SettlementMap.jsx';

const mocks = vi.hoisted(() => ({ handleEvent: null }));

vi.mock('../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    loadMaps: vi.fn(),
    saveMapData: vi.fn(),
    saveMapDataKeepalive: vi.fn(),
    toKebabCase: (name) => name.toLowerCase().replace(/\.json$/i, '').replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
}));

// The weave hook's four board lanes (usePoiStoryData) — empty rows keep the
// story index empty; the binding tests drive their own resolutions. The
// FULL-lane twins (loadSettlements/loadQuests/loadNPCs/loadFactions) serve
// the bind modal when the tests arm it.
vi.mock('../../services/campaign/settlementsService.js', () => ({
    loadSettlementBoard: vi.fn(() => Promise.resolve([])),
    loadSettlements: vi.fn(() => Promise.resolve({ settlements: [] })),
}));
vi.mock('../../services/npcs/npcsService.js', () => ({
    loadNpcBoard: vi.fn(() => Promise.resolve([])),
    loadNPCs: vi.fn(() => Promise.resolve({ npcs: [] })),
}));
vi.mock('../../services/campaign/questsService.js', () => ({
    loadQuestBoard: vi.fn(() => Promise.resolve([])),
    loadQuests: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../../services/campaign/factionsService.js', () => ({
    loadFactionStandings: vi.fn(() => Promise.resolve([])),
    loadFactions: vi.fn(() => Promise.resolve({ factions: [] })),
}));

// The encounters lane (encounter-map-bindings Phase 2) — the GM-only story
// lane behind the building popover's Encounter section AND the bind modal's
// picker. formatEncounterName rides the ACTUAL module (the section + the
// confirm copy format through it); only the two fetch legs are stubbed.
vi.mock('../../services/encounters/encountersService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        loadEncounters: vi.fn(() => Promise.resolve({ encounters: [] })),
        loadEncounter: vi.fn(),
    };
});
// The shared start engine is mocked wholesale — these tests pin the DOOR
// (confirm tier → engine call → notice), never the join mechanics (the
// engine's own suite owns those).
vi.mock('../../services/encounters/startEncounterFromMap.js', () => ({
    startSavedEncounterFromMap: vi.fn(() => Promise.resolve({ title: 'Goblin Ambush', count: 3 })),
}));

// The bestiary image seam (useNpcImageCache) — the token tests own the
// INITIAL-fallback face, not the image resolution; the real lane crashes on
// jsdom's inert `{}` JSON (an unhandled rejection per NPC item), so the seam
// is stubbed to its honest null answer here.
vi.mock('../../services/npcs/monsterUtils.js', () => ({
    getMonsterImageUrl: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../common/Subscriber.jsx', () => ({
    default: ({ handleEvent }) => { mocks.handleEvent = handleEvent; return null; },
}));

// The rename popover's real component loads the bestiary and renders a fixed
// DOM input; the token tests only need the COMMIT seam, so the stub exposes it.
vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: ({ value, onCommit }) => (
        <button
            type="button"
            data-testid="rename-autocomplete-stub"
            onClick={() => onCommit('Goblin Chief')}
        >
            {value}
        </button>
    ),
}));

const TOWN = {
    type: 'settlement',
    displayName: 'Phandalin',
    name: 'phandalin',
    gridSize: 60,
    feetPerCell: 10,
    settlementId: 'Ironhaven',
    roads: [
        { id: 'r1', cells: ['10,30', '11,30', '12,31', '13,31', '14,32'], width: 2, surface: 'cobble' },
        { id: 'r2-stub', cells: ['40,40'], width: 1, surface: 'dirt' },
    ],
    buildings: [
        { id: 'b1', type: 'inn', name: 'The Prancing Pony', x: 10, y: 26, w: 4, h: 3, rotation: 32, autoFacing: true, visible: true, linkedMap: null },
        { id: 'b2', type: 'market_square', name: 'Market Square', x: 20, y: 20, w: 6, h: 6, rotation: 0, autoFacing: false, visible: true, linkedMap: null },
        { id: 'b3', type: 'dragon', name: 'Unknown Shell', x: 30, y: 30, w: 3, h: 3, rotation: 0, autoFacing: false, visible: true, linkedMap: null },
    ],
    players: [],
    placedItems: [],
    zoom: 1, panX: 0, panY: 0,
};

const HIDDEN_TOWN = {
    ...TOWN,
    buildings: [
        ...TOWN.buildings,
        { id: 'b4', type: 'thieves_hideout', name: 'Hidden Cellar', x: 5, y: 5, w: 2, h: 2, rotation: 0, autoFacing: false, visible: false, linkedMap: null },
    ],
};

const renderMap = async (props = {}, doc = TOWN, loadMapsImpl) => {
    mapsService.loadMapData.mockResolvedValue(doc);
    if (loadMapsImpl) mapsService.loadMaps.mockImplementation(loadMapsImpl);
    else mapsService.loadMaps.mockResolvedValue({ maps: [] });
    const onBack = vi.fn();
    const utils = render(
        <SettlementMap
            campaignName="test-campaign"
            mapName="phandalin"
            parentDisplayName="Phandalin"
            onBack={onBack}
            backMapTarget={{ mapName: 'wilds', mapDisplayName: 'The Wilds' }}
            isLocalhost
            {...props}
        />
    );
    await waitFor(() => expect(screen.getByTestId('map-editor')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());
    return { ...utils, onBack };
};

beforeEach(() => {
    vi.clearAllMocks();
    mocks.handleEvent = null;
    // clearAllMocks keeps implementations — restore the encounters lane's
    // factory default so a per-test override never leaks into the next test.
    loadEncounters.mockImplementation(() => Promise.resolve({ encounters: [] }));
});

describe('SettlementMap — board render', () => {
    it('mounts the shared map-editor testid, the title and the scale readout', async () => {
        await renderMap();

        expect(screen.getByTestId('map-editor')).toBeTruthy();
        expect(screen.getByTestId('settlement-map-title').textContent).toBe('Phandalin');
        expect(screen.getByTestId('settlement-map-scale').textContent).toContain('60×60');
        expect(screen.getByTestId('settlement-map-scale').textContent).toContain('10 ft/cell');
    });

    it('renders the grid, the smoothed road ribbon and the building names', async () => {
        await renderMap();

        expect(screen.getByTestId('settlement-grid')).toBeTruthy();
        // r1 has five cells → one smoothed ribbon; the ONE-CELL stub r2 renders
        // no ribbon at all (the geometry law: a stub has no segment).
        const roads = screen.getByTestId('settlement-road-layer').querySelectorAll('g.settlement-road');
        expect(roads).toHaveLength(1);
        expect(screen.getByText('The Prancing Pony')).toBeTruthy();
        expect(screen.getByText('Market Square')).toBeTruthy();
    });

    it('draws road ribbons in PIXEL space (cell coords × cell size — the Phase-2 gate catch)', async () => {
        await renderMap();

        // r1's first cell center is (10.5, 30.5) cells → (420, 1220) px. The
        // Phase-0 layer shipped raw cell coords into the px viewBox (the whole
        // network collapsed into a corner blob); this pin owns the conversion.
        const ribbon = screen.getByTestId('settlement-road-layer').querySelector('g.settlement-road path');
        expect(ribbon.getAttribute('d')).toMatch(/^M 420\.00 1220\.00/);
    });

    it('draws each building at its FREE-ANGLE rotation about its footprint center', async () => {
        await renderMap();

        const inn = screen.getByText('The Prancing Pony').closest('g.settlement-building');
        // Center of a 4×3 footprint anchored (10,26) = (12,27.5) cells × 40px.
        expect(inn.getAttribute('transform')).toContain('translate(480.00, 1100.00)');
        expect(inn.getAttribute('transform')).toContain('rotate(32)');
    });

    it('keeps the back button honest about its destination (the history label law)', async () => {
        const { onBack } = await renderMap();

        const back = screen.getByLabelText('Back to The Wilds');
        fireEvent.click(back);
        expect(onBack).toHaveBeenCalledTimes(1);
    });
});

describe('SettlementMap — the hidden-building law', () => {
    it('the GM sees hidden buildings DIMMED', async () => {
        mapsService.loadMapData.mockResolvedValue(HIDDEN_TOWN);
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={vi.fn()} isLocalhost />
        );
        await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());

        const hidden = screen.getByText('Hidden Cellar').closest('g.settlement-building');
        expect(hidden.getAttribute('opacity')).toBe('0.4');
    });

    it('players never see hidden buildings at all', async () => {
        mapsService.loadMapData.mockResolvedValue(HIDDEN_TOWN);
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={vi.fn()} isLocalhost={false} />
        );
        await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());

        expect(screen.queryByText('Hidden Cellar')).toBeNull();
        // The visible rows still render for players.
        expect(screen.getByText('The Prancing Pony')).toBeTruthy();
    });
});

describe('SettlementMap — load states + SSE', () => {
    it('shows the loading face before the document lands', () => {
        mapsService.loadMapData.mockReturnValue(new Promise(() => {})); // never resolves
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={vi.fn()} isLocalhost />
        );
        expect(screen.getByText('Loading settlement map…')).toBeTruthy();
    });

    it('shows an honest error face when the load is rejected, with a working back button', async () => {
        const onBack = vi.fn();
        mapsService.loadMapData.mockRejectedValue(new Error('Map not found'));
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={onBack} isLocalhost />
        );
        await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());

        expect(screen.getByRole('alert').textContent).toContain('Map not found');
        fireEvent.click(screen.getByLabelText('Back to maps'));
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('adopts an SSE map-data frame live (the one-connection Subscriber lane)', async () => {
        await renderMap();
        expect(mocks.handleEvent).toBeTypeOf('function');

        const updated = { ...TOWN, displayName: 'Phandalin Reforged', buildings: [...TOWN.buildings, { id: 'b9', type: 'mill', name: 'Old Mill', x: 50, y: 50, w: 3, h: 3, rotation: 90, autoFacing: false, visible: true, linkedMap: null }] };
        act(() => {
            mocks.handleEvent({ key: 'map-data-test-campaign-phandalin', data: updated });
        });

        await waitFor(() => expect(screen.getByText('Old Mill')).toBeTruthy());
        expect(screen.getByTestId('settlement-map-title').textContent).toBe('Phandalin Reforged');
    });
});

describe('SettlementMap — Phase-1 sprite faces', () => {
    it('renders the top-down ortho sprite for a registered type', async () => {
        await renderMap();

        const inn = screen.getByText('The Prancing Pony').closest('g.settlement-building');
        const img = inn.querySelector('image.settlement-building-sprite');
        expect(img).toBeTruthy();
        expect(img.getAttribute('href')).toBe('/images/settlements/inn.png');
        // the sprite is stretched across the footprint in the rotated group
        expect(img.getAttribute('width')).toBe('160'); // 4 cells * 40
        expect(img.getAttribute('height')).toBe('120'); // 3 cells * 40
        expect(img.getAttribute('preserveAspectRatio')).toBe('none');
    });

    it('falls back to the generic tinted rect for an unknown type (no sprite)', async () => {
        await renderMap();

        const unknown = screen.getByText('Unknown Shell').closest('g.settlement-building');
        expect(unknown).toBeTruthy();
        expect(unknown.getAttribute('data-building-type')).toBe('dragon');
        expect(unknown.querySelector('image')).toBeNull();
        expect(unknown.querySelector('rect')).toBeTruthy();
    });
});

// ── Phase 2 authoring face (settlement-maps plan §9.4) ─────────────────────
// jsdom ships no SVG geometry API, so every pointer-driven lane stubs the
// board's createSVGPoint/getScreenCTM (the indoor hook tests' idiom) and
// drives clientToSVG through a mutable {x, y} holder.

const stubBoardPointer = (svg) => {
    const state = { x: 0, y: 0 };
    svg.createSVGPoint = () => ({ matrixTransform: () => ({ x: state.x, y: state.y }) });
    svg.getScreenCTM = () => ({ inverse: () => ({}) });
    svg.setPointerCapture = () => {};
    svg.releasePointerCapture = () => {};
    return state;
};

describe('SettlementMap — Phase-2 toolbar + visitor gate', () => {
    it('the GM toolbar carries the tools, palette, ruler and zoom controls', async () => {
        await renderMap();

        expect(screen.getByTestId('tool-select')).toBeTruthy();
        expect(screen.getByTestId('tool-road')).toBeTruthy();
        expect(screen.getByTestId('tool-erase')).toBeTruthy();
        expect(screen.getByTestId('tool-buildings')).toBeTruthy();
        expect(screen.getByTestId('tool-ruler')).toBeTruthy();
        expect(screen.getByTestId('zoom-in')).toBeTruthy();
        expect(screen.queryByTestId('settlement-view-only')).toBeNull();
    });

    it('a visitor sees the read-only face: camera only, honest chip, no tools', async () => {
        await renderMap({ isLocalhost: false });

        expect(screen.getByTestId('settlement-view-only').textContent).toContain('View only');
        expect(screen.queryByTestId('tool-select')).toBeNull();
        expect(screen.queryByTestId('tool-road')).toBeNull();
        expect(screen.queryByTestId('tool-buildings')).toBeNull();
        // the camera stays — viewing is allowed, authoring is not
        expect(screen.getByTestId('zoom-in')).toBeTruthy();
    });

    it('ruling 13 (2026-12-16): names are signage — a visitor sees the visible building names, and clicks never reach GM details', async () => {
        await renderMap({ isLocalhost: false });
        // The store sign is public: every visible row's name renders.
        expect(screen.getByText('The Prancing Pony')).toBeTruthy();
        // The click lane stays dead for visitors — no popover, no inspector.
        const svg = screen.getByTestId('settlement-map-board');
        stubBoardPointer(svg);
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        expect(screen.queryByTestId('settlement-building-popover')).toBeNull();
        expect(screen.queryByTestId('settlement-inspector')).toBeNull();
    });
});

describe('SettlementMap — Phase-2 building select + inspector', () => {
    it('selecting a building opens the inspector with its name', async () => {
        await renderMap();
        stubBoardPointer(screen.getByTestId('settlement-map-board'));

        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });

        const inspector = screen.getByTestId('settlement-inspector');
        expect(inspector).toBeTruthy();
        expect(screen.getByTestId('inspector-name').value).toBe('The Prancing Pony');
        expect(screen.getByTestId('inspector-type').value).toBe('inn');
    });

    it('renaming in the inspector updates the board label', async () => {
        await renderMap();
        stubBoardPointer(screen.getByTestId('settlement-map-board'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });

        fireEvent.change(screen.getByTestId('inspector-name'), { target: { value: 'The Gilded Lion' } });

        expect(screen.getByText('The Gilded Lion')).toBeTruthy();
        expect(screen.queryByText('The Prancing Pony')).toBeNull();
    });

    it('the 45° rotate step turns the footprint and disarms autoFacing', async () => {
        await renderMap();
        stubBoardPointer(screen.getByTestId('settlement-map-board'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });

        fireEvent.click(screen.getByTestId('rotate-cw'));

        const inn = screen.getByText('The Prancing Pony').closest('g.settlement-building');
        // 32° + 45° = 77° on the rotated group
        expect(inn.getAttribute('transform')).toContain('rotate(77)');
        // the manual word wins: the Auto-face checkbox reads off
        expect(screen.getByTestId('inspector-autofacing').checked).toBe(false);
    });

    it('drag-moving a building commits the cell-snapped anchor', async () => {
        await renderMap();
        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);

        // Press on the inn (center cell (12, 27.5) → svg 480/1100 at rest).
        state.x = 480;
        state.y = 1100;
        const inn = screen.getByText('The Prancing Pony').closest('g.settlement-building');
        fireEvent.pointerDown(inn, { pointerId: 1 });
        // Drag four cells east/south; the preview follows, the commit lands.
        state.x = 640;
        state.y = 1260;
        fireEvent.pointerMove(svg, { pointerId: 1 });
        fireEvent.pointerUp(svg, { pointerId: 1 });

        await waitFor(() => {
            const moved = screen.getByText('The Prancing Pony').closest('g.settlement-building');
            // The anchor RIDES the drag delta: +4 cells east/south → (14,30),
            // footprint center (16,31.5) × 40px. autoFacing re-derives the
            // ROTATION on move (the MOVE law) — the anchor stays the cursor's.
            expect(moved.getAttribute('transform')).toContain('translate(640.00, 1260.00)');
        });
    });

    it('the SE resize handle drags the footprint cell-by-cell (document is the preview)', async () => {
        await renderMap();
        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });

        const handle = screen.getByTestId('building-resize-handle');
        expect(handle).toBeTruthy();
        // Arm the handle, then drag: pointer to svg (640,1200) = cell (16,30).
        // The inn anchors (10,26), center (12,27.5), rotation 32° — the
        // handle's inverse-rotation law (resizeFromHandle) lands the pointer
        // at 6.72×1.50 local cells from the anchor → cell-stepped to 7×2.
        fireEvent.pointerDown(handle, { pointerId: 1 });
        state.x = 640;
        state.y = 1200;
        fireEvent.pointerMove(svg, { pointerId: 1 });

        await waitFor(() =>
            expect(screen.getByText(/Footprint —/).textContent).toContain('7×2 cells'));
    });

    it('Delete removes the selected building (keyboard lane)', async () => {
        await renderMap();
        stubBoardPointer(screen.getByTestId('settlement-map-board'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });

        fireEvent.keyDown(window, { key: 'Delete' });

        await waitFor(() => expect(screen.queryByText('The Prancing Pony')).toBeNull());
        expect(screen.queryByTestId('settlement-inspector')).toBeNull();
    });
});

describe('SettlementMap — Phase-2 road paint + select', () => {
    it('painting a stroke previews live and commits ONE road row on release', async () => {
        await renderMap();
        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);

        fireEvent.click(screen.getByTestId('tool-road'));
        // Cell (10,10) → cell (11,10): two cells, one stroke.
        state.x = 420;
        state.y = 420;
        fireEvent.pointerDown(svg, { pointerId: 1 });
        expect(svg.querySelector('.settlement-stroke-preview')).toBeTruthy();
        state.x = 460;
        fireEvent.pointerMove(svg, { pointerId: 1 });
        fireEvent.pointerUp(svg, { pointerId: 1 });

        // r1's ribbon + the new stroke's ribbon (the stub renders none).
        const ribbons = svg.querySelectorAll('g.settlement-road');
        expect(ribbons).toHaveLength(2);
        // The stroke preview is gone after the commit.
        expect(svg.querySelector('.settlement-stroke-preview')).toBeNull();
    });

    it('selecting a road lights the delete control and removes the road', async () => {
        await renderMap();
        stubBoardPointer(screen.getByTestId('settlement-map-board'));

        fireEvent.pointerDown(document.querySelector('g.settlement-road'), { pointerId: 1 });

        const deleteButton = screen.getByTestId('delete-selection');
        expect(deleteButton.textContent).toContain('road');
        fireEvent.click(deleteButton);

        await waitFor(() =>
            expect(document.querySelectorAll('g.settlement-road')).toHaveLength(0));
    });
});

describe('SettlementMap — Phase-2 palette placement', () => {
    it('arming a palette type and clicking the board places the building', async () => {
        await renderMap();

        fireEvent.click(screen.getByTestId('tool-buildings'));
        const palette = screen.getByTestId('settlement-palette');
        // every registry type has a row, Title Case names (the §9.7 copy law)
        expect(palette.querySelectorAll('[data-building-type]').length)
            .toBe(BUILDING_TYPES.length);
        expect(palette.textContent).toContain('General Store');
        expect(palette.textContent).toContain("Thieves' Hideout");
        fireEvent.click(screen.getByTestId('palette-bakery'));
        expect(screen.queryByTestId('settlement-palette')).toBeNull();

        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);
        state.x = 1700; // cell (42, 42) — far from any road
        state.y = 1700;
        fireEvent.pointerDown(svg, { pointerId: 1 });

        // The place law: name = the registry label, autoFacing → the row
        // snaps to face the nearest road (TOWN's r1), so the assertion is
        // IDENTITY, not the click cell. Scoped to the building row — the
        // inspector's type header also reads "Bakery".
        const placed = svg.querySelector('g.settlement-building[data-building-type="bakery"]');
        expect(placed).toBeTruthy();
        expect(placed.querySelector('.settlement-building-label').textContent).toBe('Bakery');
        expect(screen.getByTestId('settlement-inspector')).toBeTruthy();
    });
});

// ── Phase 3 token face (settlement-maps plan §4) ────────────────────────────
// TOKEN_TOWN stacks FOUR tokens in cell (15,35) — the gate's shared-cell
// scenario — plus a lone Boromir (28,35), a Maylor NPC on the stack, and a
// Worg monster apart. The roster join, the fan, the drop lane, the drag laws
// and both menus ride the same CTM-stub idiom as the Phase-2 blocks.

const TOKEN_TOWN = {
    ...TOWN,
    players: [
        { id: 'thorin', name: 'Thorin', gridX: 15, gridY: 35 },
        { id: 'gimli', name: 'Gimli', gridX: 15, gridY: 35 },
        { id: 'strider', name: 'Strider', gridX: 15, gridY: 35 },
        { id: 'boromir', name: 'Boromir', gridX: 28, gridY: 35 },
    ],
    placedItems: [
        { id: 'n1', type: 'npc', name: 'Maylor', gridX: 15, gridY: 35, visible: true },
        { id: 'm1', type: 'monster', name: 'Worg', gridX: 40, gridY: 10, visible: true },
        { id: 'n2', type: 'npc', name: 'Sneak', gridX: 5, gridY: 45, visible: false },
    ],
};

const renderTokenTown = async (props = {}) => {
    mapsService.loadMapData.mockResolvedValue(TOKEN_TOWN);
    render(
        <SettlementMap
            campaignName="test-campaign"
            mapName="phandalin"
            parentDisplayName="Phandalin"
            onBack={vi.fn()}
            isLocalhost
            characters={[{ name: 'Thorin' }, { name: 'Gimli' }, { name: 'Strider' }, { name: 'Boromir' }, { name: 'Bilbo' }]}
            {...props}
        />
    );
    await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());
    return screen.getByTestId('settlement-map-board');
};

const tokenGroup = (id) => document.querySelector(`g.settlement-token[data-token-id="${id}"]`);

describe('SettlementMap — Phase-3 token render', () => {
    it('renders player + NPC/monster tokens at TOKEN_SCALE with names and initials', async () => {
        await renderTokenTown();

        // 4 players + 3 placedItems (the hidden Sneak is GM-visible dimmed).
        expect(screen.getAllByTestId('settlement-token')).toHaveLength(7);
        const disc = tokenGroup('thorin').querySelector('.settlement-token-disc');
        expect(disc.getAttribute('r')).toBe('12'); // 40px cell × TOKEN_SCALE 0.6 / 2
        expect(screen.getByText('Maylor')).toBeTruthy();
        expect(screen.getByText('Worg')).toBeTruthy();
        // No roster portrait (inert fetch, no bestiary) → initial-letter faces.
        expect(tokenGroup('thorin').querySelector('.settlement-token-initial').textContent).toBe('T');
        expect(tokenGroup('m1').querySelector('.settlement-token-initial').textContent).toBe('☠');
    });

    it('fans the 4-token shared cell diagonally — every disc stays a hit target', async () => {
        const svg = await renderTokenTown();
        stubBoardPointer(svg);

        const stack = ['thorin', 'gimli', 'strider', 'n1'].map(tokenGroup);
        expect(stack.every(Boolean)).toBe(true);
        const transforms = stack.map((g) => g.getAttribute('transform'));
        // The top token rides {0,0} (attribute absent); buried fans carry the
        // -10/-20px diagonal steps (the shared tokenStackOffsets fan).
        expect(transforms.some((t) => t === null)).toBe(true);
        expect(transforms.some((t) => t && t.includes('translate(-10'))).toBe(true);
        // Individually grabbable: each disc arms its own drag on press.
        fireEvent.pointerDown(stack[1], { pointerId: 7 });
        expect(tokenGroup('gimli').className.baseVal).toContain('dragging');
        fireEvent.pointerUp(svg, { pointerId: 7 });
    });

    it('the hidden NPC row is GM-dimmed and keeps its name secret', async () => {
        await renderTokenTown();
        const sneak = tokenGroup('n2');
        expect(sneak.getAttribute('opacity')).toBe('0.4');
        // The GM sees the dimmed disc but NOT the name (the secret holds).
        expect(screen.queryByText('Sneak')).toBeNull();
    });

    it('players never see a hidden token row at all', async () => {
        mapsService.loadMapData.mockResolvedValue(TOKEN_TOWN);
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={vi.fn()} isLocalhost={false} />
        );
        await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());
        expect(tokenGroup('n2')).toBeNull();
        expect(screen.queryByText('Sneak')).toBeNull();
    });
});

describe('SettlementMap — Phase-3 token panel + drop lane', () => {
    it('the token panel lists only characters NOT yet on the map + the creature chips', async () => {
        await renderTokenTown();

        fireEvent.click(screen.getByTestId('tool-tokens'));
        const panel = screen.getByTestId('settlement-token-panel');
        expect(panel).toBeTruthy();
        expect(panel.querySelector('[data-testid="settlement-char-chip-Bilbo"]')).toBeTruthy();
        // Thorin/Gimli/Strider/Boromir are already tokens — dedupe by NAME.
        expect(panel.querySelector('[data-testid="settlement-char-chip-Thorin"]')).toBeNull();
        expect(screen.getByTestId('settlement-npc-chip')).toBeTruthy();
        expect(screen.getByTestId('settlement-monster-chip')).toBeTruthy();
    });

    it('dropping a character chip places the token; a second drop dedupes by name', async () => {
        const svg = await renderTokenTown();
        const state = stubBoardPointer(svg);

        fireEvent.click(screen.getByTestId('tool-tokens'));
        state.x = 2020;
        state.y = 2020; // cell (50,50) — clear of every building
        fireEvent.drop(svg, { dataTransfer: { getData: () => 'character:Bilbo' } });

        const bilbo = tokenGroup('bilbo');
        expect(bilbo).toBeTruthy();
        expect(bilbo.querySelector('.settlement-token-disc').getAttribute('cx')).toBe('2020');

        fireEvent.drop(svg, { dataTransfer: { getData: () => 'character:Bilbo' } });
        expect(document.querySelectorAll('g.settlement-token[data-token-id="bilbo"]')).toHaveLength(1);
    });

    it('dropping an NPC chip lands the default-name row the GM renames via autocomplete', async () => {
        const svg = await renderTokenTown();
        const state = stubBoardPointer(svg);
        state.x = 2020;
        state.y = 2020;
        fireEvent.drop(svg, { dataTransfer: { getData: () => 'npc' } });

        const fresh = [...document.querySelectorAll('g.settlement-token')]
            .find((g) => g.textContent.includes('NPC'));
        expect(fresh).toBeTruthy();

        // Rename lane: context menu → Rename → the autocomplete stub commits.
        fireEvent.contextMenu(fresh, { pointerId: 1 });
        expect(screen.getByTestId('settlement-token-context-menu')).toBeTruthy();
        fireEvent.click(screen.getByText('Rename'));
        const stub = screen.getByTestId('rename-autocomplete-stub');
        fireEvent.click(stub);

        await waitFor(() => expect(screen.getByText('Goblin Chief')).toBeTruthy());
        expect(screen.queryByText('NPC')).toBeNull();
    });
});

describe('SettlementMap — Phase-3 token drag laws', () => {
    it('the GM drags any player token; the drop commits the snapped cell', async () => {
        const svg = await renderTokenTown();
        const state = stubBoardPointer(svg);

        // Boromir at (28,35) → center svg (1140,1420). Drag to cell (30,35).
        state.x = 1140;
        state.y = 1420;
        fireEvent.pointerDown(tokenGroup('boromir'), { pointerId: 1 });
        state.x = 1220;
        state.y = 1420;
        fireEvent.pointerMove(svg, { pointerId: 1 });
        fireEvent.pointerUp(svg, { pointerId: 1 });

        await waitFor(() =>
            expect(tokenGroup('boromir').querySelector('.settlement-token-disc').getAttribute('cx')).toBe('1220'));
    });

    it('a drop on a building cell refuses the move (the occupancy obstacle law)', async () => {
        const svg = await renderTokenTown();
        const state = stubBoardPointer(svg);

        // Market Square b2 occupies cells (20..25, 20..25). Drag Boromir from
        // (28,35) into the footprint — the preview goes invalid, the drop
        // leaves him home.
        state.x = 1140;
        state.y = 1420;
        fireEvent.pointerDown(tokenGroup('boromir'), { pointerId: 1 });
        state.x = 900;
        state.y = 900; // cell (22,22)
        fireEvent.pointerMove(svg, { pointerId: 1 });
        expect(tokenGroup('boromir').className.baseVal).toContain('drag-invalid');
        fireEvent.pointerUp(svg, { pointerId: 1 });

        expect(tokenGroup('boromir').querySelector('.settlement-token-disc').getAttribute('cx')).toBe('1140');
    });

    it('a visitor drags ONLY their own token (ruling 8 convention)', async () => {
        const svg = await renderTokenTown({ isLocalhost: false, localCharacterName: 'Thorin' });
        const state = stubBoardPointer(svg);

        // Someone else's token: the press is refused (it bubbles to the pan
        // lane) — Gimli never moves.
        state.x = 620;
        state.y = 1420;
        fireEvent.pointerDown(tokenGroup('gimli'), { pointerId: 1 });
        state.x = 700;
        state.y = 1420;
        fireEvent.pointerMove(svg, { pointerId: 1 });
        fireEvent.pointerUp(svg, { pointerId: 1 });
        expect(tokenGroup('gimli').querySelector('.settlement-token-disc').getAttribute('cx')).toBe('620');

        // Their own token: drags to cell (17,35) → cx 700.
        state.x = 620;
        state.y = 1420;
        fireEvent.pointerDown(tokenGroup('thorin'), { pointerId: 2 });
        state.x = 700;
        state.y = 1420;
        fireEvent.pointerMove(svg, { pointerId: 2 });
        fireEvent.pointerUp(svg, { pointerId: 2 });
        await waitFor(() =>
            expect(tokenGroup('thorin').querySelector('.settlement-token-disc').getAttribute('cx')).toBe('700'));
    });
});

describe('SettlementMap — Phase-3 token menus', () => {
    it('the GM removes a player token from its menu (the updatePlayers seam)', async () => {
        await renderTokenTown();
        stubBoardPointer(screen.getByTestId('settlement-map-board'));

        fireEvent.contextMenu(tokenGroup('thorin'), { pointerId: 1 });
        expect(screen.getByTestId('settlement-token-context-menu')).toBeTruthy();
        fireEvent.click(screen.getByText('Remove from Map'));

        await waitFor(() => expect(tokenGroup('thorin')).toBeNull());
    });

    it('a visitor gets NO menu on a stranger token, and a cosmetics-only face on their own', async () => {
        await renderTokenTown({ isLocalhost: false, localCharacterName: 'Thorin' });
        stubBoardPointer(screen.getByTestId('settlement-map-board'));

        fireEvent.contextMenu(tokenGroup('gimli'), { pointerId: 1 });
        expect(screen.queryByTestId('settlement-token-context-menu')).toBeNull();

        fireEvent.contextMenu(tokenGroup('thorin'), { pointerId: 1 });
        const menu = screen.getByTestId('settlement-token-context-menu');
        expect(menu).toBeTruthy();
        // The cosmetics block is the visitor's whole face — no authoring rows.
        expect(menu.querySelector('.token-ring-swatches')).toBeTruthy();
        expect(screen.queryByText('Remove from Map')).toBeNull();
    });
});

// ── Phase 4 weave lanes (settlement-maps plan §4 items 5.2–5.4) ─────────────
// The "Part of" chip, the building inspector's link + bindings doors, the
// read-only story popover on BOTH click faces (the GM's pure click alongside
// the selection; the visitor's content-gated click), and the Enter law's
// render face (GM free; the confirmed-missing self-heal + the notice).

const DUNGEON_ROW = { name: 'Dungeon Vault', slug: 'dungeon-vault', type: 'indoor' };

const LINKED_TOWN = {
    ...TOWN,
    buildings: TOWN.buildings.map((b) => (
        b.id === 'b1' ? { ...b, linkedMap: 'Dungeon Vault' } : b
    )),
};

const BOUND_TOWN = {
    ...TOWN,
    buildings: TOWN.buildings.map((b) => (
        b.id === 'b1' ? { ...b, questIds: ['q-1'] } : b
    )),
};

describe('SettlementMap — Phase-4 "Part of" chip', () => {
    it('names the bound settlement on the GM face with the deep-link button', async () => {
        const onOpenSettlements = vi.fn();
        await renderMap({ onOpenSettlements });

        const chip = screen.getByTestId('settlement-partof-chip');
        expect(chip.textContent).toContain('Part of Ironhaven');
        fireEvent.click(screen.getByTestId('settlement-partof-open'));
        expect(onOpenSettlements).toHaveBeenCalledTimes(1);
    });

    it('reads on a visitor face too — but WITHOUT the deep-link button', async () => {
        await renderMap({ isLocalhost: false, onOpenSettlements: vi.fn() });

        expect(screen.getByTestId('settlement-partof-chip').textContent).toContain('Part of Ironhaven');
        expect(screen.queryByTestId('settlement-partof-open')).toBeNull();
    });

    it('is absent when the document carries no settlementId', async () => {
        await renderMap({}, { ...TOWN, settlementId: undefined });
        expect(screen.queryByTestId('settlement-partof-chip')).toBeNull();
    });
});

describe('SettlementMap — Phase-4 inspector link + bindings doors', () => {
    const selectBuilding = async (props = {}, doc = TOWN, loadMapsImpl) => {
        await renderMap(props, doc, loadMapsImpl);
        const svg = screen.getByTestId('settlement-map-board');
        stubBoardPointer(svg);
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        return svg;
    };

    it('the link picker offers the indoor maps and writes the row (null = unlink)', async () => {
        await selectBuilding(
            {},
            TOWN,
            vi.fn().mockResolvedValue({ maps: [DUNGEON_ROW] }),
        );

        const select = screen.getByTestId('inspector-linked-map');
        expect(select.value).toBe('');
        fireEvent.change(select, { target: { value: 'Dungeon Vault' } });
        expect(select.value).toBe('Dungeon Vault');
        fireEvent.change(select, { target: { value: '' } });
        expect(select.value).toBe('');
    });

    it('a dangling link shows honestly in the picker (the deleted interior)', async () => {
        const dangling = {
            ...TOWN,
            buildings: TOWN.buildings.map((b) => (
                b.id === 'b1' ? { ...b, linkedMap: 'Ghost Map' } : b
            )),
        };
        await selectBuilding({}, dangling);

        const select = screen.getByTestId('inspector-linked-map');
        expect(select.value).toBe('Ghost Map');
        expect(screen.getByText('Ghost Map (no longer exists)')).toBeTruthy();
    });

    it('the Story bindings button opens the shared bind modal for the row', async () => {
        await selectBuilding();
        fireEvent.click(screen.getByTestId('inspector-bind'));

        expect(await screen.findByTestId('poi-bind-modal')).toBeTruthy();
        // Cancel dismisses with zero writes (the modal-family law).
        fireEvent.click(screen.getByTestId('poi-bind-cancel'));
        await waitFor(() => expect(screen.queryByTestId('poi-bind-modal')).toBeNull());
    });

    it('the building bind modal carries the Encounter section (encounter-map-bindings Phase 2)', async () => {
        loadEncounters.mockResolvedValue({ encounters: [{ name: 'goblin-ambush', effectiveXP: 300 }] });
        await selectBuilding();
        fireEvent.click(screen.getByTestId('inspector-bind'));

        // The shared modal's Encounter section lists the GM-only lane's rows
        // (the building row's bind surface IS the shared modal — one canonical
        // bind editor, no second inline picker).
        expect(await screen.findByTestId('poi-bind-encounter')).toBeTruthy();
        expect(screen.getByTestId('poi-bind-encounter-goblin-ambush')).toBeTruthy();
        fireEvent.click(screen.getByTestId('poi-bind-cancel'));
        await waitFor(() => expect(screen.queryByTestId('poi-bind-modal')).toBeNull());
    });
});

describe('SettlementMap — Phase-4 story popover faces', () => {
    it('the GM pure click opens the popover ALONGSIDE the selection', async () => {
        await renderMap();
        const svg = screen.getByTestId('settlement-map-board');
        stubBoardPointer(svg);

        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        fireEvent.pointerUp(svg, { pointerId: 1 });

        expect(screen.getByTestId('settlement-inspector')).toBeTruthy();
        expect(screen.getByTestId('settlement-building-popover')).toBeTruthy();
    });

    it('the GM drag never arms the popover (moved = authoring, not reading)', async () => {
        await renderMap();
        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);

        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        state.x = 500; state.y = 500;
        fireEvent.pointerMove(svg, { pointerId: 1 });
        fireEvent.pointerUp(svg, { pointerId: 1 });

        expect(screen.getByTestId('settlement-inspector')).toBeTruthy();
        expect(screen.queryByTestId('settlement-building-popover')).toBeNull();
    });

    // The visitor's lane arms on the PRESS (settlement-maps plan §4 item
    // 5.4): a click event can never survive the pan's pointer capture (the
    // POILayer hit-area law), so the press is the only honest seam.
    it('a visitor press opens the popover for a BOUND building…', async () => {
        await renderMap({ isLocalhost: false }, BOUND_TOWN);
        stubBoardPointer(screen.getByTestId('settlement-map-board'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        expect(screen.getByTestId('settlement-building-popover')).toBeTruthy();
    });

    it('…but NOT for bare architecture (nothing to show, nothing opens)', async () => {
        await renderMap({ isLocalhost: false });
        stubBoardPointer(screen.getByTestId('settlement-map-board'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        expect(screen.queryByTestId('settlement-building-popover')).toBeNull();
    });

    it('the visitor popover carries the Enter lane only with a valid adjacent link', async () => {
        // The link probe is VALID (the interior resolves) so the ONLY gate left
        // is adjacency: a visitor with NO token on the doorstep gets no Enter.
        // (Isolates the visitor-specific gate — the GM Enter face is pinned
        // below, and the hook's positive/negative pair lives in useSettlementWeave.)
        mapsService.loadMapData.mockImplementation((campaign, name) => (
            name === 'phandalin' ? Promise.resolve(LINKED_TOWN) : Promise.resolve(null)
        ));
        mapsService.loadMaps.mockResolvedValue({ maps: [] });
        render(
            <SettlementMap
                campaignName="test-campaign"
                mapName="phandalin"
                parentDisplayName="Phandalin"
                onBack={vi.fn()}
                isLocalhost={false}
                localCharacterName="Thorin"
            />,
        );
        await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());
        stubBoardPointer(screen.getByTestId('settlement-map-board'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        expect(screen.getByTestId('settlement-building-popover')).toBeTruthy();
        expect(screen.queryByTestId('settlement-building-enter')).toBeNull();
    });
});

describe('SettlementMap — Phase-4 Enter law (render face)', () => {
    it('the GM enters the linked interior through the shared history chain', async () => {
        const onPoiEntered = vi.fn();
        await renderMap(
            { onPoiEntered },
            LINKED_TOWN,
            vi.fn().mockResolvedValue({ maps: [DUNGEON_ROW] }),
        );
        stubBoardPointer(screen.getByTestId('settlement-map-board'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        fireEvent.pointerUp(screen.getByTestId('settlement-map-board'), { pointerId: 1 });

        fireEvent.click(screen.getByTestId('settlement-building-enter'));
        await waitFor(() => expect(onPoiEntered).toHaveBeenCalledWith('Dungeon Vault'));
    });

    it('a confirmed-missing target self-heals the row (GM) with the named notice', async () => {
        const onPoiEntered = vi.fn();
        const loadMapsFn = vi.fn()
            .mockResolvedValueOnce({ maps: [DUNGEON_ROW] })  // the picker list
            .mockResolvedValue({ maps: [] });                 // the re-check: gone
        // The probe snapshot says VALID (loadMapData resolves for any name),
        // so the Enter button arms — and the click's re-check is the honest
        // last line: confirmed missing ⇒ refuse + unlink + name it.
        await renderMap({ onPoiEntered }, LINKED_TOWN, loadMapsFn);

        stubBoardPointer(screen.getByTestId('settlement-map-board'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        fireEvent.pointerUp(screen.getByTestId('settlement-map-board'), { pointerId: 1 });
        fireEvent.click(screen.getByTestId('settlement-building-enter'));

        await waitFor(() => expect(screen.getByTestId('settlement-map-notice').textContent)
            .toContain('no longer exists'));
        expect(onPoiEntered).not.toHaveBeenCalled();
        // The self-heal: the row's linkedMap is null — the popover's Enter
        // retires at once and the inspector's picker reads "— None —".
        expect(screen.queryByTestId('settlement-building-enter')).toBeNull();
        fireEvent.click(screen.getByTestId('settlement-building-popover-close'));
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        expect(screen.getByTestId('inspector-linked-map').value).toBe('');
    });
});

// ── Encounter bind + start lane (encounter-map-bindings Phase 2) ───────────
// The building popover's GM-only Encounter section + the Start door: the
// popover only OFFERS the button (shared EncounterSection); the board owns
// the named confirm, the shared start-engine call and the notice toast
// (caller law: catch → toast — the failing layer owns the one console line).

const ENCOUNTER_ROW = { name: 'goblin-ambush', savedAt: '2026-12-27T00:00:00.000Z', effectiveXP: 300 };
const ENCOUNTER_TOWN = {
    ...TOWN,
    buildings: TOWN.buildings.map((b) => (
        b.id === 'b1' ? { ...b, encounterId: 'goblin-ambush' } : b
    )),
};

// The GM pure click (press + release, no movement) arms the popover alongside
// the selection — the same face the Phase-4 tests drive.
const openBuildingPopover = async (props = {}, doc = ENCOUNTER_TOWN) => {
    await renderMap(props, doc);
    const svg = screen.getByTestId('settlement-map-board');
    stubBoardPointer(svg);
    fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
    fireEvent.pointerUp(svg, { pointerId: 1 });
};

describe('SettlementMap — encounter popover + start door', () => {
    it('the GM popover resolves the bound encounter (formatted name + XP) and offers Start', async () => {
        loadEncounters.mockResolvedValue({ encounters: [ENCOUNTER_ROW] });
        await openBuildingPopover();

        expect(screen.getByTestId('settlement-building-popover')).toBeTruthy();
        expect(screen.getByTestId('poi-popover-encounter')).toBeTruthy();
        // The display name is formatEncounterName(raw lane name) — not the key.
        expect(screen.getByText('Goblin Ambush')).toBeTruthy();
        expect(screen.getByText(/300/)).toBeTruthy();
        expect(screen.getByTestId('poi-popover-start-encounter')).toBeTruthy();
    });

    it('Start arms the named confirm; confirming runs the shared engine and toasts the result', async () => {
        loadEncounters.mockResolvedValue({ encounters: [ENCOUNTER_ROW] });
        await openBuildingPopover();

        fireEvent.click(screen.getByTestId('poi-popover-start-encounter'));
        // One modal surface at a time: the popover retires, the confirm arms.
        expect(screen.queryByTestId('settlement-building-popover')).toBeNull();
        expect(screen.getByText('Start "Goblin Ambush"? Its monsters join the initiative board.')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Start Encounter' }));
        await waitFor(() => expect(startSavedEncounterFromMap).toHaveBeenCalledWith({
            campaignName: 'test-campaign',
            encounterName: 'goblin-ambush',
            characters: [],
        }));
        await waitFor(() => expect(screen.getByTestId('settlement-map-notice').textContent)
            .toContain('Goblin Ambush — 3 monsters joined the initiative board'));
    });

    it('canceling the confirm is fully inert (zero engine calls)', async () => {
        loadEncounters.mockResolvedValue({ encounters: [ENCOUNTER_ROW] });
        await openBuildingPopover();

        fireEvent.click(screen.getByTestId('poi-popover-start-encounter'));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        await waitFor(() => expect(screen.queryByText(/Its monsters join the initiative board\./)).toBeNull());
        expect(startSavedEncounterFromMap).not.toHaveBeenCalled();
    });

    it('a refused start toasts the refusal — the caller law (catch → toast, no console stacking)', async () => {
        loadEncounters.mockResolvedValue({ encounters: [ENCOUNTER_ROW] });
        startSavedEncounterFromMap.mockRejectedValueOnce(
            new Error('Start Encounter refused — "Goblin Ambush" has no monster roster'),
        );
        await openBuildingPopover();

        fireEvent.click(screen.getByTestId('poi-popover-start-encounter'));
        fireEvent.click(screen.getByRole('button', { name: 'Start Encounter' }));

        await waitFor(() => expect(screen.getByTestId('settlement-map-notice').textContent)
            .toContain('no monster roster'));
    });

    it('a visitor popover never carries the encounter section (GM-only lane + prop gate)', async () => {
        // jsdom's isLocalhostBrowser() answers TRUE (localhost hostname), so
        // the story lane DOES resolve the row here — the pin proves the
        // render-side gate alone keeps the face off the player card.
        loadEncounters.mockResolvedValue({ encounters: [ENCOUNTER_ROW] });
        await openBuildingPopover({ isLocalhost: false });

        // The visitor press lane arms the popover (the row IS bound)…
        expect(screen.getByTestId('settlement-building-popover')).toBeTruthy();
        // …but the encounter face never reaches a player.
        expect(screen.queryByTestId('poi-popover-encounter')).toBeNull();
        expect(screen.queryByTestId('poi-popover-start-encounter')).toBeNull();
    });
});

// ── The overlap law (owner ruling 2026-12-16, plan §9.14) ──────────────────
// Occupied cells are DISJOINT across ALL building rows: the placement ghost
// tints red over an occupied footprint, the place lane refuses with the
// neighbor named in the notice, and a drag that would land on another row
// shows the red preview outline and SNAPS BACK on release. OVERLAP_TOWN
// carries NO roads so the place law's re-face is a no-op — the anchor under
// the cursor IS what gets written (the with-roads snap law is pinned by the
// Phase-2 placement test).

const OVERLAP_TOWN = {
    ...TOWN,
    roads: [],
    buildings: [
        { id: 'b1', type: 'inn', name: 'The Prancing Pony', x: 10, y: 26, w: 4, h: 3, rotation: 0, autoFacing: false, visible: true, linkedMap: null },
        { id: 'b2', type: 'market_square', name: 'Market Square', x: 20, y: 20, w: 6, h: 6, rotation: 0, autoFacing: false, visible: true, linkedMap: null },
    ],
};

const armBakery = () => {
    fireEvent.click(screen.getByTestId('tool-buildings'));
    fireEvent.click(screen.getByTestId('palette-bakery'));
};

describe('SettlementMap — the overlap law (plan §9.14)', () => {
    it('the placement ghost tints RED (data-overlap) over an occupied footprint and gold over clear ground', async () => {
        await renderMap({}, OVERLAP_TOWN);
        armBakery();
        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);
        // Hover cell (22,22): the bakery's 2×2 anchor (21,21) lands inside
        // Market Square (x20–25, y20–25).
        state.x = 900;
        state.y = 900;
        fireEvent.pointerMove(svg, { pointerId: 1 });
        expect(screen.getByTestId('settlement-placement-ghost').getAttribute('data-overlap')).toBe('true');
        // Clear ground (cell 42,42): the attribute is absent, the gold stroke stands.
        state.x = 1700;
        state.y = 1700;
        fireEvent.pointerMove(svg, { pointerId: 1 });
        expect(screen.getByTestId('settlement-placement-ghost').hasAttribute('data-overlap')).toBe(false);
    });

    it('placing onto an occupied footprint is REFUSED: nothing lands, the notice names the neighbor', async () => {
        await renderMap({}, OVERLAP_TOWN);
        armBakery();
        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);
        state.x = 900;
        state.y = 900;
        fireEvent.pointerDown(svg, { pointerId: 1 });
        // No new row — the document is untouched…
        expect(svg.querySelectorAll('g.settlement-building').length).toBe(2);
        // …and the refusal is never silent (the notice lane).
        const notice = screen.getByTestId('settlement-map-notice');
        expect(notice.textContent).toContain('Blocked');
        expect(notice.textContent).toContain('Market Square');
    });

    it('placing on clear ground still commits (the law refuses overlaps, not placement)', async () => {
        await renderMap({}, OVERLAP_TOWN);
        armBakery();
        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);
        state.x = 1700;
        state.y = 1700;
        fireEvent.pointerDown(svg, { pointerId: 1 });
        expect(svg.querySelectorAll('g.settlement-building').length).toBe(3);
        expect(screen.queryByTestId('settlement-map-notice')).toBeNull();
    });

    it('dragging onto an occupied footprint tints the preview red and SNAPS BACK on release', async () => {
        await renderMap({}, OVERLAP_TOWN);
        const svg = screen.getByTestId('settlement-map-board');
        const state = stubBoardPointer(svg);
        // Press a cell of The Prancing Pony (cell 11,27).
        state.x = 460;
        state.y = 1100;
        const stored = svg.querySelector('g.settlement-building[data-building-id="b1"]').getAttribute('transform');
        fireEvent.pointerDown(screen.getByText('The Prancing Pony'), { pointerId: 1 });
        // Drag to cell (22,22): the 4×3 footprint lands inside Market Square.
        state.x = 900;
        state.y = 900;
        fireEvent.pointerMove(svg, { pointerId: 1 });
        expect(screen.getByTestId('building-drag-overlap')).toBeTruthy();
        fireEvent.pointerUp(svg, { pointerId: 1 });
        // Snap back: the stored anchor stands, the notice names the neighbor.
        const after = svg.querySelector('g.settlement-building[data-building-id="b1"]').getAttribute('transform');
        expect(after).toBe(stored);
        expect(screen.getByTestId('settlement-map-notice').textContent).toContain('Market Square');
        expect(screen.queryByTestId('building-drag-overlap')).toBeNull();
    });
});

// ── Phase 5: the 2D⇄3D stage swap (plan §4 Phase 5) ──────────────────────
// The Settlement3D stub stands in for the WebGL lane (jsdom has no GPU);
// the pins are the WIRING laws: the toolbar button (every origin), the stage
// replacing the whole authoring subtree, the exit button restoring it, and
// the board title flowing into the diorama header.
vi.mock('./Settlement3D/Settlement3D.jsx', () => ({
    default: ({ title, isLocalhost, onExit }) => (
        <div data-testid="settlement3d-stub" data-localhost={String(isLocalhost)}>
            <span data-testid="settlement3d-title">{title}</span>
            <button type="button" data-testid="settlement3d-exit" onClick={onExit}>2D</button>
        </div>
    ),
}));

describe('SettlementMap — Phase 5 3D stage swap', () => {
    it('the toolbar carries the 3D button and the swap mounts the diorama', async () => {
        await renderMap();
        fireEvent.click(screen.getByTestId('tool-3d'));
        const stage = screen.getByTestId('settlement3d-stub');
        expect(stage).toBeTruthy();
        // The title flows through (displayName law) and the whole authoring
        // subtree is replaced — the 2D board is GONE while 3D dwells.
        expect(screen.getByTestId('settlement3d-title').textContent).toBe('Phandalin');
        expect(screen.queryByTestId('settlement-map-board')).toBeNull();
        expect(screen.queryByTestId('settlement-map-toolbar')).toBeNull();
    });

    it('the exit button restores the 2D board and the swap never writes the document', async () => {
        await renderMap();
        const savesBefore = mapsService.saveMapData.mock.calls.length;
        fireEvent.click(screen.getByTestId('tool-3d'));
        fireEvent.click(screen.getByTestId('settlement3d-exit'));
        expect(screen.getByTestId('settlement-map-board')).toBeTruthy();
        expect(screen.getByTestId('settlement-map-toolbar')).toBeTruthy();
        expect(screen.queryByTestId('settlement3d-stub')).toBeNull();
        // per-client view state — no server lane, no document write
        expect(mapsService.saveMapData.mock.calls.length).toBe(savesBefore);
    });

    it('the 3D swap is per-client view state — visitors get the button too', async () => {
        await renderMap({ isLocalhost: false });
        const button = screen.getByTestId('tool-3d');
        expect(button).toBeTruthy();
        fireEvent.click(button);
        expect(screen.getByTestId('settlement3d-stub').getAttribute('data-localhost')).toBe('false');
    });
});

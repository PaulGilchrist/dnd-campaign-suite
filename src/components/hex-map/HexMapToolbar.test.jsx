// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:58:32
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HexMapToolbar from './HexMapToolbar.jsx';
import { TOOL_NONE, TOOL_PAINT, TOOL_ERASE, TOOL_RIVER, TOOL_ROAD, TOOL_TRAVEL, hexColsForSquare } from '../../config/outdoorConfig';

// Tool button titles mirror the component's title props.
// Keeping them local avoids importing from the component source,
// but they must stay in sync with HexMapToolbar.jsx.
const TOOL_TITLES = {
    [TOOL_PAINT]: 'Paint terrain',
    [TOOL_ERASE]: 'Erase terrain paint (re-click Paint rivers tool to remove river hexes)',
    [TOOL_RIVER]: 'Paint rivers',
    [TOOL_ROAD]: 'Connect cities and settlements with roads',
    [TOOL_TRAVEL]: 'Travel mode — plan and execute overland travel',
};

// Accessible name per tool button: all mirror their title except erase,
// which keeps the short name "Erase terrain" (split pinned by the aria census).
const TOOL_NAMES = { ...TOOL_TITLES, [TOOL_ERASE]: 'Erase terrain' };

// The GM toolbar's full button contract: exact set and DOM order (byte-for-byte).
// The trailing 'Resize map' door (plan map-resize.md) renders inside the
// grid-size block, after the zoom controls. The encounters-panel toggle
// (encounter-map-bindings) rides the editor-tools GM gate, right after the
// road tool — placement is a GM act, so it never appears in the visitor set.
const BUTTON_TITLE_ORDER = [
    'Back to maps',
    TOOL_TITLES[TOOL_PAINT],
    TOOL_TITLES[TOOL_ERASE],
    TOOL_TITLES[TOOL_RIVER],
    TOOL_TITLES[TOOL_ROAD],
    'Open encounters panel',
    TOOL_TITLES[TOOL_TRAVEL],
    'Open POI panel',
    'Manage marching order',
    'Print map',
    'Zoom in',
    'Zoom out',
    'Reset view',
    'Center on party',
    'Resize map',
];

// bug-lan-player-terrain-paint-persists: the GM-only editor cluster (paint/
// erase/rivers/roads + grid input) never renders for a network client; the
// shared lanes (travel, POI, marching, 3D, print, zoom) stay, in order.
const VISITOR_TITLE_ORDER = [
    'Back to maps',
    TOOL_TITLES[TOOL_TRAVEL],
    'Open POI panel',
    'Manage marching order',
    'View map in 3D',
    'Print map',
    'Zoom in',
    'Zoom out',
    'Reset view',
    'Center on party',
];

describe('HexMapToolbar', () => {
    let props;
    // A stable container per test so repeat renderToolbar() calls replace
    // (not stack) content — RTL only auto-unmounts between tests, not renders.
    let container;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        props = {
            onBack: vi.fn(),
            mapName: 'Test Map',
            tool: TOOL_NONE,
            setTool: vi.fn(),
            selectedTerrain: 'grassland',
            setSelectedTerrain: vi.fn(),
            terrainTypes: [
                { id: 'grassland', name: 'Grassland', fill: '#4a7c3f' },
                { id: 'forest', name: 'Forest', fill: '#2d5a1e' },
                { id: 'water', name: 'Water', fill: '#3a6ea5' },
            ],
            zoomIn: vi.fn(),
            zoomOut: vi.fn(),
            resetView: vi.fn(),
            zoom: 1.0,
            poiPanelOpen: false,
            setPoiPanelOpen: vi.fn(),
            encounterPanelOpen: false,
            setEncounterPanelOpen: vi.fn(),
            gridSize: 30,
            hexCols: hexColsForSquare(30),
            // Resize lane (plan map-resize.md) — the directional grow/shrink
            // door replaced the plain grid-size number input.
            campaignName: 'test-campaign',
            resizeMapName: 'test-map',
            worldAtlasLocked: false,
            onResized: vi.fn(),
            marchingOrderOpen: false,
            setMarchingOrderOpen: vi.fn(),
            marchingOrder: [],
            // GM (localhost) view is the byte-order census below; the LAN
            // differential is the visitor arm of the same test (rerender).
            isLocalhost: true,
        };
    });

    afterEach(() => {
        container.remove();
    });

    function renderToolbar(overrideProps = {}) {
        return render(<HexMapToolbar {...props} {...overrideProps} />, { container });
    }

    const titleBytes = () =>
        [...container.querySelectorAll('button[title]')].map(b => b.getAttribute('title'));

    // Three-arm census (MapToolbar #2192 canon): GM full editor set, then a
    // no-remount rerender into the read-only visitor set. The visitor arm
    // feeds tool: TOOL_PAINT so the test proves hiding even when props imply
    // an armed editor state (the cluster must not render, let alone show its
    // active face or the terrain-selector swatches). Third arm: a host that
    // omits isLocalhost entirely gets the same safe read-only default.
    it('renders the exact button set and order for GM, read-only set for a visitor', () => {
        renderToolbar();
        expect(titleBytes()).toEqual(BUTTON_TITLE_ORDER);

        renderToolbar({ isLocalhost: false, tool: TOOL_PAINT, onEnter3D: vi.fn() });
        expect(titleBytes()).toEqual(VISITOR_TITLE_ORDER);
        expect(container.querySelector('.hex-map-grid-size')).toBeNull();
        expect(container.querySelector('.terrain-selector')).toBeNull();

        // Default-prop arm: isLocalhost defaults to false (safe read-only),
        // so the editor cluster, terrain selector and grid input stay hidden
        // — full byte-order census (no 3D handler supplied here).
        const noHost = { ...props };
        delete noHost.isLocalhost;
        render(<HexMapToolbar {...noHost} />, { container });
        expect(titleBytes()).toEqual([
            'Back to maps',
            TOOL_TITLES[TOOL_TRAVEL],
            'Open POI panel',
            'Manage marching order',
            'Print map',
            'Zoom in',
            'Zoom out',
            'Reset view',
            'Center on party',
        ]);
        expect(container.querySelector('.terrain-selector')).toBeNull();
        expect(container.querySelector('.hex-map-grid-size')).toBeNull();
    });

    // a0211afcb precedent: icon-only buttons mirror their title into an
    // aria-label so harnesses can reach them by accessible name. One
    // intentional split: the erase button keeps its short accessible name
    // ("Erase terrain") while the title carries the terrain-vs-rivers
    // contract clarification (2026-10-27 QA run I — tooltip only, no rename).
    // The open-state toggle copies mirror too — pinned by the panel-toggle
    // test's open-face title assertions below.
    it('mirrors every button title into its aria-label', () => {
        const checkMirror = () => {
            const buttons = [...container.querySelectorAll('button')];
            expect(buttons.length).toBe(BUTTON_TITLE_ORDER.length);
            for (const button of buttons) {
                const title = button.getAttribute('title');
                if (title === TOOL_TITLES[TOOL_ERASE]) {
                    expect(button.getAttribute('aria-label')).toBe('Erase terrain');
                } else {
                    expect(button.getAttribute('aria-label')).toBe(title);
                }
            }
            // The split branch actually fired (non-vacuous).
            expect(buttons.some(b => b.getAttribute('aria-label') === 'Erase terrain')).toBe(true);
            expect(container.querySelectorAll('button:not([aria-label])')).toHaveLength(0);
        };

        renderToolbar();
        checkMirror();
    });

    it('renders displayName in preference to mapName', () => {
        renderToolbar({ mapName: 'Northern Wilds' });
        expect(screen.getByText('Northern Wilds')).toBeInTheDocument();

        renderToolbar({ mapName: 'Northern Wilds', displayName: 'The Wilds' });
        expect(screen.getByText('The Wilds')).toBeInTheDocument();
        expect(screen.queryByText('Northern Wilds')).not.toBeInTheDocument();
    });

    // Dynamic back label (backlog 2026-11-11 JV): with the map-history stack
    // armed, the button names the map its press pops — title AND aria-label —
    // and the press stays a bare onBack click. Slug title-casing itself is
    // owned by backToMapLabel.test.js:26; here we own the toolbar wiring:
    // prop → both faces, and the no-remount revert to the byte-identical
    // static "Back to maps" (already census-pinned above) on null.
    it('names the popped map while armed and reverts to the static label on null', () => {
        renderToolbar({ backMapTarget: { mapName: 'jv-travel', mapDisplayName: 'JV Travel' } });
        const button = screen.getByRole('button', { name: 'Back to JV Travel' });
        expect(button).toHaveAttribute('title', 'Back to JV Travel');
        expect(screen.queryByTitle('Back to maps')).not.toBeInTheDocument();
        fireEvent.click(button);
        expect(props.onBack).toHaveBeenCalledTimes(1);

        renderToolbar({ backMapTarget: null });
        expect(screen.getByRole('button', { name: 'Back to maps' }))
            .toHaveAttribute('title', 'Back to maps');
    });

    // Simple fire-and-forget buttons: click routes to exactly the right prop,
    // once. HexMap.test.jsx mocks the toolbar, so the REAL button→prop wiring
    // is owned here (its container seams prove the props do something).
    it.each([
        ['Back to maps', 'onBack'],
        ['Zoom in', 'zoomIn'],
        ['Zoom out', 'zoomOut'],
        ['Reset view', 'resetView'],
    ])('%s calls %s once', (name, propKey) => {
        renderToolbar();
        fireEvent.click(screen.getByRole('button', { name }));
        expect(props[propKey]).toHaveBeenCalledTimes(1);
    });

    it('prints the map when the print button is clicked', () => {
        const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
        renderToolbar();
        fireEvent.click(screen.getByRole('button', { name: 'Print map' }));
        expect(printSpy).toHaveBeenCalledTimes(1);
        printSpy.mockRestore();
    });

    // Tool family (paint/erase/river/road/travel): arm → exact payload once,
    // only-armed .active face, disarm → TOOL_NONE once; terrain selector
    // belongs to paint/erase only. This also owns the erase button's
    // behavior (tooltip-only change, Run I 2026-10-27) and the travel
    // button's arm/disarm payload bytes.
    it.each(Object.entries(TOOL_NAMES))(
        'tool %s: arms with payload, is the only active tool, disarms to NONE',
        (tool, name) => {
            renderToolbar({ tool: TOOL_NONE });
            const button = screen.getByRole('button', { name });
            expect(button).not.toHaveClass('active');

            fireEvent.click(button);
            expect(props.setTool).toHaveBeenCalledTimes(1);
            expect(props.setTool).toHaveBeenCalledWith(tool);

            props.setTool.mockClear();
            // The travel button's .active face is the COMMITTED travel-open
            // boolean (travelActive), not the tool byte — feed it for the
            // armed re-render (improve JT 2026-11-11 parity law).
            renderToolbar({ tool, travelActive: tool === TOOL_TRAVEL });
            expect(screen.getByRole('button', { name })).toHaveClass('active');
            for (const [otherTool, otherName] of Object.entries(TOOL_NAMES)) {
                if (otherTool !== tool) {
                    expect(screen.getByRole('button', { name: otherName })).not.toHaveClass('active');
                }
            }

            // Terrain selector belongs to paint/erase only.
            const selectorVisible = tool === TOOL_PAINT || tool === TOOL_ERASE;
            if (selectorVisible) {
                expect(screen.getByTitle('Grassland')).toBeInTheDocument();
            } else {
                expect(screen.queryByTitle('Grassland')).not.toBeInTheDocument();
            }

            fireEvent.click(screen.getByRole('button', { name }));
            expect(props.setTool).toHaveBeenCalledTimes(1);
            expect(props.setTool).toHaveBeenCalledWith(TOOL_NONE);
        }
    );

    // Travel committed-face parity (improve JT 2026-11-11): .active AND
    // aria-pressed both mirror the ONE `travelActive` boolean the host mounts
    // TravelPanel on — never the raw tool byte. End-to-end sync is pinned at
    // the host layer by HexMap.travel-toggle-adoption.test.jsx; click payloads
    // are owned by the tool-family it.each above. Here: the prop-level contract
    // only — an uncommitted press never paints a ghost face.
    it('travel button faces mirror the committed travelActive boolean, never the raw tool byte', () => {
        const face = () => screen.getByRole('button', { name: TOOL_TITLES[TOOL_TRAVEL] });

        // Intent without commit (e.g. fresh-mount absorbed press): honest
        // unpressed face, attribute present and false — the divergent arm
        // (tool byte armed, commit boolean not) is the whole law; the plain
        // unarmed baseline is already pinned by the tool-family it.each.
        renderToolbar({ tool: TOOL_TRAVEL, travelActive: false });
        expect(face()).toHaveAttribute('aria-pressed', 'false');
        expect(face()).not.toHaveClass('active');

        // Commit landed: BOTH faces flip on the same boolean.
        renderToolbar({ tool: TOOL_TRAVEL, travelActive: true });
        expect(face()).toHaveAttribute('aria-pressed', 'true');
        expect(face()).toHaveClass('active');
    });

    it('swatch click selects the terrain and arms paint; only the selected swatch is active', () => {
        renderToolbar({ tool: TOOL_PAINT, selectedTerrain: 'forest' });
        // Only the selected terrain's swatch carries the active face.
        expect(screen.getByTitle('Forest')).toHaveClass('active');
        expect(screen.getByTitle('Grassland')).not.toHaveClass('active');
        expect(screen.getByTitle('Water')).not.toHaveClass('active');

        fireEvent.click(screen.getByTitle('Forest'));
        expect(props.setSelectedTerrain).toHaveBeenCalledTimes(1);
        expect(props.setSelectedTerrain).toHaveBeenCalledWith('forest');
        expect(props.setTool).toHaveBeenCalledTimes(1);
        expect(props.setTool).toHaveBeenCalledWith(TOOL_PAINT);

        // Clicking a swatch while ERASE is active switches to paint.
        props.setSelectedTerrain.mockClear();
        props.setTool.mockClear();
        renderToolbar({ tool: TOOL_ERASE });
        fireEvent.click(screen.getByTitle('Water'));
        expect(props.setSelectedTerrain).toHaveBeenCalledWith('water');
        expect(props.setTool).toHaveBeenCalledWith(TOOL_PAINT);
    });

    it.each([
        [1.0, '50%'],
        [2.0, '100%'],
        [0.25, '13%'], // rounds half-up: 12.5 → 13
    ])('displays zoom %s as %s', (zoom, expected) => {
        renderToolbar({ zoom });
        expect(screen.getByText(expected)).toBeInTheDocument();
    });

    it('exposes the grid dimension readout and the Resize door (plan map-resize.md)', () => {
        renderToolbar({ gridSize: 40, hexCols: hexColsForSquare(40) });
        // The readout names the DOCUMENT's column count (square law), never a
        // fixed multiple of the rows.
        expect(screen.getByText('35×40')).toBeInTheDocument();
        // The plain grid-size number input (which grew blank space on one side
        // without renumbering) is REPLACED by the directional resize door — the
        // server renumbers the whole board, so the toolbar no longer PUTs a raw
        // gridSize.
        expect(screen.queryByRole('spinbutton')).toBeNull();
        expect(screen.getByRole('button', { name: 'Resize map' })).toBeInTheDocument();
    });

    it('hides the Resize door on an atlas-locked (carved) map', () => {
        renderToolbar({ worldAtlasLocked: true });
        expect(screen.queryByRole('button', { name: 'Resize map' })).toBeNull();
    });

    // Panel toggles: closed face → setter(true) once; open face byte + .active
    // → setter(false) once. No aria-pressed on these (the open copy IS the
    // face; mirrored by the aria census above).
    it.each([
        ['poiPanelOpen', 'setPoiPanelOpen', 'Open POI panel', 'Close POI panel'],
        ['encounterPanelOpen', 'setEncounterPanelOpen', 'Open encounters panel', 'Close encounters panel'],
        ['marchingOrderOpen', 'setMarchingOrderOpen', 'Manage marching order', 'Close marching order'],
    ])('%s toggle: opens once, open face is active, closes once', (openKey, setterKey, closedName, openName) => {
        renderToolbar({ [openKey]: false });
        fireEvent.click(screen.getByRole('button', { name: closedName }));
        expect(props[setterKey]).toHaveBeenCalledTimes(1);
        expect(props[setterKey]).toHaveBeenCalledWith(true);

        props[setterKey].mockClear();
        renderToolbar({ [openKey]: true });
        const open = screen.getByRole('button', { name: openName });
        // The open copy mirrors into BOTH faces (open-state arm of the
        // a0211afcb title→aria-label census law).
        expect(open).toHaveAttribute('title', openName);
        expect(open).toHaveClass('active');
        fireEvent.click(open);
        expect(props[setterKey]).toHaveBeenCalledTimes(1);
        expect(props[setterKey]).toHaveBeenCalledWith(false);
    });

    it('shows the marching order count only when non-empty', () => {
        renderToolbar({ marchingOrder: [] });
        expect(screen.queryByText(/^\d+$/)).not.toBeInTheDocument();

        renderToolbar({ marchingOrder: [{ id: 1 }, { id: 2 }] });
        expect(screen.getByText('2')).toBeInTheDocument();
    });

    // 3D diorama entry (indoor MapToolbar.jsx twin): renders ONLY when the
    // host supplies the handler, fires once, and mirrors title into the
    // accessible name. Its slot (between the marching toggle and Print) is
    // already pinned by the visitor-arm census above, which supplies
    // onEnter3D and asserts the full VISITOR_TITLE_ORDER.
    it('renders the 3D button only when onEnter3D is provided and invokes it once', () => {
        renderToolbar();
        expect(screen.queryByTitle('View map in 3D')).not.toBeInTheDocument();

        const onEnter3D = vi.fn();
        renderToolbar({ onEnter3D });
        const button = screen.getByRole('button', { name: 'View map in 3D' });
        expect(button).toHaveAttribute('title', 'View map in 3D');
        fireEvent.click(button);
        expect(onEnter3D).toHaveBeenCalledTimes(1);
    });

    // Weather-sound toggle (owner ruling 2026-12-10): host-gated like the 3D
    // button; a PER-CLIENT listening choice, so every origin that sees the
    // host-supplied handler may flip it. Face mirrors the pref (.active +
    // aria-pressed), title/aria-label mirror each other (the a0211afcb
    // census law), one click fires the handler once. Slot: right after the
    // marching-order toggle.
    it('renders the weather-sound toggle only when the host supplies the handler', () => {
        renderToolbar();
        expect(screen.queryByTitle('Mute weather sounds')).not.toBeInTheDocument();
        expect(screen.queryByTitle('Enable weather sounds')).not.toBeInTheDocument();

        const onToggle = vi.fn();
        renderToolbar({ onToggleWeatherSound: onToggle, weatherSoundOn: true });
        const titles = titleBytes();
        expect(titles.indexOf('Mute weather sounds')).toBe(titles.indexOf('Manage marching order') + 1);
        const on = screen.getByRole('button', { name: 'Mute weather sounds' });
        expect(on).toHaveAttribute('title', 'Mute weather sounds');
        expect(on).toHaveAttribute('aria-pressed', 'true');
        expect(on).toHaveClass('active');
        fireEvent.click(on);
        expect(onToggle).toHaveBeenCalledTimes(1);

        renderToolbar({ onToggleWeatherSound: onToggle, weatherSoundOn: false });
        const off = screen.getByRole('button', { name: 'Enable weather sounds' });
        expect(off).toHaveAttribute('title', 'Enable weather sounds');
        expect(off).toHaveAttribute('aria-pressed', 'false');
        expect(off).not.toHaveClass('active');
        fireEvent.click(off);
        expect(onToggle).toHaveBeenCalledTimes(2);
    });

    // Big-picture atlas toggle (map-campaign-weave §4): host-gated like the
    // 3D/weather buttons, but a read-only view feature — every origin gets
    // it. Face mirrors the bigPicture boolean (label copy + aria-pressed +
    // .active); one click fires the handler once. The hook's on/off state
    // machine is owned by usePoiWeave.test.js and the framing math by
    // hexViewMath.test.js — here: the toolbar button contract only.
    it('renders the big-picture toggle only when the host supplies the handler, with a committed face', () => {
        renderToolbar();
        expect(screen.queryByRole('button', { name: /big-picture mode/i })).not.toBeInTheDocument();

        const onToggle = vi.fn();
        renderToolbar({ onToggleBigPicture: onToggle, bigPicture: false });
        const closed = screen.getByRole('button', { name: 'Big-picture mode — frame the whole journey' });
        expect(closed).toHaveAttribute('aria-pressed', 'false');
        expect(closed).not.toHaveClass('active');
        fireEvent.click(closed);
        expect(onToggle).toHaveBeenCalledTimes(1);

        renderToolbar({ onToggleBigPicture: onToggle, bigPicture: true });
        const open = screen.getByRole('button', { name: 'Exit big-picture mode' });
        expect(open).toHaveAttribute('aria-pressed', 'true');
        expect(open).toHaveClass('active');
        fireEvent.click(open);
        expect(onToggle).toHaveBeenCalledTimes(2);
    });
});

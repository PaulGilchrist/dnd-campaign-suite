// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ─── Lane: POIContextMenu — menu face contract ───────────────────────────────
// Owned here: option census/labels per POI state, click dispatch payloads and
// the close contract, the native-confirm-free Delete contract, the
// arbitrary-key zero-write guard, link-picker faces (source-kind routing,
// open/pick placement+payload, empty hints, six-item cap, close-button
// reset), Escape dismiss-zero-write (focus-agnostic window listener, picker
// state reset, no surviving listener), the inline rename editor
// (pre-fill / Enter+blur commit / Escape revert + blur-race guard /
// refused-blank rollback), and backdrop stopPropagation.
// NOT OWNED — cited to owner lanes:
//   keyboard tier (open-focus, arrow rove, Enter/Space activation, focus
//     restore)      → POIContextMenu.keyboard.test.jsx (hex host) and
//     ../map/ItemContextMenu.keyboard.test.jsx (the shared MenuOption
//     Enter+Space seam — ONE component, ONE activation branch, MenuOption.jsx:17)
//   viewport clamp geometry                      → POIContextMenu.viewport-clamp.test.jsx
//   Bind… row + row-shift math                    → POIContextMenu.bind.test.jsx
//   staged delete descriptor + cancel inertness  → usePoiManagement.test.js
//   host wiring (toolbar, selection state)       → HexMap.test.jsx
//
// Trimmed 2026-12-25 (improve-and-trim pass): dropped the per-row Enter/Space
// activation it.each (hex Enter activation is pinned by keyboard.test.jsx
// rove→activate + rename-arm; Space rides the SAME MenuOption branch and is
// pinned with exact args/once/preventDefault by the indoor seam suite; the
// per-row payloads are pinned by this file's click lane) and the picker Enter
// face (same shared seam + picker rows' rove membership in keyboard.test.jsx
// + the picker click face below). Dropped the Escape "menu root" target case
// (implied by the menuitem+board pair: any listener at-or-below the root
// passes the menuitem case; only a window-level listener passes the board
// case). Dropped the empty-label pre-fill case (as written it is
// indistinguishable from the 'City A' case — `label || ''` only differs for
// a MISSING label, which the app never produces). Consolidated the rename
// Escape-revert and blur-race tests into one sequence (the race is a strict
// superset) and parameterized the two picker source-kind and two empty-hint
// tests (the hints gained a zero-link assertion).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import POIContextMenu from './POIContextMenu.jsx';

const BASE_POI = { id: 'poi-1', type: 'city', col: 0, row: 0, label: 'City A', visible: true, linkedMap: null };

// Accessible option names in DOM order (options + the ✕ close row are all
// role="menuitem"; the rename input is a separate role=textbox).
function menuitemNames() {
    return screen.getAllByRole('menuitem').map((el) => el.textContent.trim());
}

describe('POIContextMenu', () => {
    let defaultProps;
    // "Delete" no longer rides a native confirm (backlog 2026-11-01 BA): the
    // menu dispatches onDelete unconditionally — the parent stages the named
    // confirm through the shared requestDelete descriptor seam and renders it
    // in the DeleteConfirmModal role=dialog tier. Spy armed in every test to
    // lock that the menu itself is native-confirm-free.
    let confirmSpy;
    beforeEach(() => {
        confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        defaultProps = {
            selectedPoi: { id: 'poi-1', col: 0, row: 0 },
            pois: [BASE_POI],
            onToggleVisibility: vi.fn(),
            onDelete: vi.fn(),
            onRename: vi.fn(),
            onLinkMap: vi.fn(),
            onUnlinkMap: vi.fn(),
            onRemoveRoads: vi.fn(),
            setShowRename: vi.fn(),
            onClose: vi.fn(),
            linkMapsByKind: { indoor: [], settlement: [] },
            viewPortBounds: null,
            roads: [],
        };
    });

    afterEach(() => {
        confirmSpy.mockRestore();
    });

    function renderMenu(props = {}) {
        return render(<POIContextMenu {...defaultProps} {...props} />);
    }

    it.each([
        { name: 'no selected POI', selectedPoi: null },
        { name: 'selected POI not found in pois list', pois: [{ id: 'other-poi', col: 1, row: 1 }] },
    ])('renders nothing when %s', ({ selectedPoi, pois }) => {
        renderMenu({ selectedPoi, pois });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    // Full ordered option census per POI state: which items appear, their
    // labels (incl. road count and formatted linked-map name), and order, all
    // under the container's role="menu". The linked+2-roads case covers the
    // Unlink label, both road-direction filters, and the (n) count; Hide/Show
    // is the `visible !== false` idiom's two branches.
    it.each([
        {
            name: 'a visible, unlinked POI with no roads',
            pois: [BASE_POI],
            roads: [],
            options: ['Hide', 'Rename', 'Link to Map...', 'Delete', '✕'],
        },
        {
            name: 'a hidden POI',
            pois: [{ ...BASE_POI, visible: false }],
            roads: [],
            options: ['Show', 'Rename', 'Link to Map...', 'Delete', '✕'],
        },
        {
            name: 'a linked POI with roads in both directions',
            pois: [{ ...BASE_POI, linkedMap: 'map.json' }],
            roads: [
                { fromPoiId: 'poi-1', toPoiId: 'poi-2' },
                { fromPoiId: 'poi-3', toPoiId: 'poi-1' },
            ],
            options: ['Hide', 'Rename', 'Unlink Map (Map)', 'Delete', 'Remove Roads (2)', '✕'],
        },
    ])('renders exactly $options for $name', ({ pois, roads, options }) => {
        renderMenu({ pois, roads });
        expect(screen.getByRole('menu')).toBeInTheDocument();
        expect(menuitemNames()).toEqual(options);
    });

    // Every item click: exact payload to the owning callback, exactly once,
    // plus the close contract. Rename stays open inline (no onClose). Delete
    // is pinned by the dedicated no-native-confirm test below. The keyboard
    // activation face rides the shared MenuOption seam (see the header's
    // NOT OWNED list) and re-fires these same onActivate closures.
    it.each([
        { name: 'Hide', props: {}, item: 'Hide', callback: 'onToggleVisibility', args: ['poi-1'], expectClose: true },
        {
            name: 'Show',
            props: { pois: [{ ...BASE_POI, visible: false }] },
            item: 'Show',
            callback: 'onToggleVisibility',
            args: ['poi-1'],
            expectClose: true,
        },
        { name: 'Rename', props: {}, item: 'Rename', callback: 'setShowRename', args: ['poi-1'], expectClose: false },
        {
            name: 'Unlink Map',
            props: { pois: [{ ...BASE_POI, linkedMap: 'dungeon-map.json' }] },
            item: 'Unlink Map (Dungeon Map)',
            callback: 'onUnlinkMap',
            args: ['poi-1'],
            expectClose: true,
        },
        {
            name: 'Remove Roads',
            props: { roads: [{ fromPoiId: 'poi-1', toPoiId: 'poi-2' }] },
            item: 'Remove Roads (1)',
            callback: 'onRemoveRoads',
            args: ['poi-1'],
            expectClose: true,
        },
        { name: 'close button', props: {}, item: '✕', callback: 'onClose', args: [], expectClose: true },
    ])('clicking $name dispatches once and closes as expected', ({ props, item, callback, args, expectClose }) => {
        renderMenu(props);
        fireEvent.click(screen.getByText(item));
        expect(defaultProps[callback]).toHaveBeenCalledTimes(1);
        expect(defaultProps[callback]).toHaveBeenCalledWith(...args);
        if (expectClose) {
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
        } else {
            expect(defaultProps.onClose).not.toHaveBeenCalled();
        }
    });

    it('Delete arms the shared dialog tier: dispatches onDelete once with the id, closes the menu, never a native confirm', () => {
        renderMenu();
        fireEvent.click(screen.getByText('Delete'));
        expect(confirmSpy).not.toHaveBeenCalled();
        expect(defaultProps.onDelete).toHaveBeenCalledWith('poi-1');
        expect(defaultProps.onDelete).toHaveBeenCalledTimes(1);
        // The menu closes at the request — the staged dialog owns the
        // decision: cancel happens upstream (usePoiManagement.cancelDelete
        // never runs the closure → no setPois/setRoads write → the map's
        // autosave PUT lane never fires; see usePoiManagement.test.js).
        expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
    });

    it('stops pointer and click events from bubbling to the map beneath, without swallowing the menu action', () => {
        const mapClick = vi.fn();
        const mapPointerDown = vi.fn();
        render(
            <svg onClick={mapClick} onPointerDown={mapPointerDown}>
                <POIContextMenu {...defaultProps} />
            </svg>
        );
        fireEvent.pointerDown(screen.getByText('Hide'));
        fireEvent.click(screen.getByText('Hide'));
        expect(mapPointerDown).not.toHaveBeenCalled();
        expect(mapClick).not.toHaveBeenCalled();
        // The click was stopped, not swallowed: the menu action still dispatched once.
        expect(defaultProps.onToggleVisibility).toHaveBeenCalledTimes(1);
    });

    // The menu-level keydown (the shared useMenuRoving handler — its rove
    // faces are owned by POIContextMenu.keyboard.test.jsx) must stay
    // zero-write for every key that is not a rove/activation key.
    it('a non-activating key on a menuitem dispatches nothing (menu-local keys stay zero-write)', () => {
        renderMenu();
        fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Hide', exact: true }), { key: 'a' });
        Object.values(defaultProps)
            .filter((v) => typeof v === 'function')
            .forEach((fn) => expect(fn).not.toHaveBeenCalled());
    });

    describe('link picker', () => {
        // The source lists follow poiLinkSourceKind (settlement-maps plan §4
        // item 5.1): city/settlement POIs offer SETTLEMENT maps only, every
        // other type keeps the indoor-only picker.
        const BOTH_KINDS = {
            indoor: ['dungeon-map.json'],
            settlement: ['phandalin.json'],
        };

        it.each([
            { name: 'a city POI', type: 'city', shown: 'Phandalin', hidden: 'Dungeon Map' },
            { name: 'a non-city POI', type: 'dungeon', shown: 'Dungeon Map', hidden: 'Phandalin' },
        ])('$name offers only its own kind of maps', ({ type, shown, hidden }) => {
            renderMenu({ pois: [{ ...BASE_POI, type }], linkMapsByKind: BOTH_KINDS });
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(screen.getByText(shown)).toBeInTheDocument();
            expect(screen.queryByText(hidden)).not.toBeInTheDocument();
        });

        it('opens showing formatted map names between Link and Delete, then links and closes on pick', () => {
            renderMenu({ linkMapsByKind: { indoor: [], settlement: ['dungeon-map.json'] } });
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(menuitemNames()).toEqual(['Hide', 'Rename', 'Link to Map...', 'Dungeon Map', 'Delete', '✕']);
            fireEvent.click(screen.getByText('Dungeon Map'));
            expect(defaultProps.onLinkMap).toHaveBeenCalledWith('poi-1', 'dungeon-map.json');
            expect(defaultProps.onLinkMap).toHaveBeenCalledTimes(1);
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
        });

        // Each fixture leaves the POI's OWN kind empty and the OTHER kind
        // populated: the hint can only render if the correct list was chosen.
        it.each([
            {
                name: 'a city with no settlement maps',
                type: 'city',
                linkMapsByKind: { indoor: ['dungeon-map.json'], settlement: [] },
                hint: 'No settlement maps available',
            },
            {
                name: 'a non-city POI with no indoor maps',
                type: 'tower',
                linkMapsByKind: { indoor: [], settlement: ['phandalin.json'] },
                hint: 'No indoor maps available',
            },
        ])('shows the "$hint" face for $name and never links', ({ type, linkMapsByKind, hint }) => {
            renderMenu({ pois: [{ ...BASE_POI, type }], linkMapsByKind });
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(screen.getByText(hint)).toBeInTheDocument();
            expect(defaultProps.onLinkMap).not.toHaveBeenCalled();
        });

        it('caps the picker at six items', () => {
            const settlementMaps = Array.from({ length: 7 }, (_, i) => `map-0${i + 1}.json`);
            renderMenu({ linkMapsByKind: { indoor: [], settlement: settlementMaps } });
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(screen.getByText('Map 06')).toBeInTheDocument();
            expect(screen.queryByText('Map 07')).not.toBeInTheDocument();
        });

        it('closes the picker and the menu when the close button is clicked with the picker open', () => {
            renderMenu({ linkMapsByKind: { indoor: [], settlement: ['dungeon-map.json'] } });
            fireEvent.click(screen.getByText('Link to Map...'));
            fireEvent.click(screen.getByText('✕'));
            expect(screen.queryByText('Dungeon Map')).not.toBeInTheDocument();
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            expect(defaultProps.onLinkMap).not.toHaveBeenCalled();
        });
    });

    // Escape = dismiss-zero-write, riding the same onClose backdrop path as
    // the svg-root click (modal-family law of 3f41dc16b). The window-level
    // listener must answer regardless of where focus lives — a menuitem or
    // the board behind the menu — and it must NEVER activate the focused
    // option. (A menu-root target adds nothing: any listener at-or-below the
    // root passes the menuitem case, and only a window-level listener passes
    // the board case.) Escape inside the rename input is owned by the input's
    // own revert-and-close (see 'rename input' below; its onClose-times-1
    // assertion also pins that the window listener does not double-handle).
    describe('Escape dismissal (zero-write)', () => {
        function expectOnlyOnClose() {
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            ['onToggleVisibility', 'onDelete', 'onRename', 'onLinkMap', 'onUnlinkMap', 'onRemoveRoads', 'setShowRename']
                .forEach((key) => expect(defaultProps[key]).not.toHaveBeenCalled());
            expect(confirmSpy).not.toHaveBeenCalled();
        }

        it.each([
            { name: 'a menuitem', getTarget: () => screen.getByRole('menuitem', { name: 'Hide', exact: true }) },
            { name: 'the board behind the menu', getTarget: () => window },
        ])('Escape on $name dismisses via onClose with zero activation', ({ getTarget }) => {
            renderMenu();
            fireEvent.keyDown(getTarget(), { key: 'Escape' });
            expectOnlyOnClose();
        });

        it('closes an open link picker and re-opens cleanly after an Escape dismissal', () => {
            const pickerProps = { linkMapsByKind: { indoor: [], settlement: ['dungeon-map.json'] } };
            const { rerender } = renderMenu(pickerProps);
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(screen.getByText('Dungeon Map')).toBeInTheDocument();
            fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Dungeon Map', exact: true }), { key: 'Escape' });
            expect(defaultProps.onLinkMap).not.toHaveBeenCalled();
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            // Parent re-opens the same POI (selectedPoi toggled null → set):
            // the stale picker must not resurface.
            rerender(<POIContextMenu {...defaultProps} {...pickerProps} selectedPoi={null} />);
            rerender(<POIContextMenu {...defaultProps} {...pickerProps} />);
            expect(screen.getByRole('menu')).toBeInTheDocument();
            expect(screen.queryByText('Dungeon Map')).not.toBeInTheDocument();
        });

        it('leaves no live listener once the menu is closed (Escape dispatches nothing)', () => {
            const { rerender } = renderMenu();
            fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Hide', exact: true }), { key: 'Escape' });
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            rerender(<POIContextMenu {...defaultProps} selectedPoi={null} />);
            fireEvent.keyDown(window, { key: 'Escape' });
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
        });
    });

    describe('rename input', () => {
        it('shows an input pre-filled with the POI label when showRename matches this POI', () => {
            renderMenu({ showRename: 'poi-1' });
            expect(screen.getByRole('textbox')).toHaveValue('City A');
        });

        it('does not show the input when showRename targets another POI', () => {
            renderMenu({ showRename: 'other-poi' });
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        });

        it.each(['Enter', 'blur'])('commits the typed name and closes on %s', (trigger) => {
            renderMenu({ showRename: 'poi-1' });
            const input = screen.getByRole('textbox');
            fireEvent.change(input, { target: { value: 'Northern Bastion' } });
            if (trigger === 'Enter') {
                fireEvent.keyDown(input, { key: 'Enter' });
            } else {
                fireEvent.blur(input);
            }
            expect(defaultProps.onRename).toHaveBeenCalledWith('poi-1', 'Northern Bastion');
            expect(defaultProps.onRename).toHaveBeenCalledTimes(1);
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
        });

        // Improvement 2026-11-13 (backlog "POI inline rename has no cancel
        // face"): Escape = revert-and-close (the input's OWN handler; the
        // window listener's `.context-menu-input` guard keeps it from
        // double-handling, hence onClose exactly once), and a blur racing the
        // teardown must not resurrect the cancelled draft. The mocked onClose
        // changes no parent state, so the input stays mounted for the blur
        // face — the cancelled-draft guard has to swallow it.
        it('Escape reverts-and-closes, and a blur racing the teardown never commits the cancelled draft', () => {
            renderMenu({ showRename: 'poi-1' });
            const input = screen.getByRole('textbox');
            fireEvent.change(input, { target: { value: 'Abandoned Keep' } });
            fireEvent.keyDown(input, { key: 'Escape' });
            expect(defaultProps.onRename).not.toHaveBeenCalled();
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            fireEvent.blur(input);
            expect(defaultProps.onRename).not.toHaveBeenCalled();
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            // Every other mutation callback stays untouched too.
            ['onToggleVisibility', 'onDelete', 'onLinkMap', 'onUnlinkMap', 'onRemoveRoads', 'setShowRename']
                .forEach((key) => expect(defaultProps[key]).not.toHaveBeenCalled());
        });

        it('a refused blank commit visibly restores the old label and keeps the editor open', () => {
            // Stands in for usePoiManagement.handleRenamePoi's law: blank
            // is refused with `false` and nothing is written. The blur face
            // shares the same tryCommit closure pinned above.
            const onRename = vi.fn(() => false);
            renderMenu({ showRename: 'poi-1', onRename });
            const input = screen.getByRole('textbox');
            fireEvent.change(input, { target: { value: '   ' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            expect(onRename).toHaveBeenCalledWith('poi-1', '   ');
            expect(onRename).toHaveBeenCalledTimes(1);
            // Not silent any more: the input shows the OLD text again…
            expect(input).toHaveValue('City A');
            // …and nothing closed — the editor/menu stay armed.
            expect(defaultProps.onClose).not.toHaveBeenCalled();
        });
    });
});

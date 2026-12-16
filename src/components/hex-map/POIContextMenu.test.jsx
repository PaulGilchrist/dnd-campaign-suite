// @maintained-by-ai 2026-11-28
// ─── Lane: POIContextMenu — menu face contract ───────────────────────────────
// Owned here: option census/labels per POI state, click + Enter/Space dispatch
// payloads and the close contract, the native-confirm-free Delete contract,
// link-picker faces (open/pick/hint/cap/close), Escape dismiss-zero-write,
// the inline rename editor (commit/revert/refused-blank), and backdrop
// stopPropagation.
// NOT OWNED — cited to owner lanes:
//   open-focus / arrow rove / focus-restore tier → POIContextMenu.keyboard.test.jsx
//   viewport clamp geometry                      → POIContextMenu.viewport-clamp.test.jsx
//   staged delete descriptor + cancel inertness  → usePoiManagement.test.js
//   host wiring (toolbar, selection state)       → HexMap.test.jsx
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
    // is pinned by the dedicated no-native-confirm test below.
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

    describe('link picker', () => {
        // The source lists follow poiLinkSourceKind (settlement-maps plan §4
        // item 5.1): city/settlement POIs offer SETTLEMENT maps only, every
        // other type keeps the indoor-only picker.
        const BOTH_KINDS = {
            indoor: ['dungeon-map.json'],
            settlement: ['phandalin.json'],
        };

        it('city POI offers only the settlement maps', () => {
            renderMenu({ linkMapsByKind: BOTH_KINDS });
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(screen.getByText('Phandalin')).toBeInTheDocument();
            expect(screen.queryByText('Dungeon Map')).not.toBeInTheDocument();
        });

        it('non-city POI keeps the indoor-only picker', () => {
            renderMenu({
                pois: [{ ...BASE_POI, type: 'dungeon' }],
                linkMapsByKind: BOTH_KINDS,
            });
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(screen.getByText('Dungeon Map')).toBeInTheDocument();
            expect(screen.queryByText('Phandalin')).not.toBeInTheDocument();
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

        it('shows the settlement hint when a city has no settlement maps to link', () => {
            renderMenu({ linkMapsByKind: { indoor: ['dungeon-map.json'], settlement: [] } });
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(screen.getByText('No settlement maps available')).toBeInTheDocument();
            expect(defaultProps.onLinkMap).not.toHaveBeenCalled();
        });

        it('shows the indoor hint when a non-city POI has no indoor maps', () => {
            renderMenu({
                pois: [{ ...BASE_POI, type: 'tower' }],
                linkMapsByKind: { indoor: [], settlement: ['phandalin.json'] },
            });
            fireEvent.click(screen.getByText('Link to Map...'));
            expect(screen.getByText('No indoor maps available')).toBeInTheDocument();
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

    // Keyboard face (improvement 2026-11-13): options are focusable
    // <g role="menuitem"> rows whose Enter/Space keydown fires the SAME
    // onActivate closure as the row's click, exactly once (an SVG <g> never
    // synthesises a click from a keypress). Per-row dispatch payloads are
    // pinned through the click face above; rove/open-focus/focus-restore are
    // owned by POIContextMenu.keyboard.test.jsx.
    describe('keyboard activation', () => {
        it.each([
            { name: 'Enter', key: 'Enter' },
            { name: 'Space', key: ' ' },
        ])('$key on a menuitem fires the row action exactly once and closes', ({ key }) => {
            renderMenu();
            fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Hide', exact: true }), { key });
            expect(defaultProps.onToggleVisibility).toHaveBeenCalledWith('poi-1');
            expect(defaultProps.onToggleVisibility).toHaveBeenCalledTimes(1);
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            // The menu is native-confirm-free on every activation face.
            expect(confirmSpy).not.toHaveBeenCalled();
        });

        it('a non-activating key on a menuitem dispatches nothing (menu-local keys stay zero-write)', () => {
            renderMenu();
            fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Hide', exact: true }), { key: 'a' });
            Object.values(defaultProps)
                .filter((v) => typeof v === 'function')
                .forEach((fn) => expect(fn).not.toHaveBeenCalled());
        });

        it('opens the link picker on Enter on Link to Map... and links exactly once on Enter on a map row', () => {
            renderMenu({ linkMapsByKind: { indoor: [], settlement: ['dungeon-map.json'] } });
            fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Link to Map...', exact: true }), { key: 'Enter' });
            expect(menuitemNames()).toEqual(['Hide', 'Rename', 'Link to Map...', 'Dungeon Map', 'Delete', '✕']);
            fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Dungeon Map', exact: true }), { key: 'Enter' });
            expect(defaultProps.onLinkMap).toHaveBeenCalledWith('poi-1', 'dungeon-map.json');
            expect(defaultProps.onLinkMap).toHaveBeenCalledTimes(1);
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
        });
    });

    // Escape = dismiss-zero-write, riding the same onClose backdrop path as
    // the svg-root click (modal-family law of 3f41dc16b). The window-level
    // listener must answer regardless of where focus lives — menu root, a
    // menuitem, or the board behind the menu — and it must NEVER activate the
    // focused option. Escape inside the rename input is owned by the input's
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
            { name: 'the menu root', getTarget: () => screen.getByRole('menu') },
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
        it.each([
            { label: 'City A', expected: 'City A' },
            { label: '', expected: '' },
        ])('shows an input pre-filled with %s when showRename matches this POI', ({ label, expected }) => {
            renderMenu({ showRename: 'poi-1', pois: [{ ...BASE_POI, label }] });
            expect(screen.getByRole('textbox')).toHaveValue(expected);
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
        // face"): Escape = revert-and-close (input's OWN handler; the window
        // listener's `.context-menu-input` guard keeps it from
        // double-handling, hence onClose exactly once), and a refused blank
        // commit is visibly rolled back instead of closing silently.
        it('Escape reverts-and-closes: onRename never called, onClose once (zero-write cancel)', () => {
            renderMenu({ showRename: 'poi-1' });
            const input = screen.getByRole('textbox');
            fireEvent.change(input, { target: { value: 'Abandoned Keep' } });
            fireEvent.keyDown(input, { key: 'Escape' });
            expect(defaultProps.onRename).not.toHaveBeenCalled();
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            // Every other mutation callback stays untouched too.
            ['onToggleVisibility', 'onDelete', 'onLinkMap', 'onUnlinkMap', 'onRemoveRoads', 'setShowRename']
                .forEach((key) => expect(defaultProps[key]).not.toHaveBeenCalled());
        });

        it('a blur racing the Escape teardown never commits the cancelled draft', () => {
            // The mocked onClose changes no parent state, so the input stays
            // mounted for the test — a blur landing on it after the cancel
            // must be swallowed by the cancelled-draft guard.
            renderMenu({ showRename: 'poi-1' });
            const input = screen.getByRole('textbox');
            fireEvent.change(input, { target: { value: 'Abandoned Keep' } });
            fireEvent.keyDown(input, { key: 'Escape' });
            fireEvent.blur(input);
            expect(defaultProps.onRename).not.toHaveBeenCalled();
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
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

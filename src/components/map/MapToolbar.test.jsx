// @maintained-by-ai 2026-11-28
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MapToolbar from './MapToolbar.jsx';
import { OverlayShape } from '../../models/SpellOverlay.js';

// Lane: toolbar-unit owner (#924 cited). Split with siblings:
//   - displayName verbatim / 'Map' fallback / '' falsy bytes → MapToolbar.display-name.test.jsx
//   - undefined-displayName formatMapName byte ('dungeon-map.json' → 'Dungeon Map') → this file
//   - backToMapLabel slug title-casing itself → src/services/maps/backToMapLabel.test.js
//     (this file pins only that its output lands on title AND aria-label)
//   - container mount + HexMap props-down → Map.test.jsx; event routing/handlers → Map-tool-handlers.test.jsx
//   - SpellOverlayControls internals (own props: disabled params, placement copy,
//     counts, chips) → SpellOverlayControls*.test.jsx; the toolbar's mount gate +
//     onSelectShape dual-setter wiring + arm/disarm dispatch (incl. the re-click /
//     double-click disarm byte setTool→'none', setSpellMode→null) → this file
//   - ruler ↔ tool MODE interlock dispatch → Map.tool-interlock.test.jsx
//   - items panel palettes → ItemsPanel (#919); menus → #920/#921
// Contract pinned here: exact ordered button census + icon bytes (#789), click → callback
// exact args once (#786/#744), active-tool selected byte both directions (toolbar-only),
// aria-pressed mirrors .active for every binary toggle, localhost gating bytes,
// null-state honesty (#927/#928a/#928b).

const createMockSpellOverlayState = (overrides = {}) => ({
    spellMode: null,
    setSpellMode: vi.fn(),
    selectedShape: 'sphere',
    setSelectedShape: vi.fn(),
    shapeParams: {},
    setShapeParams: vi.fn(),
    overlays: [],
    removeOverlay: vi.fn(),
    clearOverlays: vi.fn(),
    ...overrides,
});

// Shared prop builder: renderMapToolbar renders it; rerender-based tests
// (paint-family/Spell/Ruler arm-disarm) rebuild the same prop object with
// one override changed, exactly like the parent's state update would.
const mapToolbarProps = (props = {}) => ({
    mapName: 'dungeon-map.json',
    isLocalhost: true,
    tool: 'none',
    setTool: vi.fn(),
    gridSize: 5,
    setGridSize: vi.fn(),
    setItemsPanelOpen: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    resetView: vi.fn(),
    resetFog: vi.fn(),
    onBack: vi.fn(),
    rulerMode: false,
    setRulerMode: vi.fn(),
    spellOverlayState: createMockSpellOverlayState(),
    ...props,
});

const renderMapToolbar = (props = {}) => render(<MapToolbar {...mapToolbarProps(props)} />);

// Floor material picker (audit item 15 + owner ruling): GM-only control riding
// the authored floorStyle doc field; no handler (visitor/outdoor) = no control.
describe('MapToolbar — floor style picker', () => {
    it('offers Theme default + the four styles and writes the choice', () => {
        const onFloorStyleChange = vi.fn();
        const { container } = renderMapToolbar({ onFloorStyleChange });
        const select = container.querySelector('select[aria-label="Floor style"]');
        expect(select).not.toBeNull();
        expect(Array.from(select.options).map((o) => o.value))
            .toEqual(['', 'stone', 'tile', 'wood', 'dirt']);
        fireEvent.change(select, { target: { value: 'wood' } });
        expect(onFloorStyleChange).toHaveBeenCalledWith('wood');
    });

    it('shows the authored style as the current value', () => {
        const { container } = renderMapToolbar({ onFloorStyleChange: vi.fn(), floorStyle: 'tile' });
        expect(container.querySelector('select[aria-label="Floor style"]').value).toBe('tile');
    });

    it('renders no picker without a handler (visitor/outdoor lanes untouched)', () => {
        const { container } = renderMapToolbar();
        expect(container.querySelector('select[aria-label="Floor style"]')).toBeNull();
    });
});

describe('MapToolbar', () => {
    describe('rendering', () => {
        it('formats the map name when no displayName is provided', () => {
            renderMapToolbar();
            expect(screen.getByText('Dungeon Map')).toBeInTheDocument();
        });

        it('renders the full GM toolbar in exact order with pinned icons', () => {
            const { container } = renderMapToolbar({ onEnter3D: vi.fn() });
            const buttons = [...container.querySelectorAll('.toolbar button')];
            expect(buttons.map(b => b.textContent.trim())).toEqual([
                'Paint', 'Erase', 'Select', 'Spell', 'Ruler', 'Coords', '3D', 'Items', '', '', 'Reset Fog',
            ]);
            expect(buttons.map(b => b.querySelector('i')?.className)).toEqual([
                'fa-solid fa-paint-brush',
                'fa-solid fa-eraser',
                'fa-solid fa-arrow-pointer',
                'fa-solid fa-wand-magic-sparkles',
                'fa-solid fa-ruler',
                'fa-solid fa-border-all',
                'fa-solid fa-cube',
                'fa-solid fa-box',
                'fa-solid fa-magnifying-glass-plus',
                'fa-solid fa-magnifying-glass-minus',
                'fa-solid fa-rotate-left',
            ]);
        });

        it('gates GM-only controls for network players and swaps Reset Fog for Reset View', () => {
            const resetView = vi.fn();
            const resetFog = vi.fn();
            const { container } = renderMapToolbar({ isLocalhost: false, resetView, resetFog });
            const buttons = [...container.querySelectorAll('.toolbar button')];
            // Exact census subsumes "Paint/Erase/Select/Items absent".
            expect(buttons.map(b => b.textContent.trim())).toEqual([
                'Spell', 'Ruler', 'Coords', '', '', 'Reset View',
            ]);
            // Coords is NOT a GM lane: the legend is per-client view state
            // (local useState in Map.jsx, zero server traffic), so visitors
            // get their own toggle — pinned to stay ungated.
            expect(screen.getByRole('button', { name: 'Coords' })).toBeInTheDocument();
            // Grid-size input and the 3D door are GM-only chrome.
            expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
            expect(screen.queryByTitle('View map in 3D')).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Reset View' }));
            expect(resetView).toHaveBeenCalledTimes(1);
            expect(resetFog).not.toHaveBeenCalled();
        });

        it('renders the back button only when onBack is provided and invokes it once', () => {
            const onBack = vi.fn();
            const { rerender, unmount } = renderMapToolbar({ onBack });
            const backBtn = screen.getByRole('button', { name: 'Back to maps' });
            expect(backBtn).toHaveAttribute('title', 'Back to maps');
            fireEvent.click(backBtn);
            expect(onBack).toHaveBeenCalledTimes(1);
            // Explicit null and absent prop both keep the static face (JV fix
            // host-compat arms); no second press, no second call.
            rerender(<MapToolbar {...mapToolbarProps({ onBack, backMapTarget: null })} />);
            expect(screen.getByRole('button', { name: 'Back to maps' })).toBeInTheDocument();
            unmount();
            renderMapToolbar({ onBack: undefined });
            expect(screen.queryByRole('button', { name: /^Back/ })).not.toBeInTheDocument();
        });

        // Dynamic back label (backlog 2026-11-11 JV): while the App map-history
        // stack is armed the button names the map its press pops — title AND
        // aria-label — instead of lying about landing on the manager. Press
        // routing itself is pinned by the gating test above; label derivation
        // (title-case fallback) is owned by backToMapLabel.test.js — pinned
        // here only as it reaches both attributes.
        it.each([
            [
                'displayName armed',
                { mapName: 'dungeon-1', mapDisplayName: 'Dungeon 1' },
                'Back to Dungeon 1',
            ],
            [
                'slug-only entry title-cased',
                { mapName: 'inner-cave' },
                'Back to Inner Cave',
            ],
        ])('%s: title and aria-label both name the popped map', (_label, backMapTarget, expected) => {
            renderMapToolbar({ backMapTarget });
            const button = screen.getByRole('button', { name: expected });
            expect(button).toHaveAttribute('title', expected);
        });

        it('renders the 3D button only when onEnter3D is provided and invokes it once', () => {
            const { unmount, rerender } = renderMapToolbar();
            expect(screen.queryByRole('button', { name: 'View map in 3D' })).not.toBeInTheDocument();
            const onEnter3D = vi.fn();
            rerender(<MapToolbar {...mapToolbarProps({ onEnter3D })} />);
            fireEvent.click(screen.getByRole('button', { name: 'View map in 3D' }));
            expect(onEnter3D).toHaveBeenCalledTimes(1);
            unmount();
        });

        it('gives every toolbar button an aria-label on both GM and visitor censuses', () => {
            const { container, rerender } = renderMapToolbar({ onEnter3D: vi.fn() });
            expect(container.querySelectorAll('.toolbar button:not([aria-label])')).toHaveLength(0);
            expect(container.querySelector('.toolbar-back-btn')).toHaveAttribute('aria-label', 'Back to maps');
            // Texted buttons mirror their visible label; icon-only/3D carry functional ones.
            for (const label of ['Paint', 'Erase', 'Select', 'Spell', 'Ruler', 'Coords', 'Items', 'Reset Fog']) {
                expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-label', label);
            }
            expect(screen.getByRole('button', { name: 'View map in 3D' })).toHaveAttribute('aria-label', 'View map in 3D');
            expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Zoom out' })).toBeInTheDocument();

            // Visitor arm (Reset View swap): still zero unlabelled buttons.
            rerender(<MapToolbar {...mapToolbarProps({ isLocalhost: false })} />);
            expect(container.querySelectorAll('.toolbar button:not([aria-label])')).toHaveLength(0);
            expect(screen.getByRole('button', { name: 'Reset View' })).toHaveAttribute('aria-label', 'Reset View');
        });
    });

    describe('missing spellOverlayState arms — Spell click is inert, never throws (#928a)', () => {
        // Producers: Map.jsx:395 is the only production site and always sends a
        // full object, so null/undefined/{} are defensive-only. Honest behavior of
        // a Spell click with no overlay state is a total no-op: no TypeError, no
        // half-action (setTool must NOT fire because the mode can never engage),
        // and the button still honestly reports pressed=false (never absent).
        it.each([
            ['null', null],
            ['undefined', undefined],
            ['empty object', {}],
            ['object without setters', { spellMode: null, selectedShape: 'sphere' }],
        ])('%s: click dispatches nothing and stays inactive', (_label, state) => {
            const setTool = vi.fn();
            renderMapToolbar({ spellOverlayState: state, setTool });
            const spellBtn = screen.getByRole('button', { name: 'Spell' });
            expect(spellBtn).not.toHaveClass('active');
            expect(spellBtn).toHaveAttribute('aria-pressed', 'false');
            expect(() => fireEvent.click(spellBtn)).not.toThrow();
            expect(setTool).not.toHaveBeenCalled();
            expect(screen.getByRole('button', { name: 'Spell' })).not.toHaveClass('active');
            expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        });
    });

    describe('spellMode falsy-arm unification — null, undefined and "" render identically (#928b)', () => {
        // Census: spellMode producers emit ONLY null or non-empty OverlayShape
        // strings (Map.jsx init/clear, toggleSpellMode, onSelectShape, Cancel);
        // '' is never produced and every downstream consumer (usePlayerDragging,
        // useItemDragging, useSpellHandlers) tests truthiness, so '' means
        // inactive. Verdict: the mount gate unifies to truthy — '' mounts
        // nothing, exactly like null.
        it.each([
            ['null', null],
            ['undefined', undefined],
            ['empty string', ''],
        ])('%s: button inactive, controls not mounted', (_label, spellMode) => {
            const setTool = vi.fn();
            renderMapToolbar({ spellOverlayState: createMockSpellOverlayState({ spellMode }), setTool });
            const spellBtn = screen.getByRole('button', { name: 'Spell' });
            expect(spellBtn.getAttribute('class')).toBe('');
            expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
            expect(screen.queryByText('Spell Overlay')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
            // Truthy arm re-arms normally from the unified inactive state.
            fireEvent.click(spellBtn);
            expect(setTool).toHaveBeenCalledWith('none');
            expect(setTool).toHaveBeenCalledTimes(1);
        });

        it('active shape mounts controls active: button class byte and Cancel present', () => {
            renderMapToolbar({
                spellOverlayState: createMockSpellOverlayState({ spellMode: OverlayShape.SPHERE }),
            });
            expect(screen.getByRole('button', { name: 'Spell' })).toHaveClass('active');
            expect(screen.getByRole('combobox')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
        });
    });

    describe('binary toggles — press dispatches exact args, active + aria-pressed mirror both directions', () => {
        // Paint-family (#786/#744 dispatch census + 2026-11-24 QF a11y parity):
        // click arms with the exact tool arg, re-click (double-click) disarms to
        // 'none'; .active and aria-pressed flip together via the parent's re-render,
        // and the sibling tools stay false/inactive. Ruler interlock dispatch
        // (setRulerMode(false)) is owned by Map.tool-interlock.test.jsx.
        it.each([
            ['paint', 'Paint'],
            ['erase', 'Erase'],
            ['select', 'Select'],
        ])('%s: arm/disarm dispatch with mirrored pressed+active bytes', (tool, label) => {
            const setTool = vi.fn();
            const { rerender, getByRole } = renderMapToolbar({ tool: 'none', setTool });
            const idle = getByRole('button', { name: label });
            expect(idle).not.toHaveClass('active');
            expect(idle).toHaveAttribute('aria-pressed', 'false');

            fireEvent.click(idle);
            expect(setTool).toHaveBeenCalledWith(tool);
            expect(setTool).toHaveBeenCalledTimes(1);
            rerender(<MapToolbar {...mapToolbarProps({ tool, setTool })} />);
            const armed = getByRole('button', { name: label });
            expect(armed).toHaveClass('active');
            expect(armed).toHaveAttribute('aria-pressed', 'true');
            // The other two paint buttons report false while this one is armed.
            for (const other of ['Paint', 'Erase', 'Select'].filter(l => l !== label)) {
                expect(getByRole('button', { name: other })).toHaveAttribute('aria-pressed', 'false');
                expect(getByRole('button', { name: other })).not.toHaveClass('active');
            }

            // Disarm re-click: dispatches 'none'; parent re-render flips both bytes.
            fireEvent.click(armed);
            expect(setTool).toHaveBeenLastCalledWith('none');
            expect(setTool).toHaveBeenCalledTimes(2);
            rerender(<MapToolbar {...mapToolbarProps({ tool: 'none', setTool })} />);
            const disarmed = getByRole('button', { name: label });
            expect(disarmed).not.toHaveClass('active');
            expect(disarmed).toHaveAttribute('aria-pressed', 'false');
        });

        // Spell toggle: arming dispatches setTool('none') + the default shape;
        // the re-click (double-click disarm) dispatches setSpellMode(null).
        // Bytes mirror; controls mount only with the armed re-render.
        it('Spell: arm dispatches none + default shape, disarm dispatches null, bytes mirror', () => {
            const setTool = vi.fn();
            const setSpellMode = vi.fn();
            const { rerender, getByRole } = renderMapToolbar({
                spellOverlayState: createMockSpellOverlayState({ spellMode: null, setSpellMode }),
                setTool,
            });
            const idle = getByRole('button', { name: 'Spell' });
            expect(idle).not.toHaveClass('active');
            expect(idle).toHaveAttribute('aria-pressed', 'false');

            fireEvent.click(idle);
            expect(setTool).toHaveBeenCalledWith('none');
            expect(setSpellMode).toHaveBeenCalledWith(OverlayShape.SPHERE);
            rerender(<MapToolbar {...mapToolbarProps({
                spellOverlayState: createMockSpellOverlayState({ spellMode: OverlayShape.SPHERE, setSpellMode }),
                setTool,
            })} />);
            const armed = getByRole('button', { name: 'Spell' });
            expect(armed).toHaveClass('active');
            expect(armed).toHaveAttribute('aria-pressed', 'true');

            fireEvent.click(armed);
            expect(setSpellMode).toHaveBeenLastCalledWith(null);
            expect(setSpellMode).toHaveBeenCalledTimes(2);
            rerender(<MapToolbar {...mapToolbarProps({
                spellOverlayState: createMockSpellOverlayState({ spellMode: null, setSpellMode }),
                setTool,
            })} />);
            expect(getByRole('button', { name: 'Spell' })).toHaveAttribute('aria-pressed', 'false');
            expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
        });

        it('Ruler: arm dispatches true with hint mounted, disarm dispatches false, bytes mirror', () => {
            const setRulerMode = vi.fn();
            const { rerender, getByRole } = renderMapToolbar({ rulerMode: false, setRulerMode });
            const idle = getByRole('button', { name: 'Ruler' });
            expect(idle).not.toHaveClass('active');
            expect(idle).toHaveAttribute('aria-pressed', 'false');
            expect(screen.queryByText('Click two points to measure distance')).not.toBeInTheDocument();

            fireEvent.click(idle);
            expect(setRulerMode).toHaveBeenCalledWith(true);
            rerender(<MapToolbar {...mapToolbarProps({ rulerMode: true, setRulerMode })} />);
            const armed = getByRole('button', { name: 'Ruler' });
            expect(armed).toHaveClass('active');
            expect(armed).toHaveAttribute('aria-pressed', 'true');
            expect(screen.getByText('Click two points to measure distance')).toBeInTheDocument();

            fireEvent.click(armed);
            expect(setRulerMode).toHaveBeenLastCalledWith(false);
            expect(setRulerMode).toHaveBeenCalledTimes(2);
            rerender(<MapToolbar {...mapToolbarProps({ rulerMode: false, setRulerMode })} />);
            expect(getByRole('button', { name: 'Ruler' })).toHaveAttribute('aria-pressed', 'false');
            expect(screen.queryByText('Click two points to measure distance')).not.toBeInTheDocument();
        });

        // Coordinate legend toggle (backlog 2026-11-21): the press just flips the
        // host's per-client flag (no tool/ruler interlock — pure display chrome).
        it('Coords: press dispatches once, inactive/active bytes mirror the flag', () => {
            const onToggleCoords = vi.fn();
            const { rerender, getByRole } = renderMapToolbar({ coordsMode: false, onToggleCoords });
            const idle = getByRole('button', { name: 'Coords' });
            expect(idle).not.toHaveClass('active');
            expect(idle).toHaveAttribute('aria-pressed', 'false');

            fireEvent.click(idle);
            expect(onToggleCoords).toHaveBeenCalledTimes(1);
            rerender(<MapToolbar {...mapToolbarProps({ coordsMode: true, onToggleCoords })} />);
            const armed = getByRole('button', { name: 'Coords' });
            expect(armed).toHaveClass('active');
            expect(armed).toHaveAttribute('aria-pressed', 'true');
        });
    });

    describe('view controls', () => {
        it('toggles the items panel via a functional updater', () => {
            const setItemsPanelOpen = vi.fn();
            renderMapToolbar({ setItemsPanelOpen });
            fireEvent.click(screen.getByRole('button', { name: 'Items' }));
            expect(setItemsPanelOpen).toHaveBeenCalledTimes(1);
            const updater = setItemsPanelOpen.mock.calls[0][0];
            expect(updater(false)).toBe(true);
            expect(updater(true)).toBe(false);
        });

        it('dispatches zoomIn and zoomOut once each, never the other', () => {
            const zoomIn = vi.fn();
            const zoomOut = vi.fn();
            renderMapToolbar({ zoomIn, zoomOut });
            fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
            expect(zoomIn).toHaveBeenCalledTimes(1);
            expect(zoomOut).not.toHaveBeenCalled();
            fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
            expect(zoomOut).toHaveBeenCalledTimes(1);
            expect(zoomIn).toHaveBeenCalledTimes(1);
        });

        it('GM Reset Fog click resets view and fog', () => {
            const resetView = vi.fn();
            const resetFog = vi.fn();
            renderMapToolbar({ resetView, resetFog });
            fireEvent.click(screen.getByRole('button', { name: 'Reset Fog' }));
            expect(resetView).toHaveBeenCalledTimes(1);
            expect(resetFog).toHaveBeenCalledTimes(1);
        });

        it('exposes value/min/max bytes and dispatches numeric updates', () => {
            const setGridSize = vi.fn();
            renderMapToolbar({ gridSize: 10, setGridSize });
            const gridInput = screen.getByRole('spinbutton');
            expect(gridInput).toHaveValue(10);
            expect(gridInput).toHaveAttribute('min', '5');
            expect(gridInput).toHaveAttribute('max', '100');
            fireEvent.change(gridInput, { target: { value: '20' } });
            expect(setGridSize).toHaveBeenCalledWith(20);
        });
    });

    describe('spell overlay wiring', () => {
        it('mounts controls when spellMode is set and shape choice dispatches to both setters', () => {
            const setSelectedShape = vi.fn();
            const setSpellMode = vi.fn();
            renderMapToolbar({
                spellOverlayState: createMockSpellOverlayState({
                    spellMode: OverlayShape.SPHERE,
                    setSelectedShape,
                    setSpellMode,
                }),
            });
            expect(screen.getByText('Spell Overlay')).toBeInTheDocument();
            // Toolbar-owned wiring: onSelectShape fans one change out to both setters.
            fireEvent.change(screen.getByRole('combobox'), { target: { value: OverlayShape.CONE } });
            expect(setSelectedShape).toHaveBeenCalledWith(OverlayShape.CONE);
            expect(setSpellMode).toHaveBeenCalledWith(OverlayShape.CONE);
        });

        // Mount condition (backlog 2026-11-01 BB): overlays on the board surface
        // the management panel WITHOUT ever arming the toolbar Spell toggle.
        // The unarmed param face itself (disabled controls, absent placement copy)
        // is owned by SpellOverlayControls.unarmed-params.test.jsx — pinned here
        // only the toolbar-owned wiring: gate, disarmed toggle, and that
        // Remove/Clear route straight to the hook without arming.
        it('mounts manage-only controls when overlays exist with spellMode null', () => {
            const removeOverlay = vi.fn();
            const clearOverlays = vi.fn();
            const setSpellMode = vi.fn();
            const { container } = renderMapToolbar({
                spellOverlayState: createMockSpellOverlayState({
                    spellMode: null,
                    setSpellMode,
                    overlays: [
                        { id: 'o1', shape: OverlayShape.SPHERE, startGridX: 1, startGridY: 2, radiusFt: 20, color: 'rgba(255,80,60,0.07)', mapName: 'test-map' },
                        { id: 'o2', shape: OverlayShape.CONE, startGridX: 3, startGridY: 4, distanceFt: 60, coneAngle: 53, color: 'rgba(255,80,60,0.07)', mapName: 'test-map' },
                    ],
                    removeOverlay,
                    clearOverlays,
                }),
            });
            expect(container.querySelector('.spell-overlay-controls')).toBeInTheDocument();
            expect(container.querySelectorAll('.spell-overlay-item')).toHaveLength(2);
            const spellBtn = screen.getByRole('button', { name: 'Spell' });
            expect(spellBtn).toHaveAttribute('aria-pressed', 'false');
            expect(spellBtn).not.toHaveClass('active');
            fireEvent.click(container.querySelector('.spell-overlay-item button'));
            expect(removeOverlay).toHaveBeenCalledWith('o1');
            expect(setSpellMode).not.toHaveBeenCalled();
            fireEvent.click(container.querySelector('.spell-overlay-clear-btn'));
            expect(clearOverlays).toHaveBeenCalledTimes(1);
            expect(setSpellMode).not.toHaveBeenCalled();
        });

        it('mounts nothing when overlays are empty and placement mode is not armed', () => {
            const { container } = renderMapToolbar({
                spellOverlayState: createMockSpellOverlayState({ spellMode: null, overlays: [] }),
            });
            expect(container.querySelector('.spell-overlay-controls')).not.toBeInTheDocument();
            expect(screen.queryByText('Spell Overlay')).not.toBeInTheDocument();
        });
    });

    // Document-flag toggles (roadmap Item 7 + deferred plan C): the GM-only
    // toolbar doors into the map-document flags. Same binary-button idiom,
    // same gate: localhost AND a handler or nothing mounts (visitor + outdoor
    // lanes pass nothing → the pinned no-handler censuses above stay byte-exact).
    describe.each([
        {
            name: 'Last Seen',
            aria: 'Last Seen Ghosts',
            icon: 'fa-ghost',
            activeKey: 'lastKnownMode',
            handlerKey: 'onToggleLastKnown',
        },
        {
            name: 'Torchlight',
            aria: 'Torchlight',
            icon: 'fa-fire',
            activeKey: 'lightingMode',
            handlerKey: 'onToggleLighting',
        },
    ])('$name toggle', ({ name, aria, icon, activeKey, handlerKey }) => {
        it('GM + handler: mounts after Items with pinned icon, one flip per press, bytes mirror the flag', () => {
            const onToggle = vi.fn();
            const { container, rerender, getByRole } = renderMapToolbar({ [handlerKey]: onToggle, [activeKey]: false });
            const labels = [...container.querySelectorAll('.toolbar button')].map(b => b.getAttribute('aria-label'));
            expect(labels.indexOf(aria)).toBe(labels.indexOf('Items') + 1);
            const toggle = getByRole('button', { name: aria });
            expect(toggle.querySelector('i')).toHaveClass('fa-solid', icon);
            expect(toggle).not.toHaveClass('active');
            expect(toggle).toHaveAttribute('aria-pressed', 'false');

            fireEvent.click(toggle);
            expect(onToggle).toHaveBeenCalledTimes(1);
            rerender(<MapToolbar {...mapToolbarProps({ [handlerKey]: onToggle, [activeKey]: true })} />);
            const armed = getByRole('button', { name: aria });
            expect(armed).toHaveClass('active');
            expect(armed).toHaveAttribute('aria-pressed', 'true');
        });

        it(`renders nothing for visitors and hosts without the lane (${name})`, () => {
            const { unmount } = renderMapToolbar({ isLocalhost: false, [handlerKey]: vi.fn() });
            expect(screen.queryByRole('button', { name: aria })).not.toBeInTheDocument();
            unmount();
            renderMapToolbar({ isLocalhost: true });
            expect(screen.queryByRole('button', { name: aria })).not.toBeInTheDocument();
        });
    });
});

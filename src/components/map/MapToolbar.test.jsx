// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MapToolbar from './MapToolbar.jsx';
import { OverlayShape } from '../../models/SpellOverlay.js';

// Lane: toolbar-unit owner (#924 cited). Split with siblings:
//   - displayName verbatim / '' falsy / 'Map' fallback → MapToolbar.display-name.test.jsx
//     (the undefined-displayName formatMapName byte stays here, per that file's split note)
//   - backToMapLabel slug title-casing itself → src/services/maps/backToMapLabel.test.js
//     (this file pins only that its output lands on title AND aria-label)
//   - container mount + HexMap props-down → Map.test.jsx; event routing/handlers → Map-tool-handlers.test.jsx
//   - SpellOverlayControls internals (own props: disabled params, placement copy,
//     counts, chips, onRemoveOverlay/onClearAll dispatch) → SpellOverlayControls*.test.jsx;
//     the toolbar's mount gate + onSelectShape dual-setter wiring + arm/disarm dispatch
//     (incl. the re-click / double-click disarm byte setTool→'none', setSpellMode→null) → this file
//   - ruler ↔ tool MODE interlock dispatch → Map.tool-interlock.test.jsx
//   - deactivated-map advisory → MapToolbar.deactivated-hint.test.jsx
//   - items panel palettes → ItemsPanel (#919); menus → #920/#921
// Contract pinned here: exact ordered button census + icon bytes (#789), click → callback
// exact args once (#786/#744), active-tool selected byte both directions (toolbar-only),
// aria-pressed mirrors .active for every binary toggle, localhost gating bytes,
// null-state honesty (#927/#928a) and falsy-arm unification (#928b).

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
    // Resize lane (plan map-resize.md) — the directional grow/shrink door
    // replaced the plain grid-size spinbutton.
    campaignName: 'test-campaign',
    onResized: vi.fn(),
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
    it('offers Theme default + the four styles, mirrors the authored value, and writes the choice', () => {
        const onFloorStyleChange = vi.fn();
        const { container } = renderMapToolbar({ onFloorStyleChange, floorStyle: 'tile' });
        const select = container.querySelector('select[aria-label="Floor style"]');
        expect(select).not.toBeNull();
        expect(select.value).toBe('tile');
        expect(Array.from(select.options).map((o) => o.value))
            .toEqual(['', 'stone', 'tile', 'wood', 'dirt']);
        fireEvent.change(select, { target: { value: 'wood' } });
        expect(onFloorStyleChange).toHaveBeenCalledWith('wood');
    });

    it('renders no picker without a handler (visitor/outdoor lanes untouched)', () => {
        const { container } = renderMapToolbar();
        expect(container.querySelector('select[aria-label="Floor style"]')).toBeNull();
    });
});

// Wall-style picker (owner decision 2026-12-26): GM-only control riding the
// authored wallStyle doc field (Built vs Cavern RENDERING); no handler
// (visitor/outdoor) = no control. Mirrors the floor-style picker lane.
describe('MapToolbar — wall style picker', () => {
    it('offers Built + Cavern, mirrors the authored value (absent reads Built), and writes the choice', () => {
        const onWallStyleChange = vi.fn();
        const { container } = renderMapToolbar({ onWallStyleChange, wallStyle: 'cavern' });
        const select = container.querySelector('select[aria-label="Wall style"]');
        expect(select).not.toBeNull();
        expect(select.value).toBe('cavern');
        expect(Array.from(select.options).map((o) => o.value)).toEqual(['built', 'cavern']);
        fireEvent.change(select, { target: { value: 'built' } });
        expect(onWallStyleChange).toHaveBeenCalledWith('built');
        // Absent authored field reads the canonical Built default shape.
        const { container: bare } = renderMapToolbar({ onWallStyleChange: vi.fn() });
        const bareSelect = bare.querySelector('select[aria-label="Wall style"]');
        expect(bareSelect).not.toBeNull();
        expect(bareSelect.value).toBe('built');
    });

    it('renders no picker without a handler (visitor/outdoor lanes untouched)', () => {
        const { container } = renderMapToolbar();
        expect(container.querySelector('select[aria-label="Wall style"]')).toBeNull();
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
            // The trailing Audio chip (owner feedback 2027-01-01) is the
            // per-client on-board audio-settings door — ungated (per-seat).
            expect(buttons.map(b => b.textContent.trim())).toEqual([
                'Paint', 'Erase', 'Select', 'Spell', 'Ruler', 'Coords', '3D', 'Items', 'Marker', '', '', 'Reset Fog', 'Audio',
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
                'fa-solid fa-location-dot',
                'fa-solid fa-magnifying-glass-plus',
                'fa-solid fa-magnifying-glass-minus',
                'fa-solid fa-rotate-left',
                'fa-solid fa-volume-high',
            ]);
        });

        it('gates GM-only controls for network players and swaps Reset Fog for Reset View', () => {
            const resetView = vi.fn();
            const resetFog = vi.fn();
            const { container } = renderMapToolbar({ isLocalhost: false, resetView, resetFog });
            const buttons = [...container.querySelectorAll('.toolbar button')];
            // Exact census subsumes "Paint/Erase/Select/Items absent". The
            // Audio chip rides along — per-seat pref, NOT a GM lane (the
            // Coords parity law below).
            expect(buttons.map(b => b.textContent.trim())).toEqual([
                'Spell', 'Ruler', 'Coords', '', '', 'Reset View', 'Audio',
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
            const { unmount } = renderMapToolbar({ onBack });
            const backBtn = screen.getByRole('button', { name: 'Back to maps' });
            expect(backBtn).toHaveAttribute('title', 'Back to maps');
            fireEvent.click(backBtn);
            expect(onBack).toHaveBeenCalledTimes(1);
            unmount();
            // Absent prop keeps the static face out (JV fix host-compat arm).
            renderMapToolbar({ onBack: undefined });
            expect(screen.queryByRole('button', { name: /^Back/ })).not.toBeInTheDocument();
        });

        // Dynamic back label (backlog 2026-11-11 JV): while the App map-history
        // stack is armed the button names the map its press pops — title AND
        // aria-label — instead of lying about landing on the manager. Press
        // routing is pinned by the gating test above; label derivation
        // (incl. the slug title-case fallback) is owned by backToMapLabel.test.js
        // — pinned here only as it reaches both attributes.
        it('an armed backMapTarget names the popped map in title and aria-label', () => {
            renderMapToolbar({ backMapTarget: { mapName: 'dungeon-1', mapDisplayName: 'Dungeon 1' } });
            const button = screen.getByRole('button', { name: 'Back to Dungeon 1' });
            expect(button).toHaveAttribute('title', 'Back to Dungeon 1');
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
    });

    describe('missing spellOverlayState arms — Spell click is inert, never throws (#928a)', () => {
        // Producers: Map.jsx is the only production site and always sends a
        // full object, so null/{} are defensive-only (undefined rides the same
        // `spellOverlayState || {}` path as null). Honest behavior of a Spell
        // click with no overlay state is a total no-op: no TypeError, no
        // half-action (setTool must NOT fire because the mode can never engage),
        // and the button still honestly reports pressed=false (never absent).
        it.each([
            ['null', null],
            ['empty object', {}],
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

    describe('binary toggles — press dispatches exact args, active + aria-pressed mirror both directions', () => {
        // Paint-family (#786/#744 dispatch census + 2026-11-24 QF a11y parity)
        // + the Marker toggle (dungeons-lane plan Phase 3): click arms with the
        // exact tool arg, re-click (double-click) disarms to 'none'; .active and
        // aria-pressed flip together via the parent's re-render, and the sibling
        // tools stay false/inactive. Ruler interlock dispatch
        // (setRulerMode(false)) is owned by Map.tool-interlock.test.jsx.
        it.each([
            ['paint', 'Paint'],
            ['erase', 'Erase'],
            ['select', 'Select'],
            // MarkerPlacementToggle: same binary idiom and dispatch bytes
            // (TOOL_MARKER === 'marker'), and it carries the paint-family
            // ruler disarm too — interlock dispatch stays owned by
            // Map.tool-interlock.test.jsx; do not pin it here.
            ['marker', 'Add marker'],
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
            // The other paint buttons report false while this one is armed.
            for (const other of ['Paint', 'Erase', 'Select', 'Add marker'].filter(l => l !== label)) {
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
            // The armed press still dispatches — the disarm click is witnessable too.
            fireEvent.click(armed);
            expect(onToggleCoords).toHaveBeenCalledTimes(2);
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

        it('exposes the grid dimension readout and the Resize door (plan map-resize.md)', () => {
            renderMapToolbar({ gridSize: 10 });
            // The plain grid-size spinbutton (which grew blank space on one side
            // without renumbering) is REPLACED by the readout + directional
            // resize door — the server renumbers the whole board.
            expect(screen.queryByRole('spinbutton')).toBeNull();
            expect(screen.getByTestId('map-grid-size-readout')).toHaveTextContent('10×10');
            expect(screen.getByRole('button', { name: 'Resize map' })).toBeInTheDocument();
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
        // The unarmed param face and the chip/clear dispatches themselves are
        // owned by SpellOverlayControls*.test.jsx — pinned here only the
        // toolbar-owned wiring: the gate, the disarmed toggle, and that Remove
        // routes straight to the hook without arming.
        it('mounts manage-only controls when overlays exist with spellMode null', () => {
            const removeOverlay = vi.fn();
            const setSpellMode = vi.fn();
            const { container } = renderMapToolbar({
                spellOverlayState: createMockSpellOverlayState({
                    spellMode: null,
                    setSpellMode,
                    overlays: [
                        { id: 'o1', shape: OverlayShape.SPHERE, startGridX: 1, startGridY: 2, radiusFt: 20, heightFt: 0, color: 'rgba(255,80,60,0.07)', mapName: 'test-map' },
                    ],
                    removeOverlay,
                }),
            });
            expect(container.querySelector('.spell-overlay-controls')).toBeInTheDocument();
            const spellBtn = screen.getByRole('button', { name: 'Spell' });
            expect(spellBtn).toHaveAttribute('aria-pressed', 'false');
            expect(spellBtn).not.toHaveClass('active');
            fireEvent.click(container.querySelector('.spell-overlay-item button'));
            expect(removeOverlay).toHaveBeenCalledWith('o1');
            expect(setSpellMode).not.toHaveBeenCalled();
        });

        // Mount-gate negative + falsy-arm unification (#928b): no spellMode and
        // no overlays mount nothing. The gate unifies to truthy — spellMode
        // producers emit only null or non-empty OverlayShape strings and every
        // downstream consumer tests truthiness, so '' means inactive and must
        // render identically to null.
        it.each([
            ['null', null],
            ['empty string', ''],
        ])('%s: no controls mounted, Spell stays inactive', (_label, spellMode) => {
            const { container } = renderMapToolbar({
                spellOverlayState: createMockSpellOverlayState({ spellMode, overlays: [] }),
            });
            expect(container.querySelector('.spell-overlay-controls')).not.toBeInTheDocument();
            expect(screen.queryByText('Spell Overlay')).not.toBeInTheDocument();
            const spellBtn = screen.getByRole('button', { name: 'Spell' });
            expect(spellBtn).toHaveAttribute('aria-pressed', 'false');
            expect(spellBtn).not.toHaveClass('active');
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
import { useState } from 'react';
import * as mapsService from '../../services/maps/mapsService.js';
import { backToMapLabel } from '../../services/maps/backToMapLabel.js';
import { FLOOR_STYLES } from '../../config/floorStyles.js';
import { WALL_STYLES } from '../../config/wallStyles.js';
import { TOOL_MARKER, TOOL_NONE } from '../../config/mapConfig.js';
import SpellOverlayControls from './SpellOverlayControls.jsx';
import { OverlayShape } from '../../models/SpellOverlay.js';
import ResizeControl from '../common/ResizeControl.jsx';
import MapAudioChip from '../common/MapAudioChip.jsx';

const TOGGLE_TOOLS = [
    { tool: 'paint', icon: 'fa-paint-brush', label: 'Paint' },
    { tool: 'erase', icon: 'fa-eraser', label: 'Erase' },
    { tool: 'select', icon: 'fa-arrow-pointer', label: 'Select' },
];

// F17 (visual audit 2026-11-25, Item 7): every map-toolbar button carries a
// hover tooltip next to its aria-label — icon-only controls were the view's
// biggest discoverability cost.
const TOOL_TITLES = {
    paint: 'Paint walls and doors on the grid',
    erase: 'Erase walls and doors from the grid',
    select: 'Marquee-select walls and items to move them as a group',
};

// Hoisted out of the component body — the toolbar sits one branch under its
// ESLint complexity cap (backlog 2026-11-01 BB mount-condition widening).
const hasActiveOverlays = (overlays) => overlays?.length > 0;

// Hoisted out of the component body (complexity cap, playbook §50): the
// deactivated-map advisory (backlog 2026-11-05 CW) renders a subtle header
// hint ONLY while the mounted map is not the campaign's active map. Unknown
// prop (undefined from older callers) reads as active — no hint.
// onViewNewMap (backlog 2026-11-08): the opt-in jump affordance for a visitor
// pinned on an orphaned board while the GM activated ANOTHER map. Absent
// (undefined/null) whenever no other map is active — the deactivation case
// keeps the honest advisory with no button. Never-hijack: nothing changes
// until the visitor clicks it.
const MapDeactivatedHint = ({ mapIsActive = true, onViewNewMap }) =>
    mapIsActive ? null : (
        // The GM deactivated (or switched away from) this map while the view
        // stayed open. Never-hijack keeps the board intact — the hint is what
        // breaks the silence. Subtle status chip, not a modal; derived from
        // the '__map__' activation SSE seam in App.jsx.
        <span className="map-deactivated-hint" role="status">
            <i className="fa-solid fa-circle-info" aria-hidden="true"></i>
            GM deactivated this map — view continues read-only
            {onViewNewMap && (
                <button
                    type="button"
                    className="map-deactivated-view-btn"
                    onClick={onViewNewMap}
                >
                    <i className="fa-solid fa-map" aria-hidden="true"></i>
                    View the new map
                </button>
            )}
        </span>
    );

// Last-known-position mode toggle (roadmap Item 7): a binary button in the
// Spell/Ruler idiom (aria-pressed mirrors the .active class). Hoisted like
// MapDeactivatedHint — the toolbar body sits one branch under its complexity
// cap, so the GM gate and the no-handler mount decision live INSIDE this
// shell (the visitor/outdoor lanes pass nothing meaningful → renders null →
// the pinned GM/visitor button censuses stay byte-exact). The flag itself
// lives ON the map document (see Map.jsx): the press flips it through the
// autosave lane and every client adopts it over the SSE echo.
const LastKnownModeToggle = ({ isLocalhost, active, onToggle }) =>
    (isLocalhost && onToggle) ? (
        <button
            className={active ? 'active' : ''}
            aria-label="Last Seen Ghosts"
            aria-pressed={active}
            title="Last-known-position mode: creatures in unrevealed fog stop moving live on player boards (dimmed ghost at the last-seen cell). The GM always sees the true position."
            onClick={onToggle}
        >
            <i className="fa-solid fa-ghost"></i> <span className="tb-label">Last Seen</span>
        </button>
    ) : null;

// Dynamic lighting veil toggle (deferred plan C): same binary-button idiom and
// the same document-flag lane as Last Seen — the press flips `lighting` ON THE
// MAP DOCUMENT (absent = OFF ⇒ today's rendering byte-identical) through the
// autosave PUT; players adopt on the SSE echo. GM-only control; the veil
// itself is pure spectacle — no rules lane consults light in v1.
const LightingToggle = ({ isLocalhost, active, onToggle }) =>
    (isLocalhost && onToggle) ? (
        <button
            className={active ? 'active' : ''}
            aria-label="Torchlight"
            aria-pressed={active}
            title="Dynamic torchlight: unlit areas darken on every board (GMs see through the veil). Tokens carry their own light setting — read-only spectacle, rules stay untouched. Off = the classic flat-lit map."
            onClick={onToggle}
        >
            <i className="fa-solid fa-fire"></i> <span className="tb-label">Torchlight</span>
        </button>
    ) : null;

// Manual marker placement toggle (dungeons-lane plan Phase 3, owner ruling):
// a binary button in the same idiom as Last Seen / Torchlight — arming it sets
// the indoor board's TOOL_MARKER, and the next grid click drops a labeled
// landmark (the room-anchoring surface). Hoisted for the toolbar's complexity
// cap. GM-only (the indoor marker lane is a GM authoring surface).
const MarkerPlacementToggle = ({ isLocalhost, active, onToggle }) =>
    (isLocalhost && onToggle) ? (
        <button
            className={active ? 'active' : ''}
            aria-label="Add marker"
            aria-pressed={active}
            title="Place a labeled marker — then click a cell on the board (dungeons/rooms anchoring)"
            onClick={onToggle}
            data-testid="add-marker-toggle"
        >
            <i className="fa-solid fa-location-dot"></i> <span className="tb-label">Marker</span>
        </button>
    ) : null;

// Coordinate legend toggle (backlog 2026-11-21): binary button in the
// Spell/Ruler idiom (aria-pressed mirrors the .active class). Hoisted like
// MapDeactivatedHint for the toolbar's complexity cap. NOT localhost-gated:
// the legend is per-client view state (Map.jsx local useState, zero server
// traffic), so every origin toggles its own.
// GM-only document controls (map-visual-polish Phase 3, audit item 15 +
// owner ruling): the grid-dimension readout + the directional resize door
// (plan map-resize.md — the plain grid-size number input this replaces grew
// blank space on one side without renumbering; ResizeControl grows/shrinks
// toward a corner and the server renumbers the whole board) + the authored
// floorStyle picker + the authored wallStyle picker (owner 2026-12-26 —
// Built vs Cavern wall rendering). Extracted as ONE component to keep the
// toolbar host under the eslint complexity cap; visitors and the outdoor
// lane render neither control. Indoor maps are never atlas-derived (carving
// produces outdoor docs only), so the resize door is always offered here.
const MapDocControls = ({ isLocalhost, gridSize, campaignName, mapName, floorStyle, onFloorStyleChange, wallStyle, onWallStyleChange, onResized }) => {
    if (!isLocalhost) return null;
    return (
        <>
            <span className="grid-size-label no-print" data-testid="map-grid-size-readout">
                {gridSize}×{gridSize}
            </span>
            <ResizeControl
                campaignName={campaignName}
                mapName={mapName}
                mapType="indoor"
                gridSize={gridSize}
                onResized={onResized}
            />
            {onFloorStyleChange && (
                <label className="grid-size-label no-print">
                    Floor&nbsp;&nbsp;
                    <select
                        className="grid-size-input"
                        value={floorStyle || ''}
                        onChange={(e) => onFloorStyleChange(e.target.value)}
                        aria-label="Floor style"
                        title="Indoor floor material — map content; Theme default follows the board theme"
                    >
                        <option value="">Theme default</option>
                        {FLOOR_STYLES.map((style) => (
                            <option key={style} value={style}>
                                {style[0].toUpperCase() + style.slice(1)}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {onWallStyleChange && (
                <label className="grid-size-label no-print">
                    Walls&nbsp;&nbsp;
                    <select
                        className="grid-size-input"
                        value={wallStyle || 'built'}
                        onChange={(e) => onWallStyleChange(e.target.value)}
                        aria-label="Wall style"
                        title="Indoor wall rendering — Built = straight masonry, Cavern = natural rock faces (rendering only; walls stay grid cells)"
                    >
                        {WALL_STYLES.map((style) => (
                            <option key={style} value={style}>
                                {style[0].toUpperCase() + style.slice(1)}
                            </option>
                        ))}
                    </select>
                </label>
            )}
        </>
    );
};

// Small-screen doc-controls overflow (backlog 2026-12-29 indoor-rail audit,
// owner ruling 2026-12-30 FULL SCOPE): the ≤1023px rail collapse hides the
// inline doc block + the header title + the deactivated advisory (Map.css) —
// a phone/tablet GM would lose every authoring doc-control while the tool
// icons stay. This ⋯ toggle + overlay card is their reachable rail-mode
// face: the SAME MapDocControls / MapDeactivatedHint components the inline
// faces render, so every control behaves exactly as on desktop (wall style
// re-renders the board; Resize/Floor/grid readout unchanged). The
// MapDescRailZone idiom (📜 description toggle) applied to the doc block:
// ≥1024px CSS hides the toggle and the card — the inline faces are the face
// there (a card left open by a shrink→grow resize stays hidden). UI state
// only — never persisted, never synced.
function MapDocOverflow({
    isLocalhost,
    mapTitle,
    mapIsActive,
    onViewNewMap,
    gridSize,
    campaignName,
    mapName,
    floorStyle,
    onFloorStyleChange,
    wallStyle,
    onWallStyleChange,
    onResized,
}) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                className="map-doc-overflow-toggle no-print"
                onClick={() => setOpen((prev) => !prev)}
                aria-pressed={open}
                aria-label="Toggle map controls"
                title="Map title, advisory and document controls"
            >
                <i className="fa-solid fa-ellipsis" aria-hidden="true"></i>
            </button>
            {open && (
                <div className="map-doc-overflow no-print">
                    <button
                        type="button"
                        className="map-doc-overflow-close"
                        onClick={() => setOpen(false)}
                        aria-label="Close map controls"
                        title="Close"
                    >
                        <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                    <h4 className="map-doc-overflow-title">{mapTitle}</h4>
                    <MapDeactivatedHint mapIsActive={mapIsActive} onViewNewMap={onViewNewMap} />
                    <MapDocControls
                        isLocalhost={isLocalhost}
                        gridSize={gridSize}
                        campaignName={campaignName}
                        mapName={mapName}
                        floorStyle={floorStyle}
                        onFloorStyleChange={onFloorStyleChange}
                        wallStyle={wallStyle}
                        onWallStyleChange={onWallStyleChange}
                        onResized={onResized}
                    />
                </div>
            )}
        </>
    );
}

const CoordsModeToggle = ({ active, onToggle }) => (
    <button
        className={active ? 'active' : ''}
        aria-label="Coords"
        aria-pressed={!!active}
        title="Show grid coordinate labels (the 0-based column,row numbers map messages cite)"
        onClick={onToggle}
    >
        <i className="fa-solid fa-border-all"></i> <span className="tb-label">Coords</span>
    </button>
);

const MapToolbar = ({
    mapName,
    displayName,
    isLocalhost,
    mapIsActive,
    onViewNewMap,
    tool,
    setTool,
    gridSize,
    // Resize lane (plan map-resize.md): the campaign + the host's success toast
    // feed the GM-only resize door in MapDocControls.
    campaignName,
    onResized,
    setItemsPanelOpen,
    zoomIn,
    zoomOut,
    resetView,
    resetFog,
    onBack,
    // Current map-history top ({ mapName, mapDisplayName } | null) — while
    // non-null the back button names the map its press pops open instead of
    // the static "Back to maps" (backlog 2026-11-11 JV, label only — the
    // press behaviour is App.handleBackFromMap, unchanged).
    backMapTarget,
    rulerMode,
    setRulerMode,
    // Coordinate legend toggle (backlog 2026-11-21): PER-CLIENT view state
    // (Map.jsx local useState — never server-synced, never a GM lane), so
    // this button is deliberately NOT localhost-gated: a visitor tab toggles
    // its own legend exactly like the ruler is its own per-tab tool.
    coordsMode,
    onToggleCoords,
    onEnter3D,
    spellOverlayState,
    dressButton,
    // Last-known-position mode (roadmap Item 7): { lastKnownMode,
    // onToggleLastKnown } come from the indoor Map.jsx GM lane only — no
    // handler means no button (visitor + outdoor lanes render untouched).
    lastKnownMode,
    onToggleLastKnown,
    // Dynamic lighting veil (deferred plan C): same document-flag lane as
    // lastKnownMode — no handler means no button.
    lightingMode,
    onToggleLighting,
    // GM-only floor material picker (audit item 15): the authored floorStyle
    // doc field; no handler means no control (visitor/outdoor lanes untouched).
    floorStyle,
    onFloorStyleChange,
    // GM-only wall-style picker (owner 2026-12-26): the authored wallStyle
    // doc field — Built vs Cavern rendering; no handler means no control.
    wallStyle,
    onWallStyleChange,
}) => {
    const {
        spellMode,
        setSpellMode,
        selectedShape,
        setSelectedShape,
        shapeParams,
        setShapeParams,
        overlays,
        removeOverlay,
        clearOverlays,
    } = spellOverlayState || {};

    // Management surfacing (backlog 2026-11-01 BB): overlays on the board are
    // enough to mount the controls panel — a GM can remove/clear a stale
    // overlay WITHOUT ever arming placement mode.
    const hasOverlays = hasActiveOverlays(overlays);

    // Empty stack (or legacy hosts passing no target) → byte-identical
    // "Back to maps"; armed stack → names the popped map (JV label fix).
    const backLabel = backToMapLabel(backMapTarget);

    // One title derivation, two faces: the inline header h4 and the
    // small-screen overflow card (MapDocOverflow) render the same bytes.
    const mapTitle = displayName || mapsService.formatMapName(mapName) || 'Map';

    const toggleSpellMode = () => {
        // Defensive-only: the sole production producer (Map.jsx) always passes a
        // full overlay state. With no setSpellMode the mode can never engage, so
        // the honest click is a total inert no-op — not a half-action that drops
        // the paint tool without arming spell mode (#928a).
        if (!setSpellMode) return;
        if (spellMode) {
            setSpellMode(null);
        } else {
            setTool('none');
            // Interlock: arming the wand disarms the ruler. Without this the
            // wand UI arms but useSpellHandlers' rulerMode gate silently
            // swallows every canvas click (ruler-not-interlocked bug, face a).
            if (rulerMode) setRulerMode(false);
            setSpellMode(selectedShape || OverlayShape.SPHERE);
        }
    };

    const onSelectShape = (shape) => {
        setSelectedShape(shape);
        setSpellMode(shape);
    };

    return (
        <>
            {/* Sidebar header (map-controls-sidebar plan): back + title + the
                deactivated advisory. The doc controls and the tool groups are
                sibling blocks so the sidebar can stack them vertically. */}
            <div className="map-toolbar-header">
                {onBack && (
                    <button onClick={onBack} title={backLabel} aria-label={backLabel} className="toolbar-back-btn no-print">
                        <i className="fa-solid fa-arrow-left"></i>
                    </button>
                )}
                <h4>{mapTitle}</h4>
                <MapDeactivatedHint mapIsActive={mapIsActive} onViewNewMap={onViewNewMap} />
            </div>
            <div className="map-toolbar-doc">
                <MapDocControls
                    isLocalhost={isLocalhost}
                    gridSize={gridSize}
                    campaignName={campaignName}
                    mapName={mapName}
                    floorStyle={floorStyle}
                    onFloorStyleChange={onFloorStyleChange}
                    wallStyle={wallStyle}
                    onWallStyleChange={onWallStyleChange}
                    onResized={onResized}
                />
            </div>
            {/* Small-screen doc-controls overflow (⋯ toggle + overlay card) —
                the ≤1023px rail face of the header title + advisory + the doc
                block above. ≥1024px CSS hides the toggle (and any open card):
                the inline faces are the face there. */}
            <MapDocOverflow
                isLocalhost={isLocalhost}
                mapTitle={mapTitle}
                mapIsActive={mapIsActive}
                onViewNewMap={onViewNewMap}
                gridSize={gridSize}
                campaignName={campaignName}
                mapName={mapName}
                floorStyle={floorStyle}
                onFloorStyleChange={onFloorStyleChange}
                wallStyle={wallStyle}
                onWallStyleChange={onWallStyleChange}
                onResized={onResized}
            />
            <div className="toolbar no-print">
                {/* Paint-family tools (Paint/Erase/Select) — toggle buttons
                    in the Spell/Ruler idiom: aria-pressed mirrors the
                    .active class (both driven by the same `tool` prop) so
                    SRs and harnesses can read WHICH wall tool is armed and
                    witness the disarm re-click, not just the class. */}
                {isLocalhost && TOGGLE_TOOLS.map(({ tool: t, icon, label }) => (
                    <button
                        key={t}
                        className={tool === t ? 'active' : ''}
                        aria-label={label}
                        aria-pressed={tool === t}
                        title={TOOL_TITLES[t]}
                        onClick={() => {
                            const next = tool === t ? 'none' : t;
                            setTool(next);
                            // Interlock: arming a canvas tool disarms the
                            // ruler so one pointerdown is never both a
                            // measurement point and a wall edit.
                            if (next !== 'none' && rulerMode) setRulerMode(false);
                        }}
                    >
                        <i className={`fa-solid ${icon}`}></i> <span className="tb-label">{label}</span>
                    </button>
                ))}
                {/* Spell tool — binary toggle: aria-pressed mirrors the .active
                    class (HexMapToolbar travel-button pattern) so SRs and
                    harnesses can read armed/disarmed without probing the
                    controls panel. */}
                <button
                    className={spellMode ? 'active' : ''}
                    aria-label="Spell"
                    aria-pressed={!!spellMode}
                    title="Place a spell-effect zone on the board"
                    onClick={toggleSpellMode}
                >
                    <i className="fa-solid fa-wand-magic-sparkles"></i> <span className="tb-label">Spell</span>
                </button>
                {/* Ruler tool — binary toggle: aria-pressed mirrors the .active
                    class (Spell-button/HexMapToolbar travel-button pattern) so
                    SRs and harnesses can read armed/disarmed without probing
                    the .ruler-hint panel. */}
                <button
                    className={rulerMode ? 'active' : ''}
                    aria-label="Ruler"
                    aria-pressed={!!rulerMode}
                    title="Measure distance — click two points on the grid"
                    onClick={() => setRulerMode(!rulerMode)}
                >
                    <i className="fa-solid fa-ruler"></i> <span className="tb-label">Ruler</span>
                </button>
                {/* Coordinate legend toggle — pure display chrome: no
                    tool/ruler interlock, no server write. See
                    CoordsModeToggle above. */}
                <CoordsModeToggle active={coordsMode} onToggle={onToggleCoords} />
                {onEnter3D && (
                    <button onClick={onEnter3D} title="View map in 3D" aria-label="View map in 3D">
                        <i className="fa-solid fa-cube"></i> <span className="tb-label">3D</span>
                    </button>
                )}
                {/* AI Dress mount (backlog ai-dress-belongs-in-map-view): the host
                    Map.jsx supplies the localhost-gated AiDressButton so the GM
                    dresses THIS map with the grid in view; the toolbar stays a
                    presentational shell (players pass nothing → no button). */}
                {/* display:contents wrapper — the rail collapse hides the
                    foreign AiDressButton label face (it owns no .tb-label). */}
                <span className="tb-ext">{dressButton}</span>
                {isLocalhost && (
                    <button onClick={() => setItemsPanelOpen(prev => !prev)} aria-label="Items" title="Open the placed-items panel (drag props and tokens onto the board)">
                        <i className="fa-solid fa-box"></i> <span className="tb-label">Items</span>
                    </button>
                )}
                <LastKnownModeToggle isLocalhost={isLocalhost} active={!!lastKnownMode} onToggle={onToggleLastKnown} />
                <LightingToggle isLocalhost={isLocalhost} active={!!lightingMode} onToggle={onToggleLighting} />
                {/* Manual marker placement (dungeons-lane plan Phase 3,
                    owner ruling): the GM arms TOOL_MARKER, then clicks a
                    cell to drop a labeled landmark (room anchoring).
                    Hoisted for the toolbar's complexity cap. Sits after the
                    display toggles so the Items → Last Seen adjacency the
                    toolbar order test pins stays intact. */}
                <MarkerPlacementToggle
                    isLocalhost={isLocalhost}
                    active={tool === TOOL_MARKER}
                    onToggle={() => {
                        const next = tool === TOOL_MARKER ? TOOL_NONE : TOOL_MARKER;
                        setTool(next);
                        // Interlock: arming the marker tool disarms the ruler so one
                        // pointerdown is never both a measurement point and a marker
                        // drop — and the marker branch runs BEFORE Map.jsx's
                        // !rulerMode back-stop, so this is the lane's only interlock.
                        if (next !== TOOL_NONE && rulerMode) setRulerMode(false);
                    }}
                />
                {/* Compact zoom cluster (owner 2026-12-26: the hex toolbar's
                    + · % · − group reads tight and ports to the other boards) —
                    icon-only on one row inside the sidebar stack. */}
                <div className="map-zoom-controls no-print">
                    <button onClick={zoomIn} aria-label="Zoom in" title="Zoom in">
                        <i className="fa-solid fa-magnifying-glass-plus"></i>
                    </button>
                    <button onClick={zoomOut} aria-label="Zoom out" title="Zoom out">
                        <i className="fa-solid fa-magnifying-glass-minus"></i>
                    </button>
                </div>
                {isLocalhost ? (
                    <button onClick={() => { resetView(); resetFog(); }} title="Reset fog of war and view" aria-label="Reset Fog">
                        <i className="fa-solid fa-rotate-left"></i> <span className="tb-label">Reset Fog</span>
                    </button>
                ) : (
                    <button onClick={resetView} title="Reset view" aria-label="Reset View">
                        <i className="fa-solid fa-rotate-left"></i> <span className="tb-label">Reset View</span>
                    </button>
                )}
                {/* On-board audio settings (owner feedback 2027-01-01): the
                    per-client SFX + ambience-bed prefs, reachable from the
                    board itself. NOT localhost-gated — sound is per-seat
                    (the Coords toggle precedent), GM and LAN visitors alike. */}
                <MapAudioChip />
            </div>
            {/* Truthy gate unifies the falsy arms: '' and null render identically
                (no controls, inactive button) — spellMode is only ever null or a
                non-empty OverlayShape from its producers, and every downstream
                consumer tests truthiness, so '' means inactive (#928b). Overlays
                on the board mount the panel in manage-only mode (isActive=false
                hides Cancel + both placement hints and disables/dims the shape
                picker and param inputs — backlog 2026-11-09 ER); placement
                itself still requires the armed toolbar toggle (Map.jsx pointer
                gate). */}
            {(spellMode || hasOverlays) && (
                <SpellOverlayControls
                    selectedShape={selectedShape}
                    setSelectedShape={onSelectShape}
                    shapeParams={shapeParams}
                    setShapeParams={setShapeParams}
                    overlays={overlays}
                    onRemoveOverlay={removeOverlay}
                    onClearAll={clearOverlays}
                    onCancelMode={() => setSpellMode(null)}
                    isActive={!!spellMode}
                />
            )}
            {rulerMode && (
                <div className="ruler-hint">
                    <i className="fa-solid fa-ruler"></i> Click two points to measure distance
                </div>
            )}
        </>
    );
};

export default MapToolbar;

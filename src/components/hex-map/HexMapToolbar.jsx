import { TOOL_NONE, TOOL_PAINT, TOOL_ERASE, TOOL_RIVER, TOOL_TRAVEL, TOOL_ROAD } from '../../config/outdoorConfig';
import { backToMapLabel } from '../../services/maps/backToMapLabel.js';
import ResizeControl from '../common/ResizeControl.jsx';
import MapAudioChip from '../common/MapAudioChip.jsx';
import WeatherPicker from './WeatherPicker.jsx';

// One open/closed copy pair feeds title AND aria-label (a0211afcb pattern:
// icon-only buttons mirror their title into the accessible name).
const toggleLabel = (open, openLabel, closeLabel) => (open ? closeLabel : openLabel);

// Encounters panel toggle (encounter-map-bindings) — split out of
// HexMapToolbar (ESLint complexity ceiling, the EditorTools precedent): the
// dragged-source rail for saved encounters. The host mounts it inside the
// editor-tools GM gate (placement is a GM act; a LAN client must never queue
// a placedEncounters PUT the server 403s — bug-lan-player-terrain-paint-
// persists law).
function EncounterPanelToggle({ open, onToggle }) {
    const label = toggleLabel(open, 'Open encounters panel', 'Close encounters panel');
    return (
        <button
            onClick={onToggle}
            title={label}
            aria-label={label}
            data-testid="encounter-panel-toggle"
            className={open ? 'active no-print' : 'no-print'}
        >
            <i className="fa-solid fa-crosshairs"></i> <span className="tb-label">Encounters</span>
        </button>
    );
}

// GM-only editor-tools cluster (terrain paint/erase + selector, rivers,
// roads). Split out of HexMapToolbar (ESLint complexity ceiling) — the host
// renders it only when isLocalhost; see the toolbar gate for the why.
function EditorTools({ tool, setTool, selectedTerrain, setSelectedTerrain, terrainTypes }) {
    return (<>
        {/* Terrain tools */}
        <button
            className={tool === TOOL_PAINT ? 'active no-print' : 'no-print'}
            onClick={() => setTool(tool === TOOL_PAINT ? TOOL_NONE : TOOL_PAINT)}
            title="Paint terrain"
            aria-label="Paint terrain"
        >
            <i className="fa-solid fa-paint-brush"></i> <span className="tb-label">Paint</span>
        </button>
        <button
            className={tool === TOOL_ERASE ? 'active no-print' : 'no-print'}
            onClick={() => setTool(tool === TOOL_ERASE ? TOOL_NONE : TOOL_ERASE)}
            title="Erase terrain paint (re-click Paint rivers tool to remove river hexes)"
            aria-label="Erase terrain"
        >
            <i className="fa-solid fa-eraser"></i> <span className="tb-label">Erase</span>
        </button>

        {/* Terrain selector — visible when paint or erase is active */}
        {(tool === TOOL_PAINT || tool === TOOL_ERASE) && (
            <div className="terrain-selector no-print">
                {terrainTypes.map(t => (
                    <div
                        key={t.id}
                        className={`terrain-swatch ${selectedTerrain === t.id ? 'active' : ''}`}
                        style={{ backgroundColor: t.fill }}
                        onClick={() => { setSelectedTerrain(t.id); setTool(TOOL_PAINT); }}
                        title={t.name}
                    />
                ))}
            </div>
        )}

        {/* River tool */}
        <button
            className={tool === TOOL_RIVER ? 'active no-print' : 'no-print'}
            onClick={() => setTool(tool === TOOL_RIVER ? TOOL_NONE : TOOL_RIVER)}
            title="Paint rivers"
            aria-label="Paint rivers"
        >
            <i className="fa-solid fa-water"></i> <span className="tb-label">Rivers</span>
        </button>
        {/* Road tool */}
        <button
            className={tool === TOOL_ROAD ? 'active no-print' : 'no-print'}
            onClick={() => setTool(tool === TOOL_ROAD ? TOOL_NONE : TOOL_ROAD)}
            title="Connect cities and settlements with roads"
            aria-label="Connect cities and settlements with roads"
        >
            <i className="fa-solid fa-road"></i> <span className="tb-label">Roads</span>
        </button>
    </>);
}

// Big-picture atlas toggle (map-campaign-weave §4) — hoisted module component
// (the EditorTools precedent): every origin's read-only view feature; the
// trail-reset control INSIDE the mode is the only GM-gated piece. The host
// renders it only when it supplies the handler (the 3D button's host gate).
function BigPictureToggle({ bigPicture, onToggle }) {
    const label = bigPicture ? 'Exit big-picture mode' : 'Big-picture mode — frame the whole journey';
    return (
        <button
            onClick={onToggle}
            title={label}
            aria-label={label}
            aria-pressed={bigPicture}
            data-testid="big-picture-toggle"
            className={bigPicture ? 'active no-print' : 'no-print'}
        >
            <i className="fa-solid fa-mountain-sun"></i> <span className="tb-label">Atlas</span>
        </button>
    );
}

// Weather-sound toggle (owner ruling 2026-12-10) — the hex map's per-client
// listening button, the toolbar twin of the initiative tracker's narration
// control: one click mutes/unmutes the weather ambience beds (the beds
// themselves live in WeatherAmbience, gated by the weather-sound-enabled
// pref this button flips). Host-gated like the 3D button: hosts that supply
// the handler get the button; EVERY origin may flip it (a per-client
// listening choice, not a GM feature). Default face reads the pref (ON).
function WeatherSoundToggle({ enabled, onToggle }) {
    const label = enabled ? 'Mute weather sounds' : 'Enable weather sounds';
    return (
        <button
            onClick={onToggle}
            title={label}
            aria-label={label}
            aria-pressed={enabled}
            className={enabled ? 'active no-print' : 'no-print'}
        >
            <i className={`fa-solid ${enabled ? 'fa-volume-high' : 'fa-volume-xmark'}`}></i> <span className="tb-label">Weather</span>
        </button>
    );
}

function HexMapToolbar({
    onBack,
    // Current map-history top ({ mapName, mapDisplayName } | null) — while
    // non-null the back button names the map its press pops open instead of
    // the static "Back to maps" (backlog 2026-11-11 JV, label only — the
    // press behaviour is App.handleBackFromMap, unchanged).
    backMapTarget,
    mapName,
    displayName,
    tool,
    setTool,
    selectedTerrain,
    setSelectedTerrain,
    terrainTypes,
    zoomIn, zoomOut, resetView, centerOnParty,
    zoom,
    poiPanelOpen,
    setPoiPanelOpen,
    // Encounters panel (encounter-map-bindings): the drag-source rail for
    // saved encounters. The toggle rides the editor-tools GM gate above —
    // hosts without the props render the toggle inert (never armed).
    encounterPanelOpen,
    setEncounterPanelOpen,
    gridSize,
    hexCols,
    // Resize lane (plan map-resize.md): the campaign + the map's RAW file handle
    // (the slug — `mapName` above is the display-formatted title), the atlas-lock
    // flag (carved/overview docs get no door), and the host's success toast.
    campaignName,
    resizeMapName,
    worldAtlasLocked,
    onResized,
    marchingOrderOpen,
    setMarchingOrderOpen,
    marchingOrder,
    // Committed travel-open face (see the travel button block): mirrors the
    // TravelPanel mount one-for-one. Hosts without the prop (legacy renders)
    // get a never-pressed face.
    travelActive = false,
    // Weather-sound listening pref (owner ruling 2026-12-10): the button's
    // face reads this boolean; the host owns the state (localStorage pref,
    // default ON) and the toggle handler. Host-gated on the handler — hosts
    // that supply neither render no button (the 3D button precedent).
    weatherSoundOn = false,
    onToggleWeatherSound,
    // GM weather picker (owner decision 2027-01-01): the choose-vs-roll face
    // on the existing setWeather lane. Host-gated on the handler + the
    // isLocalhost GM gate below (the R13 split — visitors keep the read-only
    // weather faces). `weather` is the current doc face the select mirrors.
    weather,
    onPickWeather,
    // Big-picture mode (map-campaign-weave §4): the atlas toggle — every
    // origin's read-only view feature (players included; only the trail-reset
    // control inside it is GM-gated). Hosts without the handlers render no
    // button (the 3D button's host-gate precedent).
    bigPicture = false,
    onToggleBigPicture,
    dressButton,
    onEnter3D,
    isLocalhost = false,
}) {
    const poiLabel = toggleLabel(poiPanelOpen, 'Open POI panel', 'Close POI panel');
    const marchingLabel = toggleLabel(marchingOrderOpen, 'Manage marching order', 'Close marching order');
    // Empty stack (or legacy hosts passing no target) → byte-identical
    // "Back to maps"; armed stack → names the popped map (JV label fix).
    const backLabel = backToMapLabel(backMapTarget);
    // Sidebar split (map-controls-sidebar plan, owner 2026-12-26): header
    // (back + title) and the control body are separate blocks so the host can
    // stack description between them inside the docked sidebar.
    return (
        <>
            <div className="hex-map-toolbar-header">
                <button onClick={onBack} title={backLabel} aria-label={backLabel} className="no-print">
                    <i className="fa-solid fa-arrow-left"></i>
                </button>
                <span className="hex-map-title">{displayName || mapName}</span>
            </div>
            <div className="hex-map-toolbar-body">

            {/* Editor tools (terrain/erase/rivers/roads) + grid sizing — GM
                (localhost) only, mirroring the dressButton host gate above
                (bug-lan-player-terrain-paint-persists): a network client gets
                the read-only view, so these never arm and never queue a PUT
                the server would 403 (outdoorEditorDelta in maps.js). Travel,
                POI panel, marching order and the 3D view stay shared lanes.
                The encounters toggle (encounter-map-bindings) rides this same
                gate — placement is a GM act. */}
            {isLocalhost && (
                <>
                    <EditorTools
                        tool={tool}
                        setTool={setTool}
                        selectedTerrain={selectedTerrain}
                        setSelectedTerrain={setSelectedTerrain}
                        terrainTypes={terrainTypes}
                    />
                    <EncounterPanelToggle
                        open={encounterPanelOpen}
                        onToggle={() => setEncounterPanelOpen(!encounterPanelOpen)}
                    />
                    {/* GM weather picker (owner decision 2027-01-01) — the
                        choose face beside the travel panel's roll die; rides
                        the same GM gate (placement is a GM act). The picker
                        self-gates on the supplied handler (the host-
                        supplied-handler idiom's observable face). */}
                    <WeatherPicker weather={weather} onPick={onPickWeather} />
                </>
            )}

            {/* Travel tool — COMMITTED-FACE button (improve JT 2026-11-11
                parity): .active AND aria-pressed both read `travelActive`,
                the ONE committed boolean the host also mounts TravelPanel
                on (useTravelToolSync's return — same value, same commit),
                so panel-open ⇔ aria-pressed=true holds at every sample
                point. `tool` stays the press-intent/canvas-arming channel:
                the click still toggles the tool, and useTravelToolSync's
                branches turn that intent into the committed travel-mode
                byte (activate / deliberate-exit / mirror / hold). A press
                whose activation did not land (flaky fresh-mount absorb)
                leaves travel inactive — both faces stay false together, an
                honest, probeable "not open" instead of a ghost .active. */}
            <button
                className={travelActive ? 'active no-print' : 'no-print'}
                aria-pressed={travelActive}
                onClick={() => setTool(tool === TOOL_TRAVEL ? TOOL_NONE : TOOL_TRAVEL)}
                title="Travel mode — plan and execute overland travel"
                aria-label="Travel mode — plan and execute overland travel"
            >
                <i className="fa-solid fa-route"></i> <span className="tb-label">Travel</span>
            </button>

            {/* POI panel toggle */}
            <button
                onClick={() => setPoiPanelOpen(!poiPanelOpen)}
                title={poiLabel}
                aria-label={poiLabel}
                className={poiPanelOpen ? 'active no-print' : 'no-print'}
            >
                <i className="fa-solid fa-layer-group"></i> <span className="tb-label">POIs</span>
            </button>

            {/* Marching order toggle */}
            <button
                onClick={() => setMarchingOrderOpen(!marchingOrderOpen)}
                title={marchingLabel}
                aria-label={marchingLabel}
                className={marchingOrderOpen ? 'active no-print' : 'no-print'}
            >
                <i className="fa-solid fa-people-group"></i> <span className="tb-label">Marching</span>
                {marchingOrder.length > 0 && (
                    <span className="hex-map-marching-indicator">{marchingOrder.length}</span>
                )}
            </button>

            {/* Weather-sound toggle (owner ruling 2026-12-10) — per-client
                listening choice, every origin; host-gated on the handler. */}
            {onToggleWeatherSound && (
                <WeatherSoundToggle enabled={weatherSoundOn} onToggle={onToggleWeatherSound} />
            )}

            {/* On-board audio settings (owner feedback 2027-01-01) — the
                per-client SFX + ambience-bed prefs beside the weather-sound
                toggle it complements (that one mutes the weather bed, this
                one mixes EVERY bed + the cue lane). NOT GM-gated: sound is
                per-seat, every origin (the weather-sound toggle precedent). */}
            <MapAudioChip />

            {/* AI Dress mount (backlog ai-dress-belongs-in-map-view): the host
                HexMap supplies the localhost-gated AiDressButton (hex maps dress
                POIs via q,r addressing) so the GM instructs with the grid in
                view. Players/hosts without the prop pass nothing → no button. */}
            {dressButton}

            {/* Big-picture toggle (map-campaign-weave §4) — frames the whole
                journey (visited trail + party + story anchors) and lifts the
                pin/label gates for bound POIs. Read-only view feature: every
                origin gets it. */}
            {onToggleBigPicture && (
                <BigPictureToggle bigPicture={bigPicture} onToggle={onToggleBigPicture} />
            )}

            {/* 3D diorama entry — the indoor MapToolbar.jsx twin (title AND
                aria-label mirror; button renders only when the host provides
                the handler). Read-only view, players included. */}
            {onEnter3D && (
                <button onClick={onEnter3D} title="View map in 3D" aria-label="View map in 3D">
                    <i className="fa-solid fa-cube"></i> <span className="tb-label">3D</span>
                </button>
            )}

            {/* Print */}
            <button onClick={() => window.print()} title="Print map" aria-label="Print map" className="no-print">
                <i className="fa-solid fa-print"></i> <span className="tb-label">Print</span>
            </button>

            {/* Zoom controls */}
            <div className="hex-map-zoom-controls no-print">
                <button onClick={zoomIn} title="Zoom in" aria-label="Zoom in">
                    <i className="fa-solid fa-plus"></i>
                </button>
                <span>{Math.round(zoom * 50)}%</span>
                <button onClick={zoomOut} title="Zoom out" aria-label="Zoom out">
                    <i className="fa-solid fa-minus"></i>
                </button>
                <button onClick={resetView} title="Reset view" aria-label="Reset view">
                    <i className="fa-solid fa-expand"></i>
                </button>
                {/* Center on party (owner direction 2026-12-27 — AI-GM/table
                    ergonomics): the locating seam for boards where the party
                    marker can sit hundreds of hexes off-screen. Centers the
                    CURRENT zoom on the party's hex. */}
                <button onClick={centerOnParty} title="Center on party" aria-label="Center on party">
                    <i className="fa-solid fa-location-crosshairs"></i>
                </button>
            </div>

            {/* Grid dimensions + the directional resize door (plan map-resize.md)
                — editor scope, GM-only like the tools above. The plain grid-size
                number input this replaces grew blank space on one side without
                renumbering; ResizeControl grows/shrinks toward a corner and the
                server renumbers the whole board. The readout stays visible so the
                GM always sees hexCols×gridSize. Atlas-locked docs (carved Faerûn
                sections / the overview) render no Resize button. */}
            {isLocalhost && (
                <div className="hex-map-grid-size no-print">
                    <span className="hex-map-grid-hint">{hexCols}×{gridSize}</span>
                    <ResizeControl
                        campaignName={campaignName}
                        mapName={resizeMapName}
                        mapType="outdoor"
                        gridSize={gridSize}
                        hexCols={hexCols}
                        locked={worldAtlasLocked}
                        onResized={onResized}
                    />
                </div>
            )}
            </div>
        </>
    );
}

export default HexMapToolbar;

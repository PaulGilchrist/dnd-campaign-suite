import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Hex3DScene } from './hex3dScene.js';
import useHeldKeys from '../../../hooks/ui/useHeldKeys.js';
import useRuler from '../../map/hooks/useRuler.js';
import WeatherPicker from '../WeatherPicker.jsx';
import './HexMap3D.css';

// Read-only 3D diorama for outdoor hex maps — the outdoor twin of
// src/components/map/Map3D/Map3D.jsx. Same contract: 2D stays the editing/
// travel console (HexMap.jsx owns the viewMode swap); this view only
// visualises the loaded document. Structural inputs rebuild the board;
// party/weather/toggles ride patch lanes so they can never
// re-frame the camera (the indoor camera-reset bug class).
function HexMap3D({
    displayName,
    hexCols, hexRows,
    terrain, rivers, roads, pois,
    partyPosition,
    weather,
    isLocalhost,
    // Phase-4 play-time lane (plan 3d-gameplay.md): the travel console's
    // committed-face toggle + the pick routing handlers (POI pick reports the
    // raw hit; HexMap owns the bound/enterable routing — ONE interpretation
    // shared with the 2D POILayer law).
    travelActive = false,
    onToggleTravel,
    onPoiPick,
    onBoardPick,
    // GM weather picker (owner decision 2027-01-01): the 3D toolbar mounts the
    // SAME picker component the 2D toolbar owns — a pick made in EITHER view
    // displays in both (the map doc's weather field is the single source).
    // Host-gated like the 2D mount: isLocalhost + the supplied handler.
    onPickWeather,
    // The R12 step-cost decision face's entries (HexMap's stepCostBadgeEntries
    // — the SAME seam the 2D badges read; the scene dedupes on a serialized
    // key so travel ticks never rebuild sprites).
    stepCostEntries = [],
    onExit,
}) {
    const containerRef = useRef(null);
    const sceneRef = useRef(null);
    const [ready, setReady] = useState(false);
    // Set once the FIRST buildMap() has fully populated the scene (see the
    // build effect below); gates the dev census handle.
    const [built, setBuilt] = useState(false);
    const [initError, setInitError] = useState(null);
    const [showLabels, setShowLabels] = useState(true);
    const [showWeather, setShowWeather] = useState(true);
    // Phase-1 readability lanes (plan 3d-gameplay.md). Owner design
    // 2026-12-31: the hex lattice RESTS at the whisper face (default OFF —
    // the diorama's own tint/contours carry the read); the move/travel
    // emphasis face (scene setHexEmphasis) has no trigger yet — its lane
    // ships in the scene with pins and wires here when a move/travel action
    // exists to drive it (indoor Map3D.jsx shipped setGridEmphasis the same
    // way).
    const [hexOutline, setHexOutline] = useState(false);
    const [hoverTip, setHoverTip] = useState(null);
    const { rulerMode, setRulerMode, rulerStart, rulerEnd, handleRulerPointerDown } = useRuler();

    useEffect(() => {
        let scene = null;
        let disposed = false;
        (async () => {
            try {
                scene = new Hex3DScene(containerRef.current);
                await scene.init();
                if (disposed) {
                    scene.dispose();
                    return;
                }
                sceneRef.current = scene;
                setReady(true);
            } catch (e) {
                console.error('[HexMap3D] Failed to initialize 3D view:', e);
                // B7-B #45: a LATE init throw (after hex3dScene.init() has
                // allocated the WebGLRenderer at hex3dScene.js:521 — e.g. the
                // OrbitControls constructor or the sky-texture bake failing)
                // leaves a live renderer + appended canvas that nothing else
                // ever releases: the browser's ~16-context cap then starves
                // every subsequent mount. dispose() is the release — idempotent
                // (this.disposed guard) and partial-state safe (the unmount
                // cleanup below already exercises dispose-on-partial). A throw
                // BEFORE renderer allocation leaves this.renderer null and
                // dispose is a no-op on that leg.
                if (scene) scene.dispose();
                if (!disposed) setInitError('The 3D view could not be initialized.');
            }
        })();
        return () => {
            disposed = true;
            if (scene) scene.dispose();
            sceneRef.current = null;
        };
    }, []);

    // Full scene rebuild: structural map inputs only. Party position, the
    // travel path, weather and the toggles all have their own patch effects
    // below — they must NOT tear down (and re-frame) the board.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.buildMap({
            hexCols, hexRows,
            terrain: terrain || {},
            rivers: rivers || [],
            roads: roads || [],
            pois: pois || [],
            isLocalhost,
        })
            // buildMap resolves `true` only when THIS generation fully
            // populated the scene; superseded/disposed builds resolve `false`.
            // A rejected build is an honest console.error, never silent.
            .then((filled) => { if (filled) setBuilt(true); })
            .catch((e) => console.error('[HexMap3D] 3D scene build failed:', e));
    }, [ready, hexCols, hexRows, terrain, rivers, roads, pois, isLocalhost]);

    // Labels/Weather are visibility flags applied by setToggles — no rebuild.
    // Declared after the build effect so the first build sees the flags set.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.setToggles({ showLabels, showWeather });
    }, [ready, showLabels, showWeather]);

    // Party marker + weather are additive patch lanes (SSE travel ticks
    // patch in place; the camera never moves). The travel-route lane died with
    // the manual-step model (owner ruling 2026-12-27 — no path to draw).
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.updateParty(partyPosition || null);
    }, [ready, partyPosition]);

    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.setWeather(weather || null);
    }, [ready, weather]);

    // Phase-4 step-cost decision face (owner ruling R12): the chips ride a
    // scene patch lane — the entries seam is HexMap's (travelPanelOpen-gated,
    // hook-owned economics + BELIEVED-ring law); the scene dedupes identical
    // feeds, so a travel tick never rebuilds the sprites.
    useEffect(() => {
        sceneRef.current?.setStepCosts(stepCostEntries);
    }, [ready, stepCostEntries]);

    // Phase-1 readability lanes are scene PATCH lanes (never a rebuild): the
    // opt-in hex lattice + the ruler measurement.
    useEffect(() => {
        sceneRef.current?.setHexOutline(hexOutline);
    }, [ready, hexOutline]);

    useEffect(() => {
        // The shared useRuler state machine stores {gridX, gridY}; the hex
        // scene reads {col, row} — translated at this ONE seam (the scene
        // stays hex-native, the hook stays shared with the indoor board).
        const toHex = (cell) => (cell ? { col: cell.gridX, row: cell.gridY } : null);
        sceneRef.current?.setRuler({ start: toHex(rulerStart), end: toHex(rulerEnd) });
    }, [ready, rulerStart, rulerEnd]);

    // Pointer pick lane: hover feeds the coordinate chip; clicks feed the
    // shared useRuler state machine with raycast hexes standing in for SVG
    // coords — ONE reading of ruler semantics on both surfaces. The state
    // machine reads gridX/gridY; the hex pick's {col,row} rides it under that
    // vocabulary, translated at this ONE seam. Phase-4 routing order: a POI
    // hit reports UP first (the 2D law — a POI's hit area beats the board
    // lane underneath; HexMap owns the bound/enterable routing), then the
    // armed ruler, then the board lane (popover retirement + travel step).
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.setPickHandlers({
            onHover: (hex, clientX, clientY, poiId) => {
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) {
                    setHoverTip(null);
                    return;
                }
                // A POI under the pointer names the landmark (the live row
                // resolves from the pois prop — the scene holds the id only).
                const poi = poiId ? (pois || []).find((p) => p.id === poiId) : null;
                if (poi) {
                    setHoverTip({ poi, x: clientX - rect.left, y: clientY - rect.top });
                    return;
                }
                if (!hex) {
                    setHoverTip(null);
                    return;
                }
                setHoverTip({ hex, x: clientX - rect.left, y: clientY - rect.top });
            },
            onPick: (hex, e, poiHit) => {
                // Routing order (the indoor ruler-first law, Phase 3): the
                // armed ruler owns every click while it is armed — its
                // two-click flow must never be broken by a POI intercepting
                // the aim click. Then the POI object (HexMap owns the
                // bound/enterable routing), then the board lane (popover
                // retirement + the travel step when the tool is armed).
                if (rulerMode && hex) {
                    handleRulerPointerDown(
                        { preventDefault() {}, pointerId: 0 },
                        { rulerMode, rulerStart, rulerEnd, getGridFromEvent: () => ({ gridX: hex.col, gridY: hex.row }), svgRef: { current: null } }
                    );
                    return;
                }
                if (poiHit && onPoiPick) {
                    onPoiPick({ poiId: poiHit.poiId, clientX: e.clientX, clientY: e.clientY });
                    return;
                }
                if (onBoardPick) onBoardPick(hex, e);
            },
        });
    }, [ready, rulerMode, rulerStart, rulerEnd, handleRulerPointerDown, onPoiPick, onBoardPick, pois]);

    // Dev-only automation handle (backlog 2026-11-10 HD): exposes the scene's
    // LIVE census (Hex3DScene.getCensus traverses the scene graph on every
    // read, so patch-lane writes show through with no remount). Behind
    // import.meta.env.DEV so production builds never ship the handle.
    // Mount-after-first-build (run BF 2026-12-06): init() alone is NOT board
    // readiness — buildMap awaits the POI GLTF loads, so gating on `ready`
    // let a naive first census read mid-build return a populated-looking
    // all-zero object that masqueraded as an empty board. The handle now
    // exists ONLY once the first successful build has populated the scene;
    // pre-build reads are an honest `undefined`.
    useEffect(() => {
        if (!import.meta.env.DEV || !built) return undefined;
        globalThis.__hexmap3d = {
            get census() {
                const scene = sceneRef.current;
                return scene ? scene.getCensus() : null;
            },
        };
        return () => { delete globalThis.__hexmap3d; };
    }, [built]);

    const handleTopDown = useCallback(() => {
        sceneRef.current?.topDown();
    }, []);

    // Keyboard camera lane (trackpad game-day, owner 2026-11-25): WASD/arrows
    // orbit, +/- dolly, Shift+WASD ground-pans, R jumps to top-down. Armed
    // once the scene is live; the shared useHeldKeys guards (typing targets,
    // dialogs/menus, browser modifiers) keep it from ever hijacking keys.
    useHeldKeys({
        enabled: ready,
        onFrame: useCallback((input) => sceneRef.current?.stepCamera(input), []),
        onAction: useCallback((action) => {
            if (action === 'reset') sceneRef.current?.topDown();
        }, []),
    });

    // Honest counts line (backlog 2026-11-02 BD): singular/plural per slot,
    // and the POI count mirrors the mesh lane — LAN players never see hidden
    // POIs so the line does not count them; the GM sees them dimmed, so the
    // total includes them with a "(N hidden)" qualifier.
    const counts = useMemo(() => {
        const plural = (n, singular, pluralForm = `${singular}s`) =>
            `${n} ${n === 1 ? singular : pluralForm}`;
        const poiList = pois || [];
        const hiddenPois = poiList.filter(p => p.visible === false).length;
        const poiCount = isLocalhost ? poiList.length : poiList.length - hiddenPois;
        const hiddenQualifier = isLocalhost && hiddenPois ? ` (${hiddenPois} hidden)` : '';
        return (
            `${plural(hexCols * hexRows, 'hex', 'hexes')} · `
            + `${plural(poiCount, 'POI')}${hiddenQualifier} · `
            + `${plural((roads || []).length, 'road')} · `
            + `${plural((rivers || []).length, 'river hex', 'river hexes')}`
        );
    }, [hexCols, hexRows, pois, roads, rivers, isLocalhost]);

    return (
        <div className="hex3d">
            <div className="toolbar-row no-print">
                <h4>{displayName || '3D Map'}</h4>
                <span className="hex3d-counts">{counts}</span>
                <div className="toolbar no-print">
                    {/* a11y tier mirrors Map3D.jsx (backlog 2026-11-01 AZ2):
                        aria-label mirrors the title so icon-ish text buttons
                        expose a meaningful accessible name; titles stay for
                        hover tooltips and the legacy getByTitle locators. */}
                    <button onClick={onExit} title="Back to 2D map" aria-label="Back to 2D map">
                        <i className="fa-solid fa-map"></i> 2D
                    </button>
                    <button onClick={handleTopDown} title="Top-down view" aria-label="Top-down view">
                        <i className="fa-solid fa-arrow-down"></i> Top-down
                    </button>
                    {/* Phase-1 readability toolbar (plan 3d-gameplay.md):
                        opt-in hex lattice + two-hex ruler. */}
                    <button
                        onClick={() => setHexOutline((prev) => !prev)}
                        title="Show hex grid outlines — the lattice hex-step travel and range counts in"
                        aria-label="Hex grid"
                        aria-pressed={hexOutline}
                    >
                        <i className="fa-solid fa-draw-polygon"></i> Hex grid
                    </button>
                    <button
                        onClick={() => setRulerMode((prev) => !prev)}
                        title="Measure distance — click two hexes on the board"
                        aria-label="Ruler"
                        aria-pressed={rulerMode}
                    >
                        <i className="fa-solid fa-ruler"></i> Ruler
                    </button>
                    {/* Phase-4 travel console embed (plan 3d-gameplay.md): the
                        SAME committed-face toggle the 2D toolbar owns —
                        .active/aria-pressed read travelActive (the ONE boolean
                        the TravelPanel mount reads) and the press rides
                        useTravelToolSync's identical arm/adopt/cancel law. */}
                    <button
                        onClick={onToggleTravel}
                        className={travelActive ? 'active' : ''}
                        aria-pressed={travelActive}
                        title="Travel mode — plan and execute overland travel"
                        aria-label="Travel mode — plan and execute overland travel"
                    >
                        <i className="fa-solid fa-route"></i> Travel
                    </button>
                    {/* GM weather picker (owner decision 2027-01-01) — the SAME
                        component the 2D toolbar mounts; picking here displays
                        in the 2D view too (one doc field, last-writer-wins).
                        Self-gates on the supplied handler (the host-gate
                        idiom's observable face). */}
                    {isLocalhost && (
                        <WeatherPicker weather={weather} onPick={onPickWeather} />
                    )}
                    <label className="hex3d-toggle">
                        <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} /> Labels
                    </label>
                    <label className="hex3d-toggle">
                        <input type="checkbox" checked={showWeather} onChange={(e) => setShowWeather(e.target.checked)} /> Weather
                    </label>
                </div>
            </div>
            {/* Camera affordance hint — sibling ABOVE the viewport so it never
                eats canvas pointer events (indoor .map3d-hint idiom). */}
            <div className="hex3d-hint no-print">
                <i className="fa-solid fa-circle-info"></i>
                <span>Left-drag to pan · Right-drag to orbit · Scroll to zoom · WASD/arrows rotate · +/- zoom · Shift+WASD pan · R top-down · Ruler: click two hexes · Travel: click a hex to step · Click a POI for its story or to enter</span>
            </div>
            <div className="hex3d-viewport" ref={containerRef}>
                {initError && <div className="hex3d-error">{initError}</div>}
                {!initError && !ready && <div className="hex3d-loading">Loading 3D map…</div>}
                {/* Hover chip (Phase 1 + Phase-4 POI lane): follows the pointer
                    over the board and names the hex under it — or the LANDMARK
                    when a POI model/label is under it (the discoverability cue
                    for the click-to-enter/story lane). Position is the one
                    dynamic value (cursor-follow); everything else lives in
                    HexMap3D.css. */}
                {hoverTip && (
                    <div className="hex3d-cell-chip" style={{ left: hoverTip.x, top: hoverTip.y }}>
                        {hoverTip.poi ? (hoverTip.poi.label || hoverTip.poi.type) : `(${hoverTip.hex.col},${hoverTip.hex.row})`}
                    </div>
                )}
                {/* Ruler armed feedback (owner report 2026-12-31): without a
                    visible armed state the first measure click reads as dead. */}
                {rulerMode && (
                    <div className="hex3d-ruler-armed no-print">
                        <i className="fa-solid fa-ruler"></i> Ruler armed — click two hexes to measure · a third click restarts
                    </div>
                )}
            </div>
        </div>
    );
}

export default HexMap3D;

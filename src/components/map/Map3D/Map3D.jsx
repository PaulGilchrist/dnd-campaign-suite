import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { isEqual } from 'lodash';
import { Map3DScene, nextGridIntensity } from './map3dScene.js';
import { buildCensusLine } from './map3dCensus.js';
import SpellOverlayControls from '../SpellOverlayControls.jsx';
import { isValidOverlay, OverlayShape, createOverlay, angleFromDelta, ROTATABLE_SHAPES } from '../../../models/SpellOverlay.js';
import { computePlayerAvatars } from '../../../services/maps/playerAvatars.js';
import { computeMoveContext } from '../../../services/maps/tokenMoveCommit.js';
import { getAltitudeFt } from '../../../services/maps/tokenAltitude.js';
import useHeldKeys from '../../../hooks/ui/useHeldKeys.js';
import useRuler from '../hooks/useRuler.js';
import './Map3D.css';

// bug-map3d-altitude-stepper-self-clears-on-echo: the structural-clear
// comparator for the pinned-interaction-state effect below. The first run
// always counts as changed (nothing pinned yet — clearing null pins is
// idempotent); afterwards ONLY a content difference in a structural input
// counts. lodash isEqual compares Sets by content (order-insensitive) and
// objects by content (key-order-insensitive) — the same map-lane idiom
// useMapLoader.js uses for its snapshot compares — so a map-doc save echo
// (fresh array/Set identities around unchanged content) reads as "no
// structural change" while a real resize/wall/item edit does not.
function hasStructuralChanged(prev, next) {
    if (!prev) return true;
    return !isEqual(prev.gridSize, next.gridSize)
        || !isEqual(prev.walls, next.walls)
        || !isEqual(prev.placedItems, next.placedItems);
}

function Map3D({ campaignName, mapData, placedItems, characters, isLocalhost, fog, npcImages, overlays, onRemoveOverlay, onClearOverlays, ghostCells, onTokenMove, onMonsterMove, spellMode, setSpellMode, selectedShape, setSelectedShape, shapeParams, setShapeParams, onPlaceOverlay, onAltitudeStep, onExit, monsters }) {
    const containerRef = useRef(null);
    const sceneRef = useRef(null);
    const [ready, setReady] = useState(false);
    // Set once the FIRST buildMap() has fully populated the scene (see the
    // build effect below); gates the dev census handle.
    const [built, setBuilt] = useState(false);
    // bug-map3d-player-tokens-vanish-after-move-race (fixed Phase 6 Stage 5):
    // buildMap clears the graph SYNCHRONOUSLY, but `built` stays true across
    // rebuilds — so a commit that changed a BUILD-ONLY dep (walls/placedItems/
    // ghostCells/…) could empty the board while the token patch lane's deps sat
    // unchanged and never re-seeded. buildGen bumps on EVERY completed build
    // and rides the patch lane's deps, so the lane re-seeds after every build
    // generation — the empty-board window is closed by construction.
    const [buildGen, setBuildGen] = useState(0);
    const [initError, setInitError] = useState(null);
    const [showLabels, setShowLabels] = useState(true);
    const [showTorch, setShowTorch] = useState(true);
    // Phase-1 readability lanes (plan 3d-gameplay.md). Owner design 2026-12-31:
    // the grid RESTS at the low whisper face (a lattice that fights the authored
    // floor costs more than it gives); move actions lift it prominently via the
    // scene's setGridEmphasis lane (wired with Phase 2's click-to-move).
    const [gridIntensity, setGridIntensity] = useState('normal');
    const [coordsMode, setCoordsMode] = useState(false);
    const [hoverTip, setHoverTip] = useState(null);
    const { rulerMode, setRulerMode, rulerStart, rulerEnd, handleRulerPointerDown } = useRuler();

    const { gridSize, walls, players, bgFill, floorStyle, wallStyle, displayName } = mapData || {};

    const playerAvatars = useMemo(
        () => computePlayerAvatars(players, characters, campaignName),
        [players, characters, campaignName]
    );

    useEffect(() => {
        let scene = null;
        let disposed = false;
        (async () => {
            try {
                scene = new Map3DScene(containerRef.current);
                await scene.init();
                if (disposed) {
                    scene.dispose();
                    return;
                }
                sceneRef.current = scene;
                setReady(true);
            } catch (e) {
                console.error('[Map3D] Failed to initialize 3D view:', e);
                if (!disposed) setInitError('The 3D view could not be initialized.');
            }
        })();
        return () => {
            disposed = true;
            if (scene) scene.dispose();
            sceneRef.current = null;
        };
    }, []);

    // Phase-2 move lane: click-to-move selection (press-time walkable region
    // + the scene's ring/preview/emphasis). The commit itself lives in
    // Map.jsx's onTokenMove — the shared tokenMoveCommit service.
    const [selection, setSelection] = useState(null);

    const clearSelectionNow = useCallback(() => {
        setSelection(null);
        sceneRef.current?.clearSelection();
    }, []);

    // Phase-3 creature selection (owner: "monster should be movable in 3D by
    // the GM"): a click on a creature's cell selects it — the 3D face of the 2D
    // token click. The destination click that follows rides the GM-free-move
    // law (Map.jsx's onMonsterMove: no budget clamp, no occupancy redirect).
    // Hoisted out of onPick for its complexity ceiling (the handleWandPick
    // precedent).
    const selectCreatureOnCell = useCallback((cell) => {
        const item = (placedItems || []).find((i) =>
            (i.type === 'npc' || i.type === 'monster')
            && i.gridX === cell.gridX && i.gridY === cell.gridY);
        if (!item) return;
        setSelection({ kind: 'item', itemId: item.id, cell, startX: item.gridX, startY: item.gridY });
        sceneRef.current?.selectToken({ cell });
    }, [placedItems]);

    // The destination half of a move: the selected token commits through its
    // lane (player → the shared tokenMoveCommit via onTokenMove; creature →
    // the GM-free-move onMonsterMove) and the selection retires. A click on
    // the selected token's own cell cancels. Hoisted for onPick's ceiling.
    const commitSelectionDestination = useCallback((cell) => {
        if (cell.gridX === selection.cell.gridX && cell.gridY === selection.cell.gridY) {
            clearSelectionNow();
            return;
        }
        if (selection.kind === 'item') {
            const item = (placedItems || []).find((i) => i.id === selection.itemId);
            if (item && onMonsterMove) {
                onMonsterMove({
                    item,
                    requestedX: cell.gridX,
                    requestedY: cell.gridY,
                    startX: selection.startX,
                    startY: selection.startY,
                });
            }
            clearSelectionNow();
            return;
        }
        const player = (mapData.players || []).find((p) => p.id === selection.playerId);
        if (player) {
            onTokenMove({
                player,
                requestedX: cell.gridX,
                requestedY: cell.gridY,
                startX: selection.startX,
                startY: selection.startY,
                unconstrained: selection.unconstrained,
                reachable: selection.reachable,
            });
        }
        clearSelectionNow();
    }, [selection, placedItems, onMonsterMove, clearSelectionNow, mapData, onTokenMove]);

    // The selection half of a click: the screen-space body hit wins over the
    // cell pick (a body click is never a cell click — parallax) and covers
    // creatures; then the cell pick resolves players and creatures alike (the
    // 2D token click, in 3D). The player face keeps its press-time walkable
    // region (computeMoveContext); the creature face carries none (GM free
    // move — no budget, no reachability gate). Hoisted for onPick's ceiling.
    const selectAtPick = useCallback((tokenPick, cell, e) => {
        if (tokenPick && tokenPick.kind === 'item') {
            const item = (placedItems || []).find((i) => i.id === tokenPick.id);
            if (item) {
                setSelection({ kind: 'item', itemId: item.id, cell: tokenPick.cell, startX: item.gridX, startY: item.gridY });
                sceneRef.current?.selectToken({ cell: tokenPick.cell });
                return;
            }
        }
        const target = (mapData.players || []).find((p) => p.gridX === cell.gridX && p.gridY === cell.gridY);
        if (!target) {
            selectCreatureOnCell(cell);
            return;
        }
        const unconstrained = Boolean(isLocalhost && e && e.shiftKey);
        const ctx = computeMoveContext({
            player: target,
            mapData,
            walls,
            placedItems: placedItems || [],
            gridSize,
            unconstrained,
            campaignName,
            characters,
            monsters,
        });
        setSelection({
            kind: 'player',
            playerId: target.id,
            cell,
            startX: target.gridX,
            startY: target.gridY,
            unconstrained,
            reachable: ctx.reachable,
            budgetReachable: ctx.budgetReachable,
        });
        sceneRef.current?.selectToken({
            playerId: target.id,
            cell,
            reachable: ctx.reachable,
            budgetReachable: ctx.budgetReachable,
        });
    }, [placedItems, selectCreatureOnCell, mapData, isLocalhost, walls, gridSize, campaignName, characters, monsters]);

    // Phase-3 wand lane: cone/line/cube pin their ORIGIN on the first click,
    // then the second click aims + commits (the 2D drag's two-point idiom
    // transferred — no orbit-drag conflict). sphere/cylinder carry no draft
    // (one click commits at angle 0). The draft is per-client ephemeral UI —
    // never game state.
    const [wandDraft, setWandDraft] = useState(null);

    const toggleWand = useCallback(() => {
        if (spellMode) {
            setSpellMode(null);
            setWandDraft(null);
            return;
        }
        // Interlock (the MapToolbar toggleSpellMode law verbatim): arming the
        // wand disarms the ruler — one click is never both a measurement and a
        // placement. `selectedShape || SPHERE` mirrors the 2D toolbar's
        // defensive-only fallback (the producer guarantees a shape).
        if (rulerMode) setRulerMode(false);
        setSpellMode(selectedShape || OverlayShape.SPHERE);
        setWandDraft(null);
    }, [spellMode, setSpellMode, rulerMode, setRulerMode, selectedShape]);

    // Shape picker (interlocked — the MapToolbar onSelectShape law verbatim):
    // picking a shape re-arms the wand with it. A live draft's origin belongs
    // to the OLD shape's geometry — drop it (the card resets params itself).
    const handleSelectShape = useCallback((shape) => {
        setSelectedShape(shape);
        setSpellMode(shape);
        setWandDraft(null);
    }, [setSelectedShape, setSpellMode]);

    const handleCancelWand = useCallback(() => {
        setSpellMode(null);
        setWandDraft(null);
    }, [setSpellMode]);

    // The wand placement commit (extracted from onPick to keep it inside the
    // complexity ratchet): sphere/cylinder place on ONE click at angle 0;
    // cone/line/cube pin their origin on the first click, the second aims +
    // commits. The row rides createOverlay — the SAME canonical builder the 2D
    // click path uses — through Map.jsx's onPlaceOverlay (the SAME addOverlay).
    const handleWandPick = useCallback((cell) => {
        if (ROTATABLE_SHAPES.includes(spellMode)) {
            if (!wandDraft) {
                setWandDraft({ originCell: cell });
                return;
            }
            onPlaceOverlay(createOverlay(
                spellMode,
                wandDraft.originCell.gridX,
                wandDraft.originCell.gridY,
                angleFromDelta(
                    cell.gridX - wandDraft.originCell.gridX,
                    cell.gridY - wandDraft.originCell.gridY),
                shapeParams,
            ));
            setWandDraft(null);
        } else {
            onPlaceOverlay(createOverlay(spellMode, cell.gridX, cell.gridY, 0, shapeParams));
        }
    }, [spellMode, wandDraft, shapeParams, onPlaceOverlay]);

    // The ghost placement cursor (Phase 3): follows the hover cell while
    // armed; cone/line/cube pin their origin on the first click and aim at the
    // hover cell until the second click commits. ONE reading of the angle law
    // with 2D (angleFromDelta — the same atan2 convention createOverlay
    // stores). Elevation rides shapeParams.heightFt, so the cursor floats live.
    const wandPreview = useMemo(() => {
        if (!spellMode) return null;
        const cell = wandDraft ? wandDraft.originCell : (hoverTip ? hoverTip.cell : null);
        if (!cell) return null;
        const angle = wandDraft && hoverTip
            ? angleFromDelta(
                hoverTip.cell.gridX - wandDraft.originCell.gridX,
                hoverTip.cell.gridY - wandDraft.originCell.gridY)
            : 0;
        return { shape: spellMode, params: shapeParams, cell, angle };
    }, [spellMode, shapeParams, wandDraft, hoverTip]);

    useEffect(() => {
        sceneRef.current?.setOverlayPreview(wandPreview);
    }, [ready, wandPreview]);

    // The wand card's placement hint (surface-specific copy): sphere/cylinder
    // place on one click; cone/line/cube name the two-click aim stage.
    const wandPlacementHint = useMemo(() => {
        if (!spellMode) return null;
        if (!ROTATABLE_SHAPES.includes(spellMode)) return 'Click the board to place';
        return wandDraft
            ? 'Click the aim point to place — the origin is pinned'
            : 'Click to pin the origin — then click the aim point';
    }, [spellMode, wandDraft]);

    // A structural rebuild invalidates the pinned interaction state — the move
    // selection's walkable region AND the wand's draft origin (a resize can
    // push it off-board). Drop both rather than let stale pins admit illegal
    // moves or commits. (No read of either in the body: clearing is idempotent
    // and the scene guards its own no-op, so the dep list stays exactly the
    // structural inputs.)
    // CONTENT-driven, not identity-driven (bug-map3d-altitude-stepper-self-
    // clears-on-echo): a map-doc save — even a players-only altitude step —
    // arrives as a wholesale mapData replacement whose every array/Set is a
    // fresh instance, so an identity-only comparison re-fired this "structural"
    // clear on every doc save and the altitude stepper self-destructed ~1.5 s
    // after each successful press. The effect still RUNS on every identity
    // change (the dep list is unchanged); it only CLEARS when the structural
    // inputs actually changed in content. A committed move still retires its
    // selection through the explicit clearSelectionNow lane, untouched.
    const structuralInputsRef = useRef(null);
    useEffect(() => {
        const inputs = { gridSize, walls, placedItems };
        const structuralChanged = hasStructuralChanged(structuralInputsRef.current, inputs);
        structuralInputsRef.current = inputs;
        if (!structuralChanged) return;
        setSelection(null);
        sceneRef.current?.clearSelection();
        setWandDraft(null);
    }, [gridSize, walls, placedItems]);

    // Full scene rebuild: structural map inputs ONLY. Players are NOT here —
    // a committed token move must never tear down the board; the updateTokens
    // patch lane below diffs moves in place. Overlays and the Labels/Torch
    // toggles have their own lightweight effects for the same reason.
    // (Per-token cosmetics stay 2D-only by design: they read per-character
    // RUNTIME buckets, and feeding those across the WebGL boundary would
    // fabricate a second source of truth; the 3D/2D parity law covers the
    // visibility/fog/ghost lanes (map3dCensus), not cosmetics.)
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene || !gridSize) return;
        scene.buildMap({
            gridSize: gridSize || 30,
            walls: walls ? Array.from(walls) : [],
            items: placedItems || [],
            fog: fog || new Set(),
            isLocalhost,
            npcImages,
            bgFill,
            sceneKind: mapData.sceneKind,
            sceneArt: mapData.sceneArt,
            floorStyle,
            // Wall-style toggle (owner 2026-12-26): cavern mode jitters the
            // wall boxes per cell (seeded — map3dScene.js); built = the
            // classic flush masonry boxes, byte-identical.
            wallStyle,
            // Last-seen ghost lane (Item 7 3D parity): the SAME hoisted
            // ghostCells value the 2D PlacedItems lane consumes (computed in
            // Map.jsx above the viewMode conditional — no second position
            // model). null on the GM/toggle-OFF lane; the scene key is named
            // lastKnown so it never entangles with the fallback-prop "ghost"
            // vocabulary in map3dScene.js.
            lastKnown: ghostCells || null,
            // Size-aware creature footprints (owner request 2026-12-31): the
            // campaign bestiary the scene's token builders resolve spans from
            // (the same monstersLoaded the 2D lanes read).
            monsters,
        })
            // buildMap resolves `true` only when THIS generation fully
            // populated the scene; superseded/disposed builds resolve `false`
            // (their scene-side gen guard bails before framing). A rejected
            // build is an honest console.error, never a silent success.
            // buildGen bumps with every completed build (the token patch lane
            // re-seeds off it — the vanish-race fix above).
            .then((filled) => {
                if (!filled) return;
                setBuilt(true);
                setBuildGen((g) => g + 1);
            })
            .catch((e) => console.error('[Map3D] 3D scene build failed:', e));
    }, [ready, gridSize, walls, placedItems, fog, isLocalhost, npcImages, bgFill, floorStyle, wallStyle, ghostCells, monsters, mapData.sceneKind, mapData.sceneArt]);

    // Token patch lane (Phase 2): player moves DIFF in place (settlement's
    // updateTokens precedent). Gated on `built` — clearMap owns the graph
    // until the first build lands, and seeding before it would stack tokens
    // into a group the build is about to discard. buildGen rides the deps so
    // the lane ALSO re-seeds after every completed rebuild (the vanish-race
    // fix: a build-only dep change clears the graph and this lane must never
    // stay silent across it).
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !built || !scene || !mapData) return;
        scene.updateTokens({
            players: mapData.players || [],
            playerAvatars,
            fog: fog || new Set(),
            isLocalhost,
        });
    }, [ready, built, buildGen, mapData, playerAvatars, fog, isLocalhost]);

    // Labels/Torch are visibility flags applied by setToggles — no rebuild.
    // Declared after the build effect so the first build sees the flags set.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.setToggles({ showLabels, showTorch });
    }, [ready, showLabels, showTorch]);

    // Phase-1 readability lanes are scene PATCH lanes (never a rebuild): grid
    // intensity, edge coordinate labels, ruler measurement.
    useEffect(() => {
        sceneRef.current?.setGridIntensity(gridIntensity);
    }, [ready, gridIntensity]);

    useEffect(() => {
        sceneRef.current?.setCoordsMode(coordsMode);
    }, [ready, coordsMode]);

    useEffect(() => {
        sceneRef.current?.setRuler({ start: rulerStart, end: rulerEnd });
    }, [ready, rulerStart, rulerEnd]);

    // Pointer pick lane: hover feeds the coordinate chip; clicks route by
    // mode — ruler clicks feed the 2D ruler state machine (handleRulerPointerDown
    // with raycast cells standing in for SVG coords — ONE reading of ruler
    // semantics on both surfaces); otherwise a click selects a token or commits
    // the selected token's move through Map.jsx's onTokenMove (the shared
    // tokenMoveCommit service — one move pipeline with the 2D drag).
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.setPickHandlers({
            onHover: (cell, clientX, clientY) => {
                if (!cell) {
                    setHoverTip(null);
                    return;
                }
                const rect = containerRef.current?.getBoundingClientRect();
                if (!rect) {
                    setHoverTip(null);
                    return;
                }
                setHoverTip({ cell, x: clientX - rect.left, y: clientY - rect.top });
            },
            onPick: (cell, e, tokenPick) => {
                if (!cell) return;
                if (rulerMode) {
                    handleRulerPointerDown(
                        { preventDefault() {}, pointerId: 0 },
                        { rulerMode, rulerStart, rulerEnd, getGridFromEvent: () => cell, svgRef: { current: null } }
                    );
                    return;
                }
                // Wand placement lane (Phase 3): while armed, clicks place (never
                // select — the 2D wand's placement-lane law). The commit lives in
                // handleWandPick (extracted for the complexity ratchet).
                if (spellMode) {
                    handleWandPick(cell);
                    return;
                }
                // A live selection commits the destination; a bare click selects
                // (both halves hoisted — the complexity ratchet).
                if (selection) {
                    commitSelectionDestination(cell);
                    return;
                }
                selectAtPick(tokenPick, cell, e);
            },
        });
    }, [ready, rulerMode, rulerStart, rulerEnd, handleRulerPointerDown, selection, commitSelectionDestination, selectAtPick, spellMode, handleWandPick]);

    // Spell overlays are an additive sub-layer patched in place. mapData is a
    // dep so a not-yet-built scene (overlays arriving before the map) repaints
    // once the map lands and re-positions volumes for the new grid size.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene || !mapData) return;
        scene.updateSpellOverlays(overlays || []);
    }, [ready, mapData, overlays]);

    // Dev-only automation handle (backlog 2026-11-10 HD): exposes the scene's
    // LIVE census (Map3DScene.getCensus traverses the scene graph on every
    // read, so overlay adds/clears and rebuilds show through with no remount).
    // Behind import.meta.env.DEV so production builds never ship the handle.
    // Mount-after-first-build (run BF 2026-12-06): init() alone is NOT board
    // readiness — buildMap awaits texture/asset loads, so gating on `ready`
    // let a naive first census read mid-build return a populated-looking
    // all-zero object that masqueraded as an empty board. The handle now
    // exists ONLY once the first successful build has populated the scene;
    // pre-build reads are an honest `undefined`.
    useEffect(() => {
        if (!import.meta.env.DEV || !built) return undefined;
        globalThis.__map3d = {
            get census() {
                const scene = sceneRef.current;
                return scene ? scene.getCensus() : null;
            },
            get scene() {
                return sceneRef.current;
            },
        };
        return () => { delete globalThis.__map3d; };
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

    // Header census: mirrors the LIVE scene per origin (owner ruling
    // 2026-11-20 "count only live-visible"). map3dCensus derives every term
    // from the same visibility predicates the scene's _buildNpcs/
    // _buildPlacedItems/_buildLastKnownTokens dispatch applies, so a token
    // culled (hidden/fogged) or ghosted for a visitor never masquerades as a
    // live count — ghosts surface as a separate `N last known` term. The GM
    // lane passes every gate, so it keeps the full doc counts. Reactive deps
    // are exactly the scene-rebuild inputs, so the line live-updates on
    // token/fog/ghost changes with no remount.
    const counts = useMemo(
        () => buildCensusLine({ walls, placedItems, players, fog, isLocalhost, ghostCells: ghostCells || null }),
        [walls, placedItems, players, fog, isLocalhost, ghostCells]
    );

    // Overlay manage lane (backlog 2026-12-06 BI): the 3D tier already mirrors
    // overlay rows live via the patch effect above — this card gives that
    // mirror the SAME manage face the 2D panel shows: the exported
    // ActiveOverlays component (identical chips + Clear All) mounted in a
    // `.spell-overlay-controls` card floating bottom-right INSIDE the
    // viewport (it is position:relative, so the 2D card's absolute-docked
    // chrome idiom transfers unchanged). Board scope is inherited, not
    // re-derived: the overlays prop is useSpellOverlay's per-map filtered
    // view, and remove/clear ride the parent's hook handlers — including the
    // root-mounted SpellOverlayConfirmModal named-confirm tier (it mounts
    // outside Map.jsx's viewMode branch, so it is live while 3D dwells).
    // Manage-ONLY by design: no wand/params placement UI — 2D stays the
    // placement lane (a 3D-ground raycast is explicitly out of scope).
    // Malformed rows get no chip and no vote, exactly like the 2D panel.
    const visibleOverlays = useMemo(
        () => (overlays || []).filter(isValidOverlay),
        [overlays]
    );

    return (
        <div className="map3d">
            <div className="toolbar-row no-print">
                <h4>{displayName || '3D Map'}</h4>
                <span className="map3d-counts">{counts}</span>
                <div className="toolbar no-print">
                    {/* aria-labels (backlog 2026-11-01 AZ2, a11y parity with the
                        8b8897db3 SoundPlayer pattern): the visible text ("2D",
                        "Top-down") is a poor accessible name, so mirror the
                        title; titles stay for hover tooltips and the legacy
                        getByTitle locators. */}
                    <button onClick={onExit} title="Back to 2D map" aria-label="Back to 2D map">
                        <i className="fa-solid fa-map"></i> 2D
                    </button>
                    <button onClick={handleTopDown} title="Top-down view" aria-label="Top-down view">
                        <i className="fa-solid fa-arrow-down"></i> Top-down
                    </button>
                    {/* Phase-1 readability toolbar (plan 3d-gameplay.md): grid
                        intensity cycle, edge coordinates, two-cell ruler. */}
                    <button
                        onClick={() => setGridIntensity(nextGridIntensity(gridIntensity))}
                        title={`Grid lines: ${gridIntensity} — click to cycle off / normal / strong`}
                        aria-label={`Grid lines: ${gridIntensity}`}
                    >
                        <i className="fa-solid fa-table-cells"></i> Grid
                    </button>
                    <button
                        onClick={() => setCoordsMode((prev) => !prev)}
                        title="Show grid coordinate labels (the 0-based column,row numbers map messages cite)"
                        aria-label="Coords"
                        aria-pressed={coordsMode}
                    >
                        <i className="fa-solid fa-border-all"></i> Coords
                    </button>
                    {/* Phase-3 wand toggle (plan 3d-gameplay.md): the 3D twin of
                        the 2D toolbar Spell button — same aria-label, same
                        .active pressed face, same ruler interlock. Arming
                        mounts the wand card over the viewport. */}
                    <button
                        className={spellMode ? 'active' : ''}
                        onClick={toggleWand}
                        title="Place a spell-effect zone on the board"
                        aria-label="Spell"
                        aria-pressed={!!spellMode}
                    >
                        <i className="fa-solid fa-wand-magic-sparkles"></i> Spell
                    </button>
                    <button
                        onClick={() => setRulerMode((prev) => !prev)}
                        title="Measure distance — click two cells on the board"
                        aria-label="Ruler"
                        aria-pressed={rulerMode}
                    >
                        <i className="fa-solid fa-ruler"></i> Ruler
                    </button>
                    <label className="map3d-toggle">
                        <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} /> Labels
                    </label>
                    <label className="map3d-toggle">
                        <input type="checkbox" checked={showTorch} onChange={(e) => setShowTorch(e.target.checked)} /> Torch light
                    </label>
                </div>
            </div>
            {/* Camera affordance hint (backlog 2026-10-29-AE): OrbitControls are
                invisible until discovered — mirror the .travel-panel-hint idiom
                with a one-line muted chip in the toolbar chrome, ABOVE the
                viewport so it never eats canvas pointer events. Mouse mapping
                lives in map3dScene.js (LEFT pan / RIGHT orbit / wheel zoom). */}
            <div className="map3d-hint no-print">
                <i className="fa-solid fa-circle-info"></i>
                <span>Left-drag to pan · Right-drag to orbit · Scroll to zoom · WASD/arrows rotate · +/- zoom · Shift+WASD pan · R top-down · Click a token, then a cell, to move · Ruler: click two cells</span>
            </div>
            <div className="map3d-viewport" ref={containerRef}>
                {initError && <div className="map3d-error">{initError}</div>}
                {!initError && !ready && <div className="map3d-loading">Loading 3D map…</div>}
                {/* Hover coordinate chip (Phase 1): follows the pointer over the
                    floor and names the cell under it — the "which square am I
                    on" answer while orbiting. Position is the one dynamic value
                    (cursor-follow); everything else lives in Map3D.css. */}
                {hoverTip && (
                    <div className="map3d-cell-chip" style={{ left: hoverTip.x, top: hoverTip.y }}>
                        ({hoverTip.cell.gridX},{hoverTip.cell.gridY})
                    </div>
                )}
                {/* Ruler armed feedback (owner report 2026-12-31): without a
                    visible armed state the first measure click reads as dead. */}
                {rulerMode && (
                    <div className="map3d-ruler-armed no-print">
                        <i className="fa-solid fa-ruler"></i> Ruler armed — click two cells to measure · a third click restarts
                    </div>
                )}
                {/* Phase 6 flight (owner ruling 2026-12-31): the selected-token
                   altitude stepper — the 3D twin door of the 2D token-menu rows.
                   Rides the EXISTING selection state (a token is selected by
                   clicking it, so the stepper's reach follows the Phase-2 move
                   lane's openness law verbatim — no second gate). The write rides
                   onAltitudeStep → the same setMapData autosave lane the menu
                   rows use; − is disabled at the ground band (stepAltitude floors,
                   the button refuses the dead press). */}
                {selection && (() => {
                    const player = (mapData.players || []).find((p) => p.id === selection.playerId);
                    if (!player) return null;
                    const altitudeFt = getAltitudeFt(player);
                    return (
                        <div className="map3d-altitude-chip no-print">
                            <span className="map3d-altitude-label">{player.name}: {altitudeFt} ft</span>
                            <button
                                type="button"
                                aria-label={`Lower ${player.name}'s altitude by 5 feet`}
                                title="Lower altitude 5 ft"
                                disabled={altitudeFt <= 0}
                                onClick={() => onAltitudeStep(player, -1)}
                            >
                                −
                            </button>
                            <button
                                type="button"
                                aria-label={`Raise ${player.name}'s altitude by 5 feet`}
                                title="Raise altitude 5 ft"
                                onClick={() => onAltitudeStep(player, 1)}
                            >
                                +
                            </button>
                        </div>
                    );
                })()}
                {/* Phase-3 wand card: the SAME SpellOverlayControls component the
                    2D sidebar mounts — shape picker + params (now incl. the
                    Elevation field) + Cancel + Active list. ONE canonical card
                    across both surfaces (extend, don't fork). The gate mirrors
                    the 2D toolbar law (spellMode || hasOverlays): the card shows
                    while the wand is armed OR the board carries a valid row
                    (manage-only face). Malformed rows get no chip and no vote —
                    the card pre-screens internally. */}
                {(spellMode || visibleOverlays.length > 0) && (
                    <SpellOverlayControls
                        selectedShape={selectedShape}
                        setSelectedShape={handleSelectShape}
                        shapeParams={shapeParams}
                        setShapeParams={setShapeParams}
                        overlays={overlays || []}
                        onRemoveOverlay={onRemoveOverlay}
                        onClearAll={onClearOverlays}
                        onCancelMode={handleCancelWand}
                        isActive={!!spellMode}
                        placementHint={wandPlacementHint}
                    />
                )}
            </div>
        </div>
    );
}

export default Map3D;

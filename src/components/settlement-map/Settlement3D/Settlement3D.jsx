// @maintained-by-ai 2026-12-16
// Settlement3D — the read-only 3D town diorama (settlement-maps Phase 5):
// the settlement twin of HexMap3D.jsx/Map3D.jsx. Same contract: 2D stays the
// authoring console (SettlementMap owns the viewMode swap through the
// hoisted SettlementStage — the HexMapStage precedent), this view only
// visualises the loaded document. Structural inputs (grid, roads, buildings)
// rebuild the board; tokens ride the patch lane so SSE token ticks never tear
// down (or re-frame) the town. The viewMode swap is PER-CLIENT view state
// (the lane-matrix law: no server lane, every origin gets 3D).
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Settlement3DScene } from './settlement3dScene.js';
import { buildCensusLine } from './settlement3dCensus.js';
import { computePlayerAvatars } from '../../../services/maps/playerAvatars.js';
import useHeldKeys from '../../../hooks/ui/useHeldKeys.js';
import './Settlement3D.css';

// The frozen empty-row constants (see the stable-reference note in docRows).
const EMPTY_ROWS = Object.freeze([]);

// Stable doc reads: `mapData?.roads || []` would mint a NEW array every
// render and spin the effect lanes (the exhaustive-deps law) — the four
// `??` branches live HERE, one call, so the component's dep identities are
// byte-stable while the doc is empty and the component body stays flat.
function docRows(mapData) {
    return {
        gridSize: mapData?.gridSize || 0,
        roads: mapData?.roads ?? EMPTY_ROWS,
        buildings: mapData?.buildings ?? EMPTY_ROWS,
        players: mapData?.players ?? EMPTY_ROWS,
        placedItems: mapData?.placedItems ?? EMPTY_ROWS,
    };
}

function Settlement3D({
    title, campaignName, mapData, characters = [], npcImages, tokenOffsets, isLocalhost, onExit,
}) {
    const containerRef = useRef(null);
    const sceneRef = useRef(null);
    const [ready, setReady] = useState(false);
    // Set once the FIRST buildMap() has fully populated the scene (see the
    // build effect below); gates the dev census handle.
    const [built, setBuilt] = useState(false);
    const [initError, setInitError] = useState(null);
    const [showLabels, setShowLabels] = useState(true);

    const { gridSize, roads, buildings, players, placedItems } = docRows(mapData);

    const playerAvatars = useMemo(
        () => computePlayerAvatars(players, characters, campaignName),
        [players, characters, campaignName]
    );

    useEffect(() => {
        let scene = null;
        let disposed = false;
        (async () => {
            try {
                scene = new Settlement3DScene(containerRef.current);
                await scene.init();
                if (disposed) {
                    scene.dispose();
                    return;
                }
                sceneRef.current = scene;
                setReady(true);
            } catch (e) {
                console.error('[Settlement3D] Failed to initialize 3D view:', e);
                if (!disposed) setInitError('The 3D view could not be initialized.');
            }
        })();
        return () => {
            disposed = true;
            if (scene) scene.dispose();
            sceneRef.current = null;
        };
    }, []);

    // Full scene rebuild: structural map inputs only. Tokens ride the patch
    // effect below — they must NOT tear down (and re-frame) the board.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene || !mapData) return;
        scene.buildMap({
            gridSize,
            roads,
            buildings,
            isLocalhost,
        })
            // buildMap resolves `true` only when THIS generation fully
            // populated the scene; superseded/disposed builds resolve `false`.
            // A rejected build is an honest console.error, never silent.
            .then((filled) => { if (filled) setBuilt(true); })
            .catch((e) => console.error('[Settlement3D] 3D scene build failed:', e));
    }, [ready, mapData, gridSize, roads, buildings, isLocalhost]);

    // The token patch lane: SSE token ticks + the roster/bestiary image
    // caches patch in place; the camera never moves.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.updateTokens({
            players,
            placedItems,
            tokenOffsets,
            playerAvatars,
            npcImages,
            campaignName,
            isLocalhost,
        });
    }, [ready, players, placedItems, tokenOffsets, playerAvatars, npcImages, campaignName, isLocalhost]);

    // Labels is a visibility flag applied by setToggles — no rebuild.
    useEffect(() => {
        const scene = sceneRef.current;
        if (!ready || !scene) return;
        scene.setToggles({ showLabels });
    }, [ready, showLabels]);

    // Dev-only automation handle (the __map3d/__hexmap3d precedent): the
    // scene's LIVE census, mounted only after the first successful build.
    useEffect(() => {
        if (!import.meta.env.DEV || !built) return undefined;
        globalThis.__settlement3d = {
            get census() {
                const scene = sceneRef.current;
                return scene ? scene.getCensus() : null;
            },
        };
        return () => { delete globalThis.__settlement3d; };
    }, [built]);

    const handleTopDown = useCallback(() => {
        sceneRef.current?.topDown();
    }, []);

    // Keyboard camera lane (the shared useHeldKeys guards keep it from ever
    // hijacking keys — indoor/hex twin).
    useHeldKeys({
        enabled: ready,
        onFrame: useCallback((input) => sceneRef.current?.stepCamera(input), []),
        onAction: useCallback((action) => {
            if (action === 'reset') sceneRef.current?.topDown();
        }, []),
    });

    // Honest per-origin counts (the map3dCensus law): visitors never count a
    // hidden building/placedItem row the scene culls for them.
    const counts = useMemo(
        () => buildCensusLine({ buildings, roads, players, placedItems, isLocalhost }),
        [buildings, roads, players, placedItems, isLocalhost]
    );

    return (
        <div className="settlement3d">
            <div className="toolbar-row no-print">
                <h4>{title || '3D Settlement'}</h4>
                <span className="settlement3d-counts">{counts}</span>
                <div className="toolbar no-print">
                    {/* a11y tier mirrors Map3D/HexMap3D (backlog 2026-11-01 AZ2):
                        aria-label mirrors the title. */}
                    <button onClick={onExit} title="Back to 2D map" aria-label="Back to 2D map">
                        <i className="fa-solid fa-map"></i> 2D
                    </button>
                    <button onClick={handleTopDown} title="Top-down view" aria-label="Top-down view">
                        <i className="fa-solid fa-arrow-down"></i> Top-down
                    </button>
                    <label className="settlement3d-toggle">
                        <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} /> Labels
                    </label>
                </div>
            </div>
            {/* Camera affordance hint — sibling ABOVE the viewport so it never
                eats canvas pointer events (the indoor/hex idiom). */}
            <div className="settlement3d-hint no-print">
                <i className="fa-solid fa-circle-info"></i>
                <span>Left-drag to pan · Right-drag to orbit · Scroll to zoom · WASD/arrows rotate · +/- zoom · Shift+WASD pan · R top-down</span>
            </div>
            <div className="settlement3d-viewport" ref={containerRef}>
                {initError && <div className="settlement3d-error">{initError}</div>}
                {!initError && !ready && <div className="settlement3d-loading">Loading 3D settlement…</div>}
            </div>
        </div>
        // Note: Settlement3D never mounts the 2D docks (palette/inspector/
        // popover/token panel) — the stage swap replaces the whole authoring
        // subtree (the HexMapStage law); every board hook keeps running above
        // the swap, so SSE and saved state stay live while 3D dwells.
    );
}

export default Settlement3D;

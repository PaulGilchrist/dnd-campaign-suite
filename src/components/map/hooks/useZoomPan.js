import { useState, useCallback, useRef, useEffect } from 'react';
import { MIN_ZOOM, MAX_ZOOM, CELL_SIZE } from '../../../config/mapConfig';
import useHeldKeys from '../../../hooks/ui/useHeldKeys';

// Keyboard camera speeds (owner 2026-11-25, trackpad game-day lane): pan is
// expressed in CSS px per second so the on-screen travel feels the same at
// every zoom level (converted viewBox-side below); zoom is a continuous
// exponential rate, so one second holding '+' ≈ five toolbar zoomIn clicks.
const KEY_PAN_PX_PER_SEC = 900;
const KEY_ZOOM_RATE = 0.9;

// Wheel zoom (backlog run BW, owner ruling 2026-12-08 — gesture parity with
// the hex twin): log-zoom per deltaY pixel (one ≈100 px mouse notch ≈ one
// toolbar-button step), and the px-per-line normalization for deltaMode=1
// wheel events (Firefox mouse wheels report ~3 lines per notch). Same
// constants, same law as hex-map/hooks/useZoomPan.js — one physical trackpad
// gesture now behaves identically on both boards.
const WHEEL_ZOOM_RATE = 0.002;
const WHEEL_LINE_PX = 33;

// Adopt-on-mount view resolution (owner ruling 2026-12-07, backlog run BS):
// the doc's FLAT top-level trio zoom/panX/panY (the maps.js:450 flat-view law,
// same as the outdoor hex lane's stored view) initializes the camera. Absent
// or non-finite values fall back to the default fit view (zoom 1, pan 0,0 —
// zero behavior change for docs without keys); the zoom is clamped into the
// existing MIN_ZOOM/MAX_ZOOM config bounds so a poisoned doc can never blow
// past the ceiling the button/wheel lanes saturate at. Pure + exported so the
// mount contract is pinned directly in tests.
export function resolveIndoorStoredView(storedView) {
    const finite = (value, fallback) =>
        (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
    const { zoom, panX, panY } = storedView || {};
    return {
        zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, finite(zoom, 1))),
        panX: finite(panX, 0),
        panY: finite(panY, 0),
    };
}

function useZoomPan(svgRef, {
    keyboardEnabled = false,
    storedView = null,
    viewKey = null,
    onViewCommit = null,
} = {}) {
    const [zoom, setZoom] = useState(1);
    const [panX, setPanX] = useState(0);
    const [panY, setPanY] = useState(0);

    // ── Stored-view lane (adopt-on-mount + persist-on-gesture) ──
    // Mirrors the outdoor twin (hex-map useZoomPan + useMapLoader): the loader
    // settles the doc's stored bytes once per map, gestures commit through the
    // caller's save seam. storedView is the doc trio (null until the document
    // loads), viewKey (the map name) re-arms adoption on a map switch, and
    // onViewCommit routes the confirmed bytes into the indoor autosave PUT
    // lane (setMapData → debounced whole-doc PUT; flushSave's localhost gate
    // keeps visitor gestures local — the visitor adoption is read-only).
    // gestureRef arms ONLY inside the gesture handlers below: mounting,
    // dwelling and exiting without a camera gesture never dirties the doc
    // (the outdoor authored-key law, criterion: mount never writes).
    const gestureRef = useRef(false);
    const adoptedKeyRef = useRef(null);
    const storedViewRef = useRef(storedView);
    storedViewRef.current = storedView;
    const onViewCommitRef = useRef(onViewCommit);
    onViewCommitRef.current = onViewCommit;

    // Deps are the trio PRIMITIVES: Map.jsx rebuilds the storedView object
    // identity every render, but re-running this effect is a guarded no-op
    // after the one-shot adoption anyway.
    const storedZoom = storedView ? storedView.zoom : undefined;
    const storedPanX = storedView ? storedView.panX : undefined;
    const storedPanY = storedView ? storedView.panY : undefined;

    useEffect(() => {
        const stored = storedViewRef.current;
        if (!stored || adoptedKeyRef.current === viewKey) return;
        adoptedKeyRef.current = viewKey;
        // Adoption is read-only: a map switch mid-session must not carry the
        // previous map's gesture flag onto the freshly adopted view bytes.
        gestureRef.current = false;
        const view = resolveIndoorStoredView(stored);
        setZoom(view.zoom);
        setPanX(view.panX);
        setPanY(view.panY);
    }, [storedZoom, storedPanX, storedPanY, viewKey]);

    useEffect(() => {
        if (!gestureRef.current || !storedViewRef.current || !onViewCommitRef.current) return;
        onViewCommitRef.current(zoom, panX, panY);
    }, [zoom, panX, panY]);

    const markGesture = useCallback(() => { gestureRef.current = true; }, []);

    const zoomValueRef = useRef(1);
    const panXValueRef = useRef(0);
    const panYValueRef = useRef(0);

    const clientToSVG = useCallback((clientX, clientY) => {
        const svg = svgRef.current;
        if (!svg) return null;
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const ctm = svg.getScreenCTM();
        if (!ctm) return null;
        const svgPt = pt.matrixTransform(ctm.inverse());
        return { x: svgPt.x, y: svgPt.y };
    }, [svgRef]);

    const zoomIn = useCallback(() => {
        markGesture();
        setZoom(prev => Math.min(MAX_ZOOM, prev * 1.25));
    }, [markGesture]);

    const zoomOut = useCallback(() => {
        markGesture();
        setZoom(prev => Math.max(MIN_ZOOM, prev * 0.8));
    }, [markGesture]);

    const resetView = useCallback(() => {
        markGesture();
        setZoom(1);
        setPanX(0);
        setPanY(0);
    }, [markGesture]);

    // ── Keyboard camera lane (trackpad game-day, owner 2026-11-25) ──
    // One onFrame per held animation frame. Pan converts CSS-px/s through the
    // live viewBox so a held key travels the same SCREEN distance at any zoom
    // (viewBox.width is always exactly the visible span). Zoom keeps the
    // viewport centre pinned — the deliberate keyboard-only choice; the wheel
    // lane anchors the cursor and the toolbar buttons are untouched.
    const keyPanStep = useCallback((forward, strafe, shift, dt, scale) => {
        const step = KEY_PAN_PX_PER_SEC * (shift ? 2 : 1) * dt * scale;
        markGesture();
        setPanX((p) => p + strafe * step);
        setPanY((p) => p - forward * step);
    }, [markGesture]);

    const keyZoomStep = useCallback((zoomDir, dt, viewW, viewH) => {
        const currentZoom = zoomValueRef.current;
        const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
            currentZoom * Math.exp(zoomDir * KEY_ZOOM_RATE * dt)));
        if (next === currentZoom) return;
        markGesture();
        setZoom(next);
        if (!viewW || !viewH) return;
        const cx = panXValueRef.current + viewW / 2;
        const cy = panYValueRef.current + viewH / 2;
        setPanX(cx - (viewW * currentZoom / next) / 2);
        setPanY(cy - (viewH * currentZoom / next) / 2);
    }, [markGesture]);

    const handleKeyFrame = useCallback(({ forward, strafe, zoom: zoomDir, shift, dt }) => {
        const svg = svgRef.current;
        if (!svg) return;
        const rect = svg.getBoundingClientRect();
        const vb = svg.viewBox && svg.viewBox.baseVal;
        const viewW = vb && vb.width ? vb.width : 0;
        const viewH = vb && vb.height ? vb.height : 0;
        if (forward || strafe) {
            keyPanStep(forward, strafe, shift, dt, rect.width && viewW ? viewW / rect.width : 1);
        }
        if (zoomDir) keyZoomStep(zoomDir, dt, viewW, viewH);
    }, [svgRef, keyPanStep, keyZoomStep]);

    useHeldKeys({
        enabled: keyboardEnabled,
        onFrame: handleKeyFrame,
        // R resets — the same committed view the toolbar Reset button gives.
        onAction: keyboardEnabled ? resetView : undefined,
    });

    const gridCenterX = useCallback((gridX) => gridX * CELL_SIZE + CELL_SIZE / 2, []);
    const gridCenterY = useCallback((gridY) => gridY * CELL_SIZE + CELL_SIZE / 2, []);

    const getGridFromEvent = useCallback((e) => {
        const svgPt = clientToSVG(e.clientX, e.clientY);
        if (!svgPt) return null;
        return { gridX: svgPt.x / CELL_SIZE, gridY: svgPt.y / CELL_SIZE };
    }, [clientToSVG]);

    const [panning, setPanning] = useState(null);

    const handlePanStart = useCallback((e, panX, panY) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const svg = svgRef.current;
        if (!svg) return;
        const svgPt = clientToSVG(e.clientX, e.clientY);
        if (!svgPt) return;
        // #917: capture only once the pan has verifiably started (house pattern:
        // useRuler.js guards, validates, then captures; mirrors the #883/#910 fixes
        // in useItemDragging.js/usePlayerDragging.js). Pan move/up are mounted on
        // the svg element itself (Map.jsx), so without capture a drag that leaves
        // the svg mid-gesture stalls the pan. panning !== null now strictly implies
        // captured — which is also what makes handlePanEnd's release safe: before
        // this fix it released a capture that was never acquired, throwing
        // NotFoundError in real browsers (the test mock hid it).
        svg.setPointerCapture(e.pointerId);
        setPanning({
            startX: svgPt.x,
            startY: svgPt.y,
            startPanX: panX,
            startPanY: panY,
        });
    }, [clientToSVG, svgRef]);

    const handlePanMove = useCallback((e) => {
        if (!panning) return;
        e.preventDefault();
        const svgPt = clientToSVG(e.clientX, e.clientY);
        if (!svgPt) return;
        const dx = svgPt.x - panning.startX;
        const dy = svgPt.y - panning.startY;
        markGesture();
        setPanX(panning.startPanX - dx);
        setPanY(panning.startPanY - dy);
    }, [panning, clientToSVG, markGesture]);

    const handlePanEnd = useCallback((e) => {
        if (!panning) return; // failed down never captured — bailing strands nothing
        const svg = svgRef.current;
        if (svg) svg.releasePointerCapture(e.pointerId);
        setPanning(null);
    }, [panning, svgRef]);

    // Wheel zoom (backlog run BW, owner ruling 2026-12-08 — unified with the
    // hex twin): a PLAIN mouse-wheel/trackpad scroll zooms, anchored at the
    // cursor; the old metaKey gate is gone. Zoom is a continuous exponential of
    // deltaY, so one mouse notch (≈100 px) ≈ one toolbar-button step (≈×1.22)
    // while fine trackpad deltas stay smooth; the old ±20 px accumulator with
    // its fixed ×1.05/0.95 steps is deleted. Line-mode deltas (Firefox wheels)
    // normalize to px first. Accepted trade-off: a wheel over the board no
    // longer scrolls the page — the same trade the hex board already makes.
    const handleWheel = useCallback((e) => {
        // Cancels the browser's own handling (page scroll, ctrl/cmd+wheel and
        // trackpad-pinch PAGE zoom). Runs before any bail, so every wheel event
        // that reaches the zoom lane is suppressed over the board. Mounted via
        // the non-passive native listener below — React's root wheel listener
        // is passive, where a preventDefault is ignored (and logs a console
        // intervention).
        e.preventDefault();
        const svgPt = clientToSVG(e.clientX, e.clientY);
        if (!svgPt) return;
        // deltaMode 2 (percent) rides raw px: no shipping browser emits DOM_DELTA_PERCENT, so there is nothing to normalize.
        const dy = e.deltaMode === 1 ? e.deltaY * WHEEL_LINE_PX : e.deltaY;
        const currentZoom = zoomValueRef.current;
        const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
            currentZoom * Math.exp(-dy * WHEEL_ZOOM_RATE)));
        // World point under the cursor (the CTM-inverse already projects it):
        // anchor-zoom keeps it fixed —
        // pan' = world − (world − pan) × (currentZoom / newZoom).
        const newPanX = svgPt.x - (svgPt.x - panXValueRef.current) * (currentZoom / newZoom);
        const newPanY = svgPt.y - (svgPt.y - panYValueRef.current) * (currentZoom / newZoom);
        markGesture();
        // Synchronous mirror restatement (hex twin): rapid wheel events inside
        // one commit window must compound against the LIVE values, not restart
        // from the last committed ones. The sync effects below re-run them
        // idempotently.
        zoomValueRef.current = newZoom;
        panXValueRef.current = newPanX;
        panYValueRef.current = newPanY;
        setZoom(newZoom);
        setPanX(newPanX);
        setPanY(newPanY);
    }, [clientToSVG, markGesture]);

    // The listener lives on `window` (not the svg's React onWheel) so it can
    // be non-passive — preventDefault inside handleWheel is what stops both
    // page scroll and the browser's own Cmd+wheel page zoom over the board.
    // React's root wheel listener is passive, where a preventDefault is
    // ignored and logs a console intervention (the hex twin
    // hex-map/hooks/useZoomPan.js documents and solves the identical hazard).
    // The window scope also sidesteps a mount race: the <svg> may not exist
    // yet when this effect runs, so the guard checks the live ref per event.
    // Since the 2026-12-08 gesture unification there is no modifier gate —
    // every wheel whose target is inside the svg zooms the board.
    useEffect(() => {
        const onNativeWheel = (e) => {
            const svg = svgRef.current;
            if (!svg) return;
            // `contains` throws a TypeError on non-Node targets — only a
            // synthetic harness dispatch can target `window` (every real wheel
            // gesture targets a Node), so ignore those events as the silent
            // no-ops they already pretend to be.
            if (!(e.target instanceof Node) || !svg.contains(e.target)) return;
            handleWheel(e);
        };
        window.addEventListener('wheel', onNativeWheel, { passive: false });
        return () => window.removeEventListener('wheel', onNativeWheel);
    }, [svgRef, handleWheel]);

    useEffect(() => { zoomValueRef.current = zoom; }, [zoom]);
    useEffect(() => { panXValueRef.current = panX; }, [panX]);
    useEffect(() => { panYValueRef.current = panY; }, [panY]);

    return {
        zoom, panX, panY,
        zoomIn, zoomOut, resetView,
        gridCenterX, gridCenterY,
        getGridFromEvent,
        panning, handlePanStart, handlePanMove, handlePanEnd,
        handleWheel,
        clientToSVG,
    };
}

export default useZoomPan;

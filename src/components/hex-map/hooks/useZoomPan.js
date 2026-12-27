import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { MIN_ZOOM, MAX_ZOOM } from '../../../config/outdoorConfig.js';
import useHeldKeys from '../../../hooks/ui/useHeldKeys.js';
import {
    hexGridPixelBounds, clampHexPan, centerHexView, centerOnHexView, resolveHexResetView,
} from '../../../services/maps/hexViewMath.js';

// Keyboard camera speeds — shared contract with the indoor lane
// (map/hooks/useZoomPan.js): pan in CSS px/s (constant SCREEN speed at any
// zoom), zoom as a continuous exponential rate per second.
const KEY_PAN_PX_PER_SEC = 900;
const KEY_ZOOM_RATE = 0.9;

// Wheel zoom: log-zoom per deltaY pixel (one ≈100 px mouse notch ≈ one
// toolbar-button step), and the px-per-line normalization for deltaMode=1
// wheel events (Firefox mouse wheels report ~3 lines per notch).
const WHEEL_ZOOM_RATE = 0.002;
const WHEEL_LINE_PX = 33;

function useZoomPan({ svgRef, hexCols, hexRows, zoom, setZoom, panX, setPanX, panY, setPanY, keyboardEnabled = false, storedViewRef = null, partyPosition = null }) {
    const [panning, setPanning] = useState(null);

    const zoomValueRef = useRef(MIN_ZOOM);
    const panXValueRef = useRef(0);
    const panYValueRef = useRef(0);

    // Bounds/clamp/center math lives in services/maps/hexViewMath.js so the
    // loader's settle-at-mount pass computes bit-identical view bytes.
    const gridPixelBounds = useMemo(
        () => hexGridPixelBounds(hexCols, hexRows),
        [hexCols, hexRows],
    );

    const svgWidth = gridPixelBounds.width;
    const svgHeight = gridPixelBounds.height;

    const clampPan = useCallback(
        (pz, px, py) => clampHexPan(gridPixelBounds, pz, px, py),
        [gridPixelBounds],
    );

    const centerView = useCallback(
        (targetZoom) => centerHexView(hexCols, hexRows, targetZoom),
        [hexCols, hexRows],
    );

    // Toolbar/button zoom anchors the CURRENT viewport center — the point in
    // the middle of the screen stays in the middle (owner bug report
    // 2026-12-07: the buttons used to re-center on the GRID, yanking the view
    // away from wherever the user was looking). The same center-pin expression
    // the keyboard zoom lane uses, with the button step factors.
    const zoomKeepingCenter = useCallback((next) => {
        const currentZoom = zoomValueRef.current;
        const centerWorldX = panXValueRef.current + svgWidth / currentZoom / 2;
        const centerWorldY = panYValueRef.current + svgHeight / currentZoom / 2;
        const clamped = clampPan(next,
            centerWorldX - svgWidth / next / 2,
            centerWorldY - svgHeight / next / 2);
        // Restate the mirrors synchronously (the sync effects below re-run
        // them idempotently): consecutive same-tick steps must compound
        // against the LIVE values, not the last committed ones.
        zoomValueRef.current = next;
        panXValueRef.current = clamped.x;
        panYValueRef.current = clamped.y;
        setZoom(next);
        setPanX(clamped.x);
        setPanY(clamped.y);
    }, [svgWidth, svgHeight, clampPan, setZoom, setPanX, setPanY]);

    const zoomIn = useCallback(() => {
        zoomKeepingCenter(Math.min(MAX_ZOOM, zoomValueRef.current * 1.25));
    }, [zoomKeepingCenter]);

    const zoomOut = useCallback(() => {
        zoomKeepingCenter(Math.max(MIN_ZOOM, zoomValueRef.current * 0.8));
    }, [zoomKeepingCenter]);

    // Reset law (owner 2026-11-26, unified with the indoor contract): R and the
    // toolbar button restore the doc's stored/mount-adopted view bytes — the
    // loader's storedViewRef (restated by the mount auto-fit) — NOT a
    // VIEW_RESET_ZOOM re-center, which used to discard the saved view and
    // persist that loss through the autosave. No adopted view yet (fresh doc)
    // → the pure seam answers with the legacy centered reset geometry.
    const resetView = useCallback(() => {
        const target = resolveHexResetView(storedViewRef && storedViewRef.current, hexCols, hexRows);
        setZoom(target.zoom);
        setPanX(target.panX);
        setPanY(target.panY);
    }, [storedViewRef, hexCols, hexRows, setZoom, setPanX, setPanY]);

    // Center-on-party (owner direction 2026-12-27 — AI-GM operability): the
    // locating seam for a board where the party marker can sit hundreds of
    // hexes off-screen. Centers the CURRENT zoom on the party's hex (the view
    // scale is the GM's choice; only the origin moves), clamped by the same
    // board brackets every other pan lane rides. Null party = honest no-op.
    const centerOnParty = useCallback(() => {
        if (!partyPosition) return;
        const target = centerOnHexView(hexCols, hexRows, partyPosition.col, partyPosition.row, zoomValueRef.current);
        panXValueRef.current = target.x;
        panYValueRef.current = target.y;
        setPanX(target.x);
        setPanY(target.y);
    }, [partyPosition, hexCols, hexRows, setPanX, setPanY]);

    // ── Keyboard camera lane (trackpad game-day, owner 2026-11-25) ──
    // Same contract as the indoor lane: held keys move at a constant SCREEN
    // speed (CSS px/s converted through the live viewBox), zoom pins the
    // viewport centre (as do the toolbar buttons since 2026-12-07; the wheel
    // lane anchors the cursor). Every step rides the existing clampPan so the
    // keyboard can never push the view outside the board. Committed bytes
    // flow through the same loader setters as mouse pans, so the outdoor
    // view autosave/persistence lane is unchanged.
    const keyPanStep = useCallback((forward, strafe, shift, dt, scale) => {
        const step = KEY_PAN_PX_PER_SEC * (shift ? 2 : 1) * dt * scale;
        const clamped = clampPan(zoomValueRef.current,
            panXValueRef.current + strafe * step,
            panYValueRef.current - forward * step);
        setPanX(clamped.x);
        setPanY(clamped.y);
    }, [clampPan, setPanX, setPanY]);

    const keyZoomStep = useCallback((zoomDir, dt, viewW, viewH) => {
        const currentZoom = zoomValueRef.current;
        const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
            currentZoom * Math.exp(zoomDir * KEY_ZOOM_RATE * dt)));
        if (next === currentZoom) return;
        let newPanX = panXValueRef.current;
        let newPanY = panYValueRef.current;
        if (viewW && viewH) {
            const cx = newPanX + viewW / 2;
            const cy = newPanY + viewH / 2;
            newPanX = cx - (viewW * currentZoom / next) / 2;
            newPanY = cy - (viewH * currentZoom / next) / 2;
        }
        const clamped = clampPan(next, newPanX, newPanY);
        setZoom(next);
        setPanX(clamped.x);
        setPanY(clamped.y);
    }, [clampPan, setZoom, setPanX, setPanY]);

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

    const handlePanStart = useCallback((e) => {
        // LEFT-drag pans; RIGHT-drag pans too (owner 2026-12-07) — the same
        // always-pan right button the 3D lanes advertise. Paint/POI-drag
        // routing to the left button lives in HexMap's onPointerDown /
        // usePoiManagement so a right press never starts a stroke or a drag.
        if (e.button !== 0 && e.button !== 2) return;
        e.preventDefault();
        const svg = svgRef.current;
        if (!svg) return;
        const rect = svg.getBoundingClientRect();
        const vb = svg.viewBox.baseVal;
        const svgX = (e.clientX - rect.left) / rect.width * vb.width;
        const svgY = (e.clientY - rect.top) / rect.height * vb.height;
        setPanning({ startX: svgX, startY: svgY, startPanX: panX, startPanY: panY });
    }, [svgRef, panX, panY]);

    const handlePanMove = useCallback((e) => {
        if (!panning) return;
        e.preventDefault();
        const svg = svgRef.current;
        if (!svg) return;
        const rect = svg.getBoundingClientRect();
        const vb = svg.viewBox.baseVal;
        const svgX = (e.clientX - rect.left) / rect.width * vb.width;
        const svgY = (e.clientY - rect.top) / rect.height * vb.height;
        const dx = svgX - panning.startX;
        const dy = svgY - panning.startY;
        const clamped = clampPan(zoomValueRef.current, panning.startPanX - dx, panning.startPanY - dy);
        setPanX(clamped.x);
        setPanY(clamped.y);
    }, [panning, clampPan, setPanX, setPanY, svgRef]);

    const handlePanEnd = useCallback(() => {
        setPanning(null);
    }, []);

    // Wheel zoom (owner bug report 2026-12-07): a plain mouse-wheel/trackpad
    // scroll zooms, anchored at the cursor — the old gate demanded metaKey,
    // so an ordinary scroll wheel was inert. Zoom is a continuous exponential
    // of deltaY, so one mouse notch (≈100 px) ≈ one toolbar-button step
    // (×1.22/×0.82) while fine trackpad deltas stay smooth; the old fixed
    // ±5%-per-accumulator-crossing step was tuned for pinch and crawled for a
    // wheel. Line-mode deltas (Firefox wheels) are normalized to px first.
    const handleWheel = useCallback((e) => {
        const svg = svgRef.current;
        if (!svg) return;
        const rect = svg.getBoundingClientRect();
        const vb = svg.viewBox.baseVal;
        if (!rect.width || !rect.height || !vb.width) return;
        // Cancels the browser's own handling (page scroll, ctrl+wheel /
        // trackpad-pinch page zoom). Mounted via a non-passive native listener
        // below — React's root wheel listener is passive, where a
        // preventDefault is ignored (and logs a console intervention).
        e.preventDefault();
        // deltaMode 2 (percent) rides raw px: no shipping browser emits DOM_DELTA_PERCENT, so there is nothing to normalize.
        const dy = e.deltaMode === 1 ? e.deltaY * WHEEL_LINE_PX : e.deltaY;
        const currentZoom = zoomValueRef.current;
        const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
            currentZoom * Math.exp(-dy * WHEEL_ZOOM_RATE)));
        // World point under the cursor: viewBox origin (the pan) plus the
        // cursor's fraction of the visible span. Anchor-zoom keeps it fixed:
        // pan' = world − (world − pan) × (currentZoom / newZoom).
        const worldX = panXValueRef.current + (e.clientX - rect.left) / rect.width * vb.width;
        const worldY = panYValueRef.current + (e.clientY - rect.top) / rect.height * vb.height;
        const clamped = clampPan(newZoom,
            worldX - (worldX - panXValueRef.current) * (currentZoom / newZoom),
            worldY - (worldY - panYValueRef.current) * (currentZoom / newZoom));
        // Synchronous mirror restatement (see zoomKeepingCenter): rapid wheel
        // events inside one commit window must compound, not restart.
        zoomValueRef.current = newZoom;
        panXValueRef.current = clamped.x;
        panYValueRef.current = clamped.y;
        setZoom(newZoom);
        setPanX(clamped.x);
        setPanY(clamped.y);
    }, [clampPan, setZoom, setPanX, setPanY, svgRef]);

    // The listener lives on `window` (not the svg's React onWheel) so it can
    // be non-passive — preventDefault above is what stops ctrl+wheel from
    // zooming the whole browser page. The window scope also sidesteps a mount
    // race: this hook renders while `loading` is true and the <svg> does not
    // exist yet, so a ref-attach effect could miss the mount entirely; here
    // the guard checks the live ref per event.
    useEffect(() => {
        const onNativeWheel = (e) => {
            const svg = svgRef.current;
            if (!svg) return;
            // `contains` throws a TypeError on non-Node targets — only a
            // synthetic harness dispatch can target window (every real wheel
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
        svgWidth, svgHeight,
        gridPixelBounds,
        zoomIn, zoomOut, resetView, centerOnParty,
        clampPan, centerView,
        panning, handlePanStart, handlePanMove, handlePanEnd,
        handleWheel,
    };
}

export default useZoomPan;

// Pure SVG view-port math for the hex board, moved VERBATIM out of
// src/components/hex-map/hooks/useZoomPan.js so the map loader's settle-at-mount
// pass (hex useMapLoader.js) and the interactive pan/zoom lane compute
// bit-identically matching zoom/pan bytes. That identity is the whole point:
// the persistence dirty gate may only skip the mount write when the layout
// view-normalize pass rewrites EXACTLY the bytes the loader already adopted —
// any float drift would re-dirty the envelope and re-PUT the whole document
// (backlog 2026-11-12 VX: zero-edit board open flushed multiple full 1800-cell
// writes because the view-reset leg ran one commit AFTER the baseline seed).
//
// Arithmetic order mirrors the original component code token-for-token so
// results stay bit-identical with previously persisted pan values.
import { HEX_SIZE, MIN_ZOOM, MAX_ZOOM } from '../../config/outdoorConfig.js';
import { hexToPixel } from './hexMapUtils.js';

// Zoom level every view-reset pass targets (the old literal `centerView(2)` in
// HexMap's needsResetViewRef layout effect and useZoomPan's resetView). Kept
// as ONE constant so loader and renderer can never drift apart.
export const VIEW_RESET_ZOOM = 2;

// Pixel inset the mount auto-fit keeps between the board extent and EVERY
// viewport edge (XF backlog 2026-11-16: at the old floor the fit could park
// top-row POI hit-rects at/beyond the toolbar edge — ~36 px slivers Playwright
// trusted clicks refuse as "element is outside of the viewport"). 40 px clears
// the full 36 SVG-unit hit-rect plus its label at any realistic fit scale.
// The inset SHRINKS the usable viewport for the fit math; it never crops the
// board.
export const HEX_FIT_INSET_PX = 40;

// Mount-fit stamp version persisted on the outdoor map document (YG backlog
// 2026-11-16, owner Option B: the STORED VIEW IS CANONICAL). One canonical
// shape, one branch: doc.fitVersion === HEX_FIT_VERSION → every mount applies
// the stored zoom/panX/panY verbatim and never fits; a doc whose stamp is
// absent or stale (stale-by-shape — no other leniency) gets exactly ONE
// mount auto-fit whose write persists the fitted view together with this
// constant, so every subsequent mount is byte-neutral. Deliberate pan/zoom
// edits are the only other writer of the view and carry the stamp through the
// hex envelope (useMapLoader.js CARRIED_DOC_KEYS). Bumping this constant
// re-runs the stamping pass for every doc — migrate repo-owned map fixtures
// (public/campaigns/**, test fixtures) in the same change. v2 (2026-12-08):
// the offset-coordinate rectangle conversion (plan
// hex-offset-rectangular-map.md) changed every board's pixel geometry — the
// cold migration strips the parallelogram-era view trio + stamp from all
// stored docs so each re-fits once on its next mount.
export const HEX_FIT_VERSION = 2;

// Pixel bounds of the hexCols×hexRows OFFSET grid (SVG user units). The
// offset (odd-r) layout shifts odd rows by a HALF hex — alternating, never
// cumulative — so the board's axis-aligned box is a RECTANGLE (the axial
// parallelogram era is over, plan hex-offset-rectangular-map.md §2-3):
//   xMin: left corner of hex (0,0); xMax: right corner of the easternmost
//     hex (odd rows extend half a hex further east; an odd row exists iff
//     hexRows >= 2); yMin/yMax: top/bottom hex corners.
export function hexGridPixelBounds(hexCols, hexRows) {
    const xMin = -HEX_SIZE * Math.sqrt(3) / 2;
    const xMax = HEX_SIZE * Math.sqrt(3) * ((hexCols - 1) + (hexRows >= 2 ? 1 : 0.5));
    const yMin = -HEX_SIZE;
    const yMax = HEX_SIZE * (1.5 * (hexRows - 1) + 1);
    return {
        width: xMax - xMin,
        height: yMax - yMin,
        offsetX: xMin,
        offsetY: yMin,
        centerX: (xMin + xMax) / 2,
        centerY: (yMin + yMax) / 2,
    };
}

// The pan bracket clampHexPan saturates against: the legal pan range per axis
// at a given zoom — the viewport may align with the board EDGES and never
// travel past them, so every cell and POI is reachable at every zoom while the
// background outside the board never scrolls into view. (The brackets used to
// inset by margins scaled with hexRows; on the world-scale boards that dead-
// zone hid ~20% of the map on every side — the Faerûn north rim with Icewind
// Dale was unreachable at full zoom, owner bug report 2026-12-07.) Shared with
// isHexPanClampPinned so the hint chip's dim state and the pan handler read
// the SAME clamp math.
function hexPanBrackets(bounds, pz) {
    const viewW = bounds.width / pz;
    const viewH = bounds.height / pz;
    return {
        viewW, viewH,
        minPanX: bounds.offsetX,
        maxPanX: bounds.offsetX + bounds.width - viewW,
        minPanY: bounds.offsetY,
        maxPanY: bounds.offsetY + bounds.height - viewH,
    };
}

// True when pan is clamp-PINNED at this zoom: BOTH brackets are inverted or
// degenerate (max <= min — the whole grid span fits inside the viewport), so
// every pan delta answers with the same centered value and the WASD/arrow keys
// honestly move nothing. This is the fit-zoom regime; zooming in frees the
// axes and the predicate flips back to false. Pure, so the hint chip can dim
// the pan clause from the same math the pan handler uses (hex WSAD hint
// backlog 2026-11-26).
export function isHexPanClampPinned(bounds, zoom) {
    const { minPanX, maxPanX, minPanY, maxPanY } = hexPanBrackets(bounds, zoom);
    return maxPanX <= minPanX && maxPanY <= minPanY;
}

// Clamp a pan origin so the viewport covers board edges, never beyond them.
export function clampHexPan(bounds, pz, px, py) {
    const { viewW, viewH, minPanX, maxPanX, minPanY, maxPanY } = hexPanBrackets(bounds, pz);

    // Degenerate/inverted bracket (max <= min): the whole grid span already
    // fits inside the viewport (the mount auto-fit's zoom lives here — XF
    // backlog 2026-11-16). No saturated pan exists, so the old min-of-max used
    // to STICK the view at the right/bottom edge and park left/top-row POIs
    // off-screen. Center the board instead, via the exact `centerHexView`
    // expression (centerX − view/2) so loader-settle and layout-fit bytes stay
    // bit-identical.
    return {
        x: maxPanX <= minPanX ? bounds.centerX - viewW / 2 : Math.min(maxPanX, Math.max(minPanX, px)),
        y: maxPanY <= minPanY ? bounds.centerY - viewH / 2 : Math.min(maxPanY, Math.max(minPanY, py)),
    };
}

// Centered pan for a target zoom (grid center minus half the viewport, clamped).
export function centerHexView(hexCols, hexRows, targetZoom) {
    const bounds = hexGridPixelBounds(hexCols, hexRows);
    const vw = bounds.width / targetZoom;
    const vh = bounds.height / targetZoom;
    const cx = bounds.centerX - vw / 2;
    const cy = bounds.centerY - vh / 2;
    return clampHexPan(bounds, targetZoom, cx, cy);
}

// Centered pan for ONE SPECIFIC hex (the "center on party" lane — owner
// direction 2026-12-27: the app is heading toward an AI GM at the table, and
// locating the party on a 130×150 board by WASD hunting is not operable for a
// controller that drives the page). Same clamp law as centerHexView: the hex's
// pixel center minus half the viewport, saturated against the board brackets
// so the view never leaves the board. Pure — the caller commits the bytes.
export function centerOnHexView(hexCols, hexRows, col, row, targetZoom) {
    const bounds = hexGridPixelBounds(hexCols, hexRows);
    const center = hexToPixel(col, row, HEX_SIZE);
    const vw = bounds.width / targetZoom;
    const vh = bounds.height / targetZoom;
    return clampHexPan(bounds, targetZoom, center.x - vw / 2, center.y - vh / 2);
}

// The R / toolbar-reset target (owner decision 2026-11-26: the hex law UNIFIES
// with the indoor contract — R restores the map doc's STORED view, retiring the
// old jump-to-VIEW_RESET_ZOOM-center split). `storedView` is the view bytes the
// loader ADOPTED at mount for this document: the stored zoom/panX/panY verbatim
// for a stamped doc, and the one-shot mount auto-fit's bytes once a stale doc's
// fit has landed (consumeMountFit restates this ref in the same commit as the
// stamp claim). Those bytes are already clamped/settled, so the reset rewrites
// exactly what the doc persists — pressing R round-trips the envelope to its
// own stored truth (zero drift through the autosave). Only with NO adopted view
// yet (fresh create/rejected render, before the needsResetViewRef settle) does
// the legacy reset geometry answer: zoom VIEW_RESET_ZOOM, board centered.
export function resolveHexResetView(storedView, hexCols, hexRows) {
    if (storedView) return { zoom: storedView.zoom, panX: storedView.panX, panY: storedView.panY };
    const centered = centerHexView(hexCols, hexRows, VIEW_RESET_ZOOM);
    return { zoom: VIEW_RESET_ZOOM, panX: centered.x, panY: centered.y };
}

// Whole-board auto-fit for a viewport of `viewportWidth × viewportHeight` CSS
// px (the mounted <svg>'s bounding rect), keeping `insetPx` free on every edge
// so no POI hit-rect is ever parked at the viewport/toolbar boundary.
//
// Geometry: the renderer's viewBox is `bounds/zoom` with the default
// preserveAspectRatio=meet, so at zoom z the board occupies exactly
// `z × boardWidthAtZoom1` px on each axis, where boardWidthAtZoom1 is the
// board extent projected into the viewport at zoom 1 (the constrained axis
// touches the edge, the other letterboxes). Solving
// z × widthAtZoom1 ≤ usable on BOTH axes gives the largest fit zoom; the pan
// then centers the board in the viewport (the inset only shrinks the usable
// viewport — the board itself is never cropped).
export function fitHexView(hexCols, hexRows, viewportWidth, viewportHeight, insetPx = HEX_FIT_INSET_PX) {
    const bounds = hexGridPixelBounds(hexCols, hexRows);
    const usableW = Math.max(1, viewportWidth - 2 * insetPx);
    const usableH = Math.max(1, viewportHeight - 2 * insetPx);
    const boardWidthAtZoom1 = Math.min(viewportWidth, bounds.width * viewportHeight / bounds.height);
    const boardHeightAtZoom1 = Math.min(viewportHeight, bounds.height * viewportWidth / bounds.width);
    const fitZoom = Math.min(usableW / boardWidthAtZoom1, usableH / boardHeightAtZoom1);
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fitZoom));
    const pan = centerHexView(hexCols, hexRows, zoom);
    return { zoom, panX: pan.x, panY: pan.y };
}

// Big-picture fit (map-campaign-weave plan §4): frame an arbitrary point set
// — the visited trail hexes + the party marker + the story-anchor POIs, in
// SVG user units — the "where am I in the story" atlas view. The renderer's
// viewBox is `bounds/zoom` with meet letterboxing, so the ENTIRE window is
// always visible: fitting the points needs only window ⊇ padded point bounds,
// i.e. zoom ≤ min(boardWidth/bw, boardHeight/bh), with the pan centering the
// bounds in the window. (No container-px math like fitHexView's: letterbox
// bars never crop the window, so the container aspect is irrelevant here.)
// The result runs through clampHexPan — the same bracket the per-commit view
// pass applies — so the returned bytes are already legal to persist. Padding
// is one hex (labels sit ~20px below their sprite) so edge sprites are never
// cropped. Empty/unusable point set → null: the caller falls back to the
// whole-board fitHexView.
export function fitPointSetView(points, boardBounds) {
    if (!Array.isArray(points) || points.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
        if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
    }
    if (!Number.isFinite(minX)) return null;
    minX -= HEX_SIZE;
    maxX += HEX_SIZE;
    minY -= HEX_SIZE;
    maxY += HEX_SIZE * 1.5;
    const boundsW = Math.max(1, maxX - minX);
    const boundsH = Math.max(1, maxY - minY);
    const fitZoom = Math.min(boardBounds.width / boundsW, boardBounds.height / boundsH);
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fitZoom));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const pan = clampHexPan(
        boardBounds,
        zoom,
        centerX - boardBounds.width / (2 * zoom),
        centerY - boardBounds.height / (2 * zoom),
    );
    return { zoom, panX: pan.x, panY: pan.y };
}

// POI popover screen anchor (map-campaign-weave §2): the card's left/top in
// CONTAINER CSS px, anchored beside a POI's screen position. The renderer's
// viewBox (`panX panY svgWidth/zoom svgHeight/zoom`) is meet-letterboxed into
// the container, so the projection is: scale = min(rect.w/windowW,
// rect.h/windowH) with the leftover split as letterbox offsets, then the hex
// center mapped through (user - pan) * scale + offset. The card sits to the
// RIGHT of the marker when `cardWidthPx` fits, else to the LEFT, clamped
// inside the container on both axes (top biased above the marker, the card's
// natural reading position). A zero-size rect (jsdom harnesses, hidden
// mounts) answers the container corner — the card still renders and tests
// assert content, not pixels. Pure, so the component owns no math of its own.
export function popoverScreenAnchor(poi, view, rect, cardWidthPx) {
    const margin = 8;
    if (!poi || !rect || rect.width <= 0 || rect.height <= 0) {
        return { left: margin, top: margin };
    }
    const { panX, panY, zoom, svgWidth, svgHeight } = view;
    const windowW = svgWidth / zoom;
    const windowH = svgHeight / zoom;
    const scale = Math.min(rect.width / windowW, rect.height / windowH);
    const offsetX = (rect.width - windowW * scale) / 2;
    const offsetY = (rect.height - windowH * scale) / 2;
    const center = hexToPixel(poi.col, poi.row, HEX_SIZE);
    const sx = (center.x - panX) * scale + offsetX;
    const sy = (center.y - panY) * scale + offsetY;

    const gap = 16;
    let left = sx + gap;
    if (left + cardWidthPx > rect.width - margin) {
        left = sx - gap - cardWidthPx;
    }
    left = Math.max(margin, Math.min(left, rect.width - margin - cardWidthPx));
    const top = Math.max(margin, Math.min(sy - 48, rect.height - margin - 120));
    return { left, top };
}

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Pins for the mount auto-fit seam (XF backlog 2026-11-16): the fit math must
// keep a named ~40 px inset between the board extent and every viewport edge,
// show the WHOLE board (inset shrinks the usable viewport, never crops the
// board), CENTER it in the viewport, and the pan clamp must CENTER — not
// saturate — when the whole grid span fits inside the viewport at the fit
// zoom. The saturating branch of clampHexPan at interactive zooms is pinned by
// the sibling lane test (src/components/hex-map/hooks/useZoomPan.test.js
// 'clampPan'), which runs this exact function through the hook — not
// duplicated here.
import { describe, it, expect } from 'vitest';
import {
    MIN_ZOOM, hexColsForSquare,
} from '../../config/outdoorConfig.js';
import { hexToPixel } from './hexMapUtils.js';
import {
    hexGridPixelBounds, clampHexPan, centerHexView, centerOnHexView, fitHexView, resolveHexResetView,
    HEX_FIT_INSET_PX, HEX_FIT_VERSION, VIEW_RESET_ZOOM, isHexPanClampPinned,
    fitPointSetView, popoverScreenAnchor,
} from './hexViewMath.js';

// Owner fixture shape: poi-showcase (gridSize 8 → the square-law 7 cols × 8
// rows after the offset/rectangle migration).
const GRID_SIZE = 8;
const HEX_COLS = hexColsForSquare(GRID_SIZE);

// Replicate the renderer's mapping: <svg viewBox="panX panY w/zoom h/zoom">
// with the default preserveAspectRatio="meet" scales the viewBox uniformly by
// min(elW/vbW, elH/vbH) and CENTERS it in the element. Screen px of an SVG
// user unit (with the svg element anchored at the window origin):
function toScreenPx(svgX, svgY, { zoom, panX, panY }, elW, elH) {
    const bounds = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
    const vbW = bounds.width / zoom;
    const vbH = bounds.height / zoom;
    const s = Math.min(elW / vbW, elH / vbH);
    return {
        x: (svgX - panX) * s + (elW - vbW * s) / 2,
        y: (svgY - panY) * s + (elH - vbH * s) / 2,
    };
}

describe('golden fit constants', () => {
    // HEX_FIT_INSET_PX: the deliberate 40 px per-edge inset the mount fit
    // reserves (clears the 36 SVG-unit POI hit-rect plus label).
    // HEX_FIT_VERSION: the stamp the ONE branch of the mount-fit law reads
    // (YG backlog 2026-11-16): doc.fitVersion === HEX_FIT_VERSION → mount
    // verbatim; anything else → one mount fit + restamp. Bumping this constant
    // re-runs the stamping pass for every doc — v2 (2026-12-08) is the
    // offset/rectangle conversion: the cold migration stripped the
    // parallelogram-era view trio + stamp from every stored doc
    // (public/campaigns/**, e.g. Frostfall's icewind-dale.json carries
    // "fitVersion": 2) so each re-fits once on its next mount.
    it('pins the 40 px inset and fit-stamp version the mount-fit law and disk fixtures rely on', () => {
        expect(HEX_FIT_INSET_PX).toBe(40);
        expect(HEX_FIT_VERSION).toBe(2);
    });
});

describe('fitHexView', () => {
    // A QA-ish viewport (aspect 1.73) WIDER than the square-law board extent
    // (7 cols × 8 rows → aspect ≈ 1.04): the board is height-limited at zoom 1,
    // so the fit lands exactly on usable height.
    const EL_W = 1548;
    const EL_H = 895;

    it('shrinks the VIEWPORT by the inset — the constrained-axis zoom is exact', () => {
        const fit = fitHexView(HEX_COLS, GRID_SIZE, EL_W, EL_H);
        // At zoom 1 the board spans exactly elH here (height-limited meet), so
        // z = usable/height-at-zoom-1 = (elH − 2·inset) / elH.
        expect(fit.zoom).toBeCloseTo((EL_H - 2 * HEX_FIT_INSET_PX) / EL_H, 10);
        expect(fit.zoom).toBeLessThan(1); // a zoom-1 board already fills the constrained axis — fit always zooms out
    });

    it('lands every board corner (and thus every POI) inside viewport minus inset, on both constrained axes', () => {
        const b = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
        // Height-constrained (1.73) and width-constrained (4.8, so the fit
        // lands on usable width and the board letterboxes vertically).
        // Corner containment also proves the board is never cropped.
        for (const [elW, elH] of [[EL_W, EL_H], [2400, 500]]) {
            const fit = fitHexView(HEX_COLS, GRID_SIZE, elW, elH);
            for (const [sx, sy] of [
                [b.offsetX, b.offsetY], [b.offsetX + b.width, b.offsetY],
                [b.offsetX, b.offsetY + b.height], [b.offsetX + b.width, b.offsetY + b.height],
            ]) {
                const p = toScreenPx(sx, sy, fit, elW, elH);
                expect(p.x).toBeGreaterThanOrEqual(HEX_FIT_INSET_PX - 1e-6);
                expect(p.x).toBeLessThanOrEqual(elW - HEX_FIT_INSET_PX + 1e-6);
                expect(p.y).toBeGreaterThanOrEqual(HEX_FIT_INSET_PX - 1e-6);
                expect(p.y).toBeLessThanOrEqual(elH - HEX_FIT_INSET_PX + 1e-6);
            }
        }
    });

    it('centers the board in the viewport — the board center maps to the element center on BOTH axes', () => {
        // Containment alone allows an off-center pan on the letterboxed axis
        // (slack there); the fit law is a CENTERED board (centerHexView bytes
        // through the inverted clamp), which is what the persisted view and the
        // loader-settle path must agree on bit-for-bit.
        const b = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
        for (const [elW, elH] of [[EL_W, EL_H], [2400, 500]]) {
            const fit = fitHexView(HEX_COLS, GRID_SIZE, elW, elH);
            const center = toScreenPx(b.centerX, b.centerY, fit, elW, elH);
            expect(center.x).toBeCloseTo(elW / 2, 6);
            expect(center.y).toBeCloseTo(elH / 2, 6);
        }
    });

    it('clamps at MIN_ZOOM when the viewport swallows the inset', () => {
        // 60×60 leaves usable = max(1, 60 − 2·inset) = 1 → raw fit far below
        // MIN_ZOOM; the clamp floor must answer exactly.
        expect(fitHexView(HEX_COLS, GRID_SIZE, 60, 60).zoom).toBe(MIN_ZOOM);
    });
});

describe('clampHexPan inverted bracket (whole span fits the viewport)', () => {
    it('centers instead of saturating, byte-identical to centerHexView', () => {
        const fit = fitHexView(HEX_COLS, GRID_SIZE, 1548, 895);
        const b = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
        // Any off-center pan request (leftmost top-row POI lane included) is
        // answered with the CENTERED board — the old min-of-max stuck the view
        // at the right edge and parked left/top POIs off-screen.
        const centered = centerHexView(HEX_COLS, GRID_SIZE, fit.zoom);
        for (const [px, py] of [[-100000, -100000], [100000, 100000]]) {
            const clamped = clampHexPan(b, fit.zoom, px, py);
            expect(clamped.x).toBe(centered.x);
            expect(clamped.y).toBe(centered.y);
        }
    });
});

// Center-on-party (owner direction 2026-12-27 — AI-GM operability): the
// locating seam centers the CURRENT zoom on one hex. Same clamp law as every
// other pan lane: the hex center minus half the viewport, saturated against
// the board brackets (and board-centered in the degenerate fit regime).
describe('centerOnHexView', () => {
    it('centers the viewport on the hex pixel at an unclamped zoom', () => {
        const zoom = 4;
        const b = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
        const vw = b.width / zoom;
        const vh = b.height / zoom;
        // A mid-board hex whose centered viewport stays inside the brackets.
        const col = 3;
        const row = 4;
        const center = hexToPixel(col, row, 30);
        const view = centerOnHexView(HEX_COLS, GRID_SIZE, col, row, zoom);
        // Unclamped path: pan = hex center − half viewport, so the hex lands
        // dead-center in the viewBox.
        expect(view.x).toBeCloseTo(center.x - vw / 2, 9);
        expect(view.y).toBeCloseTo(center.y - vh / 2, 9);
        expect(view.x).toBeGreaterThanOrEqual(b.offsetX);
        expect(view.x).toBeLessThanOrEqual(b.offsetX + b.width - vw);
    });

    it('saturates at the board bracket for an edge hex (the view never leaves the board)', () => {
        // Zoom 4 on the 8-row fixture: the viewport (≈91×94 units) is wider
        // than the corner hex's offset past the board edge, so centering hex
        // (0,0) would push the origin off-board — the clamp saturates.
        const zoom = 4;
        const b = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
        const view = centerOnHexView(HEX_COLS, GRID_SIZE, 0, 0, zoom);
        expect(view.x).toBe(b.offsetX);
        expect(view.y).toBe(b.offsetY);
        // The brackets still bound the answer at a free-axis zoom.
        const vw = b.width / zoom;
        expect(view.x).toBeLessThanOrEqual(b.offsetX + b.width - vw);
    });

    it('answers with the centered board in the degenerate fit regime (clamp law)', () => {
        const fit = fitHexView(HEX_COLS, GRID_SIZE, 1548, 895);
        const centered = centerHexView(HEX_COLS, GRID_SIZE, fit.zoom);
        // At fit zoom the whole span fits: every hex request centers the board
        // (the clamp's inverted-bracket law), byte-identical to centerHexView.
        const view = centerOnHexView(HEX_COLS, GRID_SIZE, 1, 1, fit.zoom);
        expect(view.x).toBe(centered.x);
        expect(view.y).toBe(centered.y);
    });
});

// Hex WSAD hint backlog 2026-11-26: the chip dims its pan clause while the
// clamp pins pan. The predicate must agree with the handler's own clamp math:
// pinned ⟺ every pan delta answers with the same centered value.
describe('isHexPanClampPinned', () => {
    it('pinned at the fit zoom, free at the reset zoom, and pinned ⟺ extreme pan deltas clamp identically', () => {
        // The two regimes the hint chip actually meets: the mount-fit zoom
        // pins (keys honestly move nothing → clause dims), VIEW_RESET_ZOOM is
        // free.
        const b = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
        const fit = fitHexView(HEX_COLS, GRID_SIZE, 1548, 895);
        expect(isHexPanClampPinned(b, fit.zoom)).toBe(true);
        expect(isHexPanClampPinned(b, VIEW_RESET_ZOOM)).toBe(false);

        // Property across two grids × zooms (the fit zoom included): whenever
        // the predicate says pinned, opposite huge deltas clamp to
        // byte-identical values (zero feedback for the key press); whenever it
        // says mobile, some axis moves.
        for (const [cols, rows] of [[HEX_COLS, GRID_SIZE], [24, 12]]) {
            const bounds = hexGridPixelBounds(cols, rows);
            for (const zoom of [fit.zoom, 0.95, 1, 1.2, 1.6, 2, 4]) {
                const pinned = isHexPanClampPinned(bounds, zoom);
                const a = clampHexPan(bounds, zoom, -1e6, -1e6);
                const c = clampHexPan(bounds, zoom, 1e6, 1e6);
                expect(pinned).toBe(a.x === c.x && a.y === c.y);
            }
        }
    });
});

// Unified hex R law (owner decision 2026-11-26, mirrors the indoor contract):
// R / toolbar Reset restores the map doc's stored (mount-adopted) view bytes,
// NOT the VIEW_RESET_ZOOM center. The legacy reset geometry survives ONLY as
// the no-stored-view fallback (fresh create / rejected render, before the
// needsResetViewRef settle claims any view). The hook wiring for both branches
// is pinned in useZoomPan.test.js; the pure derivation lives here.
describe('resolveHexResetView (R = restore the stored view)', () => {
    it('stored view present → those exact bytes win, verbatim (never legacy geometry)', () => {
        // poi-showcase's real stored (mount-fit adopted) bytes, plus an
        // arbitrary non-legacy view: whichever is stored is what R restores.
        // Both differ from the VIEW_RESET_ZOOM-centered geometry, so verbatim
        // equality also proves the legacy jump is retired.
        for (const stored of [
            { zoom: 0.9483204134366925, panX: -53.589746375870845, panY: -40.21798365122615 },
            { zoom: 3.5, panX: 210.25, panY: 44.125 },
        ]) {
            expect(resolveHexResetView(stored, HEX_COLS, GRID_SIZE)).toEqual(stored);
        }
    });

    it('no stored view (fresh doc) → the legacy centered VIEW_RESET_ZOOM fallback', () => {
        const centered = centerHexView(HEX_COLS, GRID_SIZE, VIEW_RESET_ZOOM);
        for (const none of [null, undefined]) {
            expect(resolveHexResetView(none, HEX_COLS, GRID_SIZE)).toEqual({
                zoom: VIEW_RESET_ZOOM, panX: centered.x, panY: centered.y,
            });
        }
    });
});

// The water "map sheet" lane is retired with the axial parallelogram it hid
// (owner 2026-12-08, plan hex-offset-rectangular-map.md §8): the offset board
// renders as a RECTANGLE that fills the canvas, the surround matches the page
// background, and hexSheetBounds/.hex-map-sheet are gone from the code.

describe('hexGridPixelBounds (rectangle law)', () => {
    it('the board box is the RECTANGLE: odd rows extend half a hex east, never cumulatively', () => {
        const b = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
        // Leftmost = left corner of hex (0,0); rightmost = right corner of the
        // easternmost hex (an odd row exists, so +0.5 shifts east); top/bottom
        // = the hex tips of row 0 / the last row.
        expect(b.offsetX).toBeCloseTo(-30 * Math.sqrt(3) / 2, 9);
        expect(b.offsetX + b.width).toBeCloseTo(30 * Math.sqrt(3) * HEX_COLS, 9);
        expect(b.offsetY).toBeCloseTo(-30, 9);
        expect(b.offsetY + b.height).toBeCloseTo(30 * (1.5 * (GRID_SIZE - 1) + 1), 9);
        // A single-row board has no odd row: its box is half a hex narrower.
        const single = hexGridPixelBounds(HEX_COLS, 1);
        expect(single.offsetX + single.width).toBeCloseTo(30 * Math.sqrt(3) * (HEX_COLS - 0.5), 9);
    });
});

// ─── Big-picture fit + popover anchor (map-campaign-weave §2/§4) ───────────

describe('fitPointSetView (big-picture atlas fit)', () => {
    const boardBounds = hexGridPixelBounds(HEX_COLS, GRID_SIZE);

    it('answers null for an empty or unusable point set (the caller falls back to the whole-board fit)', () => {
        expect(fitPointSetView([], boardBounds)).toBeNull();
        expect(fitPointSetView(null, boardBounds)).toBeNull();
        expect(fitPointSetView([null, { x: NaN, y: 3 }], boardBounds)).toBeNull();
    });

    it('a single point fits with the window containing its padded bounds, centered (clamped) on the point', () => {
        const fit = fitPointSetView([{ x: 100, y: 80 }], boardBounds);
        // Padded box: ±HEX_SIZE east/west, -HEX_SIZE/+1.5·HEX_SIZE north/south
        // → 60 × 75 user units; the binding axis is height (375/75 = 5).
        expect(fit.zoom).toBeCloseTo(boardBounds.height / 75, 9);
        // The window (boardExtent/zoom) contains the padded point box.
        const windowW = boardBounds.width / fit.zoom;
        const windowH = boardBounds.height / fit.zoom;
        expect(fit.panX).toBeLessThanOrEqual(70);
        expect(fit.panX + windowW).toBeGreaterThanOrEqual(130);
        expect(fit.panY).toBeLessThanOrEqual(50);
        expect(fit.panY + windowH).toBeGreaterThanOrEqual(125);
        // The pan is always a LEGAL clampHexPan output (persistable view law).
        const clamped = clampHexPan(boardBounds, fit.zoom, fit.panX, fit.panY);
        expect(fit.panX).toBeCloseTo(clamped.x, 9);
        expect(fit.panY).toBeCloseTo(clamped.y, 9);
    });

    it('point sets spanning the board height fit below the whole-board zoom with every point inside the window (legal pan)', () => {
        // The board-corner pair and the common travel-trail shape: a narrow
        // north-south strip on a wide board.
        const cases = [
            [
                { x: boardBounds.offsetX, y: boardBounds.offsetY },
                { x: boardBounds.offsetX + boardBounds.width, y: boardBounds.offsetY + boardBounds.height },
            ],
            [
                { x: 0, y: boardBounds.offsetY },
                { x: 10, y: boardBounds.offsetY + boardBounds.height },
            ],
        ];
        for (const points of cases) {
            const fit = fitPointSetView(points, boardBounds);
            // The padded span exceeds the board → strictly below the
            // whole-board regime, but never under the floor.
            expect(fit.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
            expect(fit.zoom).toBeLessThan(1);
            // Every input point is inside the window (nothing cropped).
            const windowW = boardBounds.width / fit.zoom;
            const windowH = boardBounds.height / fit.zoom;
            for (const p of points) {
                expect(p.x).toBeGreaterThanOrEqual(fit.panX);
                expect(p.x).toBeLessThanOrEqual(fit.panX + windowW);
                expect(p.y).toBeGreaterThanOrEqual(fit.panY);
                expect(p.y).toBeLessThanOrEqual(fit.panY + windowH);
            }
            // The pan is always a LEGAL clampHexPan output (persistable view
            // law) — at these zooms the inverted bracket re-centers on the
            // board, which is exactly what makes the bytes persistable.
            const clamped = clampHexPan(boardBounds, fit.zoom, fit.panX, fit.panY);
            expect(fit.panX).toBeCloseTo(clamped.x, 9);
            expect(fit.panY).toBeCloseTo(clamped.y, 9);
        }
    });
});

describe('popoverScreenAnchor (the card tracks its POI)', () => {
    const CARD_W = 300;
    const boardBounds = hexGridPixelBounds(HEX_COLS, GRID_SIZE);
    const view = { panX: 0, panY: 0, zoom: 2, svgWidth: boardBounds.width, svgHeight: boardBounds.height };

    // The renderer's meet projection — the same math toScreenPx above
    // replicates, expressed through hexToPixel (the module that owns the
    // offset-row law) so the anchor pins round-trip against real geometry.
    const screenPos = (poi, rect) => {
        const center = hexToPixel(poi.col, poi.row, 30);
        const windowW = view.svgWidth / view.zoom;
        const windowH = view.svgHeight / view.zoom;
        const scale = Math.min(rect.width / windowW, rect.height / windowH);
        return {
            x: (center.x - view.panX) * scale + (rect.width - windowW * scale) / 2,
            y: (center.y - view.panY) * scale + (rect.height - windowH * scale) / 2,
        };
    };

    it('a zero-size or missing rect (jsdom, hidden mount) answers the container corner', () => {
        expect(popoverScreenAnchor({ col: 1, row: 1 }, view, { width: 0, height: 0 }, CARD_W))
            .toEqual({ left: 8, top: 8 });
        expect(popoverScreenAnchor({ col: 1, row: 1 }, view, null, CARD_W))
            .toEqual({ left: 8, top: 8 });
    });

    it('with room to the right, the card sits one gap right of the POI\'s screen position, biased above the marker line', () => {
        const rect = { width: 900, height: 600 };
        const poi = { col: 1, row: 1 }; // west half of the board — room right
        const anchor = popoverScreenAnchor(poi, view, rect, CARD_W);
        const pos = screenPos(poi, rect);
        expect(anchor.left).toBeCloseTo(pos.x + 16, 6);
        expect(anchor.left + CARD_W).toBeLessThanOrEqual(rect.width - 8);
        // Unclamped here: the top is exactly the reading-position bias
        // (sy − 48), inside the container.
        expect(anchor.top).toBeCloseTo(pos.y - 48, 6);
        expect(anchor.top).toBeGreaterThanOrEqual(8);
    });

    it('flips to the LEFT side when the card would overflow the right edge — interior when there is room, margin-clamped when there is not', () => {
        // Interior flip: the card's right edge lands one gap LEFT of the
        // marker. A non-flipping implementation would saturate at the
        // container's right clamp (700 − 8 − 300 = 392), so the interior
        // value proves the flip branch ran.
        const rect = { width: 700, height: 600 };
        const poi = { col: 2, row: 1 };
        const pos = screenPos(poi, rect);
        expect(popoverScreenAnchor(poi, view, rect, CARD_W).left)
            .toBeCloseTo(pos.x - 16 - CARD_W, 6);
        expect(pos.x - 16 - CARD_W).toBeLessThan(rect.width - 8 - CARD_W);
        // Margin clamp: the same POI column in a container too narrow even
        // for the flipped card (340 − 8 − 300 = 32; the flip answer is below
        // 8) clamps to the container's left margin — a non-flipping
        // implementation would instead saturate at 32.
        const narrow = { width: 340, height: 600 };
        expect(popoverScreenAnchor({ col: 3, row: 1 }, view, narrow, CARD_W).left).toBe(8);
    });

    it('the top clamps into a short container', () => {
        const rect = { width: 900, height: 200 };
        const anchor = popoverScreenAnchor({ col: 0, row: GRID_SIZE - 1 }, view, rect, CARD_W);
        // rect.height 200 → top clamps to [8, 200-8-120=72] (the marker's
        // biased line sy − 48 ≈ 288 is far below the container).
        expect(anchor.top).toBe(72);
    });
});
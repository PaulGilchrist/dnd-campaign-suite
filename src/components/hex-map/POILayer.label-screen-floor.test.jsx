// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// ─── Lane: screen-aware POI label floor (owner 2026-12-10 — world-board
// settlement names had to be readable; the old zoom cap alone left them
// ~3px on a 150-row board even fully zoomed) ──
// The floor converts MIN_LABEL_SCREEN_PX through the layer's measured board
// screen scale (container px per board user-unit at zoom 1, measured off the
// owner SVG): once measured, a label never renders below the 12px screen
// base. Boards whose zoom-1 scale is ≥ 1 px/unit keep the legacy face
// byte-for-byte (the 12/zoom constant-band term still dominates); an
// unmeasured scale (jsdom's zero rects) keeps the legacy law exactly — the
// component-render gate faces stay pinned in POILayer.label-zoom.test.jsx /
// POILayer.story.test.jsx.
import { render } from '@testing-library/react';
import POILayer from './POILayer.jsx';

const CITY = { id: 'neverwinter', type: 'city', label: 'Neverwinter', col: 0, row: 0, visible: true };

// renderLabel renders one city POI and returns its font-size attribute.
// `rect` stubs the owner SVG's getBoundingClientRect (the measurement lane);
// without it, jsdom's zero rects keep the scale unmeasured (legacy law).
// `board` is the board extent in user units (HexMap's svgWidth/svgHeight).
function renderLabel(zoom, { rect = null, board = null } = {}) {
    if (rect) {
        vi.spyOn(window.SVGSVGElement.prototype, 'getBoundingClientRect')
            .mockReturnValue({ width: rect.w, height: rect.h, top: 0, left: 0, x: 0, y: 0, right: rect.w, bottom: rect.h, toJSON: () => ({}) });
    }
    const { container } = render(
        <svg>
            <POILayer
                pois={[CITY]}
                zoom={zoom}
                isLocalhost
                onPoiPointerDown={() => {}}
                onPoiContextMenu={() => {}}
                boardWidth={board ? board.w : 0}
                boardHeight={board ? board.h : 0}
            />
        </svg>,
    );
    // Scoped to THIS render's container — several cases re-render within one
    // test body, and the DOM auto-clean runs between tests, not between calls.
    return parseFloat(container.querySelector('text.poi-label').getAttribute('font-size'));
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('POILayer screen-aware label floor', () => {
    it('falls back to the legacy law when the scale is unmeasured', () => {
        // No board extent, and a board extent with jsdom's zero rects, both
        // leave the scale unmeasured → the pre-fix law verbatim (12/zoom,
        // capped at 12, floored at 3).
        expect(renderLabel(8)).toBe(3);                                   // the 3-unit floor — the pre-fix face
        expect(renderLabel(8, { board: { w: 6768, h: 6768 } })).toBe(3);  // jsdom zero rects
        expect(renderLabel(2, { rect: { w: 1260, h: 834 } })).toBe(6);    // rect but no board extent
        expect(renderLabel(0.5)).toBe(12);                                 // base cap at fit-ish zoom
    });

    it.each([
        { label: '150-row world board', board: { w: 6768, h: 6768 }, rect: { w: 1260, h: 900 }, zoom: 8, legacy: 3 },
        { label: '30-row ordinary board', board: { w: 1377, h: 1365 }, rect: { w: 1260, h: 834 }, zoom: 2, legacy: 6 },
    ])('lifts the measured $label to the 12px screen base (pre-fix face: $legacy units)', ({ board, rect, zoom, legacy }) => {
        const scale = Math.min(rect.w / board.w, rect.h / board.h);
        const fontSize = renderLabel(zoom, { rect, board });
        expect(fontSize).toBeLessThan(12);                 // the floor, not the cap
        expect(fontSize).toBeGreaterThan(legacy);           // lifted above the legacy face
        expect(fontSize * scale * zoom).toBeCloseTo(12, 6); // 12 screen px exactly
    });

    it('caps at the base size below 1 px/unit (fit-zoom atlas face unchanged)', () => {
        // World scale at fit zoom and at 200%: the live scale stays under
        // 1 px/unit, so the 12-unit cap still governs — the overview look is
        // byte-identical to the pre-fix law.
        const board = { w: 6768, h: 6768 };
        const rect = { w: 1260, h: 834 };
        expect(renderLabel(0.9, { rect, board })).toBe(12);
        expect(renderLabel(4, { rect, board })).toBe(12);
    });

    it('never raises the face above the legacy law where the screen floor is weaker', () => {
        // Close-in board (zoom-1 scale ≥ 1 px/unit): the screen floor loses
        // to both the 12/zoom term AND the 3-unit floor at every zoom — the
        // legacy face wins byte-for-byte.
        const closeIn = { w: 390, h: 300 };
        const rect = { w: 1260, h: 834 };
        expect(renderLabel(2, { rect, board: closeIn })).toBe(6); // 12/zoom term dominates
        expect(renderLabel(8, { rect, board: closeIn })).toBe(3); // 3-unit floor dominates
        // World-ish board deep zoomed: ~4.9 px/unit → screen floor ≈2.45
        // units < 3 — the floor does not overreach the 3-unit floor.
        expect(renderLabel(8, { rect, board: { w: 1377, h: 1365 } })).toBe(3);
    });
});
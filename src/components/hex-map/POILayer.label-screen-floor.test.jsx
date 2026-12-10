// @maintained-by-ai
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
        expect(renderLabel(8)).toBe(3);        // the 3-unit floor — the pre-fix face
        expect(renderLabel(8, { board: { w: 6768, h: 6768 } })).toBe(3); // jsdom zero rects
        expect(renderLabel(2, { rect: { w: 1260, h: 834 } })).toBe(6);   // no board extent
        expect(renderLabel(0.5)).toBe(12);     // base cap at fit-ish zoom
    });

    it('floors a world board to the 12px screen base once measured', () => {
        // 150-row-class board (6768 units) in a 1260×900 container: the
        // zoom-1 scale is 900/6768 ≈ 0.133 px/unit, so at zoom 8 (the old
        // 400% cap) the live scale is ≈1.06 px/unit and the screen floor
        // (12/1.06 ≈ 11.3 units) governs — the pre-fix face was the 3-unit
        // floor (~3px on screen).
        const board = { w: 6768, h: 6768 };
        const rect = { w: 1260, h: 900 };
        const scale = Math.min(rect.w / board.w, rect.h / board.h);
        const fontSize = renderLabel(8, { rect, board });
        expect(fontSize).toBeLessThan(12);            // the floor, not the cap
        expect(fontSize * scale * 8).toBeCloseTo(12, 6); // 12 screen px exactly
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

    it('lifts mid-zoom labels on ordinary boards to the screen base', () => {
        // 30-row-class board (1377×1365 units): at zoom 2 the legacy face
        // rendered ~7.3px; the measured floor lifts it to the 12px base.
        const board = { w: 1377, h: 1365 };
        const rect = { w: 1260, h: 834 };
        const scale = Math.min(rect.w / board.w, rect.h / board.h);
        const fontSize = renderLabel(2, { rect, board });
        expect(fontSize).toBeGreaterThan(6);          // above the legacy 12/zoom
        expect(fontSize * scale * 2).toBeCloseTo(12, 6);
    });

    it('leaves close-in boards byte-identical (12/zoom term dominates)', () => {
        // Small board (390×300 units): the screen floor is weaker than the
        // constant band at every zoom — the legacy face wins.
        const board = { w: 390, h: 300 };
        const rect = { w: 1260, h: 834 };
        expect(renderLabel(2, { rect, board })).toBe(6);
        expect(renderLabel(8, { rect, board })).toBe(3);
    });

    it('keeps the 3-unit floor where it exceeds the screen floor', () => {
        // 30-row board zoomed in: ~4.9 px/unit → screen floor ≈2.45 units < 3.
        const board = { w: 1377, h: 1365 };
        const rect = { w: 1260, h: 834 };
        expect(renderLabel(8, { rect, board })).toBe(3);
    });
});
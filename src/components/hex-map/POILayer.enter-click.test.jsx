// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression pin for bug-hex-poi-enter-chip-dead-real-clicks (2026-10-30):
// the hex <svg> root calls setPointerCapture in its onPointerDown (pan/paint
// lanes), and pointer capture RETARGETS the ensuing click to the svg — the
// enter chip's child onClick was dead to real mouse input. The enterable hit
// rect must stopPropagation the pointerdown (house pattern: POIContextMenu's
// menu <g>, PartyMarkerLayer path, non-enterable branch via
// handlePoiPointerDown) so the capture seam never fires for a chip press.
// jsdom does not retarget clicks, so this file locks the CONTRACT the fix
// relies on: chip presses never reach the svg root's pointerdown handler.
// Lane split: bound/unbound click ROUTING lives in POILayer.story.test.jsx;
// the non-enterable context-menu wiring in
// components/map/PlacedItems.hit-area-classes.test.jsx; sprite/tier faces in
// POILayer.test.jsx. Owned here: the capture seam, enter hit-rect badge
// coverage, and the non-enterable drag dispatch wiring.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import POILayer from './POILayer.jsx';

const POINTER = { pointerId: 1, button: 0, bubbles: true, clientX: 100, clientY: 100 };

describe('POILayer — enter chip vs svg pointer capture', () => {
    let captureSpy;
    let rootDown;
    let rootClick;
    let props;

    beforeEach(() => {
        captureSpy = vi.fn();
        rootDown = vi.fn();
        rootClick = vi.fn();
        // jsdom has no pointer-capture implementation; stub it permissively
        // (mirrors the synthetic/assistive-pointer swallow in useItemDragging).
        Element.prototype.setPointerCapture = captureSpy;
        Element.prototype.releasePointerCapture = vi.fn();

        props = {
            // poi at (0,1) is adjacent (real hexDistance) to party at (0,0).
            pois: [
                { id: 'enterable-poi', type: 'dungeon', col: 0, row: 1, visible: true, label: null, linkedMap: 'dungeon-map.json' },
                { id: 'plain-poi', type: 'camp', col: 3, row: 3, visible: true, label: null },
            ],
            onPoiPointerDown: vi.fn(),
            onPoiContextMenu: vi.fn(),
            onPoiEnter: vi.fn(),
            poiDragging: null,
            poiHover: null,
            isLocalhost: true,
            partyPosition: { col: 0, row: 0 },
            validLinkedMaps: new Set(['dungeon-map.json']),
            roadStartPoiId: null,
        };
    });

    // Harness mirrors HexMap.jsx's svg root: EVERY pointerdown that reaches it
    // captures the pointer (the live behaviour that swallowed chip clicks).
    function renderInSvg() {
        return render(
            <svg
                data-testid="hex-svg"
                onPointerDown={(e) => {
                    rootDown(e);
                    captureSpy(e.pointerId);
                }}
                onClick={rootClick}
            >
                <POILayer {...props} />
            </svg>
        );
    }

    // Full browser click shape: pointerdown → pointerup → click, native and
    // bubbling (dispatch lane per Players.test.jsx precedent).
    function realGesture(el) {
        el.dispatchEvent(new PointerEvent('pointerdown', POINTER));
        el.dispatchEvent(new PointerEvent('pointerup', POINTER));
        el.dispatchEvent(new MouseEvent('click', { ...POINTER }));
    }

    it('a real pointer gesture on the enter chip never reaches the svg capture seam and still enters', () => {
        const { container } = renderInSvg();
        const chip = container.querySelector('g.poi-item-enterable rect[fill="transparent"]');

        realGesture(chip);

        // No svg-level pointerdown → no setPointerCapture → in a real browser
        // the click stays targeted on the chip and onClick survives.
        expect(rootDown).not.toHaveBeenCalled();
        expect(captureSpy).not.toHaveBeenCalled();
        // The chip's own onClick stopPropagation also keeps the click off the svg.
        expect(rootClick).not.toHaveBeenCalled();
        // Stopped, not swallowed: enter dispatched exactly once with the linked POI.
        expect(props.onPoiEnter).toHaveBeenCalledTimes(1);
        expect(props.onPoiEnter).toHaveBeenCalledWith(expect.objectContaining({ id: 'enterable-poi' }));
        expect(props.onPoiPointerDown).not.toHaveBeenCalled();

        // Liveness control (folded-in former standalone test): a pointerdown on
        // bare canvas DOES reach the root and capture — proving the negative
        // assertions above are meaningful and the pan/paint seam is preserved.
        container.querySelector('[data-testid="hex-svg"]')
            .dispatchEvent(new PointerEvent('pointerdown', POINTER));
        expect(rootDown).toHaveBeenCalledTimes(1);
        expect(captureSpy).toHaveBeenCalledWith(POINTER.pointerId);
    });

    it('the enter hit rect fully covers the golden badge — no inert pixels on the affordance', () => {
        const { container } = renderInSvg();
        const group = container.querySelector('g.poi-item-enterable');
        const chip = group.querySelector('rect[fill="transparent"]');
        const badge = group.querySelector('rect[fill="#FFD700"]');
        expect(badge).not.toBeNull();

        // Coverage is asserted against the LIVE badge geometry (not hardcoded
        // layout constants), so the contract survives a badge reposition: the
        // transparent hit rect must contain every pixel of the visible badge.
        const box = (el) => ['x', 'y', 'width', 'height'].map((a) => Number(el.getAttribute(a)));
        const [chipX, chipY, chipW, chipH] = box(chip);
        const [badgeX, badgeY, badgeW, badgeH] = box(badge);
        expect(chipX).toBeLessThanOrEqual(badgeX);
        expect(chipX + chipW).toBeGreaterThanOrEqual(badgeX + badgeW);
        expect(chipY).toBeLessThanOrEqual(badgeY);
        expect(chipY + chipH).toBeGreaterThanOrEqual(badgeY + badgeH);
    });

    it('a press on the non-enterable drag area dispatches its POI id to the drag handler', () => {
        const { container } = renderInSvg();
        const plain = container.querySelector('g.poi-item:not(.poi-item-enterable) rect[fill="transparent"]');
        fireEvent.pointerDown(plain, { button: 0 });
        expect(props.onPoiPointerDown).toHaveBeenCalledWith('plain-poi', expect.any(Object));
    });
});
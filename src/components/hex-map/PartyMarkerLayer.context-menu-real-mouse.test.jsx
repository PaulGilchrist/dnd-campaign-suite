// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:29:57
import { render, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PartyMarkerLayer from './PartyMarkerLayer.jsx';

// Regression pin for bug-party-marker-right-click-menu-unreachable-real-mouse
// (2026-12-09): the hex <svg> root runs the pan lane and calls
// setPointerCapture in its onPointerDown for BOTH mouse buttons
// (HexMap.jsx onPointerDown + useZoomPan handlePanStart), and pointer capture
// retargets the ensuing contextmenu away from the marker path — a trusted
// right-click NEVER opened the party menu (0 rect.party-menu-hit live). The
// path must stopPropagation the right-button pointerdown before returning
// (house pattern: the POILayer hit rects, POILayer.enter-click.test.jsx) so
// the capture seam never fires and React's onContextMenu on the path lands.
// jsdom does not retarget contextmenu events, so this file locks the
// CONTRACT the fix relies on: right-presses on the marker never reach the svg
// root's pointerdown/capture seam, the full gesture mounts the menu through
// HexMap's own contextMenuOpen wiring, and the mounted menu's actions fire.
// A liveness control proves the negative assertions are meaningful: a press
// on BARE canvas DOES reach the root and capture.
//
// NOT duplicated here (owned elsewhere): menu-visibility per travelMode, the
// Start Encounter click, and the drag lane's hex reporting
// (PartyMarkerLayer.test.jsx); right-button pan at the svg root
// (HexMap.test.jsx "routes map pointer events by active tool"). Every
// HexMap.* test mocks PartyMarkerLayer, so the real-marker gesture lives only
// here.

const POSITION = { col: 4, row: 5 };

function makeProps(overrides = {}) {
    return {
        position: POSITION,
        HEX_SIZE: 30,
        hexCols: 9,
        hexRows: 10,
        onPositionChange: vi.fn(),
        onEncounter: vi.fn(),
        onCamp: vi.fn(),
        onCancelTravel: vi.fn(),
        travelMode: 'inactive',
        svgRef: { current: null },
        // contextMenuOpen/onContextMenu are driven by the harness below,
        // mirroring HexMap.jsx's partyContextMenu state.
        contextMenuOpen: false,
        onContextMenu: vi.fn(),
        ...overrides,
    };
}

describe('PartyMarkerLayer — right-click menu vs svg pointer capture', () => {
    let captureSpy;
    let rootDown;
    let rootContextMenu;

    beforeEach(() => {
        captureSpy = vi.fn();
        rootDown = vi.fn();
        rootContextMenu = vi.fn();
        // jsdom has no pointer-capture implementation; the harness's root
        // handler captures through this stub, so captureSpy counts real
        // setPointerCapture calls (mirrors POILayer.enter-click.test.jsx).
        Element.prototype.setPointerCapture = captureSpy;
    });

    // Harness mirrors HexMap.jsx's svg root: EVERY pointerdown that reaches it
    // runs the pan lane and captures the pointer (the live behaviour that stole
    // the gesture), and the menu opens only when the root state matches the
    // marker position.
    function renderInHexMapShell(props) {
        function Harness() {
            const [menu, setMenu] = useState(null);
            return (
                <svg
                    data-testid="hex-svg"
                    onPointerDown={(e) => {
                        rootDown(e);
                        // The live seam, verbatim: HexMap.jsx calls
                        // setPointerCapture on the svg in its root onPointerDown.
                        e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onContextMenu={(e) => {
                        rootContextMenu(e);
                        e.preventDefault();
                    }}
                >
                    <PartyMarkerLayer
                        {...props}
                        contextMenuOpen={menu !== null}
                        onContextMenu={(col, row) => {
                            setMenu({ col, row });
                            props.onContextMenu(col, row);
                        }}
                    />
                </svg>
            );
        }
        return render(<Harness />);
    }

    // Full browser right-press shape: pointerdown(button 2) → contextmenu,
    // native and bubbling (dispatch lane per POILayer.enter-click.test.jsx).
    function realRightPress(el) {
        el.dispatchEvent(
            new PointerEvent('pointerdown', { pointerId: 1, button: 2, bubbles: true, cancelable: true, clientX: 100, clientY: 100 })
        );
        el.dispatchEvent(
            new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true, clientX: 100, clientY: 100 })
        );
    }

    it('a trusted right-press while a trip is active bypasses the svg capture seam, mounts Camp Here/End Travel, and both actions fire', async () => {
        const props = makeProps({ travelMode: 'planning' });
        const { container } = renderInHexMapShell(props);
        const path = container.querySelector('g.party-marker-layer path');

        realRightPress(path);

        // No svg-level pointerdown → no setPointerCapture → in a real browser
        // the contextmenu stays targeted on the path and the menu mounts.
        expect(rootDown).not.toHaveBeenCalled();
        expect(captureSpy).not.toHaveBeenCalled();
        // The path's own contextmenu handler stops propagation too: the svg
        // root's blanket preventDefault lane never sees the gesture.
        expect(rootContextMenu).not.toHaveBeenCalled();
        expect(props.onContextMenu).toHaveBeenCalledWith(POSITION.col, POSITION.row);
        // Native dispatch lands outside act() — wait for the parent's
        // contextMenuOpen re-render to mount the menu.
        await waitFor(() => expect(container.querySelectorAll('.party-menu-hit')).toHaveLength(2));
        const menu = container.querySelector('.party-context-menu');
        expect(menu.textContent).toContain('Camp Here');
        expect(menu.textContent).toContain('End Travel');

        // The gesture-mounted menu is live: each LABELLED row fires its own
        // trip action — bound by label, not DOM-index luck (each hit rect sits
        // immediately before its label text).
        const hitForLabel = (label) =>
            [...container.querySelectorAll('.party-menu-text')]
                .find((text) => text.textContent === label)
                .previousElementSibling;
        fireEvent.click(hitForLabel('Camp Here'));
        expect(props.onCamp).toHaveBeenCalledTimes(1);
        fireEvent.click(hitForLabel('End Travel'));
        expect(props.onCancelTravel).toHaveBeenCalledTimes(1);

        // Liveness control (house pattern, POILayer.enter-click.test.jsx): a
        // pointerdown on BARE canvas DOES reach the root and capture — proving
        // the negative assertions above are meaningful, not vacuous.
        container.querySelector('[data-testid="hex-svg"]')
            .dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, button: 0, bubbles: true, cancelable: true, clientX: 100, clientY: 100 }));
        expect(rootDown).toHaveBeenCalledTimes(1);
        expect(captureSpy).toHaveBeenCalledWith(3);
    });

    it('a left-press on the marker never reaches the svg capture seam either — the pan lane cannot steal its drag', () => {
        const props = makeProps();
        const { container } = renderInHexMapShell(props);
        const path = container.querySelector('g.party-marker-layer path');

        fireEvent.pointerDown(path, { button: 0, pointerId: 2, clientX: 100, clientY: 100 });
        fireEvent.pointerUp(document);

        expect(rootDown).not.toHaveBeenCalled();
        expect(captureSpy).not.toHaveBeenCalled();
    });
});
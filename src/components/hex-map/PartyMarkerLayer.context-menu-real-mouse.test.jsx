// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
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
// root's pointerdown/capture seam, and the full gesture mounts the menu
// through HexMap's own contextMenuOpen wiring.

const POSITION = { col: 4, row: 5 };

function makeProps(overrides = {}) {
    return {
        position: POSITION,
        HEX_SIZE: 30,
        hexCols: 9,
        hexRows: 10,
        onPositionChange: vi.fn(),
        onEncounter: vi.fn(),
        onAdvance: vi.fn(),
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
        // jsdom has no pointer-capture implementation; stub it permissively
        // (mirrors POILayer.enter-click.test.jsx).
        Element.prototype.setPointerCapture = captureSpy;
        Element.prototype.releasePointerCapture = vi.fn();
    });

    // Harness mirrors HexMap.jsx's svg root: EVERY pointerdown that reaches it
    // captures the pointer (the live behaviour that stole the gesture), and
    // the menu opens only when the root state matches the marker position.
    function renderInHexMapShell(props) {
        function Harness() {
            const [menu, setMenu] = useState(null);
            return (
                <svg
                    data-testid="hex-svg"
                    onPointerDown={(e) => {
                        rootDown(e);
                        captureSpy(e.pointerId);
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

    it('a trusted right-press while a trip is active never reaches the svg capture seam and mounts Advance/Cancel', async () => {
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
        expect(container.querySelector('.party-context-menu').textContent).toContain('Advance One Hex');
        expect(container.querySelector('.party-context-menu').textContent).toContain('Cancel Travel');
    });

    it('a trusted right-press while idle mounts the Start Encounter menu', async () => {
        const props = makeProps({ travelMode: 'inactive' });
        const { container } = renderInHexMapShell(props);
        const path = container.querySelector('g.party-marker-layer path');

        realRightPress(path);

        expect(rootDown).not.toHaveBeenCalled();
        expect(captureSpy).not.toHaveBeenCalled();
        expect(props.onContextMenu).toHaveBeenCalledWith(POSITION.col, POSITION.row);
        await waitFor(() => expect(container.querySelectorAll('.party-menu-hit')).toHaveLength(1));
        expect(container.querySelector('.party-context-menu').textContent).toContain('Start Encounter');
    });

    it('the menu actions still fire after the gesture-mounted menu opens', async () => {
        const props = makeProps({ travelMode: 'planning' });
        const { container } = renderInHexMapShell(props);
        realRightPress(container.querySelector('g.party-marker-layer path'));

        await waitFor(() => expect(container.querySelectorAll('.party-menu-hit')).toHaveLength(2));
        const hits = container.querySelectorAll('.party-menu-hit');
        fireEvent.click(hits[0]);
        expect(props.onAdvance).toHaveBeenCalledTimes(1);
        fireEvent.click(hits[1]);
        expect(props.onCancelTravel).toHaveBeenCalledTimes(1);
    });

    it('right-presses on the canvas beneath still route to the svg root and capture (right-drag pan preserved)', () => {
        const props = makeProps();
        const { container } = renderInHexMapShell(props);
        const svg = container.querySelector('[data-testid="hex-svg"]');

        svg.dispatchEvent(
            new PointerEvent('pointerdown', { pointerId: 1, button: 2, bubbles: true, cancelable: true, clientX: 300, clientY: 300 })
        );

        expect(rootDown).toHaveBeenCalledTimes(1);
        expect(captureSpy).toHaveBeenCalledWith(1);
    });

    it('left-press on the marker keeps owning its own drag lane (never reaches the svg capture seam)', () => {
        const props = makeProps();
        const { container } = renderInHexMapShell(props);
        const path = container.querySelector('g.party-marker-layer path');

        fireEvent.pointerDown(path, { button: 0, pointerId: 2, clientX: 100, clientY: 100 });
        fireEvent.pointerUp(document);

        expect(rootDown).not.toHaveBeenCalled();
        expect(captureSpy).not.toHaveBeenCalled();
    });
});

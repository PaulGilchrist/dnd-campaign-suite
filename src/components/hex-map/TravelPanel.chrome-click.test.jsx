// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 15:58:23
// Panel chrome lane (backlog 2026-11-11 JU sibling). The destination-waiting
// chrome-click toast lane (awaitingDestination + onNoDestinationClick + the
// panel-level pointerup handler) is GONE with the manual-step model — travel
// never "waits" for a destination click; the GM steps hex by hex — so this
// file now owns the panel's SURVIVING chrome contract only: the header
// grab-to-move DRAG and its move latch, plus the drag bypass for header
// controls. Each control's own action dispatch is pinned in
// TravelPanel.test.jsx "control dispatch" and is NOT re-asserted here.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

// JSDOM PointerEvent polyfill (same lane as HexMap.arrival-toast.test.jsx).
if (!globalThis.PointerEvent) {
    globalThis.PointerEvent = class PointerEvent extends MouseEvent {
        constructor(type, init = {}) {
            super(type, init);
            this.pointerId = init.pointerId || 0;
            this.pointerType = init.pointerType || 'mouse';
        }
    };
}

const makeProps = (overrides = {}) => ({
    travelPace: 'normal',
    accruedCost: 0,
    dailyBudget: 4,
    dayExhausted: false,
    lastMessage: null,
    isTravelActive: true,
    pendingEvent: null,
    terrain: {},
    currentPosition: { col: 0, row: 0 },
    eventFrequency: 'none',
    showOwnHexHint: false,
    onChangePace: vi.fn(),
    onCancel: vi.fn(),
    onForceCamp: vi.fn(),
    onForcedMarch: vi.fn(),
    weather: { icon: 'sun', label: 'Clear', description: 'Clear skies', moveCostMod: 1 },
    onReRollWeather: vi.fn(),
    onSetEventFrequency: vi.fn(),
    horseback: false,
    onToggleHorseback: vi.fn(),
    boat: false,
    onToggleBoat: vi.fn(),
    forcedMarchHours: 0,
    partyHasMaxExhaustion: false,
    ...overrides,
});

const renderPanel = (overrides = {}) => {
    const props = makeProps(overrides);
    const utils = render(<TravelPanel {...props} />);
    return { props, ...utils };
};

describe('TravelPanel chrome drag', () => {
    it('a header drag MOVES the panel and the move latch clears with the release', () => {
        renderPanel();
        const header = document.querySelector('.travel-panel-header');
        const panel = document.querySelector('.travel-panel');
        fireEvent.pointerDown(header, { clientX: 0, clientY: 0 });
        fireEvent.pointerMove(document, { clientX: 60, clientY: -30 });
        expect(panel.style.left).toBe('60px');
        expect(panel.style.top).toBe('-30px');
        expect(panel.style.cursor).toBe('grabbing');
        fireEvent.pointerUp(panel); // release over the panel after the move
        expect(panel.style.cursor).toBe('');
        // The move latch clears with the drag — a later stray move must never
        // keep dragging the panel.
        fireEvent.pointerMove(document, { clientX: 200, clientY: 200 });
        expect(panel.style.left).toBe('60px');
        expect(panel.style.top).toBe('-30px');
    });

    it('a pointerdown on a header control (the close ×) never starts a drag', () => {
        renderPanel();
        const panel = document.querySelector('.travel-panel');
        fireEvent.pointerDown(screen.getByTitle('End travel'), { clientX: 0, clientY: 0 });
        fireEvent.pointerMove(document, { clientX: 60, clientY: -30 });
        expect(panel.style.left).toBe('');
        expect(panel.style.top).toBe('');
    });
});
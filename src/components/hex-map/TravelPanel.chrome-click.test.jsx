// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Panel chrome-click feedback lane (backlog 2026-11-11 JU): the floating
// TravelPanel overlaps the grid's lower-left and silently absorbed
// destination clicks. While HexMap flags the panel as awaiting a destination
// (planning, no armed hex), a dead pointerup on NON-control chrome routes to
// onNoDestinationClick (the HexMap wiring to the shared .travel-toast lane is
// pinned upstream by HexMap.chrome-toast.test.jsx). This file owns the
// component-side contract only: which pointerups route and which stay silent
// (interactive controls, traveling/paused chrome, non-left buttons, header
// drags). Each control's own action dispatch is pinned in TravelPanel.test.jsx
// "control dispatch" and is NOT re-asserted here.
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

// Minimal planning-face props (#771 fresh spies per test): empty path = the
// awaiting-destination face; the flag itself is HexMap's judgment, owned
// upstream and not re-tested here.
const makeProps = (overrides = {}) => ({
    travelPace: 'normal',
    path: [],
    pathIndex: 0,
    accruedCost: 0,
    dailyBudget: 4,
    dayExhausted: false,
    lastMessage: null,
    hexesRemaining: 0,
    isTravelActive: true,
    pendingEvent: null,
    terrain: {},
    eventFrequency: 'none',
    showOwnHexHint: false,
    awaitingDestination: true,
    onNoDestinationClick: vi.fn(),
    onChangePace: vi.fn(),
    onAdvance: vi.fn(),
    onCancel: vi.fn(),
    onForceCamp: vi.fn(),
    onForcedMarch: vi.fn(),
    weather: { icon: 'sun', label: 'Clear', description: 'Clear skies', moveCostMod: 1 },
    onReRollWeather: vi.fn(),
    onSetEventFrequency: vi.fn(),
    horseback: false,
    onToggleHorseback: vi.fn(),
    forcedMarchHours: 0,
    partyHasMaxExhaustion: false,
    ...overrides,
});

const renderPanel = (overrides = {}) => {
    const props = makeProps(overrides);
    const utils = render(<TravelPanel {...props} />);
    return { props, ...utils };
};

describe('TravelPanel chrome-click feedback', () => {
    it('routes a dead pointerup on any non-control chrome while awaiting a destination', () => {
        const { props } = renderPanel();
        // Title bar (deep child), panel root padding, and a decorative stats
        // section all delegate to the same panel-level handler.
        fireEvent.pointerUp(screen.getByText('Travel Mode'));
        fireEvent.pointerUp(document.querySelector('.travel-panel'));
        fireEvent.pointerUp(document.querySelector('.travel-panel-stats'));
        expect(props.onNoDestinationClick).toHaveBeenCalledTimes(3);
    });

    it('stays silent for interactive controls, even while awaiting a destination', () => {
        const { props } = renderPanel({
            path: [{ col: 0, row: 0 }, { col: 1, row: 0 }],
            eventFrequency: 'none',
        });
        const control = (selector) => {
            const node = document.querySelector(selector);
            fireEvent.pointerUp(node);
            fireEvent.click(node);
        };
        [
            '.travel-panel-close',
            '.travel-pace-btn',
            '.travel-frequency-btn',
            '.travel-horseback-btn',
            '.travel-weather-reroll',
            '.travel-btn-advance',
            '.travel-btn-cancel',
        ].forEach(control);
        expect(props.onNoDestinationClick).not.toHaveBeenCalled();
    });

    it.each([
        [
            'traveling/paused chrome (awaitingDestination false)',
            { awaitingDestination: false, path: [{ col: 0, row: 0 }, { col: 1, row: 0 }], pathIndex: 1 },
            {},
        ],
        ['non-left pointer buttons on chrome', {}, { button: 2 }],
    ])('stays silent for %s', (_name, overrides, eventInit) => {
        const { props } = renderPanel(overrides);
        fireEvent.pointerUp(document.querySelector('.travel-panel'), eventInit);
        expect(props.onNoDestinationClick).not.toHaveBeenCalled();
    });

    it('a header drag MOVES the panel and is not a dead click; a later chrome click still answers', () => {
        const { props } = renderPanel();
        const header = document.querySelector('.travel-panel-header');
        const panel = document.querySelector('.travel-panel');
        fireEvent.pointerDown(header, { clientX: 0, clientY: 0 });
        fireEvent.pointerMove(document, { clientX: 60, clientY: -30 });
        fireEvent.pointerUp(panel); // release over the panel after the move
        expect(props.onNoDestinationClick).not.toHaveBeenCalled();
        expect(panel.style.left).toBe('60px');
        expect(panel.style.top).toBe('-30px');
        // The move latch clears with the drag — a subsequent deliberate
        // dead click on chrome gets its feedback again.
        fireEvent.pointerUp(screen.getByText('Travel Mode'));
        expect(props.onNoDestinationClick).toHaveBeenCalledTimes(1);
    });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:51:59
/* Lane: useRailClipped (Item 7, F19) — the horizontal-rail clipped detector
 * behind the Initiative edge-fade cue. jsdom reports zero layout metrics, so
 * the harness pins scrollWidth/clientWidth in a layout effect (layout effects
 * run before the hook's passive effect, so the very first measurement sees
 * them). ResizeObserver is the no-op stub from src/test/setup.js, except in
 * the resize test, which swaps in a controllable fake to fire notifications. */
import { render, act } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useLayoutEffect, useRef } from 'react';
import useRailClipped from './useRailClipped.js';

function Harness({ scrollWidth, clientWidth, revision = 0, onClipped }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        Object.defineProperty(ref.current, 'scrollWidth', { value: scrollWidth, configurable: true });
        Object.defineProperty(ref.current, 'clientWidth', { value: clientWidth, configurable: true });
    }, [scrollWidth, clientWidth]);
    const clipped = useRailClipped(ref, revision);
    onClipped(clipped);
    return <div ref={ref} />;
}

describe('useRailClipped', () => {
    afterEach(() => vi.unstubAllGlobals());

    it.each([
        [1000, false], // fits exactly — no overflow
        [1008, false], // exactly 8px overflow — NOT more than 8, the tolerance edge
        [1009, true], // 9px overflow — more than 8px, the rail clips
    ])('clientWidth 1000, scrollWidth %i → clipped %s', (scrollWidth, expected) => {
        let last = null;
        render(<Harness scrollWidth={scrollWidth} clientWidth={1000} onClipped={(c) => { last = c; }} />);
        expect(last).toBe(expected);
    });

    it('re-measures when the revision changes (roster churn)', () => {
        let last = null;
        const view = render(<Harness scrollWidth={900} clientWidth={1000} revision={1} onClipped={(c) => { last = c; }} />);
        expect(last).toBe(false);
        view.rerender(<Harness scrollWidth={1400} clientWidth={1000} revision={2} onClipped={(c) => { last = c; }} />);
        expect(last).toBe(true);
    });

    it('re-measures when a resize fires with no revision change', () => {
        const observers = [];
        class ControllableResizeObserver {
            constructor(callback) { this.callback = callback; observers.push(this); }
            observe() {}
            unobserve() {}
            disconnect() {}
        }
        vi.stubGlobal('ResizeObserver', ControllableResizeObserver);
        let last = null;
        const onClipped = (c) => { last = c; };
        const view = render(<Harness scrollWidth={900} clientWidth={1000} onClipped={onClipped} />);
        expect(last).toBe(false);
        view.rerender(<Harness scrollWidth={1400} clientWidth={1000} onClipped={onClipped} />);
        expect(last).toBe(false); // metrics changed, but nothing re-triggered the hook yet
        act(() => { observers[0].callback(); });
        expect(last).toBe(true);
    });
});

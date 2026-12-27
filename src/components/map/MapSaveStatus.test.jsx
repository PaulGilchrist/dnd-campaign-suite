// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:29:15
// MapSaveStatus presentational pins (bug-map-autosave-silent-write-loss): a
// rejected whole-document autosave must be VISIBLE on the board — the shared
// plain-English planner copy (services/ui/saveErrorCopy.js, never a raw
// transport string) in the .map-toast slot's sticky interactive variant, with
// a Retry control wired to the loader's own flush chokepoint. A clean board
// renders no DOM at all. One test per distinct copy branch: transient generic,
// named 4xx refusal, exhausted-ladder face, and the named-over-exhausted
// precedence. The retry-lane mechanics are owned by
// hooks/useMapLoader.save-failure-retry.test.js.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MapSaveStatus from './MapSaveStatus.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';
import { SAVE_RETRY_EXHAUSTED_COPY } from '../../services/maps/mapSaveFailure.js';

describe('MapSaveStatus', () => {
    it('renders nothing while the board is clean', () => {
        const { container } = render(<MapSaveStatus saveFailed={false} onRetry={() => {}} />);
        expect(container.firstChild).toBeNull();
    });

    // The loaders hand transient legs (network abort, 5xx) the generic copy as
    // `failureCopy` — mapSaveFailureCopy never returns null on a real failure —
    // so the transient face must print the shared plain-English law verbatim in
    // the sticky alert slot, with Retry armed on the loader's chokepoint.
    it('a transient failure shows the shared generic copy in the sticky toast slot as an assertive alert, with Retry wired once per press', () => {
        const onRetry = vi.fn();
        const { container } = render(
            <MapSaveStatus saveFailed failureCopy={SAVE_FAILED_COPY} retryExhausted={false} onRetry={onRetry} />
        );
        const strip = container.querySelector('.map-toast');
        expect(strip).toBeTruthy();
        expect(strip).toHaveClass('map-toast-sticky', 'map-save-status');
        expect(strip).toHaveAttribute('role', 'alert');
        // Raw transport strings ("Failed to fetch") never render as strip copy.
        expect(strip).toHaveTextContent(SAVE_FAILED_COPY);
        expect(strip.textContent).not.toMatch(/Failed to fetch/i);
        const retry = container.querySelector('button.map-save-status-retry');
        expect(retry).toBeTruthy();
        expect(retry).toHaveAttribute('aria-label', 'Retry saving the map now');
        fireEvent.click(retry);
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    // 4xx fail-fast (backlog 2026-12-05 run BA): a deterministic validator
    // refusal never re-knocks the ladder, so the strip must say WHY — the
    // loader hands over the server's own refusal copy naming the rejected
    // fields instead of the generic law.
    it('a named failureCopy replaces the generic copy with the server refusal reason', () => {
        const refusal = 'Map save rejected: unknown map field(s): bogusField — a map document may only carry known fields.';
        const { container } = render(
            <MapSaveStatus saveFailed failureCopy={refusal} onRetry={() => {}} />
        );
        const strip = container.querySelector('.map-save-status');
        expect(strip).toHaveTextContent('unknown map field(s): bogusField');
        expect(strip.textContent).not.toContain(SAVE_FAILED_COPY);
    });

    // Exhausted ladder (backlog 2026-12-05 run BE): once the final rung fails
    // the loader flips retryExhausted and the strip swaps to the stopped-
    // retries face — the generic "still trying" copy must not survive the
    // swap. A recovered server will NOT self-heal the queued document, so the
    // Retry click (pinned wired in the transient test) is the only recovery.
    it('an exhausted ladder shows the stopped-retries copy with the Retry control still present', () => {
        const { container } = render(
            <MapSaveStatus saveFailed failureCopy={SAVE_FAILED_COPY} retryExhausted onRetry={() => {}} />
        );
        const strip = container.querySelector('.map-save-status');
        expect(strip).toHaveAttribute('role', 'alert');
        expect(strip).toHaveTextContent(SAVE_RETRY_EXHAUSTED_COPY);
        expect(SAVE_RETRY_EXHAUSTED_COPY).toBe('Automatic retries stopped — Retry to save.');
        // The generic "still trying" copy must NOT survive the swap.
        expect(strip.textContent).not.toContain(SAVE_FAILED_COPY);
        expect(container.querySelector('button.map-save-status-retry')).toBeTruthy();
    });

    // A named 4xx refusal keeps its own copy even with retryExhausted set —
    // its ladder never runs, so it never exhausts (the loader only flips
    // retryExhausted on transient legs).
    it('a named 4xx refusal copy outranks the exhausted face (its ladder never runs)', () => {
        const refusal = 'Map save rejected: unknown map field(s): bogusField — a map document may only carry known fields.';
        const { container } = render(
            <MapSaveStatus saveFailed failureCopy={refusal} retryExhausted onRetry={() => {}} />
        );
        const strip = container.querySelector('.map-save-status');
        expect(strip).toHaveTextContent('unknown map field(s): bogusField');
        expect(strip.textContent).not.toContain('Automatic retries stopped');
    });
});

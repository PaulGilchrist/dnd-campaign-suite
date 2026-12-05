// @maintained-by-ai 2026-12-05
// MapSaveStatus presentational pins (bug-map-autosave-silent-write-loss): a
// rejected whole-document autosave must be VISIBLE on the board — the shared
// plain-English planner copy (services/ui/saveErrorCopy.js, never a raw
// transport string) in the .map-toast slot's sticky interactive variant, with a
// Retry control wired to the loader's own flush chokepoint. A clean board
// renders no DOM at all. The retry-lane mechanics are owned by
// hooks/useMapLoader.save-failure-retry.test.js.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MapSaveStatus from './MapSaveStatus.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

describe('MapSaveStatus', () => {
    it('renders nothing while the board is clean', () => {
        const { container } = render(<MapSaveStatus saveFailed={false} onRetry={() => {}} />);
        expect(container.firstChild).toBeNull();
    });

    it('a failed save shows the shared plain-English copy in the sticky toast slot as an assertive alert', () => {
        const { container } = render(<MapSaveStatus saveFailed onRetry={() => {}} />);
        const strip = container.querySelector('.map-toast');
        expect(strip).toBeTruthy();
        expect(strip).toHaveClass('map-toast-sticky', 'map-save-status');
        expect(strip).toHaveAttribute('role', 'alert');
        // Raw transport strings ("Failed to fetch") never render as strip copy.
        expect(strip).toHaveTextContent(SAVE_FAILED_COPY);
        expect(strip.textContent).not.toMatch(/Failed to fetch/i);
    });

    it('the Retry control invokes the loader chokepoint exactly once per press', () => {
        const onRetry = vi.fn();
        const { container } = render(<MapSaveStatus saveFailed onRetry={onRetry} />);
        const retry = container.querySelector('button.map-save-status-retry');
        expect(retry).toBeTruthy();
        expect(retry).toHaveAttribute('aria-label', 'Retry saving the map now');
        fireEvent.click(retry);
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    // 4xx fail-fast (backlog 2026-12-05 run BA): a deterministic validator
    // refusal never re-knocks the ladder, so the strip must say WHY — the
    // loader hands over the server's own refusal copy naming the rejected
    // fields. Without a copy (transient leg) the generic law still prints.
    it('a named failureCopy replaces the generic copy with the server refusal reason', () => {
        const refusal = 'Map save rejected: unknown map field(s): bogusField — a map document may only carry known fields.';
        const { container } = render(
            <MapSaveStatus saveFailed failureCopy={refusal} onRetry={() => {}} />
        );
        const strip = container.querySelector('.map-save-status');
        expect(strip).toHaveTextContent('unknown map field(s): bogusField');
        expect(strip.textContent).not.toContain(SAVE_FAILED_COPY);
    });

    it('an unnamed failure still shows the shared generic transient copy', () => {
        const { container } = render(
            <MapSaveStatus saveFailed failureCopy={null} onRetry={() => {}} />
        );
        expect(container.querySelector('.map-save-status')).toHaveTextContent(SAVE_FAILED_COPY);
    });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// MapNoticeToast presentational pins (backlog map-fresh-fallback-silent): the
// indoor rejected-load notice renders in the shared .map-toast slot as a
// polite live region naming the dead map; a null message renders nothing
// (success/create lanes stay invisible). Sticky lane (backlog 2026-11-03 CN):
// OA enforcement advisories are sticky-until-dismiss and carry a visible ×
// control wired to onDismiss; the × label is the producer-neutral
// "Dismiss notice" on BOTH aria-label and title (backlog 2027-01-01 cycle 17
// — the sticky slot also carries encounter-start/deploy refusals, so the old
// enforcement-only string is pinned GONE). Loader-lane selection is owned by
// hooks/useMapLoader.rejected-load.test.js.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MapNoticeToast from './MapNoticeToast.jsx';
import { buildMapLoadRejectedNotice } from '../../services/maps/mapLoadNotice.js';

const OA_ADVISORY = 'DraconicDragon reacts — Winged Kobold left their reach. Reaction spent; Resolve the Opportunity Attack on DraconicDragon\'s sheet.';

describe('MapNoticeToast', () => {
    it('renders nothing when there is no message', () => {
        const { container } = render(<MapNoticeToast message={null} />);
        expect(container.firstChild).toBeNull();
    });

    it('non-sticky notice renders the message in the polite live-region slot with no dismiss control', () => {
        const { container } = render(
            <MapNoticeToast message={buildMapLoadRejectedNotice('qa-room-dead')} sticky={false} onDismiss={() => {}} />
        );
        const toast = container.querySelector('.map-toast');
        expect(toast).toBeTruthy();
        expect(toast).toHaveAttribute('role', 'status');
        expect(toast).toHaveTextContent('Could not load "qa-room-dead" — opened a fresh copy');
        expect(container.querySelector('.fa-triangle-exclamation')).toBeTruthy();
        // Timer lane stays untouched even when a dismiss handler is provided.
        expect(container.querySelector('.map-toast-sticky')).toBeNull();
        expect(container.querySelector('.map-toast-dismiss')).toBeNull();
    });

    it('sticky enforcement notice adds a visible dismiss × wired to onDismiss', () => {
        const onDismiss = vi.fn();
        const { container } = render(<MapNoticeToast message={OA_ADVISORY} sticky onDismiss={onDismiss} />);
        const toast = container.querySelector('.map-toast');
        expect(toast).toBeTruthy();
        expect(toast).toHaveClass('map-toast-sticky');
        expect(toast).toHaveTextContent(OA_ADVISORY);
        const dismiss = container.querySelector('button.map-toast-dismiss');
        expect(dismiss).toBeTruthy();
        expect(dismiss.querySelector('.fa-xmark')).toBeTruthy();
        fireEvent.click(dismiss);
        expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('sticky dismiss × carries the producer-neutral "Dismiss notice" label on BOTH aria-label and title — the enforcement-only label is gone', () => {
        // Backlog 2027-01-01 cycle 17: the sticky slot also carries
        // encounter-start and deploy refusals (useEncounterTokenActions /
        // useMapDrops producers), which are not enforcement notices — the
        // label must not name a producer the toast does not carry. The old
        // enforcement-only label is pinned GONE by exact-equality on both
        // attributes + the word "enforcement" absent from the button markup.
        const { container } = render(<MapNoticeToast message={OA_ADVISORY} sticky onDismiss={() => {}} />);
        const dismiss = container.querySelector('button.map-toast-dismiss');
        expect(dismiss).toBeTruthy();
        expect(dismiss).toHaveAttribute('aria-label', 'Dismiss notice');
        expect(dismiss).toHaveAttribute('title', 'Dismiss notice');
        expect(dismiss.outerHTML).not.toContain('enforcement');
    });
});
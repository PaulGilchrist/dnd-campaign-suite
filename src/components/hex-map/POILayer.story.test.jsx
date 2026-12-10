// @maintained-by-ai
// POILayer story-weave click routing (map-campaign-weave §2) — the zero-
// regression contract: UNBOUND POIs keep today's click semantics byte-for-
// byte (enterable → Enter, else inert drag area), BOUND POIs route their
// click to the read-only popover (the enter lane moves INSIDE the card for
// bound+enterable POIs), and the big-picture label gate lifts for bound POIs
// only. Sibling suites own the sprite/tier faces (POILayer.test.jsx) and the
// enter-click lane (POILayer.enter-click.test.jsx).
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import POILayer from './POILayer.jsx';

const UNBOUND = { id: 'poi-u', type: 'camp', label: 'Camp', col: 4, row: 4, visible: true };
const BOUND = { id: 'poi-b', type: 'settlement', label: 'Ironhaven', col: 6, row: 4, visible: true, settlementId: 'Ironhaven' };

const boundIds = new Set(['poi-b']);

// The enterable fixture: linked + valid target + party ADJACENT (the
// isEnterable law — party at col 7 row 4 sits one hex from col 6).
const ENTERABLE_UNBOUND = { ...UNBOUND, id: 'poi-e', col: 6, row: 4, linkedMap: 'cave' };
const ENTERABLE_BOUND = { ...BOUND, col: 6, row: 4, linkedMap: 'cave' };

const renderLayer = (pois, props = {}) => {
    const handlers = {
        onPoiPointerDown: vi.fn(),
        onPoiContextMenu: vi.fn(),
        onPoiEnter: vi.fn(),
        onPoiActivate: vi.fn(),
        ...props,
    };
    const result = render(
        <svg width="600" height="600">
            <POILayer
                pois={pois}
                zoom={2}
                isLocalhost
                partyPosition={{ col: 7, row: 4 }}
                validLinkedMaps={new Set(['cave'])}
                boundPoiIds={boundIds}
                {...handlers}
            />
        </svg>,
    );
    return { ...result, handlers };
};

// The hit-area rect — every click fixture renders ONE POI, so the layer's
// first (and only) `.placed-hit-area` rect is that POI's (the enterable
// variant is the 56-tall rect, the drag-area variant 36×36; both are the
// group's only hit rect).
const hitRect = (container) => container.querySelector('rect.placed-hit-area');

describe('POILayer — bound-POI click routing', () => {
    it('an UNBOUND non-enterable POI keeps the dead drag-area click (no activate, no enter)', () => {
        const { container, handlers } = renderLayer([UNBOUND]);
        fireEvent.click(hitRect(container));

        expect(handlers.onPoiActivate).not.toHaveBeenCalled();
        expect(handlers.onPoiEnter).not.toHaveBeenCalled();
    });

    it('a BOUND non-enterable POI routes its click to the popover', () => {
        const { container, handlers } = renderLayer([BOUND]);
        fireEvent.click(hitRect(container));

        expect(handlers.onPoiActivate).toHaveBeenCalledTimes(1);
        expect(handlers.onPoiActivate.mock.calls[0][0].id).toBe('poi-b');
        expect(handlers.onPoiEnter).not.toHaveBeenCalled();
    });

    it('an UNBOUND enterable POI keeps the Enter lane (today\'s behavior, byte-for-byte)', () => {
        const { container, handlers } = renderLayer([ENTERABLE_UNBOUND]);
        fireEvent.click(hitRect(container));

        expect(handlers.onPoiEnter).toHaveBeenCalledTimes(1);
        expect(handlers.onPoiActivate).not.toHaveBeenCalled();
    });

    it('a BOUND enterable POI opens the popover — the Enter lane rides INSIDE the card', () => {
        const { container, handlers } = renderLayer([ENTERABLE_BOUND]);
        fireEvent.click(hitRect(container));

        expect(handlers.onPoiActivate).toHaveBeenCalledTimes(1);
        expect(handlers.onPoiEnter).not.toHaveBeenCalled();
    });

    it('no boundPoiIds prop at all = today\'s world (every click routes the legacy way)', () => {
        const { container, handlers } = renderLayer([BOUND], { boundPoiIds: null });
        fireEvent.click(hitRect(container));

        expect(handlers.onPoiActivate).not.toHaveBeenCalled();
        expect(handlers.onPoiEnter).not.toHaveBeenCalled();
    });
});

describe('POILayer — big-picture label gate (bound POIs only)', () => {
    const labels = (container) => [...container.querySelectorAll('text.poi-label')].map(t => t.textContent);

    it('below the minor-label zoom: unbound labels hide, bound labels hide too (gate off)', () => {
        const { container } = renderLayer([UNBOUND, BOUND], { zoom: 1, boundPoiIds: boundIds });
        expect(labels(container)).not.toContain('Camp');
        expect(labels(container)).not.toContain('Ironhaven');
    });

    it('big-picture mode lifts the gate for the BOUND label only', () => {
        const { container } = renderLayer([UNBOUND, BOUND], { zoom: 1, boundPoiIds: boundIds, bigPicture: true });
        const shown = labels(container);
        expect(shown).toContain('Ironhaven');
        expect(shown).not.toContain('Camp');
    });

    it('at/above the gate both labels render without big-picture (the Phase-1 law stands)', () => {
        const { container } = renderLayer([UNBOUND, BOUND], { zoom: 2 });
        const shown = labels(container);
        expect(shown).toContain('Camp');
        expect(shown).toContain('Ironhaven');
    });
});
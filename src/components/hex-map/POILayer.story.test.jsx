// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// POILayer story-weave click routing (map-campaign-weave §2) — the zero-
// regression contract: UNBOUND POIs keep today's click semantics byte-for-
// byte (enterable → Enter, else inert drag area), BOUND POIs route their
// click to the read-only popover (the enter lane moves INSIDE the card for
// bound+enterable POIs), and the big-picture label gate lifts for bound POIs
// only. Sibling suites own the sprite/tier faces (POILayer.test.jsx), the
// enter-click/pointer-capture lane (POILayer.enter-click.test.jsx), and the
// at/above-zoom label gate (POILayer.label-zoom.test.jsx).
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
    // The 2×2 routing matrix: binding (set membership) × enterability.
    it.each([
        { name: 'an UNBOUND non-enterable POI keeps the dead drag-area click', poi: UNBOUND, enter: 0, activate: 0 },
        { name: 'a BOUND non-enterable POI routes its click to the popover', poi: BOUND, enter: 0, activate: 1 },
        { name: "an UNBOUND enterable POI keeps the Enter lane (today's behavior)", poi: ENTERABLE_UNBOUND, enter: 1, activate: 0 },
        { name: 'a BOUND enterable POI opens the popover — the Enter lane rides INSIDE the card', poi: ENTERABLE_BOUND, enter: 0, activate: 1 },
    ])('$name', ({ poi, enter, activate }) => {
        const { container, handlers } = renderLayer([poi]);
        fireEvent.click(hitRect(container));

        expect(handlers.onPoiEnter).toHaveBeenCalledTimes(enter);
        expect(handlers.onPoiActivate).toHaveBeenCalledTimes(activate);
        if (enter) expect(handlers.onPoiEnter).toHaveBeenCalledWith(expect.objectContaining({ id: poi.id }));
        if (activate) expect(handlers.onPoiActivate).toHaveBeenCalledWith(expect.objectContaining({ id: poi.id }));
    });

    it('binding is set-driven: a settlementId field with no boundPoiIds set keeps the legacy dead click', () => {
        const { container, handlers } = renderLayer([BOUND], { boundPoiIds: null });
        fireEvent.click(hitRect(container));

        expect(handlers.onPoiActivate).not.toHaveBeenCalled();
        expect(handlers.onPoiEnter).not.toHaveBeenCalled();
    });
});

describe('POILayer — big-picture label gate (bound POIs only)', () => {
    const labels = (container) => [...container.querySelectorAll('text.poi-label')].map(t => t.textContent);

    it('below the minor-label zoom with big-picture off, bound labels stay gated too', () => {
        const { container } = renderLayer([UNBOUND, BOUND], { zoom: 1 });
        expect(labels(container)).toEqual([]);
    });

    it('big-picture mode lifts the gate for the BOUND label only', () => {
        const { container } = renderLayer([UNBOUND, BOUND], { zoom: 1, bigPicture: true });
        expect(labels(container)).toEqual(['Ironhaven']);
    });
});
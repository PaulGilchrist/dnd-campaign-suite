// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:27:10
// Regression (bug-unregistered-placeditem-type-invisible-ghost): placedItems
// rows whose `type` the app does not know (the map API and AI-Dress `add
// item` ops accept ANY non-empty string) fell through PlacedItems.jsx's
// fixed whitelist and rendered ZERO DOM — no sprite, no `<use>` fallback,
// no hit area. The rows persisted but could never be selected, moved,
// hidden or deleted from the map UI. The dispatcher now ends with a ghost
// pass drawing every unknown row through this shared "?" placeholder
// (mounted in Map.jsx <defs> as #generic-prop) plus the normal hit area.
//
// This file owns the ghost-lane component contract: the placeholder art,
// the live hit area, and the shared hidden-dim applied to the `<use>`
// element (delegated by PlacedItems-hidden-vs-fog). 2026-12-28 trim —
// dropped as duplicates of stronger sibling coverage: the 'token'-type
// case (same ghost path, different string), the fogged-ghost case (fog
// culls in the shared isVisible gate before any art branch — pinned for
// barrel/chest/npc/door by PlacedItems-fog), and the empty-list case
// (verbatim in PlacedItems.test.jsx). Renamed-ghost title law is pinned
// here because PlacedItems.names delegates it; mounted-board lane stays
// with Map.unknown-item.test.

import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import PlacedItems, { baseProps, mockHandleItemPointerDown } from './PlacedItems.test-utils';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';

const renderItems = (items, over = {}) =>
    render(<PlacedItems {...baseProps} {...over} placedItems={items} />);

// Live-shape ghost row exactly as the POST/AI-Dress lanes persist it: an
// invented type, no name, no rotation.
const ghost = (over) => ({
    id: 'cv-legacy', type: 'cauldron', gridX: 3, gridY: 3, visible: true, ...over,
});

// Mock grid centers are x*50+25 / y*50+25; ghosts are cell-sized (36×36),
// non-rotatable, so the icon box anchors at cx-18 = 157 / cy-18 = 157.
describe('PlacedItems — unregistered-type ghost lane', () => {
    beforeEach(() => {
        baseProps.setSelectedItem.mockClear();
        mockHandleItemPointerDown.mockClear();
    });

    it('renders a cell-placed placeholder with a type title, and its hit area arms select + drag', () => {
        const { container, getByTitle } = renderItems([ghost()]);
        const g = getByTitle('cauldron (3,3)');
        expect(g).toHaveClass('placed-item');
        const use = g.querySelector('use[href="#generic-prop"]');
        expect(use).toBeInTheDocument();
        expect(use).toHaveAttribute('x', '157');
        expect(use).toHaveAttribute('y', '157');
        // No phantom sprite lane for an unknown type.
        expect(g.querySelector('image')).toBeNull();

        // The regression's "could never be selected, moved" half: the ghost
        // row must carry a LIVE hit area wired to the real callbacks.
        const rect = container.querySelector('g.placed-item .item-hit-area');
        expect(rect).toBeInTheDocument();
        fireEvent(rect, new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        expect(baseProps.setSelectedItem).toHaveBeenCalledTimes(1);
        expect(baseProps.setSelectedItem).toHaveBeenCalledWith({ id: 'cv-legacy', gridX: 3, gridY: 3 });
        fireEvent.pointerDown(rect);
        expect(mockHandleItemPointerDown).toHaveBeenCalledWith(expect.anything(), 'cv-legacy');
    });

    it('a renamed ghost titles by its plain name (shared placedItemLabel law)', () => {
        const { getByTitle } = renderItems([ghost({ name: 'Bubbas Cauldron' })]);
        expect(getByTitle('Bubbas Cauldron')).toBeInTheDocument();
    });

    it('a hidden ghost dims to the shared GM-hidden value', () => {
        const { container } = renderItems([ghost({ visible: false })]);
        expect(container.querySelector('use[href="#generic-prop"]'))
            .toHaveAttribute('opacity', String(HIDDEN_MARKER_OPACITY));
    });

    it('registered rows keep their own art — the ghost pass adds exactly one placeholder', () => {
        const { container } = renderItems([
            { id: 'a', type: 'barrel', gridX: 1, gridY: 1, visible: true },
            ghost(),
        ]);
        // Registered lane renders its sprite (guards against a vacuous pass).
        expect(container.querySelector('image[href="/images/items/barrel.png"]')).toBeInTheDocument();
        // Only the ghost earns a placeholder; registered rows are never
        // double-drawn or swallowed by the ghost pass.
        expect(container.querySelectorAll('use[href="#generic-prop"]')).toHaveLength(1);
        expect(container.querySelectorAll('g.placed-item')).toHaveLength(2);
    });
});

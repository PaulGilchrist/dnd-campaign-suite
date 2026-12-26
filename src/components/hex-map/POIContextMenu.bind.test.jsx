// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ─── Lane: POIContextMenu — the Bind… row (map-campaign-weave §1) ──────────
// Owned here: the GM-only door to the story-binding editor (testid
// poi-bind-control — the discoverability contract), its activation payload +
// close contract on BOTH faces (click and Enter — no sibling keyboard suite
// renders this row), the visitor silence (bindings are GM-authored map
// content), and the row-shift math (the Bind row slots between Link and
// Delete and pushes every row below it — Delete, Remove Roads — down one
// slot; poiMenuMetrics). The full option census per POI state stays owned by
// POIContextMenu.test.jsx (its fixtures never pass isLocalhost/onBind, so the
// pre-weave census is untouched by design).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import POIContextMenu from './POIContextMenu.jsx';

const BASE_POI = { id: 'poi-1', type: 'settlement', col: 2, row: 2, label: 'Ironhaven', visible: true, linkedMap: null };
const ROADS = [{ fromPoiId: 'poi-1', toPoiId: 'poi-2' }];

const defaultProps = () => ({
    selectedPoi: { id: 'poi-1', col: 2, row: 2 },
    pois: [BASE_POI],
    onToggleVisibility: vi.fn(),
    onDelete: vi.fn(),
    onRename: vi.fn(),
    onLinkMap: vi.fn(),
    onUnlinkMap: vi.fn(),
    onRemoveRoads: vi.fn(),
    setShowRename: vi.fn(),
    onClose: vi.fn(),
    linkMapsByKind: { indoor: [], settlement: [] },
    viewPortBounds: null,
    roads: [],
});

const renderMenu = (props = {}) => render(<POIContextMenu {...defaultProps()} {...props} />);

// Baseline y of a menu row by label prefix — the menu's observable geometry
// (SVG rows never overlap; spacing IS the layout contract).
const rowY = (label) => Number(
    screen.getAllByRole('menuitem')
        .find((el) => el.textContent.trim().startsWith(label))
        .querySelector('text')
        .getAttribute('y')
);

describe('POIContextMenu — Bind… row (GM only)', () => {
    it('renders the poi-bind-control row for the GM and fires onBind + close exactly once on activation', () => {
        const onBind = vi.fn();
        const onClose = vi.fn();
        renderMenu({ isLocalhost: true, onBind, onClose });

        const row = screen.getByTestId('poi-bind-control');
        expect(row).toBeInTheDocument();
        expect(row.textContent.trim()).toBe('Bind…');

        fireEvent.click(row.querySelector('text'));
        expect(onBind).toHaveBeenCalledWith('poi-1');
        expect(onBind).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('the row is keyboard-activatable like every menu option (Enter fires the same payload + close as the click)', () => {
        const onBind = vi.fn();
        const onClose = vi.fn();
        renderMenu({ isLocalhost: true, onBind, onClose });

        fireEvent.keyDown(screen.getByTestId('poi-bind-control'), { key: 'Enter' });
        expect(onBind).toHaveBeenCalledWith('poi-1');
        expect(onBind).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('a visitor menu never offers it (isLocalhost false, or no onBind handler)', () => {
        const { unmount } = renderMenu({ isLocalhost: false, onBind: vi.fn() });
        // Guard: the menu itself renders — the Bind row alone is withheld,
        // not the whole menu failing to mount (a bare null-check would pass).
        expect(screen.getByRole('menu')).toBeInTheDocument();
        expect(screen.queryByTestId('poi-bind-control')).not.toBeInTheDocument();
        unmount();

        renderMenu({ isLocalhost: true }); // GM flag but no handler wired
        expect(screen.getByRole('menu')).toBeInTheDocument();
        expect(screen.queryByTestId('poi-bind-control')).not.toBeInTheDocument();
    });

    it('the Bind row slots between Link and Delete, pushing every row below down exactly one slot (22px)', () => {
        const gm = renderMenu({ isLocalhost: true, onBind: vi.fn(), roads: ROADS });
        // Link → Bind → Delete → Remove Roads: one 22px slot per step, so
        // the Bind row overlaps neither its neighbour above nor below.
        const bindY = Number(screen.getByTestId('poi-bind-control').querySelector('text').getAttribute('y'));
        expect(bindY - rowY('Link to Map')).toBe(22);
        expect(rowY('Delete') - bindY).toBe(22);
        expect(rowY('Remove Roads') - rowY('Delete')).toBe(22);
        gm.unmount();

        renderMenu({ roads: ROADS }); // the visitor menu keeps the pre-weave geometry
        expect(rowY('Delete') - rowY('Link to Map')).toBe(22);
        expect(rowY('Remove Roads') - rowY('Delete')).toBe(22);
    });
});
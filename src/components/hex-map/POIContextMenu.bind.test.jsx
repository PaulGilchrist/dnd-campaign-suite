// @maintained-by-ai
// ─── Lane: POIContextMenu — the Bind… row (map-campaign-weave §1) ──────────
// Owned here: the GM-only door to the story-binding editor (testid
// poi-bind-control — the discoverability contract), its activation payload +
// close contract, the visitor silence (bindings are GM-authored map content),
// and the row-shift math (the Bind row pushes Delete/Remove-Roads down one
// slot — poiMenuMetrics). The full option census per POI state stays owned by
// POIContextMenu.test.jsx (its fixtures never pass isLocalhost/onBind, so the
// pre-weave census is untouched by design).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import POIContextMenu from './POIContextMenu.jsx';

const BASE_POI = { id: 'poi-1', type: 'settlement', col: 2, row: 2, label: 'Ironhaven', visible: true, linkedMap: null };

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
    indoorMaps: [],
    viewPortBounds: null,
    roads: [],
});

const renderMenu = (props = {}) => render(<POIContextMenu {...defaultProps()} {...props} />);

const rowTextY = (el) => Number(el.querySelector('text').getAttribute('y'));

describe('POIContextMenu — Bind… row (GM only)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders the poi-bind-control row for the GM and fires onBind + close on activation', () => {
        const onBind = vi.fn();
        const onClose = vi.fn();
        renderMenu({ isLocalhost: true, onBind, onClose });

        const row = screen.getByTestId('poi-bind-control');
        expect(row).toBeInTheDocument();
        expect(row.textContent.trim()).toBe('Bind…');

        fireEvent.click(row.querySelector('text'));
        expect(onBind).toHaveBeenCalledWith('poi-1');
        expect(onClose).toHaveBeenCalled();
    });

    it('the row is keyboard-activatable like every menu option (Enter)', () => {
        const onBind = vi.fn();
        renderMenu({ isLocalhost: true, onBind });

        fireEvent.keyDown(screen.getByTestId('poi-bind-control'), { key: 'Enter' });
        expect(onBind).toHaveBeenCalledWith('poi-1');
    });

    it('a visitor menu never offers it (isLocalhost false, or no onBind handler)', () => {
        const { unmount } = renderMenu({ isLocalhost: false, onBind: vi.fn() });
        expect(screen.queryByTestId('poi-bind-control')).not.toBeInTheDocument();
        unmount();

        renderMenu({ isLocalhost: true }); // GM flag but no handler wired
        expect(screen.queryByTestId('poi-bind-control')).not.toBeInTheDocument();
    });

    it('the Bind row shifts the rows below it down exactly one slot (22px)', () => {
        const gm = renderMenu({ isLocalhost: true, onBind: vi.fn() });
        const bindY = rowTextY(screen.getByTestId('poi-bind-control'));
        const deleteRow = screen.getAllByRole('menuitem').find(el => el.textContent.trim() === 'Delete');
        expect(rowTextY(deleteRow) - bindY).toBe(22);
        gm.unmount();

        renderMenu(); // the visitor menu keeps the pre-weave geometry
        const legacyDelete = screen.getAllByRole('menuitem').find(el => el.textContent.trim() === 'Delete');
        const legacyLink = screen.getAllByRole('menuitem').find(el => /Link to Map/.test(el.textContent));
        expect(rowTextY(legacyDelete) - rowTextY(legacyLink)).toBe(22);
    });
});
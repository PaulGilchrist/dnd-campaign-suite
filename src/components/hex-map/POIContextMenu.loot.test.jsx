// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28
// ─── Lane: POIContextMenu — the "Chest contents" row (story-campaign-commands WS3) ───
// Owned here: the GM-only outdoor door to the loot editor (testid
// poi-loot-control), its activation payload + close contract, the visitor
// silence (the `loot` row is GM-authored map content), and the row-shift math
// (the row slots after Bind… and pushes Delete / Remove Roads down one slot;
// poiMenuMetrics). The full option census per POI state stays owned by
// POIContextMenu.test.jsx (its fixtures never pass isLocalhost/handlers, so the
// pre-weave census is untouched by design); the Bind… row's own lane stays
// owned by POIContextMenu.bind.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import POIContextMenu from './POIContextMenu.jsx';

const BASE_POI = { id: 'poi-1', type: 'ruins', col: 2, row: 2, label: 'Sunken Ruins', visible: true, linkedMap: null };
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

// Baseline y of a menu row by label — the menu's observable geometry (SVG rows
// never overlap; spacing IS the layout contract).
const rowY = (label) => Number(
    screen.getAllByRole('menuitem')
        .find((el) => el.textContent.trim().startsWith(label))
        .querySelector('text')
        .getAttribute('y')
);

describe('POIContextMenu — Chest contents row (GM only)', () => {
    it('renders the poi-loot-control row for the GM and fires onLootChestContents + close exactly once', () => {
        const onLootChestContents = vi.fn();
        const onClose = vi.fn();
        renderMenu({ isLocalhost: true, onBind: vi.fn(), onLootChestContents, onClose });

        const row = screen.getByTestId('poi-loot-control');
        expect(row).toBeInTheDocument();
        expect(row.textContent.trim()).toBe('Chest contents');

        fireEvent.click(row.querySelector('text'));
        expect(onLootChestContents).toHaveBeenCalledWith('poi-1');
        expect(onLootChestContents).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('Enter activates the row the same as a click (keyboard rove tier)', () => {
        const onLootChestContents = vi.fn();
        renderMenu({ isLocalhost: true, onBind: vi.fn(), onLootChestContents });
        const row = screen.getByTestId('poi-loot-control');
        fireEvent.keyDown(row, { key: 'Enter' });
        expect(onLootChestContents).toHaveBeenCalledWith('poi-1');
    });

    it('a visitor menu never offers it (isLocalhost false, or no handler wired)', () => {
        const { unmount } = renderMenu({ isLocalhost: false, onBind: vi.fn(), onLootChestContents: vi.fn() });
        expect(screen.queryByTestId('poi-loot-control')).not.toBeInTheDocument();
        unmount();

        const noHandler = renderMenu({ isLocalhost: true });
        expect(screen.queryByTestId('poi-loot-control')).not.toBeInTheDocument();
        noHandler.unmount();
    });

    it('slots after Bind… and pushes Delete (and Remove Roads) down one pitch', () => {
        renderMenu({ isLocalhost: true, onBind: vi.fn(), onLootChestContents: vi.fn(), roads: ROADS });
        // Hide · Rename · Link · Bind · Chest contents · Delete · Remove Roads:
        // one 22px slot per step (the bind lane's delta law — y attributes carry
        // the menu origin, so consecutive rows are the contract, not absolutes).
        const bindY = rowY('Bind…');
        expect(rowY('Chest contents') - bindY).toBe(22);
        expect(rowY('Delete') - rowY('Chest contents')).toBe(22);
        expect(rowY('Remove Roads') - rowY('Delete')).toBe(22);
    });

    it('without the loot row the pre-WEAVE geometry is byte-identical (Bind only)', () => {
        renderMenu({ isLocalhost: true, onBind: vi.fn(), roads: ROADS });
        const bindY = rowY('Bind…');
        expect(rowY('Delete') - bindY).toBe(22);
        expect(rowY('Remove Roads') - rowY('Delete')).toBe(22);
        expect(screen.queryByTestId('poi-loot-control')).not.toBeInTheDocument();
    });
});

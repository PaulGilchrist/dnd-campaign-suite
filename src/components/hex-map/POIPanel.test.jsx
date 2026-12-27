// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:46:40
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import POIPanel from './POIPanel.jsx';
import { POI_TYPES } from '../../config/outdoorConfig.js';

function createDataTransfer() {
    const data = {};
    return {
        data,
        setData: vi.fn((format, value) => {
            data[format] = value;
        }),
        setDragImage: vi.fn(),
    };
}

function getItems() {
    return [...document.querySelectorAll('.poi-panel-item')];
}

describe('POIPanel', () => {
    let onClose;

    beforeEach(() => {
        onClose = vi.fn();
    });

    function renderPanel() {
        return render(<POIPanel onClose={onClose} />);
    }

    it('renders every POI type by name, in exact POI_TYPES order, each draggable', () => {
        renderPanel();
        const items = getItems();
        expect(items).toHaveLength(POI_TYPES.length);
        expect(items.map(item => item.querySelector('span').textContent))
            .toEqual(POI_TYPES.map(poiType => poiType.name));
        for (const item of items) {
            expect(item).toHaveAttribute('draggable', 'true');
        }
    });

    it('calls onClose exactly once when the close button is clicked', () => {
        renderPanel();
        fireEvent.click(screen.getByRole('button'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('each item dragStart carries exactly its type id as text/plain and sets a centered ghost copy of its icon', () => {
        renderPanel();

        getItems().forEach((item, index) => {
            const dataTransfer = createDataTransfer();
            fireEvent.dragStart(item, { dataTransfer });

            // The drag carries exactly one payload: this item's type id, no other formats.
            expect(dataTransfer.data).toEqual({ 'text/plain': POI_TYPES[index].id });

            // The drag ghost is a full copy of the item's own icon, anchored at its center.
            const [ghost, ghostX, ghostY] = dataTransfer.setDragImage.mock.calls[0];
            const ghostSvg = ghost.querySelector('svg');
            expect(ghostSvg).not.toBeNull();
            expect(ghostSvg.innerHTML).toBe(item.querySelector('svg').innerHTML);
            expect(ghostX).toBe(Number(ghostSvg.getAttribute('width')) / 2);
            expect(ghostY).toBe(Number(ghostSvg.getAttribute('height')) / 2);
        });
    });
});
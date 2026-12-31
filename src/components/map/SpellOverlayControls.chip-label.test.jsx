// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Locks the zone-distinctive chip identity (backlog 2026-11-08 EQ): with 2+
// active zones every chip must name WHICH zone it belongs to via its origin
// cell — "Sphere (12,8)", not the bare shape name — on its visible label,
// tooltip, and remove-button accessible name, and each × must delete exactly
// its own chip's zone id. Siblings cover the rest of the chip contract:
// mixed-shape labels, first-chip → id binding, and Clear-All wiring in
// SpellOverlayControls.test.jsx; same-face mounting in the 3D tier in
// Map3D/Map3D.overlay-controls.test.jsx. Unique here: same-SHAPE /
// different-cell chips (every other fixture pairs distinct shapes) pinned in
// the 2D panel's own label/tooltip/remove-name surfaces.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SpellOverlayControls from './SpellOverlayControls.jsx';
import { OverlayShape } from '../../models/SpellOverlay.js';

const sphereAt = (id, x, y) => ({
    id,
    shape: OverlayShape.SPHERE,
    startGridX: x,
    startGridY: y,
    radiusFt: 20,
    heightFt: 0,
    color: 'rgba(255,80,60,0.07)',
    mapName: 'test-map',
});

const TWO_SAME_SHAPE_ZONES = [sphereAt('o1', 12, 8), sphereAt('o2', 3, 4)];

describe('SpellOverlayControls chip labels', () => {
    it('same-shape zones at different cells: chips stay distinct in label, tooltip, and remove name — and each × removes exactly its own zone id', () => {
        const onRemoveOverlay = vi.fn();
        const { container } = render(<SpellOverlayControls
            selectedShape={OverlayShape.SPHERE}
            setSelectedShape={vi.fn()}
            shapeParams={{}}
            setShapeParams={vi.fn()}
            overlays={TWO_SAME_SHAPE_ZONES}
            onRemoveOverlay={onRemoveOverlay}
            onClearAll={vi.fn()}
            onCancelMode={vi.fn()}
            isActive={false}
        />);
        const chips = Array.from(container.querySelectorAll('.spell-overlay-item'));
        // Two same-shape chips at different cells must be observably distinct
        // everywhere the zone is identified — the whole point of the fix.
        expect(chips.map((c) => c.querySelector('span').textContent))
            .toEqual(['Sphere (12,8)', 'Sphere (3,4)']);
        expect(chips.map((c) => c.getAttribute('title')))
            .toEqual(['Sphere (12,8)', 'Sphere (3,4)']);
        expect(chips.map((c) => c.querySelector('button').getAttribute('aria-label')))
            .toEqual(['Remove overlay at (12,8)', 'Remove overlay at (3,4)']);
        // Each × is bound to its own chip's id: the second chip deletes o2
        // and nothing else fires (the sibling file pins the first chip).
        fireEvent.click(chips[1].querySelector('button'));
        expect(onRemoveOverlay).toHaveBeenCalledTimes(1);
        expect(onRemoveOverlay).toHaveBeenCalledWith('o2');
    });
});

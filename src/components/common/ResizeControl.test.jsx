// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:36:24
// ResizeControl.test.jsx — the toolbar button's door wiring (plan
// .opencode/plans/map-resize.md). The modal's form faces are pinned in
// ResizeMapModal.test.jsx and the pure resize math in mapResize.test.js; this
// file pins the door itself: the press mounts the modal carrying the host's
// map identity (observed through the modal's own live preview line) and Cancel
// unmounts it again. The locked-map gate (atlas-carved docs get NO door at
// all, the Regenerate doctrine) is pinned end-to-end in
// hex-map/HexMapToolbar.test.jsx — do NOT re-add a unit duplicate here.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ResizeControl from './ResizeControl.jsx';

const BASE = {
    campaignName: 'test-campaign',
    mapName: 'test-map',
    mapType: 'outdoor',
    gridSize: 30,
    hexCols: 26,
    onResized: vi.fn(),
};

describe('ResizeControl', () => {
    it('renders the Resize door for an ordinary map; the press opens the modal with the map identity and Cancel closes it again', () => {
        render(<ResizeControl {...BASE} />);
        const button = screen.getByRole('button', { name: 'Resize map' });
        // The toolbar census law: the door's tooltip and accessible name match.
        expect(button).toHaveAttribute('title', 'Resize map');
        expect(button).toHaveAttribute('aria-label', 'Resize map');
        // The modal is not mounted until the press.
        expect(screen.queryByRole('dialog')).toBeNull();

        fireEvent.click(button);

        // The door opens the modal carrying the host's map identity: the live
        // preview line can only render "26×30 → 36×40 hexes" from
        // mapType='outdoor', gridSize=30 and hexCols=26 — the prop
        // pass-through is observed through the modal's own face, not mocked.
        expect(screen.getByRole('dialog', { name: 'Resize map' })).toBeInTheDocument();
        expect(screen.getByText(/26×30 → 36×40 hexes/)).toBeInTheDocument();

        // Cancel routes to the door's onClose — the modal unmounts.
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});

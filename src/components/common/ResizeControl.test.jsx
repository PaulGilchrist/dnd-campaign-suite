// ResizeControl.test.jsx — the toolbar button's gating + open wiring (plan
// .opencode/plans/map-resize.md). The modal's form faces are pinned in
// ResizeMapModal.test.jsx; this file pins the door itself: the button renders
// for an ordinary map, an atlas-locked map (carved Faerûn section / published
// overview — `worldAtlas` stamp) gets NO door at all (render-only-when-
// applicable, the Regenerate doctrine), and the press opens the modal.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ResizeControl from './ResizeControl.jsx';

const { mapsServiceMocks } = vi.hoisted(() => ({
    mapsServiceMocks: {
        resizeMap: vi.fn().mockResolvedValue({ message: 'ok', gridSize: 40 }),
    },
}));
vi.mock('../../services/maps/mapsService.js', () => mapsServiceMocks);

const BASE = {
    campaignName: 'test-campaign',
    mapName: 'test-map',
    mapType: 'outdoor',
    gridSize: 30,
    hexCols: 26,
    onResized: vi.fn(),
};

describe('ResizeControl', () => {
    it('renders the Resize door for an ordinary map and opens the modal on press', () => {
        render(<ResizeControl {...BASE} />);
        const button = screen.getByRole('button', { name: 'Resize map' });
        expect(button).toBeInTheDocument();
        // The modal is not mounted until the press.
        expect(screen.queryByText('Resize Map')).not.toBeInTheDocument();
        fireEvent.click(button);
        expect(screen.getByText('Resize Map')).toBeInTheDocument();
    });

    it('renders NO door for an atlas-locked (carved) map', () => {
        render(<ResizeControl {...BASE} locked />);
        expect(screen.queryByRole('button', { name: 'Resize map' })).toBeNull();
        expect(screen.queryByText('Resize Map')).not.toBeInTheDocument();
    });

    it('mirrors its title into the aria-label (the toolbar census law)', () => {
        render(<ResizeControl {...BASE} />);
        const button = screen.getByRole('button', { name: 'Resize map' });
        expect(button).toHaveAttribute('title', 'Resize map');
        expect(button).toHaveAttribute('aria-label', 'Resize map');
    });
});

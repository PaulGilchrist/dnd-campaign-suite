// Phase 6 flight (owner ruling 2026-12-31): the altitude author rows on the
// 2D token context menu — a display row naming the CURRENT stored altitude
// (the Light-row idiom) plus the two 5-ft step rows writing through
// handleAltitudeStep (the same setMapData autosave lane the light cycle
// rides). OWNED here: the row contract for the GM face, the visitor law
// (authoring rows are GM-only — a visitor's own-token open shows cosmetics
// ONLY, so no altitude rows), and the display row re-reading the live row
// through the players lookup. The stepper math / field law itself is pinned
// in services/maps/tokenAltitude.test.js and the hook lane in usePlacedItems'
// consumers.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PlayerContextMenu from './PlayerContextMenu.jsx';

const GRID = (n) => n * 50 + 25;

const renderMenu = (props = {}) =>
    render(
        <svg width={1200} height={800}>
            <PlayerContextMenu
                selectedPlayer={{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }}
                players={[{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt: 20 }]}
                gridCenterX={GRID}
                gridCenterY={GRID}
                handleRemovePlayer={vi.fn()}
                handleCyclePlayerLight={vi.fn()}
                handleAltitudeStep={vi.fn()}
                setSelectedPlayer={vi.fn()}
                campaignName="test-campaign"
                isLocalhost
                {...props}
            />
        </svg>
    );

describe('PlayerContextMenu — altitude author rows (Phase 6 flight)', () => {
    it('the GM face shows the current altitude and both 5-ft step rows writing through handleAltitudeStep', () => {
        const handleAltitudeStep = vi.fn();
        renderMenu({ handleAltitudeStep });
        expect(screen.getByText('Altitude: 20 ft')).toBeInTheDocument();
        const up = screen.getByTestId('menu-altitude-up');
        const down = screen.getByTestId('menu-altitude-down');
        expect(up).toHaveTextContent('Altitude +5 ft');
        expect(down).toHaveTextContent('Altitude −5 ft');
        // MenuOption's activation seam is the inner <text> (the shared keyboard
        // lane wraps it in the focusable <g>) — click the label, as a user does.
        fireEvent.click(screen.getByText('Altitude +5 ft'));
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        // The seam receives the ROW (the decision reads the live altitude +
        // fly speed off it), not the id.
        expect(handleAltitudeStep).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: 'p1' }), 1);
        expect(handleAltitudeStep).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'p1' }), -1);
    });

    it('a ground row reads 0 ft (absent altitudeFt is the ground band, not a second shape)', () => {
        renderMenu({ players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }] });
        expect(screen.getByText('Altitude: 0 ft')).toBeInTheDocument();
    });

    it('a visitor open of THEIR OWN token shows cosmetics but NO authoring rows (the phantom-authoring law)', () => {
        renderMenu({
            isLocalhost: false,
            localCharacterName: 'Aria',
            handleAltitudeStep: vi.fn(),
        });
        expect(screen.queryByTestId('menu-altitude-up')).toBeNull();
        expect(screen.queryByTestId('menu-altitude-down')).toBeNull();
        expect(screen.queryByText('Altitude: 20 ft')).toBeNull();
        // The cosmetics block still rides the visitor open (unchanged law).
        expect(screen.getByText(/Label: /)).toBeInTheDocument();
    });

    it('a visitor open of a FOREIGN token renders no menu at all (opener-less law)', () => {
        render(
            <svg width={1200} height={800}>
                <PlayerContextMenu
                    selectedPlayer={{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }}
                    players={[{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt: 20 }]}
                    gridCenterX={GRID}
                    gridCenterY={GRID}
                    handleRemovePlayer={vi.fn()}
                    handleCyclePlayerLight={vi.fn()}
                    handleAltitudeStep={vi.fn()}
                    setSelectedPlayer={vi.fn()}
                    campaignName="test-campaign"
                    isLocalhost={false}
                    localCharacterName="Gimli"
                />
            </svg>,
        );
        expect(screen.queryByTestId('menu-altitude-up')).toBeNull();
        expect(screen.queryByText('Altitude: 20 ft')).toBeNull();
    });
});

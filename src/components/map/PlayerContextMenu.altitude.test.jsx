// Phase 6 flight (owner ruling 2026-12-31): the altitude author rows on the
// 2D token context menu — a display row naming the CURRENT stored altitude
// (the Light-row idiom) plus the two 5-ft step rows writing through
// handleAltitudeStep (the same setMapData autosave lane the light cycle
// rides). OWNED here: the row contract for the GM face, the visitor law
// (authoring rows are GM-only — a visitor's own-token open shows cosmetics
// ONLY, so no altitude rows), the display row re-reading the live row
// through the players lookup, and the GROUND-BAND DISABLED FACE of the − row
// (2027-01-01 parity improve: the 3D stepper's disabled-at-ground button
// mirrored — 0 ft and absent are ONE band, activation writes NOTHING, and
// the row flips reactively when the live row reaches 0). The stepper math /
// field law itself is pinned in services/maps/tokenAltitude.test.js and the
// hook lane in usePlacedItems' consumers.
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

    // ── Ground-band DISABLED FACE (2027-01-01 parity improve) ──────────
    // The − row at the ground band is the 3D stepper's disabled-at-ground
    // button mirrored into the menu: inert (activation writes NOTHING),
    // dimmed, aria-disabled. 0 ft and absent are ONE band — the predicate
    // rides getAltitudeFt, the same reader the stepper uses.

    it('the ground band DISABLES the − row (aria-disabled + dimmed class) and activation writes NOTHING — click and keyboard', () => {
        const handleAltitudeStep = vi.fn();
        renderMenu({
            players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt: 0 }],
            handleAltitudeStep,
        });
        const down = screen.getByTestId('menu-altitude-down');
        expect(down).toHaveAttribute('aria-disabled', 'true');
        expect(down).toHaveClass('menu-option-disabled');
        expect(screen.getByText('Altitude: 0 ft')).toBeInTheDocument();
        // Pointer activation: the row carries no click handler — nothing fires.
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        // Keyboard activation: Enter/Space are consumed by the row, never
        // activated — the dead press writes nothing at either face.
        fireEvent.keyDown(down, { key: 'Enter' });
        fireEvent.keyDown(down, { key: ' ' });
        expect(handleAltitudeStep).not.toHaveBeenCalled();
    });

    it('absent altitudeFt is the ground band TOO — the − row disables identically (0 and absent are ONE band)', () => {
        const handleAltitudeStep = vi.fn();
        renderMenu({
            players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }],
            handleAltitudeStep,
        });
        const down = screen.getByTestId('menu-altitude-down');
        expect(down).toHaveAttribute('aria-disabled', 'true');
        expect(down).toHaveClass('menu-option-disabled');
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        fireEvent.keyDown(down, { key: 'Enter' });
        expect(handleAltitudeStep).not.toHaveBeenCalled();
    });

    it('at 5 ft the − row is ENABLED and steps down through handleAltitudeStep (the ground-band boundary)', () => {
        const handleAltitudeStep = vi.fn();
        renderMenu({
            players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt: 5 }],
            handleAltitudeStep,
        });
        const down = screen.getByTestId('menu-altitude-down');
        expect(down).not.toHaveAttribute('aria-disabled');
        expect(down).not.toHaveClass('menu-option-disabled');
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        expect(handleAltitudeStep).toHaveBeenCalledTimes(1);
        expect(handleAltitudeStep).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'p1', altitudeFt: 5 }), -1);
    });

    it('reactive transition: the 5 ft − press commits 0 and the SAME open menu flips the row to the disabled face (relabel-in-place, no reopen)', () => {
        const handleAltitudeStep = vi.fn();
        const selected = { id: 'p1', name: 'Aria', gridX: 1, gridY: 1 };
        const tree = (players) => (
            <svg width={1200} height={800}>
                <PlayerContextMenu
                    selectedPlayer={selected}
                    players={players}
                    gridCenterX={GRID}
                    gridCenterY={GRID}
                    handleRemovePlayer={vi.fn()}
                    handleCyclePlayerLight={vi.fn()}
                    handleAltitudeStep={handleAltitudeStep}
                    setSelectedPlayer={vi.fn()}
                    campaignName="test-campaign"
                    isLocalhost
                />
            </svg>
        );
        const { rerender } = render(tree([{ ...selected, altitudeFt: 5 }]));
        expect(screen.getByTestId('menu-altitude-down')).not.toHaveAttribute('aria-disabled');
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        expect(handleAltitudeStep).toHaveBeenCalledTimes(1);
        // The commit lane writes altitudeFt: 0 (the stepAltitude floor) and the
        // players[] doc updates — the menu STAYS open (the row re-queries below
        // would throw once unmounted) and the row flips to the disabled face.
        rerender(tree([selected]));
        const down = screen.getByTestId('menu-altitude-down');
        expect(down).toHaveAttribute('aria-disabled', 'true');
        expect(down).toHaveClass('menu-option-disabled');
        expect(screen.getByText('Altitude: 0 ft')).toBeInTheDocument();
        // The disabled face then refuses the next press too — no stored zero.
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        expect(handleAltitudeStep).toHaveBeenCalledTimes(1);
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

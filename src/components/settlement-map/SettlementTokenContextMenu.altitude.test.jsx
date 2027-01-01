// Phase 6 flight cross-surface (improve 2027-01-01, owner ruling 2027-01-01
// "fix both now"): the settlement token menu's altitude author rows — the
// indoor PlayerContextMenu's pattern on the settlement board. A display row
// naming the CURRENT stored altitude (the Light-row idiom) plus the two 5-ft
// step rows writing through onAltitudeStep (the hook's commit seam →
// resolveAltitudeStep → the loader's updatePlayers map-doc lane). OWNED here:
// the row contract for the GM face, the visitor law (authoring rows are
// GM-only — a visitor's own-token open shows cosmetics ONLY, so no altitude
// rows), the players[]-only law (NPC/monster tokens carry NO altitude rows —
// the field law), the display row re-reading the live players[] doc through
// the id lookup, and the GROUND-BAND DISABLED FACE of the − row (the indoor
// parity law mirrored: 0 ft and absent are ONE band, activation writes
// NOTHING, and the row flips reactively when the live row reaches 0). The
// stepper math / decision face is pinned in services/maps/altitudeCommit.test
// .js and the commit seam in hooks/useSettlementTokenActions.altitude.test.js.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SettlementTokenContextMenu from './SettlementTokenContextMenu.jsx';

const playerToken = (overrides = {}) => ({
    kind: 'player', id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2, ...overrides,
});
const npcToken = (overrides = {}) => ({
    kind: 'npc', id: 'npc-1', name: 'Gatekeeper', gridX: 1, gridY: 2, ...overrides,
});

const renderMenu = (props = {}) =>
    render(
        <svg width={1200} height={800}>
            <SettlementTokenContextMenu
                selectedToken={playerToken()}
                players={[{ id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2, altitudeFt: 20 }]}
                campaignName={null}
                isLocalhost
                onRemovePlayer={vi.fn()}
                onRemoveItem={vi.fn()}
                onRenameItem={vi.fn()}
                onAltitudeStep={vi.fn()}
                setSelectedToken={vi.fn()}
                {...props}
            />
        </svg>
    );

describe('SettlementTokenContextMenu — altitude author rows (Phase 6 cross-surface)', () => {
    it('the GM face shows the current altitude and both 5-ft step rows writing through onAltitudeStep', () => {
        const onAltitudeStep = vi.fn();
        renderMenu({ onAltitudeStep });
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
        expect(onAltitudeStep).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: 'player-1' }), 1);
        expect(onAltitudeStep).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'player-1' }), -1);
    });

    it('a ground row reads 0 ft (absent altitudeFt is the ground band, not a second shape)', () => {
        renderMenu({ players: [{ id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2 }] });
        expect(screen.getByText('Altitude: 0 ft')).toBeInTheDocument();
    });

    it('the display row re-reads the LIVE players[] row by id (the snapshot is the open-time face)', () => {
        // The open-time snapshot carries NO altitudeFt; the live doc row does —
        // every press relabels the display row in place while the menu stays
        // open (the indoor menu's live-row law).
        renderMenu({
            selectedToken: playerToken(), // snapshot: no altitudeFt
            players: [{ id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2, altitudeFt: 35 }],
        });
        expect(screen.getByText('Altitude: 35 ft')).toBeInTheDocument();
    });

    // ── Ground-band DISABLED FACE (the indoor parity law mirrored) ─────────
    // The − row at the ground band is inert: activation writes NOTHING, the
    // row is dimmed + aria-disabled. 0 ft and absent are ONE band — the
    // predicate rides getAltitudeFt, the same reader the 3D lift uses.

    it('the ground band DISABLES the − row (aria-disabled + dimmed) and activation writes NOTHING — click and keyboard', () => {
        const onAltitudeStep = vi.fn();
        renderMenu({
            players: [{ id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2, altitudeFt: 0 }],
            onAltitudeStep,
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
        expect(onAltitudeStep).not.toHaveBeenCalled();
    });

    it('absent altitudeFt is the ground band TOO — the − row disables identically (0 and absent are ONE band)', () => {
        const onAltitudeStep = vi.fn();
        renderMenu({
            players: [{ id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2 }],
            onAltitudeStep,
        });
        const down = screen.getByTestId('menu-altitude-down');
        expect(down).toHaveAttribute('aria-disabled', 'true');
        expect(down).toHaveClass('menu-option-disabled');
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        fireEvent.keyDown(down, { key: 'Enter' });
        expect(onAltitudeStep).not.toHaveBeenCalled();
    });

    it('at 5 ft the − row is ENABLED and steps down through onAltitudeStep (the ground-band boundary)', () => {
        const onAltitudeStep = vi.fn();
        renderMenu({
            players: [{ id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2, altitudeFt: 5 }],
            onAltitudeStep,
        });
        const down = screen.getByTestId('menu-altitude-down');
        expect(down).not.toHaveAttribute('aria-disabled');
        expect(down).not.toHaveClass('menu-option-disabled');
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        expect(onAltitudeStep).toHaveBeenCalledTimes(1);
        expect(onAltitudeStep).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'player-1', altitudeFt: 5 }), -1);
    });

    it('reactive transition: the 5 ft − press commits 0 and the SAME open menu flips the row to the disabled face (relabel-in-place, no reopen)', () => {
        const onAltitudeStep = vi.fn();
        const selected = playerToken();
        const tree = (players) => (
            <svg width={1200} height={800}>
                <SettlementTokenContextMenu
                    selectedToken={selected}
                    players={players}
                    campaignName={null}
                    isLocalhost
                    onRemovePlayer={vi.fn()}
                    onRemoveItem={vi.fn()}
                    onRenameItem={vi.fn()}
                    onAltitudeStep={onAltitudeStep}
                    setSelectedToken={vi.fn()}
                />
            </svg>
        );
        const { rerender } = render(tree([
            { id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2, altitudeFt: 5 },
        ]));
        fireEvent.click(screen.getByText('Altitude −5 ft'));
        expect(onAltitudeStep).toHaveBeenCalledTimes(1);
        // The commit lane wrote altitudeFt 0 onto the row — the next render
        // (the doc echo) flips the row while the menu stays open.
        rerender(tree([
            { id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2, altitudeFt: 0 },
        ]));
        expect(screen.getByText('Altitude: 0 ft')).toBeInTheDocument();
        const down = screen.getByTestId('menu-altitude-down');
        expect(down).toHaveAttribute('aria-disabled', 'true');
        expect(down).toHaveClass('menu-option-disabled');
    });

    it('a visitor gets NO altitude rows on their own token (authoring rows are GM-only — cosmetics only)', () => {
        renderMenu({
            isLocalhost: false,
            localCharacterName: 'AasimarTest',
            campaignName: 'test-campaign',
            players: [{ id: 'player-1', name: 'AasimarTest', gridX: 1, gridY: 2, altitudeFt: 20 }],
        });
        // The authoring block (altitude rows included) is GM-only by the
        // canAuthor law — a visitor's own-token open shows cosmetics ONLY
        // (ruling 8, the indoor visitor law verbatim).
        expect(screen.queryByText(/Altitude/)).toBeNull();
        expect(screen.queryByTestId('menu-altitude-up')).toBeNull();
        expect(screen.queryByTestId('menu-altitude-down')).toBeNull();
        // …and the cosmetics swatches ARE there (the visitor's own token).
        expect(document.querySelector('.token-ring-swatches')).toBeTruthy();
    });

    it('the GM visitor-law control: on localhost the SAME token shows the authoring rows', () => {
        renderMenu({ campaignName: 'test-campaign' });
        expect(screen.getByText('Altitude: 20 ft')).toBeInTheDocument();
        expect(screen.getByTestId('menu-altitude-up')).toBeInTheDocument();
    });

    it('NPC/monster tokens carry NO altitude rows (players[] is the ONLY altitude lane)', () => {
        renderMenu({
            selectedToken: npcToken(),
            players: [],
        });
        expect(screen.queryByText(/Altitude/)).toBeNull();
        expect(screen.queryByTestId('menu-altitude-up')).toBeNull();
        expect(screen.queryByTestId('menu-altitude-down')).toBeNull();
        // The NPC menu keeps its own rows.
        expect(screen.getByText('Rename')).toBeInTheDocument();
    });
});

// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:35:45
// ResizeMapModal.test.jsx — modal-WIRING pins for the directional resize form
// (plan .opencode/plans/map-resize.md). The transform + every validation live in
// the pure module (mapResize.test.js) and the route (maps.resize.test.js); the
// confirm dialog itself is pinned in DeleteConfirmModal.test.jsx. This file
// pins only the FORM faces: the live size preview, the hex even-step early
// block, the grow submit payload + result hand-off, and the shrink confirm
// tier wiring (stage → write, and cancel → nothing).
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ResizeMapModal from './ResizeMapModal.jsx';

const { mapsServiceMocks } = vi.hoisted(() => ({
    mapsServiceMocks: {
        resizeMap: vi.fn().mockResolvedValue({ message: 'Map grown successfully', gridSize: 40, hexCols: 35 }),
    },
}));

vi.mock('../../services/maps/mapsService.js', () => mapsServiceMocks);

const HEX_PROPS = {
    campaignName: 'test-campaign',
    mapName: 'test-wilds',
    mapType: 'outdoor',
    gridSize: 30,
    hexCols: 26,
};

function renderModal(overrides = {}) {
    const props = { ...HEX_PROPS, onClose: vi.fn(), onResized: vi.fn(), ...overrides };
    render(<ResizeMapModal {...props} />);
    return props;
}

const amountInput = () => screen.getByLabelText(/Amount/);
// The primary button is "Grow by N" (grow) or "Shrink…" (shrink) — the ellipsis
// and the "by N" suffix keep it distinct from the bare "Grow"/"Shrink" mode
// toggles, so this regex matches exactly one button in either mode.
const primaryButton = () => screen.getByRole('button', { name: /Grow by|Shrink…/ });

describe('ResizeMapModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        { name: 'hex board grows 26×30 → 36×40 hexes', expected: /26×30 → 36×40 hexes/ },
        {
            name: 'indoor board grows 30×30 → 40×40 cells (hexCols ignored)',
            overrides: { mapType: 'indoor', hexCols: undefined },
            expected: /30×30 → 40×40 cells/,
        },
    ])('live size preview: $name', ({ overrides = {}, expected }) => {
        renderModal(overrides);
        // Default NE grow by 10 from the 30-grid board.
        expect(screen.getByText(expected)).toBeInTheDocument();
    });

    it('blocks an ODD hex amount in place — no service call (the 2-row lattice law)', async () => {
        const props = renderModal();
        fireEvent.change(amountInput(), { target: { value: '5' } });
        fireEvent.click(primaryButton());
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(/EVEN steps/);
        });
        expect(mapsServiceMocks.resizeMap).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it('grow submits the resize with the chosen direction + amount, then hands off + closes', async () => {
        const props = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'SW' }));
        fireEvent.change(amountInput(), { target: { value: '8' } });
        fireEvent.click(primaryButton());

        await waitFor(() => {
            expect(mapsServiceMocks.resizeMap).toHaveBeenCalledWith('test-campaign', 'test-wilds', {
                direction: 'SW',
                amount: 8,
                mode: 'grow',
            });
        });
        // The host's toast lane consumes the service result — the hand-off must
        // forward it, not merely fire.
        expect(props.onResized).toHaveBeenCalledWith({ message: 'Map grown successfully', gridSize: 40, hexCols: 35 });
        expect(props.onClose).toHaveBeenCalled();
    });

    it('shrink stages the named-confirm tier before it writes', async () => {
        const props = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Shrink' }));
        fireEvent.click(screen.getByRole('button', { name: 'NW' }));
        fireEvent.change(amountInput(), { target: { value: '6' } });
        // The primary press STAGES the confirm — nothing is written yet.
        fireEvent.click(primaryButton());
        expect(screen.getByText('Shrink Map')).toBeInTheDocument();
        expect(mapsServiceMocks.resizeMap).not.toHaveBeenCalled();

        // Confirming writes the shrink.
        fireEvent.click(screen.getByRole('button', { name: 'Yes, Shrink Permanently' }));
        await waitFor(() => {
            expect(mapsServiceMocks.resizeMap).toHaveBeenCalledWith('test-campaign', 'test-wilds', {
                direction: 'NW',
                amount: 6,
                mode: 'shrink',
            });
        });
        expect(props.onClose).toHaveBeenCalled();
    });

    it('cancelling the shrink confirm writes nothing', async () => {
        const props = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Shrink' }));
        fireEvent.click(primaryButton());
        // The confirm dialog's own Cancel (scoped to the dialog — the modal
        // behind it carries a same-named Cancel button).
        const confirmDialog = screen.getByRole('dialog', { name: 'Shrink Map' });
        fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cancel' }));
        await waitFor(() => {
            expect(screen.queryByText('Shrink Map')).not.toBeInTheDocument();
        });
        // The resize modal itself stays open — cancel dismisses only the confirm.
        expect(screen.getByRole('dialog', { name: 'Resize map' })).toBeInTheDocument();
        expect(mapsServiceMocks.resizeMap).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });

    it('surfaces a service refusal inline without closing', async () => {
        mapsServiceMocks.resizeMap.mockRejectedValueOnce(new Error('Hex maps grow and shrink in EVEN steps'));
        const props = renderModal();
        fireEvent.change(amountInput(), { target: { value: '10' } });
        fireEvent.click(primaryButton());
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent('Hex maps grow and shrink in EVEN steps');
        });
        expect(props.onClose).not.toHaveBeenCalled();
    });
});

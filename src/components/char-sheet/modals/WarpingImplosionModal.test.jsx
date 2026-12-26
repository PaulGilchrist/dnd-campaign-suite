// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WarpingImplosionModal from './WarpingImplosionModal.jsx';
import SaveAttackAoeModal from './shared/SaveAttackAoeModal.jsx';
import * as handler from '../../../services/automation/handlers/class-sorcerer/warpingImplosionHandler.js';

// ── Mocks (keys match exactly what the modal reads) ──

vi.mock('../../../services/automation/handlers/class-sorcerer/warpingImplosionHandler.js', () => ({
    // Real handler resolves { type: 'confirmed', restored: !!restoreWithSP } on success
    applyWarpingImplosion: vi.fn(() => Promise.resolve({ type: 'confirmed', restored: false })),
}));

// Full props land on the mock function for exact-payload pins; DOM stays minimal.
vi.mock('./shared/SaveAttackAoeModal.jsx', () => ({
    default: vi.fn(({ onClose }) => (
        <div data-testid="save-attack-aoe-modal">
            <button onClick={onClose}>Close AOE Modal</button>
        </div>
    )),
}));

// ── Fixtures ──

const action = { name: 'Warping Implosion', automation: { damage: '3d10', damageType: 'Force', saveType: 'STR', shape: 'emanation_30ft', resourceCost: 'sorcery_points', restoreCost: 5 } };
const playerStats = { name: 'AberrantSorcerer', level: 18 };

function baseProps(overrides = {}) {
    return {
        action,
        playerStats,
        campaignName: 'test-campaign',
        saveDc: 13,
        saveType: 'STR',
        shape: 'emanation_30ft',
        rangeFeet: 30,
        damageExpression: '3d10',
        damageType: 'Force',
        teleportRange: 120,
        canRestore: true,
        restoreCost: 5,
        hasRemaining: true,
        onClose: vi.fn(),
        ...overrides,
    };
}

describe('WarpingImplosionModal', () => {
    beforeEach(() => {
        handler.applyWarpingImplosion.mockReset();
        handler.applyWarpingImplosion.mockResolvedValue({ type: 'confirmed', restored: false });
        SaveAttackAoeModal.mockClear();
    });

    it('choice phase shows the teleport rules copy and offers exactly the free-use action when a use remains', () => {
        render(<WarpingImplosionModal {...baseProps()} />);
        expect(screen.getByText(/120 feet/)).toBeTruthy();
        expect(screen.getByText(/DC 13/)).toBeTruthy();
        expect(screen.getByText(/pulled toward/i)).toBeTruthy();
        expect(screen.getByText(/expends your 1 use/i)).toBeTruthy();
        expect(screen.getByRole('button', { name: /Teleport & Implosion/ })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Restore & Teleport/ })).toBeNull();
    });

    it('with no uses left offers the SP restore button, and neither action button when SPs cannot cover the cost', () => {
        const { unmount } = render(<WarpingImplosionModal {...baseProps({ hasRemaining: false, canRestore: true })} />);
        expect(screen.getByRole('button', { name: /Restore & Teleport.*spend 5 Sorcery Points/ })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Teleport & Implosion/ })).toBeNull();
        unmount();

        render(<WarpingImplosionModal {...baseProps({ hasRemaining: false, canRestore: false })} />);
        expect(screen.queryByRole('button', { name: /Restore & Teleport/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /Teleport & Implosion/ })).toBeNull();
        expect(screen.getByText(/not enough Sorcery Points to restore/i)).toBeTruthy();
    });

    it('free-use confirm stays inert until clicked, then hands the exact AoE-picker payload (restoreWithSP=false); picker close propagates onClose', async () => {
        const onClose = vi.fn();
        render(<WarpingImplosionModal {...baseProps({ onClose })} />);
        expect(handler.applyWarpingImplosion).not.toHaveBeenCalled();
        expect(SaveAttackAoeModal).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /Teleport & Implosion/ }));
        await waitFor(() => expect(screen.getByTestId('save-attack-aoe-modal')).toBeTruthy());

        expect(handler.applyWarpingImplosion).toHaveBeenCalledWith(action, playerStats, 'test-campaign', false);
        expect(SaveAttackAoeModal).toHaveBeenCalled();
        expect(SaveAttackAoeModal.mock.calls.at(-1)[0]).toEqual({
            action,
            playerStats,
            campaignName: 'test-campaign',
            shape: 'emanation_30ft',
            range: 30,
            damage: '3d10',
            damageType: 'Force',
            saveType: 'STR',
            saveDc: 13,
            dcSuccess: 'none',
            pullMarkerEffect: 'pulled_toward',
            logSaveSuccess: true,
            characters: null,
            onClose,
        });

        fireEvent.click(screen.getByRole('button', { name: 'Close AOE Modal' }));
        expect(onClose).toHaveBeenCalled();
    });

    it('refusal popup shows the handler message (honest fallback when the payload carries none), never opens the picker, and Done closes', async () => {
        handler.applyWarpingImplosion.mockResolvedValue({
            type: 'popup',
            payload: { description: 'Warping Implosion: No remaining uses. Restore with 5 Sorcery Points or finish a Long Rest. Nothing spent.' },
        });
        const onClose = vi.fn();
        const { unmount } = render(<WarpingImplosionModal {...baseProps({ onClose })} />);
        fireEvent.click(screen.getByRole('button', { name: /Teleport & Implosion/ }));
        await waitFor(() => expect(screen.getByText(/No remaining uses.*Nothing spent\./)).toBeTruthy());
        expect(screen.queryByTestId('save-attack-aoe-modal')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        unmount();

        // Payload with no description → the honest fallback copy, still no picker.
        handler.applyWarpingImplosion.mockResolvedValue({ type: 'popup', payload: {} });
        render(<WarpingImplosionModal {...baseProps({ onClose })} />);
        fireEvent.click(screen.getByRole('button', { name: /Teleport & Implosion/ }));
        await waitFor(() => expect(screen.getByText(/Unable to use this feature\./)).toBeTruthy());
        expect(screen.queryByTestId('save-attack-aoe-modal')).toBeNull();
    });

    it('cancel closes without touching resources', () => {
        const onClose = vi.fn();
        render(<WarpingImplosionModal {...baseProps({ onClose })} />);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalled();
        expect(handler.applyWarpingImplosion).not.toHaveBeenCalled();
    });

    // ── Committed latch during dispatch (ShieldBashChoiceModal fixpass#481
    // family idiom): ONE latch guards BOTH mutually-exclusive legs (either
    // leg commits the feature use: uses decrement or SP spend). The raw
    // dispatchEvent same-tick shape is mutant-discriminating: jsdom fires
    // onClick on programmatically disabled buttons, so without the ref latch
    // the second dispatch re-fires applyWarpingImplosion (uses 1 → -1 or
    // double SP spend + double log rows). HOLD verdict: the handler cannot
    // reject on production props and NO retry face exists — the latch holds
    // through the settle; the phase swap is the terminal truth.
    it.each([
        ['free-use leg', baseProps(), /Teleport & Implosion/, false],
        ['SP-restore leg', baseProps({ hasRemaining: false, canRestore: true }), /Restore & Teleport/, true],
    ])('%s: same-tick double-press applies once, commits the action face + Cancel inert, and holds through the settle', async (_label, props, buttonRe, restoreWithSP) => {
        let resolveApply;
        handler.applyWarpingImplosion.mockReturnValueOnce(
            new Promise(r => { resolveApply = r; })
        );
        render(<WarpingImplosionModal {...props} />);

        act(() => {
            const btn = screen.getByRole('button', { name: buttonRe });
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(handler.applyWarpingImplosion).toHaveBeenCalledTimes(1);
        expect(handler.applyWarpingImplosion).toHaveBeenCalledWith(action, playerStats, 'test-campaign', restoreWithSP);

        // Committed face: the action face + Cancel inert for the whole pending
        // window + the family committed-note.
        expect(screen.getByRole('button', { name: buttonRe })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // User-face re-click during the pending window — still no second dispatch.
        fireEvent.click(screen.getByRole('button', { name: buttonRe }));
        expect(handler.applyWarpingImplosion).toHaveBeenCalledTimes(1);

        // The wait ends on the apply result: the phase swap replaces the
        // chooser — one dispatch for the whole cycle, latch still held.
        await act(async () => {
            resolveApply({ type: 'confirmed', restored: restoreWithSP });
        });
        await waitFor(() => expect(screen.getByTestId('save-attack-aoe-modal')).toBeTruthy());
        expect(handler.applyWarpingImplosion).toHaveBeenCalledTimes(1);
    });
});
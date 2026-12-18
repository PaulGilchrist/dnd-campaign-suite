// @maintained-by-ai 2026-10-18
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import WildMagicSurgeModal from './WildMagicSurgeModal.jsx';
import * as handler from '../../../services/automation/handlers/class-sorcerer/wildMagicSurgeHandler.js';

// Handler return values are ignored by the modal (it always closes after the
// await), so mocks resolve to null — a shape the real handlers really return.
vi.mock('../../../services/automation/handlers/class-sorcerer/wildMagicSurgeHandler.js', () => ({
    onSurgeSelected: vi.fn(async () => null),
    onTamedSurgeSelected: vi.fn(async () => null),
}));

// Synthetic 25-row d100 table (4-wide buckets), mirroring the real
// surge-table entry shape { min, max, effect } used by the modal.
const surgeTable = Array.from({ length: 25 }, (_, i) => ({
    min: i * 4 + 1,
    max: i * 4 + 4,
    effect: `Effect ${i + 1}`,
}));

const defaultProps = {
    featureName: 'Wild Magic Surge',
    surgeTable,
    campaignName: 'test-campaign',
    playerStats: { name: 'TestSorcerer' },
    mode: 'roll',
    onClose: vi.fn(),
    roll: 42,
};

describe('WildMagicSurgeModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('roll mode', () => {
        it('renders header, the rolled number, and its matched table effect', () => {
            render(<WildMagicSurgeModal {...defaultProps} />);
            const modal = screen.getByTestId('wild-magic-surge-modal');
            expect(screen.getByText('Wild Magic Surge')).toBeInTheDocument();
            expect(screen.getByText('Wild Magic Surge — Rolled: 42')).toBeInTheDocument();
            expect(screen.getByText('Rolled: 42')).toBeInTheDocument();
            expect(screen.getByText('Effect 11')).toBeInTheDocument();
            expect(modal).toBeInTheDocument();
        });

        it('Done persists the exact matched surge entry then closes (CLA-389)', async () => {
            render(<WildMagicSurgeModal {...defaultProps} />);
            fireEvent.click(screen.getByRole('button', { name: 'Done' }));
            await waitFor(() => {
                expect(handler.onSurgeSelected).toHaveBeenCalledTimes(1);
                expect(handler.onSurgeSelected).toHaveBeenCalledWith(
                    'Wild Magic Surge',
                    { name: 'TestSorcerer' },
                    'test-campaign',
                    42,
                    { min: 41, max: 44, effect: 'Effect 11' }
                );
                expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            });
        });

        it('a roll outside the table shows no effect and Done closes without persisting', async () => {
            render(<WildMagicSurgeModal {...defaultProps} roll={999} />);
            expect(screen.getByText('Rolled: 999')).toBeInTheDocument();
            expect(screen.queryByText(/Effect \d+/)).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Done' }));
            await waitFor(() => {
                expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            });
            expect(handler.onSurgeSelected).not.toHaveBeenCalled();
        });

        it('clicking blank modal background dismisses without persisting', () => {
            render(<WildMagicSurgeModal {...defaultProps} />);
            fireEvent.click(screen.getByText('Wild Magic Surge — Rolled: 42'));
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            expect(handler.onSurgeSelected).not.toHaveBeenCalled();
        });
    });

    describe('controlledChaos mode', () => {
        const controlledProps = {
            ...defaultProps,
            mode: 'controlledChaos',
            roll1: 15,
            roll2: 87,
        };

        it('shows both rolls with their effects and keeps Done disabled until a roll is chosen', () => {
            render(<WildMagicSurgeModal {...controlledProps} />);
            expect(screen.getByText('Controlled Chaos — Choose your roll:')).toBeInTheDocument();
            expect(screen.getByText('Roll 1: 15')).toBeInTheDocument();
            expect(screen.getByText('Effect 4')).toBeInTheDocument();
            expect(screen.getByText('Roll 2: 87')).toBeInTheDocument();
            expect(screen.getByText('Effect 22')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
        });

        it('choosing the second roll enables Done and persists only that roll', async () => {
            render(<WildMagicSurgeModal {...controlledProps} />);
            const doneBtn = screen.getByRole('button', { name: 'Done' });
            expect(doneBtn).toBeDisabled();

            fireEvent.click(screen.getByText('Roll 2: 87'));
            expect(doneBtn).not.toBeDisabled();

            fireEvent.click(doneBtn);
            await waitFor(() => {
                expect(handler.onSurgeSelected).toHaveBeenCalledTimes(1);
                expect(handler.onSurgeSelected).toHaveBeenCalledWith(
                    'Wild Magic Surge',
                    { name: 'TestSorcerer' },
                    'test-campaign',
                    87,
                    { min: 85, max: 88, effect: 'Effect 22' }
                );
                expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            });
        });
    });

    describe('tamedSurge mode', () => {
        const tamedProps = {
            ...defaultProps,
            mode: 'tamedSurge',
        };

        it('lists every row except the last as selectable entries with instruction copy', () => {
            render(<WildMagicSurgeModal {...tamedProps} />);
            expect(screen.getByText('Tamed Surge — Choose your effect:')).toBeInTheDocument();
            expect(screen.getByText('Choose one effect from the Wild Magic Surge table.')).toBeInTheDocument();
            // 24 entry buttons + Confirm + Cancel
            expect(screen.getAllByRole('button')).toHaveLength(26);
            expect(screen.getByText('1-4')).toBeInTheDocument();
            expect(screen.getByText('93-96')).toBeInTheDocument();
            expect(screen.queryByText('Effect 25')).not.toBeInTheDocument();
            expect(screen.queryByText('97-100')).not.toBeInTheDocument();
        });

        it('Confirm is disabled until a row is chosen, then persists that exact row and closes', async () => {
            render(<WildMagicSurgeModal {...tamedProps} />);
            const confirmBtn = screen.getByRole('button', { name: 'Confirm' });
            expect(confirmBtn).toBeDisabled();

            fireEvent.click(screen.getByTitle('Effect 1'));
            expect(confirmBtn).not.toBeDisabled();

            fireEvent.click(confirmBtn);
            await waitFor(() => {
                expect(handler.onTamedSurgeSelected).toHaveBeenCalledTimes(1);
                expect(handler.onTamedSurgeSelected).toHaveBeenCalledWith(
                    { name: 'Wild Magic Surge', automation: { type: 'wild_magic_tamed' } },
                    { name: 'TestSorcerer' },
                    'test-campaign',
                    { min: 1, max: 4, effect: 'Effect 1' }
                );
                expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            });
        });

        it('Cancel closes without persisting', () => {
            render(<WildMagicSurgeModal {...tamedProps} />);
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            expect(handler.onTamedSurgeSelected).not.toHaveBeenCalled();
        });
    });

    // ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY
    // FLEET; ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom): THREE
    // dispatch legs share ONE latch (the #524 A8 multi-leg shape) — all are
    // service-import SELF-APPLIES (onSurgeSelected ×2 modes,
    // onTamedSurgeSelected ×1), and every result face is effective only
    // post-resolve (the modal closes after the await). Raw-dispatchEvent
    // same-tick shape (#511/#521 mutant-discriminating): jsdom fires onClick
    // on programmatically disabled buttons, so the ref latch is the only guard
    // in the window — WITHOUT it the second dispatch re-fires the apply
    // (times(2): double surge effect write + double ability_use row; the
    // handler's same-tick alreadyApplied check cannot stand the second press
    // down — the first addSurgeEffect has not landed). HOLD verdict (#519):
    // neither handler can reject (sync store reads + the mirror write + the
    // floating addEntry .catch), no retry face exists, and the null arms
    // (alreadyApplied / exhausted uses) resolve into the unconditional close —
    // the host unmounts → the latch holds through the settle.
    describe('Committed latch during dispatch', () => {
        it('controlledChaos leg: same-tick double-press on Done persists once, commits the Done face inert, and closes once', async () => {
            let resolveSurge;
            handler.onSurgeSelected.mockReturnValueOnce(new Promise(r => { resolveSurge = r; }));
            const onClose = vi.fn();
            render(<WildMagicSurgeModal {...defaultProps} mode="controlledChaos" roll1={15} roll2={87} onClose={onClose} />);

            fireEvent.click(screen.getByText('Roll 1: 15'));

            act(() => {
                const doneBtn = screen.getByRole('button', { name: 'Done' });
                doneBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                doneBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(handler.onSurgeSelected).toHaveBeenCalledTimes(1);
            expect(handler.onSurgeSelected).toHaveBeenCalledWith(
                'Wild Magic Surge',
                { name: 'TestSorcerer' },
                'test-campaign',
                15,
                { min: 13, max: 16, effect: 'Effect 4' }
            );

            // Committed face: the Done face is inert for the whole pending
            // window plus the family committed-note.
            expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // User-face re-click during the pending window — still no second dispatch.
            fireEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(handler.onSurgeSelected).toHaveBeenCalledTimes(1);

            // The wait ends on the apply result: one close for the whole cycle.
            await act(async () => {
                resolveSurge(null);
            });
            expect(onClose).toHaveBeenCalledTimes(1);
            expect(handler.onSurgeSelected).toHaveBeenCalledTimes(1);
        });

        it('roll leg: same-tick double-press on Done persists once, commits the Done face inert, and closes once', async () => {
            let resolveSurge;
            handler.onSurgeSelected.mockReturnValueOnce(new Promise(r => { resolveSurge = r; }));
            const onClose = vi.fn();
            render(<WildMagicSurgeModal {...defaultProps} onClose={onClose} />);

            act(() => {
                const doneBtn = screen.getByRole('button', { name: 'Done' });
                doneBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                doneBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(handler.onSurgeSelected).toHaveBeenCalledTimes(1);
            expect(handler.onSurgeSelected).toHaveBeenCalledWith(
                'Wild Magic Surge',
                { name: 'TestSorcerer' },
                'test-campaign',
                42,
                { min: 41, max: 44, effect: 'Effect 11' }
            );

            expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(handler.onSurgeSelected).toHaveBeenCalledTimes(1);

            await act(async () => {
                resolveSurge(null);
            });
            expect(onClose).toHaveBeenCalledTimes(1);
            expect(handler.onSurgeSelected).toHaveBeenCalledTimes(1);
        });

        it('tamedSurge leg: same-tick double-press on Confirm persists once, commits both footer faces inert, and closes once', async () => {
            let resolveTamed;
            handler.onTamedSurgeSelected.mockReturnValueOnce(new Promise(r => { resolveTamed = r; }));
            const onClose = vi.fn();
            render(<WildMagicSurgeModal {...defaultProps} mode="tamedSurge" onClose={onClose} />);

            fireEvent.click(screen.getByTitle('Effect 1'));

            act(() => {
                const confirmBtn = screen.getByRole('button', { name: 'Confirm' });
                confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(handler.onTamedSurgeSelected).toHaveBeenCalledTimes(1);
            expect(handler.onTamedSurgeSelected).toHaveBeenCalledWith(
                { name: 'Wild Magic Surge', automation: { type: 'wild_magic_tamed' } },
                { name: 'TestSorcerer' },
                'test-campaign',
                { min: 1, max: 4, effect: 'Effect 1' }
            );

            expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
            expect(handler.onTamedSurgeSelected).toHaveBeenCalledTimes(1);

            await act(async () => {
                resolveTamed(null);
            });
            expect(onClose).toHaveBeenCalledTimes(1);
            expect(handler.onTamedSurgeSelected).toHaveBeenCalledTimes(1);
        });
    });
});

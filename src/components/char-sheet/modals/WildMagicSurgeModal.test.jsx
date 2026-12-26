// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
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
// surge-table entry shape { min, max, effect } used by the modal. The final
// row is the wish row CLA-354 excludes from the Tamed Surge chooser.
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
        it('renders the feature name, the rolled number, and its matched table effect', () => {
            render(<WildMagicSurgeModal {...defaultProps} />);
            expect(screen.getByText('Wild Magic Surge')).toBeInTheDocument();
            expect(screen.getByText('Wild Magic Surge — Rolled: 42')).toBeInTheDocument();
            expect(screen.getByText('Effect 11')).toBeInTheDocument();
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
            expect(screen.getByText('Wild Magic Surge — Rolled: 999')).toBeInTheDocument();
            expect(screen.queryByText(/Effect \d+/)).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Done' }));
            await waitFor(() => {
                expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
            });
            expect(handler.onSurgeSelected).not.toHaveBeenCalled();
        });

        it('clicking a non-interactive area of the modal dismisses without persisting', () => {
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

        it('shows both rolls with their matched effects and keeps Done disabled until a roll is chosen', () => {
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

        it('lists every table row except the final wish row as a selectable entry (CLA-354)', () => {
            render(<WildMagicSurgeModal {...tamedProps} />);
            expect(screen.getByText('Tamed Surge — Choose your effect:')).toBeInTheDocument();
            expect(screen.getByText('Choose one effect from the Wild Magic Surge table.')).toBeInTheDocument();
            // 24 of the 25 rows are offered; the last (wish) row is not.
            expect(screen.getAllByText(/^Effect \d+$/)).toHaveLength(24);
            expect(screen.getByText('1-4')).toBeInTheDocument();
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

    // Committed latch (ShieldBash/fixpass#481-#551 family idiom): THREE
    // dispatch legs share ONE latch — all are service-import SELF-APPLIES
    // (onSurgeSelected ×2 modes, onTamedSurgeSelected ×1) and every result
    // face is effective only post-resolve (the modal closes after the await).
    // Raw-dispatchEvent same-tick shape: jsdom fires onClick on
    // programmatically disabled buttons, so the ref latch is the only guard
    // in that window — WITHOUT it the second press re-fires the apply (double
    // surge effect write + double ability_use row). Neither handler can
    // reject and no retry face exists, so the latch holds through the settle.
    describe('Committed latch during dispatch', () => {
        const legs = [
            {
                label: 'roll',
                props: {},
                select: null,
                press: 'Done',
                fn: handler.onSurgeSelected,
                args: ['Wild Magic Surge', { name: 'TestSorcerer' }, 'test-campaign', 42, { min: 41, max: 44, effect: 'Effect 11' }],
                inertButtons: ['Done'],
            },
            {
                label: 'controlledChaos',
                props: { mode: 'controlledChaos', roll1: 15, roll2: 87 },
                select: () => fireEvent.click(screen.getByText('Roll 1: 15')),
                press: 'Done',
                fn: handler.onSurgeSelected,
                args: ['Wild Magic Surge', { name: 'TestSorcerer' }, 'test-campaign', 15, { min: 13, max: 16, effect: 'Effect 4' }],
                inertButtons: ['Done'],
            },
            {
                label: 'tamedSurge',
                props: { mode: 'tamedSurge' },
                select: () => fireEvent.click(screen.getByTitle('Effect 1')),
                press: 'Confirm',
                fn: handler.onTamedSurgeSelected,
                args: [{ name: 'Wild Magic Surge', automation: { type: 'wild_magic_tamed' } }, { name: 'TestSorcerer' }, 'test-campaign', { min: 1, max: 4, effect: 'Effect 1' }],
                inertButtons: ['Confirm', 'Cancel'],
            },
        ];

        it.each(legs)('$label leg: same-tick double-press persists once, commits the face inert, and closes once',
            async ({ props, select, press, fn, args, inertButtons }) => {
                let resolveDispatch;
                fn.mockReturnValueOnce(new Promise(r => { resolveDispatch = r; }));
                const onClose = vi.fn();
                render(<WildMagicSurgeModal {...defaultProps} {...props} onClose={onClose} />);

                select?.();

                act(() => {
                    const btn = screen.getByRole('button', { name: press });
                    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                });
                expect(fn).toHaveBeenCalledTimes(1);
                expect(fn).toHaveBeenCalledWith(...args);

                // Committed face: inert for the whole pending window, with
                // the family committed-note explaining why.
                inertButtons.forEach(name => {
                    expect(screen.getByRole('button', { name })).toBeDisabled();
                });
                expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

                // User-face re-click during the pending window — still no second dispatch.
                fireEvent.click(screen.getByRole('button', { name: press }));
                expect(fn).toHaveBeenCalledTimes(1);

                // The wait ends on the apply result: one close for the whole cycle.
                await act(async () => {
                    resolveDispatch(null);
                });
                expect(onClose).toHaveBeenCalledTimes(1);
                expect(fn).toHaveBeenCalledTimes(1);
            });
    });
});

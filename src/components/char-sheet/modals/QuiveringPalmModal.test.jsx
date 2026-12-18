// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import QuiveringPalmModal from './QuiveringPalmModal.jsx';

// The component imports ONLY the handler + CSS — mock nothing else.
// Dispatch/result-template coverage lives in the sibling .shockwave and
// .release test files; this lane owns initial render, button visibility,
// close paths, and Done-after-shockwave-result.
vi.mock('../../../services/automation/handlers/class-monk/quiveringPalmHandler.js', () => ({
    applyShockwave: vi.fn(),
    applyRelease: vi.fn(),
}));

import * as quiveringPalmHandler from '../../../services/automation/handlers/class-monk/quiveringPalmHandler.js';

// ── Fixtures ──

const ACTION = {
    name: 'Quivering Palm',
    automation: { type: 'quivering_palm', damageExpression: '10d12', damageType: 'Force', saveDc: 15, saveAbility: 'WIS' },
};
const PLAYER_STATS = { name: 'Monk1' };

function renderModal(props = {}) {
    const onClose = vi.fn();
    render(
        <QuiveringPalmModal
            action={ACTION}
            playerStats={PLAYER_STATS}
            campaignName="test-campaign"
            targetName="Goblin1"
            isRelease={false}
            onClose={onClose}
            {...props}
        />
    );
    return { onClose };
}

// ── Tests ──

describe('QuiveringPalmModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        // isRelease, action name, target, exact set of buttons the mode must show
        [false, 'Quivering Palm', 'Goblin1', ['Trigger the Lethal Shockwave', 'Release the Harmless Vibrations', 'Cancel']],
        [true, 'My Quivering Palm', 'Dragon', ['Release the Harmless Vibrations', 'Cancel']],
    ])(
        'renders header, target prompt, and exactly the mode-appropriate buttons (isRelease: %s)',
        (isRelease, name, target, buttons) => {
            renderModal({ isRelease, action: { ...ACTION, name }, targetName: target });

            expect(screen.getByText(name)).toBeInTheDocument();
            expect(screen.getByText(/Vibrations are set in/)).toBeInTheDocument();
            expect(screen.getByText(target)).toBeInTheDocument();

            // Exact button set: each expected button is present and there are
            // no extras (guards the shockwave button's absence in release-only).
            buttons.forEach((label) => {
                expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
            });
            expect(screen.getAllByRole('button')).toHaveLength(buttons.length);
        }
    );

    it.each([false, true])(
        'Cancel closes the modal (isRelease: %s)',
        (isRelease) => {
            const { onClose } = renderModal({ isRelease });
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(onClose).toHaveBeenCalledTimes(1);
        }
    );

    it.each(['.sp-overlay', '.sp-modal'])(
        'clicking the %s background never closes the modal',
        (selector) => {
            const { onClose } = renderModal();
            fireEvent.click(document.querySelector(selector));
            expect(onClose).not.toHaveBeenCalled();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        }
    );

    it('Done closes the modal after a shockwave result screen', async () => {
        quiveringPalmHandler.applyShockwave.mockResolvedValue({
            type: 'popup',
            payload: {
                type: 'automation_info',
                success: false,
                saveType: 'CON',
                saveDc: 15,
                rawDamage: 60,
                finalDamage: 60,
                damageExpression: '10d12',
                damageType: 'Force',
                diceDisplay: ' (3, 5, 7)',
            },
        });

        const { onClose } = renderModal();
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Trigger the Lethal Shockwave/ }));
        });

        // Result screen replaces the selection prompt without closing itself.
        await expect(screen.findByRole('button', { name: 'Done' })).resolves.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    // ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY
    // FLEET; ShieldBash #481 / #511 / #519 / #521 / #524 / #528 idiom): ONE
    // latch guards BOTH dispatch legs (the #524 A8 multi-leg shape — either
    // leg commits the feature use). Raw-dispatchEvent same-tick shape
    // (#511/#521 mutant-discriminating): jsdom fires onClick on programmatically
    // disabled buttons, so the ref latch is the only guard in the window —
    // WITHOUT it the second dispatch re-fires the apply (times(2): double save
    // prompt + double damage/log rows). HOLD verdict (#519 discipline): neither
    // handler can reject (sync store writes + the resolve-only save promise)
    // and no retry face exists — the latch holds through the settle; the result
    // views are the terminal truth.
    describe('Committed latch during dispatch', () => {
        const shockwaveResult = {
            type: 'popup',
            payload: {
                type: 'automation_info', success: false, saveType: 'CON', saveDc: 15,
                rawDamage: 60, finalDamage: 60, damageExpression: '10d12', damageType: 'Force', diceDisplay: ' (3, 5, 7)',
            },
        };
        const releaseResult = {
            type: 'popup',
            payload: { type: 'automation_info', description: 'Vibrations released harmlessly against Goblin1.', isRelease: true },
        };

        it('shockwave leg: same-tick double-press applies once, commits all footer faces inert, and swaps to the result view', async () => {
            let resolveShockwave;
            quiveringPalmHandler.applyShockwave.mockReturnValueOnce(
                new Promise(r => { resolveShockwave = r; })
            );
            renderModal();

            act(() => {
                const btn = screen.getByRole('button', { name: /Trigger the Lethal Shockwave/ });
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(quiveringPalmHandler.applyShockwave).toHaveBeenCalledTimes(1);

            // Committed face: every footer face inert for the whole pending
            // window (the save-prompt wait is indefinite) + the family note.
            expect(screen.getByRole('button', { name: /Trigger the Lethal Shockwave/ })).toBeDisabled();
            expect(screen.getByRole('button', { name: /Release the Harmless Vibrations/ })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // User-face re-click during the pending window — still no second dispatch.
            fireEvent.click(screen.getByRole('button', { name: /Trigger the Lethal Shockwave/ }));
            expect(quiveringPalmHandler.applyShockwave).toHaveBeenCalledTimes(1);

            // The wait ends on the save result: the result view replaces the
            // chooser — one dispatch for the whole cycle, latch still held.
            await act(async () => {
                resolveShockwave(shockwaveResult);
            });
            expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
            expect(quiveringPalmHandler.applyShockwave).toHaveBeenCalledTimes(1);
        });

        it('release leg: same-tick double-press applies once, commits all footer faces inert, and swaps to the release result view', async () => {
            let resolveRelease;
            quiveringPalmHandler.applyRelease.mockReturnValueOnce(
                new Promise(r => { resolveRelease = r; })
            );
            renderModal();

            act(() => {
                const btn = screen.getByRole('button', { name: /Release the Harmless Vibrations/ });
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(quiveringPalmHandler.applyRelease).toHaveBeenCalledTimes(1);

            expect(screen.getByRole('button', { name: /Trigger the Lethal Shockwave/ })).toBeDisabled();
            expect(screen.getByRole('button', { name: /Release the Harmless Vibrations/ })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            await act(async () => {
                resolveRelease(releaseResult);
            });
            expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
            expect(quiveringPalmHandler.applyRelease).toHaveBeenCalledTimes(1);
        });

        it('cross-leg: the second press from the OTHER leg stands down — one dispatch, the sibling leg never fires', () => {
            // Shared committed window: either leg buys the SAME single feature
            // use, so a same-tick shockwave + release press is the same defect.
            // The SHARED latch stands the second leg down (per-leg latches would
            // not). The pending promises keep both legs unresolved so the
            // assertion is about dispatch counts alone.
            quiveringPalmHandler.applyShockwave.mockReturnValue(new Promise(() => {}));
            quiveringPalmHandler.applyRelease.mockReturnValue(new Promise(() => {}));
            renderModal();

            act(() => {
                screen.getByRole('button', { name: /Trigger the Lethal Shockwave/ })
                    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
                screen.getByRole('button', { name: /Release the Harmless Vibrations/ })
                    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(quiveringPalmHandler.applyShockwave).toHaveBeenCalledTimes(1);
            expect(quiveringPalmHandler.applyRelease).not.toHaveBeenCalled();
        });
    });
});

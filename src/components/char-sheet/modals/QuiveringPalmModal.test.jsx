// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import QuiveringPalmModal from './QuiveringPalmModal.jsx';

// Seam map for the QuiveringPalmModal cluster — THIS file owns the CHOOSER
// contract: the mode-appropriate button set, the close paths (Cancel closes;
// a stray background click never does), and the dispatch-latch lifecycle
// (exactly-once apply across both legs, inert footer while pending, result
// view replaces the chooser, Done closes). The handler dispatch-argument
// contracts and the result-template copy live in the sibling .shockwave /
// .release test files — do not re-pin them here.
// The component imports ONLY the handler + CSS — mock nothing else.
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

const SHOCKWAVE_RESULT = {
    type: 'popup',
    payload: {
        type: 'automation_info', success: false, saveType: 'CON', saveDc: 15,
        rawDamage: 60, finalDamage: 60, damageExpression: '10d12', damageType: 'Force', diceDisplay: ' (3, 5, 7)',
    },
};
const RELEASE_RESULT = {
    type: 'popup',
    payload: { type: 'automation_info', description: 'Vibrations released harmlessly against Goblin1.', isRelease: true },
};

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
        'close paths (isRelease: %s): a background click never closes; Cancel closes',
        (isRelease) => {
            const { onClose } = renderModal({ isRelease });

            // The .sp-overlay backdrop carries no handler (family convention:
            // a stray background click must never unmount the modal — Cancel
            // is the only exit, and mid-dispatch the modal is committed).
            // A .sp-modal click bubbles through the same overlay, so the
            // backdrop instance catches any overlay-level handler.
            fireEvent.click(document.querySelector('.sp-overlay'));
            expect(onClose).not.toHaveBeenCalled();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(onClose).toHaveBeenCalledTimes(1);
        }
    );

    // Committed latch during dispatch (ShieldBash #481 family idiom,
    // fixpass#551 fleet): ONE SHARED latch guards BOTH dispatch legs — either
    // leg commits the feature use (vibrations consumed). Raw dispatchEvent
    // same-tick shape (#511/#521 mutant-discriminating): jsdom fires onClick
    // on programmatically disabled buttons and React has not re-rendered
    // between the two clicks, so the ref latch is the only guard in that
    // window — WITHOUT it the second dispatch re-fires the apply (double save
    // prompt + double damage/log rows). HOLD verdict (#519 discipline):
    // neither handler can reject and no retry face exists — the latch holds
    // through the settle; the result views are the terminal truth.
    describe('Committed latch during dispatch', () => {
        it.each([
            // leg label, its footer button, the handler it dispatches, the result payload
            ['shockwave', /Trigger the Lethal Shockwave/, 'applyShockwave', SHOCKWAVE_RESULT],
            ['release', /Release the Harmless Vibrations/, 'applyRelease', RELEASE_RESULT],
        ])(
            '%s leg: same-tick double-press applies exactly once, commits the footer inert, and Done closes the result view',
            async (_leg, button, handlerName, resultPayload) => {
                const apply = quiveringPalmHandler[handlerName];
                let resolveApply;
                apply.mockReturnValueOnce(new Promise((r) => { resolveApply = r; }));
                const { onClose } = renderModal();

                act(() => {
                    const btn = screen.getByRole('button', { name: button });
                    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                });
                expect(apply).toHaveBeenCalledTimes(1);

                // Committed window: every footer face inert (the save-prompt
                // wait is indefinite) + the family committed note.
                expect(screen.getByRole('button', { name: /Trigger the Lethal Shockwave/ })).toBeDisabled();
                expect(screen.getByRole('button', { name: /Release the Harmless Vibrations/ })).toBeDisabled();
                expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
                expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

                // User-face re-click during the pending window — still no second dispatch.
                fireEvent.click(screen.getByRole('button', { name: button }));
                expect(apply).toHaveBeenCalledTimes(1);

                // The wait ends on the result: the result view replaces the
                // chooser — the modal does not close itself — and the whole
                // cycle dispatched exactly once.
                await act(async () => { resolveApply(resultPayload); });
                expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
                expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument();
                expect(onClose).not.toHaveBeenCalled();
                expect(apply).toHaveBeenCalledTimes(1);

                // Done is the terminal exit.
                fireEvent.click(screen.getByRole('button', { name: 'Done' }));
                expect(onClose).toHaveBeenCalledTimes(1);
            }
        );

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
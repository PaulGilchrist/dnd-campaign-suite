// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:54:58
/* Lane: DiceStage component contract (ported from dnd-tools'
 * DiceStage.test.jsx, extended for this project's lanes). The real DiceScene
 * needs WebGL, so it is mocked here and the roll callbacks are driven
 * directly. Locked: the settle → badge + onResult wiring (the value the owner
 * logs is exactly the value shown, fired exactly once per roll even across
 * parent re-renders), the die-hit dismiss lane, the cue adapter's interface,
 * and the asset-load error escape hatch (dismiss button + Escape, scoped to
 * the error state). Owned elsewhere on purpose: the d100 pair-sum math
 * (diceUtils.test.js), landing placement (diceScene.test.js), the CSS
 * z-index bands (DiceStage.stacking.test.js), the tray's wiring (stubs the
 * stage out in Sidebar.dice-tray-log.test.jsx). */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

// The mutable-state object is closed over by the vi.mock factory and read
// lazily inside roll(), mirroring the *.dataError.test.jsx convention.
const sceneState = { error: null, lastCallbacks: null, lastAudio: null, rollCalls: 0 };

vi.mock('./diceScene', () => ({
    DiceScene: class MockDiceScene {
        constructor(canvas, hitEl, badgeEl, audio) {
            sceneState.lastAudio = audio;
        }
        roll(dieType, callbacks) {
            sceneState.rollCalls += 1;
            sceneState.lastCallbacks = callbacks;
            if (sceneState.error) {
                callbacks.onError?.(sceneState.error);
            }
        }
        dispose() {}
    },
}));

import DiceStage from './DiceStage';

const findErrorChip = async () => {
    const message = await screen.findByText('Failed to fetch');
    return message.closest('.dice-stage-message');
};

const settle = async (value) => {
    await waitFor(() => {
        expect(sceneState.lastCallbacks).not.toBeNull();
    });
    sceneState.lastCallbacks.onResult(value);
    await waitFor(() => {
        expect(screen.getByTestId('dice-result-badge')).toHaveClass('shown');
    });
};

beforeEach(() => {
    sceneState.error = null;
    sceneState.lastCallbacks = null;
    sceneState.lastAudio = null;
    sceneState.rollCalls = 0;
});

describe('DiceStage — settled roll', () => {
    it('shows the settled value in the badge and reports it once to onResult', async () => {
        const onResult = vi.fn();
        render(<DiceStage dieType="d20" rollToken={1} onResult={onResult} onDismiss={vi.fn()} />);

        await settle(17);

        expect(screen.getByTestId('dice-result-badge')).toHaveTextContent('d20: 17');
        expect(onResult).toHaveBeenCalledTimes(1);
        expect(onResult).toHaveBeenCalledWith(17);
    });

    it('does not re-fire the roll when the parent re-renders with a fresh onResult closure', async () => {
        const onResultA = vi.fn();
        const onResultB = vi.fn();
        const { rerender } = render(
            <DiceStage dieType="d20" rollToken={1} onResult={onResultA} onDismiss={vi.fn()} />
        );
        await settle(17);

        // Same dieType + rollToken, new onResult closure: the roll effect must
        // not re-fire (it rides the onResultRef), or the owner's log would get
        // a second row for the same roll.
        rerender(<DiceStage dieType="d20" rollToken={1} onResult={onResultB} onDismiss={vi.fn()} />);

        expect(sceneState.rollCalls).toBe(1);
        expect(onResultB).not.toHaveBeenCalled();
        expect(screen.getByTestId('dice-result-badge')).toHaveTextContent('d20: 17');
    });

    it('hands the scene the dice cue adapter (throw/clack/impact/settle interface)', async () => {
        render(<DiceStage dieType="d6" rollToken={1} onResult={vi.fn()} onDismiss={vi.fn()} />);

        await waitFor(() => {
            expect(sceneState.lastAudio).not.toBeNull();
        });

        for (const method of ['playThrow', 'playClack', 'playImpact', 'playSettle']) {
            expect(typeof sceneState.lastAudio[method], method).toBe('function');
        }
    });

    it('clicking the die hit-box dismisses the stage', async () => {
        const onDismiss = vi.fn();
        render(<DiceStage dieType="d8" rollToken={1} onResult={vi.fn()} onDismiss={onDismiss} />);

        await waitFor(() => {
            expect(sceneState.lastCallbacks).not.toBeNull();
        });
        fireEvent.click(screen.getByTestId('dice-hit'));

        expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('the die stays put — no auto-hide timer clears the badge', async () => {
        vi.useFakeTimers();
        try {
            render(<DiceStage dieType="d20" rollToken={1} onResult={vi.fn()} onDismiss={vi.fn()} />);
            sceneState.lastCallbacks.onResult(12);
            await act(async () => {
                await Promise.resolve();
            });
            act(() => {
                vi.advanceTimersByTime(30000);
            });
            expect(screen.getByTestId('dice-result-badge')).toHaveTextContent('d20: 12');
            expect(screen.getByTestId('dice-result-badge')).toHaveClass('shown');
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('DiceStage — die asset load error', () => {
    // Regression (dnd-tools bug-dice-roller-load-error-no-dismiss): when a
    // die's 3D asset fails to load (GLB / dice-faces.json), the error message
    // must stay dismissable — the projected hit-box is never placed (no die),
    // so the error chip's button + Escape are the only ways out.
    it('renders the error message with a dismiss control when the asset load fails', async () => {
        sceneState.error = new Error('Failed to fetch');
        render(<DiceStage dieType="d8" rollToken={1} onDismiss={vi.fn()} />);

        const chip = await findErrorChip();
        expect(chip).toHaveTextContent('Failed to fetch');
        expect(within(chip).getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    });

    it('calls onDismiss when the error dismiss control is clicked', async () => {
        sceneState.error = new Error('Failed to fetch');
        const onDismiss = vi.fn();
        render(<DiceStage dieType="d8" rollToken={1} onDismiss={onDismiss} />);

        const chip = await findErrorChip();
        fireEvent.click(within(chip).getByRole('button', { name: 'Dismiss' }));

        expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('calls onDismiss on Escape while the error is showing', async () => {
        sceneState.error = new Error('Failed to fetch');
        const onDismiss = vi.fn();
        render(<DiceStage dieType="d8" rollToken={1} onDismiss={onDismiss} />);

        await findErrorChip();
        fireEvent.keyDown(document, { key: 'Escape' });

        expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('keeps both escape hatches closed while no error is showing', () => {
        // No failed load ⇒ no error chip and no dismiss button, and Escape
        // stays inert — a rolled die is dismissed by clicking its hit-box,
        // never by Escape.
        const onDismiss = vi.fn();
        render(<DiceStage dieType="d8" rollToken={1} onDismiss={onDismiss} />);

        expect(screen.queryByText('Failed to fetch')).toBeNull();
        expect(document.querySelector('.dice-stage-message')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();

        fireEvent.keyDown(document, { key: 'Escape' });

        expect(onDismiss).not.toHaveBeenCalled();
    });
});

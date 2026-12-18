// @maintained-by-ai 2026-12-17
// fixpass#550 follow-on (HOST-LANE OBSERVATIONS batch, Observation 1) —
// SP-005-sublane REGRESSION GUARD. The filed observation claimed these five
// wrapper arrows were promise-dropping; the census at current bytes found
// every cited wrapper is an EXPRESSION-BODY arrow (`(targetName) =>
// handleX(targetName, state)`) — the implicit return already propagates the
// async host promise (useCharActionsModalHandlers.js: all five handlers are
// async functions), so fireCommit sees a thenable and its settle-release
// already fires. Zero host edits were needed (stale premise); this pin closes
// the observation's TRUE gap — "no pin exists for that sublane": a
// promise-dropping BLOCK-BODY regression in any of these wrappers would
// HOLD the committed latch past settle and strand the picker behind the
// committed face ("Effects are being applied") until Skip/Escape.
//
// The SP-005-shaped leg settles the host promise with the picker STILL
// MOUNTED (the unpaid-refusal shape: the host keeps the lane armed) and
// demands the committed latch RELEASE. Template: the #550 thenable
// settle-release pin in modals/shared/SecondaryTargetModal.test.jsx.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SecondaryTargetModals from './SecondaryTargetModals.jsx';

function makeHandlers() {
    return {
        handleSweepingAttackConfirm: vi.fn(),
        handleBaitAndSwitchChoiceConfirm: vi.fn(),
        handleCommanderStrikeChoiceConfirm: vi.fn(),
        handleRallyChoiceConfirm: vi.fn(),
        handleTricksterBlessingConfirm: vi.fn(),
        handleBardicInspirationConfirm: vi.fn(),
        handleInspiringMovementConfirm: vi.fn(),
        handleOceanicGiftConfirm: vi.fn(),
        handleDestructiveStrideTargetConfirm: vi.fn(),
        handleDestructiveStrideTargetSkip: vi.fn(),
        handleStarryChaliceConfirm: vi.fn(),
    };
}

const LANES = [
    {
        name: 'Sweeping Attack',
        modalKey: 'sweepingAttackTargetModal',
        handlerKey: 'handleSweepingAttackConfirm',
        modalData: { secondaryTargets: [{ name: 'Ally2' }], primaryTarget: 'Goblin', dieValue: 5 },
        confirmLabel: 'Apply Sweeping Attack',
        expectedCall: ['Ally2', { secondaryTargets: [{ name: 'Ally2' }], primaryTarget: 'Goblin', dieValue: 5 }],
    },
    {
        name: 'Bait and Switch',
        modalKey: 'baitAndSwitchChoiceModal',
        handlerKey: 'handleBaitAndSwitchChoiceConfirm',
        modalData: { options: [{ name: 'Ally2' }], description: 'Choose the AC bonus source' },
        confirmLabel: 'Apply AC Bonus',
        expectedCall: ['Ally2', { options: [{ name: 'Ally2' }], description: 'Choose the AC bonus source' }],
    },
    {
        name: "Commander's Strike",
        modalKey: 'commanderStrikeChoiceModal',
        handlerKey: 'handleCommanderStrikeChoiceConfirm',
        modalData: { options: [{ name: 'Ally2' }], description: 'Choose the ally' },
        confirmLabel: 'Grant Attack',
        expectedCall: ['Ally2', { options: [{ name: 'Ally2' }], description: 'Choose the ally' }],
    },
    {
        name: 'Rally',
        modalKey: 'rallyChoiceModal',
        handlerKey: 'handleRallyChoiceConfirm',
        modalData: { allyOptions: [{ name: 'Ally2' }], description: 'Choose the ally' },
        confirmLabel: 'Grant Temp HP',
        expectedCall: ['Ally2', { allyOptions: [{ name: 'Ally2' }], description: 'Choose the ally' }],
    },
    {
        name: 'Oceanic Gift',
        modalKey: 'oceanicGiftTargetModal',
        handlerKey: 'handleOceanicGiftConfirm',
        modalData: { creatureTargets: [{ name: 'Ally2', type: 'player' }], doubleEmanation: false, availableUses: 3 },
        confirmLabel: 'Grant Wrath of the Sea',
        expectedCall: ['Ally2', false],
    },
];

describe('SecondaryTargetModals — wrapper promise propagation (fixpass#550 follow-on)', () => {
    it.each(LANES)('$name: the wrapper returns the async host promise — settle releases the committed latch (SP-005 refusal shape)', async ({ modalKey, handlerKey, modalData, confirmLabel, expectedCall }) => {
        const handlers = makeHandlers();
        let settleCommit;
        const handler = vi.fn(() => new Promise((resolve) => { settleCommit = resolve; }));
        handlers[handlerKey] = handler;
        render(
            <SecondaryTargetModals
                mergedModalState={{ [modalKey]: modalData }}
                setModalState={vi.fn()}
                {...handlers}
            />
        );

        fireEvent.click(screen.getByRole('radio', { name: 'Select Ally2' }));
        const confirm = screen.getByRole('button', { name: confirmLabel });
        await act(async () => { fireEvent.click(confirm); });

        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler).toHaveBeenCalledWith(...expectedCall);

        // Pending window: the committed face holds while the host promise is
        // unsettled (the #550 pending-window face).
        expect(confirm).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // SP-005 refusal shape: the host promise settles with the picker still
        // mounted (the host keeps the lane armed after a refusal). The
        // settle-release MUST fire — a promise-dropping block-body regression
        // HOLDs the latch here and strands the picker behind the committed
        // face.
        await act(async () => { settleCommit('No spell slot available — refused'); });
        expect(confirm).toBeEnabled();
        expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();

        // Released latch: the next press is a fresh dispatch (never wedged).
        fireEvent.click(confirm);
        expect(handler).toHaveBeenCalledTimes(2);
    });
});
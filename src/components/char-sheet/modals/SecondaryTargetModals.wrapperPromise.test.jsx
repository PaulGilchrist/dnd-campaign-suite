// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Wrapper promise-propagation family pin (fixpass#550 follow-on, SP-005 sublane).
// SecondaryTargetModals.jsx wires five onTargetSelected wrappers as expression-body
// arrows (`(targetName) => handleX(targetName, state)`); the implicit return is what
// lets SecondaryTargetModal's fireCommit see the async host promise and release the
// committed latch at settle. A promise-dropping BLOCK-BODY regression in any wrapper
// would HOLD the latch past settle and strand the picker behind the committed face
// ("Effects are being applied") until Skip/Escape. No sibling covers this layer:
// shared/SecondaryTargetModal.test.jsx pins the latch mechanics against a DIRECT
// callback, and the CharActionModals wiring tests mock SecondaryTargetModal out —
// only this file exercises the five wrappers against the real latch.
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
        // Oceanic's wrapper forwards the derived double-emanation boolean, not the
        // state object — the one wrapper shape that differs across the family.
        expectedCall: ['Ally2', false],
    },
];

describe('SecondaryTargetModals — wrapper promise propagation (fixpass#550 follow-on)', () => {
    it.each(LANES)('$name: the wrapper returns the async host promise — settle releases the committed latch', async ({ modalKey, handlerKey, modalData, confirmLabel, expectedCall }) => {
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

        // The wrapper forwards the selection plus the host payload.
        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler).toHaveBeenCalledWith(...expectedCall);

        // Pending window: fireCommit attached to the thenable — the committed
        // face holds while the host promise is unsettled.
        expect(confirm).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // Settle with the picker STILL MOUNTED (the unpaid-refusal shape: the
        // host keeps the lane armed). The release MUST fire — a promise-dropping
        // block-body regression holds the latch here and strands the picker.
        await act(async () => { settleCommit('No spell slot available — refused'); });
        expect(confirm).toBeEnabled();
        expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();

        // Released latch: the next press is a fresh dispatch with the same
        // payload — never wedged.
        fireEvent.click(confirm);
        expect(handler).toHaveBeenCalledTimes(2);
        expect(handler).toHaveBeenLastCalledWith(...expectedCall);
    });
});
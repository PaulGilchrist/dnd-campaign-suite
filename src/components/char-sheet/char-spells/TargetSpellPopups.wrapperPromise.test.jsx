// @maintained-by-ai 2026-12-17
// fixpass#550 follow-on (HOST-LANE OBSERVATIONS batch, Observation 1) —
// SP-005-sublane REGRESSION GUARD for the HYBRID spell lane. The filed
// observation claimed these thin closures were promise-dropping; the census
// at current bytes found every cited closure is an EXPRESSION-BODY arrow
// (`(targetName) => p.handleXConfirm(...)`) — the implicit return already
// propagates the async host promise (every underlying handler is async:
// createConfirmHandler / useCustomHandlers / useTwoStageHandlers), so
// fireCommit sees a thenable and its settle-release already fires. Zero host
// edits were needed (stale premise); this pin closes the observation's TRUE
// gap — "no pin exists for that sublane": a promise-dropping BLOCK-BODY
// regression in any of these closures would HOLD the committed latch past
// settle and strand the picker behind the committed face
// ("Effects are being applied") until Skip/Escape — exactly the SP-005
// unpaid-refusal shape, where the host promise resolves with the picker
// STILL MOUNTED (concurrent-tab slot drain during dwell keeps the lane
// armed). One lane per handler family is pinned:
//   - Healing Word / Aura of Vitality: createConfirmHandler (SP-005 lane,
//     object-transport {targetName} / array-transport [targetName])
//   - Sanctuary: createConfirmHandler raw-string transport
//   - Barkskin: useCustomHandlers (pay-at-confirm custom lane)
//   - Enhance Ability: useTwoStageHandlers (target stage)
// Template: the #550 thenable settle-release pin in
// modals/shared/SecondaryTargetModal.test.jsx.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TargetSpellPopups from './TargetSpellPopups.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: () => null,
    useRuntimeValue: () => null,
    setRuntimeValue: () => Promise.resolve(),
}));

// Empty board: reanchorTargetsToLiveBoard keeps the snapshot candidates
// byte-identically (no row → no HP pair, no dead stamp) — the radios render
// the bare `Select <Name>` face.
vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: () => ({ creatures: [] }),
}));

const LANES = [
    {
        name: 'Healing Word',
        handlerKey: 'handleHealingWordConfirm',
        laneProps: () => ({ pendingHealingWord: { creatureTargets: ['Ally2'] }, handleHealingWordSkip: vi.fn() }),
        confirmLabel: 'Cast Healing Word',
        expectedCall: [{ targetName: 'Ally2' }],
    },
    {
        name: 'Aura of Vitality',
        handlerKey: 'handleAuraOfVitalityConfirm',
        laneProps: () => ({ pendingAuraOfVitality: { creatureTargets: ['Ally2'] }, handleAuraOfVitalitySkip: vi.fn() }),
        confirmLabel: 'Cast Aura of Vitality',
        expectedCall: [['Ally2']],
    },
    {
        name: 'Sanctuary',
        handlerKey: 'handleSanctuaryConfirm',
        laneProps: () => ({ pendingSanctuary: { creatureTargets: ['Ally2'] }, handleSanctuarySkip: vi.fn() }),
        confirmLabel: 'Cast Sanctuary',
        expectedCall: ['Ally2'],
    },
    {
        name: 'Barkskin',
        handlerKey: 'handleBarkskinConfirm',
        laneProps: () => ({ pendingBarkskin: { creatureTargets: ['Ally2'] }, handleBarkskinSkip: vi.fn() }),
        confirmLabel: 'Cast Barkskin',
        expectedCall: [['Ally2']],
    },
    {
        name: 'Enhance Ability',
        handlerKey: 'handleEnhanceAbilityConfirm',
        laneProps: () => ({ pendingEnhanceAbility: { creatureTargets: ['Ally2'] }, enhanceAbilityStage: 'target', handleEnhanceAbilitySkip: vi.fn() }),
        confirmLabel: 'Cast Enhance Ability',
        expectedCall: [['Ally2']],
    },
];

describe('TargetSpellPopups — thin-closure promise propagation (fixpass#550 follow-on)', () => {
    it.each(LANES)('$name: the closure returns the async host promise — settle releases the committed latch (SP-005 refusal shape)', async ({ handlerKey, laneProps, confirmLabel, expectedCall }) => {
        let settleCommit;
        const handler = vi.fn(() => new Promise((resolve) => { settleCommit = resolve; }));
        render(
            <TargetSpellPopups
                campaignName="test-campaign"
                playerStats={{ name: 'TestCaster' }}
                {...laneProps()}
                {...{ [handlerKey]: handler }}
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
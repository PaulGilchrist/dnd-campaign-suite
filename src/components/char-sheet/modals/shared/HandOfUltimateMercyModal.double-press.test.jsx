// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:01:42
// Regression pin (fixpass#549 A3, HOST-SHAPE TRACE → AWAIT-WHILE-MOUNTED):
// HandOfUltimateMercyModal handleConfirm awaits the host-injected
// confirmResurrect (handOfUltimateMercyHandler picker commit — Focus spend +
// resurrection batch + hp_change|resurrection log row) with the picker
// MOUNTED: the host opener (useCharActionsAutomation.js handOfUltimateMercy)
// unmounts only inside onResolved — AFTER the await resolves — and both reject
// faces keep the picker open. A same-tick double-press on Revive therefore
// double-dispatched the commit: setRuntimeValue mirror-writes in-tick
// (useRuntimeState.js:177), so with FP ≥ 2×cost the second dispatch passes the
// commit-time Focus/0-HP gates too — DOUBLE Focus spend + double resurrection
// rows + double popup (the B2/B3/B5 consumption-corruption shape). The #481
// committed latch (dispatchedRef set-before-await + the committed-face swap)
// is the guard: the ref stands the same-tick second press down; the state
// swaps the picker (which owns every face — rows, Revive CTA, Cancel) for the
// family committed note.
// Release legs (#519 reject assessment — BOTH reject faces surface the retry
// picker, TruePolymorphPathModal fixpass#520's shape): the zero-spend refusal
// and the dispatch catch committed NOTHING → the picker re-arms with its
// inline note. A resolved success HOLDS (the host unmount is outside this
// island). Owned elsewhere, never restated here: the picker chrome/dialog
// tier, Cancel/Escape zero-spend dismiss, refusal-note placement, success
// popup forwarding — HandOfUltimateMercyModal.test.jsx; the opener wiring
// (payload spread + onResolved/onClose) — useCharActionsAutomation.houm-
// chooser.test.js; the commit contract itself — handOfUltimateMercyHandler
// .test.js. Raw-dispatchEvent double-press shape (#511/#521 mutant-
// discriminating discipline, #548 harness template).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, getTargetMapStatuses: vi.fn().mockResolvedValue(null) };
});

// The rows' liveHp tier subscribes through useRuntimeValue; the store seam is
// inert here (zero game-state writes are asserted against these mocks — the
// commit contract is the handler's, mocked at the confirmResurrect prop).
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => undefined),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
}));

import HandOfUltimateMercyModal from './HandOfUltimateMercyModal.jsx';

const CAMPAIGN = 'test-campaign';

const corpseTargets = [
    { name: 'CorpseAlly', type: 'player', currentHp: 0, maxHp: 90 },
    { name: 'DeadRug', type: 'npc', currentHp: 0, maxHp: 21 },
];

const successResult = { popup: { type: 'automation_info', name: 'Hand of Ultimate Mercy', description: 'Returns to life with 31 HP. Expended 5 Focus Points.' } };

function makeProps(overrides = {}) {
    return {
        featureName: 'Hand of Ultimate Mercy',
        casterName: 'Disciplined_Monk',
        costAmount: 5,
        creatureTargets: corpseTargets,
        confirmResurrect: vi.fn().mockResolvedValue(successResult),
        campaignName: CAMPAIGN,
        onResolved: vi.fn(),
        onClose: vi.fn(),
        ...overrides,
    };
}

const confirmButton = () => screen.getByRole('button', { name: /Revive/ });
const selectCorpse = () => fireEvent.click(document.querySelector('.secondary-target-row'));
const committedNote = () => screen.getByText(/this choice is already committed/);

describe('HandOfUltimateMercyModal same-tick double-press (committed latch)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('dispatches the resurrect commit ONCE, swaps the picker for the committed face, and holds through the settle', async () => {
        let resolveCommit;
        const commit = new Promise(r => { resolveCommit = r; });
        const confirmResurrect = vi.fn(() => commit);
        const onResolved = vi.fn();
        render(<HandOfUltimateMercyModal {...makeProps({ confirmResurrect, onResolved })} />);

        selectCorpse();

        // Same-tick double-press: both clicks dispatch BEFORE React can re-render
        // the committed state — the ref latch is the only guard in this window.
        // Mutant-discriminating against a state-only latch (#511/#521
        // raw-dispatchEvent shape): without the ref guard the second click
        // re-dispatches (times(2) = DOUBLE Focus spend + DOUBLE resurrection
        // rows + double popup).
        act(() => {
            const btn = confirmButton();
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(confirmResurrect).toHaveBeenCalledTimes(1);
        expect(confirmResurrect).toHaveBeenCalledWith('CorpseAlly');

        // Committed face: the picker is swapped out — every face inert for the
        // whole pending window. The swap is STRONGER than disabled: there is no
        // face left to press, so the #528 disabled-button re-click nuance has
        // nothing to bite (a re-press lane cannot even be addressed).
        expect(committedNote()).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Revive/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
        expect(document.querySelectorAll('.secondary-target-row')).toHaveLength(0);

        // The commit resolves: the HELD latch survives the settle flush (the
        // host unmount via onResolved is outside this island) — onResolved
        // fired exactly once with the popup, and no further dispatch lands.
        await act(async () => {
            resolveCommit(successResult);
        });
        expect(onResolved).toHaveBeenCalledTimes(1);
        expect(onResolved).toHaveBeenCalledWith(expect.objectContaining({ type: 'automation_info' }));
        expect(confirmResurrect).toHaveBeenCalledTimes(1);
        expect(committedNote()).toBeInTheDocument();
    });

    it('a zero-spend refusal releases the latch — the picker re-arms and the retry commits once', async () => {
        const confirmResurrect = vi.fn()
            .mockResolvedValueOnce({ refusal: 'CorpseAlly is not at 0 Hit Points.' })
            .mockResolvedValueOnce(successResult);
        const onResolved = vi.fn();
        render(<HandOfUltimateMercyModal {...makeProps({ confirmResurrect, onResolved })} />);

        selectCorpse();
        fireEvent.click(confirmButton());

        // Refusal: zero spend committed — the latch releases and the picker
        // re-arms with the inline note (the retry face the #519 assessment
        // found; the refusal-note lane's "picker stays open" contract).
        await waitFor(() => {
            expect(screen.getByText('CorpseAlly is not at 0 Hit Points.')).toHaveClass('healing-restriction-note');
        });
        expect(onResolved).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: /Revive/ })).toBeInTheDocument();
        expect(document.querySelectorAll('.secondary-target-row')).toHaveLength(2);

        // The retry commits: re-select + confirm dispatches exactly once more.
        selectCorpse();
        fireEvent.click(confirmButton());
        await waitFor(() => expect(onResolved).toHaveBeenCalledTimes(1));
        expect(confirmResurrect).toHaveBeenCalledTimes(2);
        expect(confirmResurrect).toHaveBeenLastCalledWith('CorpseAlly');
    });

    it('a rejected dispatch releases the latch — the picker re-arms with the honest note and the retry commits once', async () => {
        const confirmResurrect = vi.fn()
            .mockRejectedValueOnce(new Error('network down'))
            .mockResolvedValueOnce(successResult);
        const onResolved = vi.fn();
        render(<HandOfUltimateMercyModal {...makeProps({ confirmResurrect, onResolved })} />);

        selectCorpse();
        fireEvent.click(confirmButton());

        // Catch release (#510-#512 law; #519: the reject SURFACES the retry
        // face — the picker stays open with the honest note): nothing
        // committed, the picker re-arms, never a wedged committed face.
        await waitFor(() => {
            expect(screen.getByText('CorpseAlly could not be resurrected. No Focus Points spent.')).toHaveClass('healing-restriction-note');
        });
        expect(onResolved).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: /Revive/ })).toBeInTheDocument();
        expect(document.querySelectorAll('.secondary-target-row')).toHaveLength(2);

        // The retry commits: re-select + confirm dispatches exactly once more,
        // on the newly picked target — the latch FULLY released (a stuck ref
        // would stand this second press down; a state-only release would
        // re-render the picker but leave the ref latched).
        selectCorpse();
        fireEvent.click(confirmButton());
        await waitFor(() => expect(onResolved).toHaveBeenCalledTimes(1));
        expect(confirmResurrect).toHaveBeenCalledTimes(2);
        expect(confirmResurrect).toHaveBeenLastCalledWith('CorpseAlly');
    });
});
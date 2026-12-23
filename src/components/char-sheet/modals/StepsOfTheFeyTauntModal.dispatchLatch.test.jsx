// @maintained-by-ai 2026-12-17
// Committed-latch regressions for the B-sev-3 modal-local commit-face fleet
// (the filed ⚠ line test-maintain-backlog.md:1373 — the 7 modal-local commit
// faces of StepsOfTheFeyTauntModal: applyRefreshingStep, applyDisappearingStep,
// applyBewitchingFreeCast, handleSkip, handleFreeCastSkip, handleTauntConfirm,
// handleDreadfulConfirm). Pre-fix every face awaited the shared state machine
// (decrementCount + applyMistyStepTokenMove → getCombatContext +
// applyTeleportTokenMove + setResult/setApplied) with NO dispatch latch, so a
// same-tick double-press DOUBLE-TELEPORTED the token and double-logged the
// move/free-cast rows; the taunt/dreadful picker additionally exposes Confirm
// AND Skip in the same tick, and the picker's #520 latch guards only its
// Confirm CTA — its Skip button and Escape lane call onSkip (a COMMIT face
// here) raw.
//
// Shape: ONE shared latch (dispatchedRef + dispatched state) across all 7
// faces — the #524 A8 / CombatSuperiorityModal multi-leg shape (BendFate
// cross-leg precedent). Raw-dispatchEvent same-tick pins (#511/#521
// mutant-discriminating): both clicks dispatch BEFORE React can re-render the
// committed state — the ref latch is the only guard in that window; the
// disabled attribute + family committed-note are pinned as the post-render
// contract (#553 harness nuance: React suppresses synthetic clicks on disabled
// re-rendered faces, so the reachable pending-window lanes are the same-tick
// pre-re-render dispatches + post-render user clicks).
//
// MUTANT-DISCRIMINATING LANE NOTES: for handleTauntConfirm/
// handleDreadfulConfirm a SAME-face double-press cannot discriminate this
// modal's guard — the picker's own #520 latch blocks the second onConfirm
// call first. The discriminating lane for the confirm faces is the CROSS-press
// (Skip first: the picker's latch stays untouched, its confirmDisabled face
// only lands post-render, so the same-tick Confirm re-entry reaches
// onConfirm). For handleSkip the discriminating lanes are the raw double-Skip
// and the Taunt→Skip cross-press (the picker never guards onSkip).
//
// Verdict: ALL SEVEN HOLD (#519 discipline) — nothing in any awaited chain can
// reject (setRuntimeValue sync mirror returning undefined; lenient
// getCombatContext; applyTeleportTokenMove degrades every failure to
// {moved:false}; inline-.catch'd addEntry/logSaveDismissed; window-event
// waitForSaveResult) and no face carries an error/retry face, so there is
// nothing to release into; the resolved dispatch commits and the result view
// is terminal. No catch-release leg exists in the source — nothing to pin.
//
// SESSION 20 extension (filed ⚠ backlog line): the bewitching chooser's Decline
// REJECT face joins the same latch (ref-guarded + disabled={dispatched}) — a
// declined row can never COEXIST with the cast row during an in-flight
// free-cast dispatch (regressions in the nested describe below).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StepsOfTheFeyTauntModal from './StepsOfTheFeyTauntModal.jsx';
import { createSaveListener } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from '../../../services/automation/handlers/buffs/tempHpService.js';
import * as teleportService from '../../../services/combat/teleportService.js';

const promptState = vi.hoisted(() => ({ n: 0 }));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may now import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
    // Real contract (savePrompt.js:105-145): (campaignName, config) =>
    // { promptId, promise }; one-shot 'save-result' routing by promptId
    // (fix#215 fidelity), mirroring tokenMove.test.jsx.
    createSaveListener: vi.fn((_campaignName, _config) => {
        const promptId = `save-guid-${++promptState.n}`;
        const promise = new Promise((resolve) => {
            const handleSaveResult = (event) => {
                if (event.detail.promptId !== promptId) return;
                window.removeEventListener('save-result', handleSaveResult);
                resolve(event.detail);
            };
            window.addEventListener('save-result', handleSaveResult);
        });
        return { promptId, promise };
    }),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => []),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve({ creatures: [] })),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

// The §8.1 seam is the shared corruption axis (double-press ⇒ double
// teleport): the deferred keeps EVERY committing chain stalled inside
// applyMistyStepTokenMove so the pending-window faces are observable.
vi.mock('../../../services/combat/teleportService.js', () => ({
    applyTeleportTokenMove: vi.fn(),
}));

function deferredMove() {
    let resolveMove;
    const promise = new Promise((resolve) => { resolveMove = resolve; });
    teleportService.applyTeleportTokenMove.mockReturnValueOnce(promise);
    return { promise, resolve: resolveMove };
}

const DEGRADE = { moved: false, reason: 'token-moving-off' };

const baseProps = {
    mode: 'normal',
    title: 'Steps of the Fey',
    targets: [{ name: 'Goblin1', currentHp: 5, maxHp: 7 }],
    action: { name: 'Steps of the Fey', automation: { type: 'class_feature' } },
    playerStats: { name: 'FeyTrickster' },
    campaignName: 'test-campaign',
    saveDc: 14,
    featureName: 'Steps of the Fey',
    newCount: 3,
    freeCastCountKey: 'stepsRemaining',
    onClose: vi.fn(),
};

function makeProps(overrides) {
    return { ...baseProps, ...(overrides || {}) };
}

function freeCastRows() {
    return addEntry.mock.calls.filter(([, e]) => e && typeof e.description === 'string'
        && e.description.includes('cast Misty Step for free'));
}

describe('StepsOfTheFeyTauntModal - committed latch (7-face fleet)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Default degrade for any SECOND seam call (the mutant's re-fire) so a
        // failed latch still settles instead of hanging the test.
        teleportService.applyTeleportTokenMove.mockResolvedValue(DEGRADE);
    });

    it('applyRefreshingStep: same-tick double-press on Refresh casts once — one decrement, one temp HP, one token move, one cast log + one temp-HP sibling row — and the committed face holds through the settle', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        fireEvent.click(screen.getByText('Refreshing Step'));

        await act(async () => {
            const btn = screen.getByRole('button', { name: 'Refresh' });
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
        expect(setTempHp).toHaveBeenCalledTimes(1);
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);

        // Post-render committed contract: the accept face is inert + the
        // family committed-note rides the body (sp-note class, no inline style).
        expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        // User-face re-click during the pending window — still no second dispatch.
        fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);

        await act(async () => { move.resolve(DEGRADE); });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        // Ruling 4.5 conversion (2026-12-21): the Refreshing Step grant now
        // rides TWO rows per cast — the ability_use cast row + the temp_hp
        // sibling row (W-LOGFAMILY digest #7). The latch still casts ONCE:
        // both rows fire exactly once each (a double-press would double BOTH).
        expect(addEntry).toHaveBeenCalledTimes(2);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use', abilityName: 'Refreshing Step',
        }));
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'temp_hp',
        }));
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
    });

    it('applyDisappearingStep: same-tick double-press on Disappear casts once — one decrement, one condition write, one expiration, one token move, one log row', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        fireEvent.click(screen.getByText('Disappearing Step'));

        await act(async () => {
            const btn = screen.getByRole('button', { name: 'Disappear' });
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'activeConditions', ['invisible'], 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', { name: 'Disappear' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        await act(async () => { move.resolve(DEGRADE); });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use', abilityName: 'Disappearing Step',
        }));
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
    });

    it('applyBewitchingFreeCast: same-tick double-press on the free-cast face casts once — one token move, one ability_use row, never the Steps counter', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps({ mode: 'bewitchingMagic', unlimited: true, featureName: 'Bewitching Magic' })} />);

        await act(async () => {
            const btn = screen.getByTestId('bewitching-free-cast-btn');
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('bewitching-free-cast-btn')).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        await act(async () => { move.resolve(DEGRADE); });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use', abilityName: 'Bewitching Magic', freeCastsUnlimited: true,
        }));
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
    });

    it('handleFreeCastSkip: same-tick double-press on the chooser Skip (via handleSkipChoice) resolves the free cast once — one token move, one log row, ONE decrement (S274: the lane is the pool spend face)', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);

        await act(async () => {
            const btn = screen.getByRole('button', { name: 'Skip' });
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
        expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

        await act(async () => { move.resolve(DEGRADE); });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(freeCastRows()).toHaveLength(1);
        // S274: the latch still casts ONCE — and the pool decrement rides that
        // single dispatch (pre-S274 this lane wrote nothing: the gap).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
    });

    it('handleSkip: same-tick double-press on the picker Skip (its Escape lane shares the raw onSkip path) resolves the free cast once — the picker never guards onSkip', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        fireEvent.click(screen.getByText('Taunting Step'));

        await act(async () => {
            const btn = screen.getByRole('button', { name: 'Skip' });
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);

        await act(async () => { move.resolve(DEGRADE); });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(freeCastRows()).toHaveLength(1);
        const body = screen.getByRole('button', { name: 'Done' }).closest('.sp-modal').querySelector('.sp-body');
        expect(body.textContent).toContain('Taunting Step: No targets selected.');
        // S274: one decrement rides the single skip dispatch (3 → 2) — the
        // double-press must not double-spend the pool.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
    });

    it('handleSkip dispatch commits the picker Confirm CTA inert post-render — the confirmDisabled host prop (the picker Skip stays raw-gated by the ref latch only)', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        fireEvent.click(screen.getByText('Taunting Step'));
        // A selected target keeps the picker's own gating open — without
        // confirmDisabled={dispatched} the Confirm CTA would stay ENABLED after
        // a modal-level skip dispatch (the picker's internal #520 latch only
        // covers its own Confirm lane).
        fireEvent.click(screen.getByRole('checkbox', { name: /Goblin1/ }));
        expect(screen.getByRole('button', { name: /Taunt/ })).toBeEnabled();

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        await waitFor(() => {
            expect(screen.getByRole('button', { name: /Taunt/ })).toBeDisabled();
        });
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);

        await act(async () => { move.resolve(DEGRADE); });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(freeCastRows()).toHaveLength(1);
    });

    it('CROSS-face Taunt→Skip (same tick): handleTauntConfirm dispatches and handleSkip stands down on the SHARED latch — one token move, one decrement, one save prompt, zero free-cast rows', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        fireEvent.click(screen.getByText('Taunting Step'));
        fireEvent.click(screen.getByRole('checkbox', { name: /Goblin1/ }));

        await act(async () => {
            screen.getByRole('button', { name: /Taunt/ })
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
            screen.getByRole('button', { name: 'Skip' })
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        // The taunt leg owns the whole window: decrement landed, the move is
        // in flight, and handleSkip committed NOTHING (no second move, no
        // free-cast row — the mutant re-fires both).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
        expect(freeCastRows()).toHaveLength(0);

        // The taunt leg settles through its save lane: one prompt for the one
        // selected target, resolved save, result face — still one move.
        await act(async () => { move.resolve(DEGRADE); });
        expect(createSaveListener).toHaveBeenCalledTimes(1);
        const promptId = createSaveListener.mock.results[0].value.promptId;
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, success: true } }));
        });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(addEntry).toHaveBeenCalledTimes(2); // trigger row + save_result row
        expect(freeCastRows()).toHaveLength(0);
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
    });

    it('CROSS-face Skip→Taunt (same tick): handleSkip dispatches and handleTauntConfirm stands down on the SHARED latch — zero save prompts, ONE decrement (the skip leg owns it — S274), one free-cast row (the picker Confirm re-entry guard mutant lane)', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        fireEvent.click(screen.getByText('Taunting Step'));
        fireEvent.click(screen.getByRole('checkbox', { name: /Goblin1/ }));

        await act(async () => {
            screen.getByRole('button', { name: 'Skip' })
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
            screen.getByRole('button', { name: /Taunt/ })
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        // The skip leg owns the whole window. The picker's handleConfirm DID
        // run (its own latch is untouched by Skip; confirmDisabled is stale in
        // this tick) and reached onConfirm — this modal's ref guard is the only
        // thing standing the confirm leg down: no save prompt, no SECOND
        // decrement (the skip resolution spends exactly one use — S274), one
        // move.
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);

        await act(async () => { move.resolve(DEGRADE); });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(freeCastRows()).toHaveLength(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
    });

    it('CROSS-face Skip→Dreadful (same tick): handleDreadfulConfirm stands down on the SHARED latch — zero save prompts, ONE decrement (the skip leg owns it — S274), one free-cast row', async () => {
        const move = deferredMove();
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        fireEvent.click(screen.getByText('Dreadful Step'));
        fireEvent.click(screen.getByRole('checkbox', { name: /Goblin1/ }));

        await act(async () => {
            screen.getByRole('button', { name: 'Skip' })
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
            screen.getByRole('button', { name: /Dreadful/ })
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(createSaveListener).not.toHaveBeenCalled();
        // S274: the skip leg's single decrement rides the window (3 → 2); the
        // stood-down confirm leg adds no second spend.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('FeyTrickster', 'stepsRemaining', 2, 'test-campaign');
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);

        await act(async () => { move.resolve(DEGRADE); });
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(freeCastRows()).toHaveLength(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        const body = screen.getByRole('button', { name: 'Done' }).closest('.sp-modal').querySelector('.sp-body');
        expect(body.textContent).toContain('Dreadful Step: No targets selected.');
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
    });

    // Decline reject face (SESSION 20, filed ⚠ backlog line): the bewitching
    // free-cast chooser's Decline face is NOT one of the 7 commit faces and NOT
    // the zero-write Cancel class — it WRITES (a declined row + onClose). Left
    // live during an in-flight free-cast dispatch it unmounted the modal while
    // the applyMistyStepTokenMove chain's writes (two awaited round-trips)
    // still landed, so "declined — no free Misty Step cast" COEXISTED with the
    // cast row (contradictory records for one cast). Now latched: ref-guarded
    // (same-tick, both orders) + disabled={dispatched} (post-render latency
    // window) — the #522 CalmEmotions "dismiss face inert during dispatch"
    // precedent. Mutant-discriminating lanes: dropping the disabled attribute
    // fails the toBeDisabled pin; dropping the ref guard fails the same-tick
    // lane (mutant writes the declined row + unmounts mid-await); dropping the
    // latch-set fails the reverse lane (mutant re-fires the commit face).
    describe('Decline reject face — shared-latch extension', () => {
        it('post-render latency lane: Decline is inert during an in-flight free-cast dispatch — no declined row, no unmount, the cast row lands alone on settle', async () => {
            const move = deferredMove();
            const props = makeProps({ mode: 'bewitchingMagic', unlimited: true, featureName: 'Bewitching Magic' });
            render(<StepsOfTheFeyTauntModal {...props} />);

            fireEvent.click(screen.getByTestId('bewitching-free-cast-btn'));
            await waitFor(() => {
                expect(screen.getByTestId('bewitching-free-cast-btn')).toBeDisabled();
            });

            // The committed contract covers BOTH faces: the cast face AND the
            // Decline reject face are inert, and the committed note rides the
            // body (sp-note class, no inline style).
            expect(screen.getByRole('button', { name: /Decline/i })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // User-face press during the pending window — React suppresses the
            // synthetic click on the disabled face (#553 harness nuance; the
            // ref guard would stand it down anyway): no declined row, no onClose.
            fireEvent.click(screen.getByRole('button', { name: /Decline/i }));
            expect(addEntry.mock.calls.filter(([, e]) => e && e.automationDetail === 'bewitching_magic_declined')).toHaveLength(0);
            expect(props.onClose).not.toHaveBeenCalled();
            expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);

            // After settle: the result view replaces the chooser, the cast row
            // lands alone — never a contradictory declined row, and the modal
            // was never unmounted mid-flight.
            await act(async () => { move.resolve(DEGRADE); });
            expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
            expect(freeCastRows()).toHaveLength(1);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls.filter(([, e]) => e && e.automationDetail === 'bewitching_magic_declined')).toHaveLength(0);
            expect(props.onClose).not.toHaveBeenCalled();
            expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
        });

        it('same-tick lane: raw Decline dispatch after the free-cast dispatch stands down on the SHARED ref latch — no declined row, no unmount', async () => {
            const move = deferredMove();
            const props = makeProps({ mode: 'bewitchingMagic', unlimited: true, featureName: 'Bewitching Magic' });
            render(<StepsOfTheFeyTauntModal {...props} />);

            await act(async () => {
                screen.getByTestId('bewitching-free-cast-btn')
                    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
                screen.getByRole('button', { name: /Decline/i })
                    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });

            // The commit leg owns the window: Decline's ref guard stood it down
            // BEFORE the declined row could land (the mutant writes the row and
            // unmounts mid-await — orphaning the chain's writes).
            expect(addEntry.mock.calls.filter(([, e]) => e && e.automationDetail === 'bewitching_magic_declined')).toHaveLength(0);
            expect(props.onClose).not.toHaveBeenCalled();
            expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);

            await act(async () => { move.resolve(DEGRADE); });
            expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
            expect(freeCastRows()).toHaveLength(1);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
        });

        it('same-tick reverse lane: Decline latches the chooser first — the free-cast face stands down, one declined row, no cast, no token move', async () => {
            const props = makeProps({ mode: 'bewitchingMagic', unlimited: true, featureName: 'Bewitching Magic' });
            render(<StepsOfTheFeyTauntModal {...props} />);

            await act(async () => {
                screen.getByRole('button', { name: /Decline/i })
                    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
                screen.getByTestId('bewitching-free-cast-btn')
                    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });

            expect(teleportService.applyTeleportTokenMove).not.toHaveBeenCalled();
            expect(freeCastRows()).toHaveLength(0);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                automationDetail: 'bewitching_magic_declined',
            }));
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });
    });
});
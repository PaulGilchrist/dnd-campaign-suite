// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// Owner ruling W4(A) (test-maintain-gated.md SESSION 25 Wave 4, E1 skip→self
// family): TricksterBlessing skip→self is DESIGN under 2024 ("choose yourself
// or a willing creature", 2024/classes.json) — the HoH gold-standard idiom
// lands on the def (skipLabel `Grant to self` + zero-write onDismiss + the
// #564-template closure latch) + the two MANDATORY riders: the 5e
// self-refusal gate ("a willing creature other than yourself", classes.json —
// the door degrades to the zero-write dismiss, fail-closed on a missing rules
// field) and Escape=Cancel (the picker's Escape lane prefers onDismiss; the
// raw face's Escape-commits defect is dead). The design-witness pin for the
// handler's null→self resolution STAYS untouched
// (useCharActionsModalHandlers.buffs.test.js "null targetName resolves to
// self") — this file pins the DEF face, not the handler.
// Harness: the oceanicVariant sibling pattern — the real SecondaryTargetModal
// mounts, so the pins are DOM-level (button faces, Escape, same-tick latch).
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SecondaryTargetModals from './SecondaryTargetModals.jsx';

const CAMPAIGN = 'test-campaign';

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

function renderTrickster(playerStats, setModalState = vi.fn()) {
    const handlers = makeHandlers();
    render(
        <SecondaryTargetModals
            mergedModalState={{
                tricksterBlessingModal: {
                    action: { name: 'Blessing of the Trickster' },
                    playerStats,
                    campaignName: CAMPAIGN,
                    creatureTargets: [{ name: 'Ally1', type: 'player' }],
                },
            }}
            setModalState={setModalState}
            {...handlers}
        />
    );
    return { handlers, setModalState };
}

describe('SecondaryTargetModals — Trickster Blessing skip face (owner ruling W4(A), E1)', () => {
    describe('2024 — DESIGN confirmed: the HoH gold-standard idiom', () => {
        const stats2024 = { name: 'TestChar', rules: '2024' };

        it('the commit face is honestly relabeled `Grant to self` and commits via the confirm handler with null', () => {
            const { handlers } = renderTrickster(stats2024);
            // The raw `Skip` label is gone — the face says what it does
            // (HoH idiom: `Heal self`), so a press is never a misread dismiss.
            expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Grant to self' }));
            expect(handlers.handleTricksterBlessingConfirm).toHaveBeenCalledWith(null);
        });

        it('the zero-write Cancel tier closes the modal without the commit', () => {
            const { handlers, setModalState } = renderTrickster(stats2024);
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            expect(setModalState).toHaveBeenCalledWith({ tricksterBlessingModal: null });
            expect(handlers.handleTricksterBlessingConfirm).not.toHaveBeenCalled();
        });

        it('ESCAPE = CANCEL: Escape answers the zero-write onDismiss, never the self-commit (rider)', () => {
            const { handlers, setModalState } = renderTrickster(stats2024);
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(setModalState).toHaveBeenCalledWith({ tricksterBlessingModal: null });
            expect(handlers.handleTricksterBlessingConfirm).not.toHaveBeenCalled();
        });

        it('the #564-template latch claims the synchronous commit: a same-tick double-press grants once', () => {
            const { handlers } = renderTrickster(stats2024);
            // Same-tick double-dispatch BEFORE React can re-render (the #550
            // latch-test template): both presses run against the SAME onSkip
            // closure. Mutant (no claim): handleTricksterBlessingConfirm fires
            // twice — the E1 grant→revoke toggle (the second press silently
            // cancels the first grant behind a "toggled OFF" popup).
            act(() => {
                const btn = screen.getByRole('button', { name: 'Grant to self' });
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(handlers.handleTricksterBlessingConfirm).toHaveBeenCalledTimes(1);
            expect(handlers.handleTricksterBlessingConfirm).toHaveBeenCalledWith(null);
        });
    });

    describe('5e — the self-refusal gate (rider)', () => {
        it('rules 5e: no `Grant to self` face; the Skip door closes zero-write — the handler never runs', () => {
            const { handlers, setModalState } = renderTrickster({ name: 'TestChar', rules: '5e' });
            expect(screen.queryByRole('button', { name: 'Grant to self' })).not.toBeInTheDocument();
            // The default honest label survives (the door is a dismiss, not a commit).
            fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
            expect(setModalState).toHaveBeenCalledWith({ tricksterBlessingModal: null });
            expect(handlers.handleTricksterBlessingConfirm).not.toHaveBeenCalled();
        });

        it('ESCAPE = CANCEL under 5e too: Escape closes zero-write, never the self-commit', () => {
            const { handlers, setModalState } = renderTrickster({ name: 'TestChar', rules: '5e' });
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(setModalState).toHaveBeenCalledWith({ tricksterBlessingModal: null });
            expect(handlers.handleTricksterBlessingConfirm).not.toHaveBeenCalled();
        });

        it('a missing rules field is fail-closed 5e (is2024 defaults): the self-commit never runs', () => {
            const { handlers, setModalState } = renderTrickster({ name: 'TestChar' });
            expect(screen.queryByRole('button', { name: 'Grant to self' })).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
            expect(setModalState).toHaveBeenCalledWith({ tricksterBlessingModal: null });
            expect(handlers.handleTricksterBlessingConfirm).not.toHaveBeenCalled();
        });
    });
});
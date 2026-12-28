// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:41:57
// fixpass#550 follow-on (HOST-LANE OBSERVATIONS batch, Observation 1) —
// SP-005-sublane REGRESSION GUARD for the HYBRID spell lane. Every
// `onTargetSelected` wrapper in TargetSpellPopups.jsx is an EXPRESSION-BODY
// arrow (`(targetName) => p.handleXConfirm(...)`) whose implicit return
// propagates the async host promise, so SecondaryTargetModal's fireCommit
// sees a thenable and its settle-release fires. A promise-dropping BLOCK-BODY
// regression in any wrapper would HOLD the committed latch past settle and
// strand the picker behind the committed face ("Effects are being applied")
// until Skip/Escape — the SP-005 unpaid-refusal shape, where the host promise
// resolves with the picker STILL MOUNTED (the host keeps the lane armed).
//
// One representative lane is pinned (Healing Word — the most production-
// complex renderer: reanchorTargetsToLiveBoard + liveHp/fullHpCue + object
// transport). All wrapper closures here share the one expression-body shape,
// so the class property is pinned once; per-spell payload shapes are pinned
// for every renderer in CharSpells.Popups.targetSelection.test.jsx, and the
// modal's own latch semantics (thenable settle-release / non-thenable hold /
// rejection release) in modals/shared/SecondaryTargetModal.test.jsx.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TargetSpellPopups from './TargetSpellPopups.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: () => null,
    useRuntimeValue: () => null,
    setRuntimeValue: () => Promise.resolve(),
}));

// Empty board: reanchorTargetsToLiveBoard keeps the snapshot candidates
// byte-identically (no row → no HP pair, no dead stamp) — the radio renders
// the bare `Select <Name>` face.
vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: () => ({ creatures: [] }),
}));

describe('TargetSpellPopups — thin-closure promise propagation (fixpass#550 follow-on)', () => {
    it('Healing Word: the closure returns the async host promise — settle releases the committed latch (SP-005 refusal shape)', async () => {
        let settleCommit;
        const handleHealingWordConfirm = vi.fn(() => new Promise((resolve) => { settleCommit = resolve; }));
        render(
            <TargetSpellPopups
                campaignName="test-campaign"
                playerStats={{ name: 'TestCaster' }}
                pendingHealingWord={{ creatureTargets: ['Ally2'] }}
                handleHealingWordSkip={vi.fn()}
                handleHealingWordConfirm={handleHealingWordConfirm}
            />
        );

        fireEvent.click(screen.getByRole('radio', { name: 'Select Ally2' }));
        const confirm = screen.getByRole('button', { name: 'Cast Healing Word' });
        await act(async () => { fireEvent.click(confirm); });

        expect(handleHealingWordConfirm).toHaveBeenCalledTimes(1);
        expect(handleHealingWordConfirm).toHaveBeenCalledWith({ targetName: 'Ally2' });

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
        expect(handleHealingWordConfirm).toHaveBeenCalledTimes(2);
    });
});

// Retired-claim guard (Class C family extension of the barkskin badge-copy
// floor wording — ledger #476 / gated.md item 5): TargetSpellPopups renders
// its OWN barkskin cast-confirm string (TargetSpellPopups.jsx:298), separate
// from the CharActionSpellPopups lane pinned in
// CharActionSpellPopups.secondaryTargets.test.jsx — a regression to the
// replace-era framing must fail a pin HERE, not only in the shared guard.
// Barkskin is a FLOOR (5e "the target's AC can't be less than 16"); the
// "AC becomes/set to <floor>" replacement is book-false for a target already
// above the floor and must never return to this lane's popup copy.
describe('TargetSpellPopups — barkskin cast-confirm copy (retired-claim guard)', () => {
    it('the copy speaks the FLOOR — the replace-era AC-becomes/set-to claim stays out', () => {
        render(
            <TargetSpellPopups
                campaignName="test-campaign"
                playerStats={{ name: 'TestCaster', rules: '5e' }}
                pendingBarkskin={{ creatureTargets: ['Ally2'] }}
                handleBarkskinSkip={vi.fn()}
                handleBarkskinConfirm={vi.fn()}
            />
        );

        // The real SecondaryTargetModal renders the description through
        // sanitizeHtml into a <p> — this pins the copy that actually reaches
        // the picker, positively (the floor claim) and negatively (the
        // retired replacement claims); an empty or replaced string fails.
        const description = screen.getByText(/AC can't be less than 16/);
        expect(description.textContent).toContain("AC can't be less than 16");
        expect(description.textContent).not.toContain('AC becomes');
        expect(description.textContent).not.toContain('AC set to');
    });
});
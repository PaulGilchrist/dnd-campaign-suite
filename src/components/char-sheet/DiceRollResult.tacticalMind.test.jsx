// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// DiceRollResult — Tactical Mind offer-gate + declare-face tests
// (B6-6 tactical-mind-second-wind-popup, owner ruling 2026-12-20 — the #828
// Dark-One's-Luck DRL template).
//
// Seam ownership map:
//   - THIS file: the offer row is gated on REMAINING Second Wind uses (the
//     FeatureTriggerButtons store read of secondWindUses — the SAME truth the
//     engine gate in CharSheet.handlers.handleTacticalMind consumes: the
//     runtime bucket, an unseeded bucket absorbing the book-granted pool via
//     _trackedResources.secondWindUses.max — the S285 convergence, darkOnesLuck
//     twin) — at zero remaining the row is never offered; and the declare
//     faces: a refusal from the executor lands NO declared-outcome face (the
//     declare buttons stay), an accepted declare lands the spend notice exactly
//     once. The d10 result-row pin lives here too (interactive.test.jsx
//     defers it).
//   - createDiceRollHandlers payload contracts (declare dispatch, refusal
//     inertness): DiceRollResult.handlers.test.js.
//   - The rollType/verdict offer gate + the declared-FAILED face:
//     DiceRollResult.interactive.test.jsx.
//   - The engine-side zero-uses refusal face (popup + refusal row, zero
//     spends): CharSheet.handlers4.test.jsx (the CLA-352 contract — read-only
//     twin pins; the CharSheet lane is never re-pinned here).
import { render, screen, fireEvent, act } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';
import { seedTrackedResources, clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';

const CHARACTER = 'DRL Tactical Character';
const TM_BUTTON = /Tactical Mind/;

// The engine's zero-uses refusal popup (CharSheet.handlers.handleTacticalMind
// showRefusalPopup — byte-identical to tacticalMindHandler.js's twin).
const refusalPayload = {
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: 'Tactical Mind',
        description: '<b>Tactical Mind</b><br/>No Second Wind uses remaining.',
    },
};

function renderTacticalPopup({ playerStats, onTacticalMind }) {
    return render(
        <DiceRollResult
            name="Athletics"
            type="d20"
            rolls={[5]}
            bonus={3}
            modifier={0}
            rollType="check"
            tacticalMind={true}
            playerStats={playerStats}
            onTacticalMind={onTacticalMind}
        />
    );
}

// A failed check: d20 5 + 3 = 8 — d20TestFailed live, displayRoll 5 ≠ 20.
const statsFighter = () => ({ name: CHARACTER });

// The S285 book-granted pool — the producer-computed {current,max} row an
// unseeded runtime bucket falls back to (#1317: absent = legitimate unseeded).
const statsFighterWithBookPool = () => ({
    ...statsFighter(),
    _trackedResources: { secondWindUses: { current: 1, max: 1 } },
});

describe('DiceRollResult — Tactical Mind offer gate (remaining Second Wind uses)', () => {
    beforeEach(() => {
        clearRuntimeState(CHARACTER);
    });

    afterEach(() => {
        clearRuntimeState(CHARACTER);
    });

    // The gate mirrors the engine's secondWindUses selector with the SAME ??
    // chain (DiceRollResult.jsx secondWindRemainingUses): a SEEDED zero is a
    // real zero — the book pool never resurrects a spent bucket — so the gate
    // never offers what the engine would refuse (#828 UI-mirrors-engine
    // invariant). Each row pins one path through
    // Number(storedUses ?? bookPoolMax ?? 0).
    it.each([
        ['a seeded use remains → offered', { secondWindUses: 1 }, statsFighter(), true],
        ['zero seeded uses → not offered', { secondWindUses: 0 }, statsFighter(), false],
        ['a seeded zero with the book pool standing → not offered (?? not ||)', { secondWindUses: 0 }, statsFighterWithBookPool(), false],
        ['an unseeded bucket with the book pool standing (S285 mid-session-add) → offered', null, statsFighterWithBookPool(), true],
        ['an unseeded bucket with no book pool → not offered (fail-closed, nothing to spend)', null, statsFighter(), false],
        ['no playerStats — no uses truth → not offered', null, undefined, false],
    ])('%s', (_label, seed, playerStats, offered) => {
        if (seed) seedTrackedResources(CHARACTER, seed);
        renderTacticalPopup({ playerStats, onTacticalMind: vi.fn().mockResolvedValue(undefined) });
        const button = screen.queryByRole('button', { name: TM_BUTTON });
        if (offered) {
            expect(button).toBeInTheDocument();
        } else {
            expect(button).not.toBeInTheDocument();
        }
    });
});

describe('DiceRollResult — Tactical Mind declare faces', () => {
    let randomSpy;

    beforeEach(() => {
        clearRuntimeState(CHARACTER);
        seedTrackedResources(CHARACTER, { secondWindUses: 1 });
        // Deterministic dice: 0.5 → d10 = 6 → 5 + 3 + 6 = 14.
        randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    });

    afterEach(() => {
        randomSpy.mockRestore();
        clearRuntimeState(CHARACTER);
    });

    it('a refusal from the executor lands NO declared-outcome face — the declare buttons stay', async () => {
        const onTacticalMind = vi.fn().mockResolvedValue(refusalPayload);
        const { container } = renderTacticalPopup({ playerStats: statsFighter(), onTacticalMind });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: TM_BUTTON }));
        });
        // The d10 face lands on the offer click — the engine runs at declare.
        // (The "14" sits in a <strong>, so the whole row is pinned by
        // textContent — the family's established row-query pattern.)
        expect(container.querySelector('.dice-roll-reroll-result').textContent).toMatch(/Tactical Mind: \+6 → 14/);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Succeeded/ }));
        });

        // The die + declaration ARE dispatched — the refusal is the executor's
        // verdict on the call, not a silent skip.
        expect(onTacticalMind).toHaveBeenCalledWith({ dieValue: 6, success: true });
        // No declared-outcome notice — the engine refused; nothing was spent.
        expect(screen.queryByText(/Second Wind use expended\./)).not.toBeInTheDocument();
        expect(screen.queryByText(/use not expended\./)).not.toBeInTheDocument();
        // The declare stays open (the user can retry or close the popup).
        expect(screen.getByRole('button', { name: /Still Failed/ })).toBeInTheDocument();
    });

    it('an accepted declare lands the spend notice exactly once and retires the buttons', async () => {
        const onTacticalMind = vi.fn().mockResolvedValue(undefined);
        renderTacticalPopup({ playerStats: statsFighter(), onTacticalMind });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: TM_BUTTON }));
        });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Succeeded/ }));
        });

        expect(onTacticalMind).toHaveBeenCalledWith({ dieValue: 6, success: true });
        // getByText throws on multiple matches — "exactly once" is enforced.
        expect(screen.getByText('Check succeeded — Second Wind use expended.')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Still Failed/ })).not.toBeInTheDocument();
    });
});
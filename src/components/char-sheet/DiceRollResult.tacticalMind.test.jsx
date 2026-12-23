// @maintained-by-ai 2026-12-20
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
//     once.
//   - createDiceRollHandlers payload contracts (declare dispatch, refusal
//     inertness): DiceRollResult.handlers.test.js.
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
const statsFighter = () => ({ name: CHARACTER, rules: '5e' });

describe('DiceRollResult — Tactical Mind offer gate (remaining Second Wind uses)', () => {
    beforeEach(() => {
        clearRuntimeState(CHARACTER);
    });

    afterEach(() => {
        clearRuntimeState(CHARACTER);
    });

    it('does NOT offer the row at zero uses — the loud engine refusal is unreachable from a fresh popup', () => {
        seedTrackedResources(CHARACTER, { secondWindUses: 0 });
        renderTacticalPopup({ playerStats: statsFighter(), onTacticalMind: vi.fn().mockResolvedValue(undefined) });
        expect(screen.queryByRole('button', { name: TM_BUTTON })).not.toBeInTheDocument();
    });

    // S285 convergence (darkOnesLuck twin): an unseeded bucket is a legitimate
    // mid-session-add state (#1317) — the engine absorbs the book-granted pool,
    // so the #828 mirror offers the row off the SAME pool. The fail-closed
    // falsifier: no book pool (no _trackedResources row) still offers nothing.
    it('does NOT offer the row on an unseeded bucket with no book pool — nothing to spend (fail-closed)', () => {
        renderTacticalPopup({ playerStats: statsFighter(), onTacticalMind: vi.fn().mockResolvedValue(undefined) });
        expect(screen.queryByRole('button', { name: TM_BUTTON })).not.toBeInTheDocument();
    });

    it('offers the row on an unseeded bucket when the book pool stands — the mid-session-add Fighter (S285)', () => {
        const stats = { ...statsFighter(), _trackedResources: { secondWindUses: { current: 1, max: 1 } } };
        renderTacticalPopup({ playerStats: stats, onTacticalMind: vi.fn().mockResolvedValue(undefined) });
        expect(screen.getByRole('button', { name: TM_BUTTON })).toBeInTheDocument();
    });

    it('offers the row while a Second Wind use remains', () => {
        seedTrackedResources(CHARACTER, { secondWindUses: 1 });
        renderTacticalPopup({ playerStats: statsFighter(), onTacticalMind: vi.fn().mockResolvedValue(undefined) });
        expect(screen.getByRole('button', { name: TM_BUTTON })).toBeInTheDocument();
    });

    it('does not offer the row without playerStats — no uses truth, no offer', () => {
        renderTacticalPopup({ playerStats: undefined, onTacticalMind: vi.fn().mockResolvedValue(undefined) });
        expect(screen.queryByRole('button', { name: TM_BUTTON })).not.toBeInTheDocument();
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
        expect(container.querySelector('.dice-roll-reroll-result').textContent).toMatch(/Tactical Mind: \+6 → 14/);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Succeeded/ }));
        });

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
        expect(screen.getByText('Check succeeded — Second Wind use expended.')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Still Failed/ })).not.toBeInTheDocument();
    });
});
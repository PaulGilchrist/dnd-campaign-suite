// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 15:54:06
// DiceRollResult — Reroll offer-gate + click-face tests
// (#12/#13 parity lane — the darkOnesLuck/tacticalMind DRL templates;
// CharSheet.handlers.handleReroll's W13=A loud-refusal contract).
//
// Seam ownership map:
//   - THIS file: the reroll offer row is gated on the LEG'S REMAINING POOL
//     (the FeatureTriggerButtons store reads — the SAME truth the engine gate
//     in CharSheet.handlers.handleReroll consumes, leg by leg: the
//     Disciplined Survivor leg reads the focusPoints bucket (a REMAINING axis
//     over the class-level focus_points ladder), the Indomitable leg reads the
//     indomitableUses bucket (a USES-SPENT axis against the level ladder max,
//     unseeded = the FULL pool), the Fanatical Focus ('raging') leg carries NO
//     uses axis) — at zero pool the row is never offered; and the click faces:
//     a refusal payload from the engine lands NO reroll row (the offer stays),
//     a successful spend lands the rerolled total exactly once and retires the
//     offer. The gate row-set mirrors the Dark One's Own Luck lane
//     (DiceRollResult.darkOnesLuck.test.jsx): one row per path through the
//     SAME selector chain, pinned for THIS selector. The engine's pool math
//     (the level ladder / the focus ladder) lives in CharSheet.handlers.js —
//     never re-derived here beyond the selector mirror.
//   - createDiceRollHandlers payload contracts (dispatch, refusal inertness):
//     DiceRollResult.handlers.test.js.
//   - The CharSheet.jsx wrapper forward (handleRerollWrapped, the B6-5
//     drop-return family): CharSheet.rerollWrapper.test.jsx.
//   - The engine-side zero-pool refusal faces (W13 rows + infoPopup returns,
//     zero writes): CharSheet.handlers.indomitable.test.js (the #12/#13
//     contract — read-only twin pins; the CharSheet lane is never re-pinned
//     here).
import { render, screen, fireEvent, act } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';
import { seedTrackedResources, clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';

const CHARACTER = 'DRL Reroll Character';
const REROLL_BUTTON = /Reroll/;
const normalize = (text) => text.replace(/\s+/g, ' ').trim();

// The engine's zero-uses refusal return — the infoPopup shape
// (CharSheet.handlers.applyIndomitableReroll's exhausted-use face).
const refusalPayload = {
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: 'Indomitable',
        description: 'Indomitable has no uses remaining. Recharges on a Long Rest.',
    },
};

function renderRerollPopup({ playerStats, onReroll, overrides = {} }) {
    return render(
        <DiceRollResult
            name="Wisdom"
            type="d20"
            rolls={[5]}
            bonus={2}
            rollType="save"
            autoReroll={true}
            playerStats={playerStats}
            onReroll={onReroll}
            {...overrides}
        />
    );
}

// Indomitable leg face: the level ladder max (>=17→3, >=13→2, else 1).
const statsFighter = (level = 5) => ({ name: CHARACTER, level });

// Disciplined Survivor leg face: the class-level focus_points ladder rung
// (#12: "focus lives on the class-level focus_points ladder — the 2024 Monk,
// this lane's only producer").
const statsMonk = () => ({
    name: CHARACTER,
    rules: '2024',
    level: 6,
    class: { name: 'Monk', class_levels: [{ level: 6, focus_points: 4 }] },
});

// The DS leg's no-ladder fail-closed face (see the row label below).
const statsNoPool = () => ({ name: CHARACTER, rules: '5e', level: 5 });

describe('DiceRollResult — reroll offer gate (Indomitable leg, remaining uses)', () => {
    beforeEach(() => {
        clearRuntimeState(CHARACTER);
    });

    afterEach(() => {
        clearRuntimeState(CHARACTER);
    });

    // The gate mirrors the engine's indomitableUses selector (the module-scope
    // rerollIndomitableRemainingUses): max(level ladder) − Number(storedUses
    // ?? 0). An UNSEEDED bucket is the FULL pool — the `?? 0` face accepts it
    // (there is no producer-max fallback row as in darkOnesLuck, so a seeded
    // zero and an unseeded bucket converge on the same computation — the
    // unseeded row pins the face); exhaustion (spent = max) never offers.
    // Each ladder tier pins its mid-spend + exhausted faces; a corrupt bucket
    // fails closed (NaN > 0 is false — the engine refuses the spend too).
    it.each([
        ['an unseeded bucket → offered (full pool — the engine unseeded face)', null, 5, true],
        ['a max-1 tier fully spent → not offered', { indomitableUses: 1 }, 5, false],
        ['a max-2 tier with one spent → offered', { indomitableUses: 1 }, 13, true],
        ['a max-2 tier fully spent → not offered', { indomitableUses: 2 }, 13, false],
        ['a max-3 tier with two spent → offered', { indomitableUses: 2 }, 17, true],
        ['a max-3 tier fully spent → not offered', { indomitableUses: 3 }, 17, false],
        ['a corrupt bucket → not offered (fail-closed; the engine refuses the spend)', { indomitableUses: 'abc' }, 5, false],
    ])('%s', (_label, seed, level, offered) => {
        if (seed) seedTrackedResources(CHARACTER, seed);
        renderRerollPopup({ playerStats: statsFighter(level), onReroll: vi.fn().mockResolvedValue(undefined) });
        const button = screen.queryByRole('button', { name: REROLL_BUTTON });
        if (offered) {
            expect(button).toBeInTheDocument();
        } else {
            expect(button).not.toBeInTheDocument();
        }
    });
});

describe('DiceRollResult — reroll offer gate (Disciplined Survivor leg, remaining focus)', () => {
    beforeEach(() => {
        clearRuntimeState(CHARACTER);
    });

    afterEach(() => {
        clearRuntimeState(CHARACTER);
    });

    // The gate mirrors the engine's focusPoints selector (the module-scope
    // rerollFocusRemainingPoints): Number(storedFocus ?? maxFocus) over the
    // class-level focus_points ladder — a REMAINING axis (spend counts down).
    // A SEEDED zero is a real zero — the ladder max never resurrects a spent
    // pool (?? not ||) — so the gate never offers what the engine's W13=A
    // zero-focus refusal would refuse (#828 UI-mirrors-engine invariant).
    it.each([
        ['a ladder with the pool unseeded → offered (the maxFocus face)', null, statsMonk(), true],
        ['a seeded remainder → offered', { focusPoints: 2 }, statsMonk(), true],
        ['a seeded zero → not offered (the engine W13=A refusal face)', { focusPoints: 0 }, statsMonk(), false],
        // No class ladder AND no getClassFeatures pool — the DS leg's fail-closed
        // face (the engine resolves maxFocus 0 and refuses too).
        ['no class ladder and no getClassFeatures pool → not offered (fail-closed — the engine resolves maxFocus 0 too)', null, statsNoPool(), false],
        ['no playerStats → not offered (no pool truth)', null, undefined, false],
    ])('%s', (_label, seed, playerStats, offered) => {
        if (seed) seedTrackedResources(CHARACTER, seed);
        renderRerollPopup({
            playerStats,
            onReroll: vi.fn().mockResolvedValue(undefined),
            overrides: { autoRerollCondition: 'disciplined_survivor' },
        });
        const button = screen.queryByRole('button', { name: REROLL_BUTTON });
        if (offered) {
            expect(button).toBeInTheDocument();
        } else {
            expect(button).not.toBeInTheDocument();
        }
    });
});

describe('DiceRollResult — reroll offer gate (Fanatical Focus leg, no uses axis)', () => {
    beforeEach(() => {
        clearRuntimeState(CHARACTER);
    });

    afterEach(() => {
        clearRuntimeState(CHARACTER);
    });

    // The engine's 'raging' leg (Fanatical Focus) carries NO uses axis — the
    // gate must not apply the Indomitable/focus pools to it: BOTH pools
    // exhausted, the row is still offered (the leg bypasses both selectors).
    it('both pools exhausted → still offered (the leg bypasses both selectors)', () => {
        seedTrackedResources(CHARACTER, { indomitableUses: 3, focusPoints: 0 });
        renderRerollPopup({
            playerStats: statsFighter(9),
            onReroll: vi.fn().mockResolvedValue(undefined),
            overrides: { autoRerollCondition: 'raging' },
        });
        expect(screen.getByRole('button', { name: REROLL_BUTTON })).toBeInTheDocument();
    });
});

describe('DiceRollResult — reroll click faces (#12/#13 parity)', () => {
    let randomSpy;

    beforeEach(() => {
        clearRuntimeState(CHARACTER);
        // Deterministic dice: 0.5 → d20 = 11 → 11 + 2 = 13.
        randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    });

    afterEach(() => {
        randomSpy.mockRestore();
        clearRuntimeState(CHARACTER);
    });

    // #12/#13 parity (the #814/:1124 template): the click path CONSUMES the
    // engine's refusal — the pre-fix shape set the row BEFORE the dispatch, so
    // a refused click still DISPLAYED the reroll face though nothing was
    // spent. The offer gate above is the primary defense; these pins prove the
    // refusal backstop for stale popups.
    it('a refusal payload from the engine lands NO reroll face — no result row, the offer stays', async () => {
        const onReroll = vi.fn().mockResolvedValue(refusalPayload);
        const { container } = renderRerollPopup({ playerStats: statsFighter(), onReroll });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: REROLL_BUTTON }));
        });

        // The fresh roll is still dispatched (the engine needs it on the spend
        // path; the refusal is the engine's verdict on the call, not a silent
        // skip).
        expect(onReroll).toHaveBeenCalledWith({ roll: 11, total: 13 });
        expect(container.querySelector('.dice-roll-reroll-result')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: REROLL_BUTTON })).toBeInTheDocument();
    });

    it('a successful spend lands the rerolled total exactly once and retires the offer', async () => {
        const onReroll = vi.fn().mockResolvedValue(undefined);
        const { container } = renderRerollPopup({ playerStats: statsFighter(), onReroll });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: REROLL_BUTTON }));
        });

        expect(onReroll).toHaveBeenCalledWith({ roll: 11, total: 13 });
        const rows = [...container.querySelectorAll('.dice-roll-reroll-result')]
            .map(row => normalize(row.textContent));
        expect(rows).toEqual(['Rerolled: 11 + 2 = 13']);
        expect(screen.queryByRole('button', { name: REROLL_BUTTON })).not.toBeInTheDocument();
    });
});
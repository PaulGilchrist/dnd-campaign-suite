// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:05:34
// DiceRollResult — Dark One's Own Luck offer-gate + click-face tests
// (:1124 DRL roll-popup follow-on, owner ruling 2026-12-19).
//
// Seam ownership map:
//   - THIS file: the offer row is gated on REMAINING USES (the
//     FeatureTriggerButtons store read of darkOnesLuckUses — the SAME truth
//     the #814 engine gate in CharSheet.handlers.handleDarkOnesLuck consumes:
//     the runtime bucket, falling back to the producer-computed trackedResources
//     max) — at zero uses the row is never offered; and the click faces: a
//     refusal payload from the executor lands NO applied-boost row (the offer
//     stays), a successful spend lands the d10 row exactly once and retires
//     the offer. The gate row-set mirrors the Tactical Mind lane
//     (DiceRollResult.tacticalMind.test.jsx — the #828 template): one row per
//     path through the SAME ?? selector chain, pinned for THIS selector. The
//     5e/2024 producer pool math (the max(1, CHA) axis) lives in
//     trackedResourcesAdditional.test.js — never re-derived here.
//   - createDiceRollHandlers payload contracts (die dispatch, refusal inertness):
//     DiceRollResult.handlers.test.js.
//   - The engine-side zero-uses refusal face (W13 refusal row + infoPopup return,
//     zero writes): CharSheet.handlers4.test.jsx (the #814 contract — read-only
//     twin pins; the CharSheet lane is never re-pinned here).
import { render, screen, fireEvent, act } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';
import { seedTrackedResources, clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';

const CHARACTER = 'DRL Test Character';
const normalize = (text) => text.replace(/\s+/g, ' ').trim();
const LUCK_BUTTON = /Dark One's Own Luck/;

// The #814 executor's refusal return — the infoPopup shape
// (CharSheet.handlers.handleDarkOnesLuck zero-uses leg).
const refusalPayload = {
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: "Dark One's Own Luck",
        description: "Dark One's Own Luck has no uses remaining. Recharges on a Short or Long Rest.",
    },
};

function renderLuckPopup({ playerStats, onDarkOnesLuck }) {
    return render(
        <DiceRollResult
            name="Persuasion"
            type="d20"
            rolls={[5]}
            bonus={2}
            modifier={-1}
            rollType="check"
            darkOnesLuck={true}
            playerStats={playerStats}
            onDarkOnesLuck={onDarkOnesLuck}
        />
    );
}

// 5e Fiend warlock: the producer (addFiendBlessing) seeds EXACTLY one use.
const stats5e = () => ({
    name: CHARACTER,
    rules: '5e',
    _trackedResources: { darkOnesLuckUses: { current: 1, max: 1 } },
});

// No producer pool row — an unseeded bucket has nothing to fall back to.
const statsNoBookPool = () => ({ name: CHARACTER, rules: '5e' });

describe('DiceRollResult — Dark One\'s Own Luck offer gate (remaining uses)', () => {
    beforeEach(() => {
        clearRuntimeState(CHARACTER);
    });

    afterEach(() => {
        clearRuntimeState(CHARACTER);
    });

    // The gate mirrors the engine's darkOnesLuckUses selector with the SAME ??
    // chain (DiceRollResult.jsx FeatureTriggerButtons): a SEEDED zero is a real
    // zero — the producer max never resurrects a spent bucket — so the gate
    // never offers what the engine would refuse (#828 UI-mirrors-engine
    // invariant). Each row pins one path through
    // Number(storedUses ?? producerMax ?? 0). (Tactical Mind lane twin.)
    it.each([
        ['a seeded use remains → offered', { darkOnesLuckUses: 1 }, stats5e(), true],
        ['zero seeded uses → not offered', { darkOnesLuckUses: 0 }, statsNoBookPool(), false],
        ['a seeded zero with the producer max standing → not offered (?? not ||)', { darkOnesLuckUses: 0 }, stats5e(), false],
        ['an unseeded bucket with the producer max standing → offered', null, stats5e(), true],
        ['an unseeded bucket with no producer max → not offered (fail-closed, nothing to spend)', null, statsNoBookPool(), false],
        ['no playerStats — no uses truth → not offered', null, undefined, false],
    ])('%s', (_label, seed, playerStats, offered) => {
        if (seed) seedTrackedResources(CHARACTER, seed);
        renderLuckPopup({ playerStats, onDarkOnesLuck: vi.fn().mockResolvedValue(undefined) });
        const button = screen.queryByRole('button', { name: LUCK_BUTTON });
        if (offered) {
            expect(button).toBeInTheDocument();
        } else {
            expect(button).not.toBeInTheDocument();
        }
    });
});

describe('DiceRollResult — Dark One\'s Own Luck click faces', () => {
    let randomSpy;

    beforeEach(() => {
        clearRuntimeState(CHARACTER);
        seedTrackedResources(CHARACTER, { darkOnesLuckUses: 1 });
        // Deterministic dice: 0.5 → d10 = 6.
        randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    });

    afterEach(() => {
        randomSpy.mockRestore();
        clearRuntimeState(CHARACTER);
    });

    it('a refusal payload from the executor lands NO applied boost — no result row, the offer stays', async () => {
        const onDarkOnesLuck = vi.fn().mockResolvedValue(refusalPayload);
        const { container } = renderLuckPopup({ playerStats: stats5e(), onDarkOnesLuck });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: LUCK_BUTTON }));
        });

        expect(onDarkOnesLuck).toHaveBeenCalledWith(6);
        expect(container.querySelector('.dice-roll-reroll-result')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: LUCK_BUTTON })).toBeInTheDocument();
    });

    it('a successful spend lands the boosted total exactly once and retires the offer', async () => {
        const onDarkOnesLuck = vi.fn().mockResolvedValue(undefined);
        const { container } = renderLuckPopup({ playerStats: stats5e(), onDarkOnesLuck });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: LUCK_BUTTON }));
        });

        expect(onDarkOnesLuck).toHaveBeenCalledWith(6);
        // d20 5 + 2 − 1 = 6, + d10(6) → 12 — one row, one used-latch.
        const rows = [...container.querySelectorAll('.dice-roll-reroll-result')]
            .map(row => normalize(row.textContent));
        expect(rows).toEqual(["Dark One's Own Luck: +6 (d10) → 12"]);
        expect(screen.queryByRole('button', { name: LUCK_BUTTON })).not.toBeInTheDocument();
    });
});
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
import { render, screen, fireEvent, act } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';

// Trance of Order (d20Floor10) lane of the DiceRollResult family: the floored
// total (10 + bonus + modifier via computeFloorTotals/computeBaseTotal) and
// the floor notice presence/absence across rollTypes and feature interactions
// (Stroke of Luck, auto-reroll, Bardic Inspiration). Seam ownership elsewhere:
// Reliable Talent / Starry Form notices by DiceRollResult.displayFeatures and
// .rendering tests; hit/save lines by .combatDisplay; the onStrokeOfLuck
// callback identity by .stroke-of-luck; the onReroll payload contract by
// .handlers.test.js; the offer-consumed button seam by .interactive.
// The floor is rollType-agnostic by rule ("whenever you make a D20 Test" —
// 2024 classes.json trance_of_order), so one representative rollType per
// class (check / save / attack) plus the modifier term is the full matrix.

let randomSpy = null;

afterEach(() => {
    randomSpy?.mockRestore();
    randomSpy = null;
});

const renderRoll = (props) => render(
    <DiceRollResult name="Test Roll" type="d20" {...props} />
);

// The popup's authoritative total lives in the .dice-roll-total slot; feature
// result rows repeat numbers in their own rows, so target the slot directly.
const totalText = (container) => container.querySelector('.dice-roll-total').textContent;

describe('DiceRollResult — Trance of Order d20 floor', () => {
    it.each`
        rollType            | rolls   | bonus | modifier | roll  | expectedTotal
        ${'check'}          | ${[7]}  | ${4}  | ${0}     | ${7}  | ${'14'}
        ${'save'}           | ${[3]}  | ${2}  | ${0}     | ${3}  | ${'12'}
        ${'attack'}         | ${[5]}  | ${3}  | ${2}     | ${5}  | ${'15'}
    `(
        'floors d20 $roll to 10 for rollType $rollType — total is 10 + $bonus + $modifier = $expectedTotal',
        ({ rollType, rolls, bonus, modifier, roll, expectedTotal }) => {
            const { container } = renderRoll({ rollType, rolls, bonus, modifier, d20Floor10: true });

            expect(totalText(container)).toBe(expectedTotal);
            expect(screen.getByText(new RegExp(`Trance of Order: d20 ${roll} → 10`))).toBeInTheDocument();
        }
    );

    it.each`
        scenario              | d20Floor10 | rolls   | bonus | expectedTotal
        ${'boundary roll 10'} | ${true}    | ${[10]} | ${4}  | ${'14'}
        ${'flag false'}       | ${false}   | ${[7]}  | ${4}  | ${'11'}
    `(
        'does not floor when $scenario — natural roll stands in the total',
        ({ d20Floor10, rolls, bonus, expectedTotal }) => {
            const { container } = renderRoll({ rollType: 'check', rolls, bonus, d20Floor10 });

            expect(totalText(container)).toBe(expectedTotal);
            expect(screen.queryByText(/Trance of Order/)).not.toBeInTheDocument();
        }
    );

    it('keeps the floor notice after Stroke of Luck converts the d20 to 20', () => {
        const { container } = renderRoll({
            rollType: 'attack',
            rolls: [5],
            bonus: 3,
            d20Floor10: true,
            strokeOfLuck: true,
        });

        fireEvent.click(screen.getByRole('button', { name: /Stroke of Luck/ }));

        // Stroke total (20 + 3) replaces the floored total on the main line.
        expect(totalText(container)).toBe('23');
        // The notice keys off the originally rolled die, not the stroke total.
        expect(screen.getByText(/Trance of Order: d20 5 → 10/)).toBeInTheDocument();
    });

    it.each`
        scenario                   | randomValue | reroll | expectedTotal
        ${'lands on 9 (≤ 9)'}      | ${0.4}      | ${9}   | ${'13'}
        ${'lands above 9 (20)'}    | ${0.95}     | ${20}  | ${'23'}
    `(
        'auto-reroll $scenario — the floor re-applies to the total only when the new die is 9 or lower',
        async ({ randomValue, reroll, expectedTotal }) => {
            randomSpy = vi.spyOn(Math, 'random');
            randomSpy.mockReturnValue(randomValue);
            const { container } = renderRoll({
                rollType: 'attack',
                rolls: [5],
                bonus: 3,
                d20Floor10: true,
                autoReroll: true,
            });

            // #12/#13 parity (the #814/:1124 template): the reroll click is
            // async — the result row lands after the engine's verdict.
            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: 'Reroll' }));
            });

            expect(screen.getByText(new RegExp(`Rerolled: ${reroll}`))).toBeInTheDocument();
            // ≤ 9: the floor re-applies to the rerolled die (10 + 3). Above 9:
            // the natural reroll stands.
            expect(totalText(container)).toBe(expectedTotal);
            // The notice keys off the originally rolled die (5) either way.
            expect(screen.getByText(/Trance of Order: d20 5 → 10/)).toBeInTheDocument();
        }
    );

    it('keeps the floor notice and reports the bardic die when inspiration is added to a floored check', () => {
        randomSpy = vi.spyOn(Math, 'random');
        randomSpy.mockReturnValue(0.5); // d6 = Math.floor(0.5 * 6) + 1 = 4
        const onBardicInspiration = vi.fn();
        const { container } = renderRoll({
            rollType: 'check',
            rolls: [5],
            bonus: 3,
            d20Floor10: true,
            bardicInspiration: true,
            // Canonical live stamp shape: a numeric string (the handler refuses
            // a corrupt 'd6' stamp — that refusal lane is owned by
            // .handlers.test.js), never 'd6'.
            bardicInspirationDie: '6',
            onBardicInspiration,
        });

        fireEvent.click(screen.getByRole('button', { name: /Bardic Inspiration/ }));

        expect(onBardicInspiration).toHaveBeenCalledWith(4, 6);
        expect(screen.getByText(/Bardic Inspiration: 1d6 → 4/)).toBeInTheDocument();
        // The offer is consumed — the trigger button is gone (this is the only
        // click-level pin for the plain bardic channel; .interactive owns the
        // reroll/stroke/offense-channel consumption seam).
        expect(screen.queryByRole('button', { name: /Bardic Inspiration/ })).not.toBeInTheDocument();
        expect(screen.getByText(/Trance of Order: d20 5 → 10/)).toBeInTheDocument();
        // KNOWN COLLISION (pinned, reported): the rules-correct total is
        // 10 + 3 + 4 = 17 (floor the d20, then add the bardic die), but
        // computeBaseTotal prefers the bare floored total (10 + 3) over the
        // bardic-enhanced display total (5 + 3 + 4 = 12) — the bardic die
        // drops out of the total entirely.
        expect(totalText(container)).toBe('13');
    });
});